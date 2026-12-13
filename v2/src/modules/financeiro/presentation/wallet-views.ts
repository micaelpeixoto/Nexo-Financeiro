import {daysInMonth} from '../../../shared/dates/civil-date.ts';
import {formatBRL, MAX_CENTS} from '../../../shared/money/money.ts';
import {createSeries, occurrenceId} from '../domain/series.ts';
import {isIncome, type projectWallet, type WalletEntry, type WalletMovement} from '../domain/wallet.ts';

type Projection = ReturnType<typeof projectWallet>;
type LedgerProjection = Pick<Projection, 'entries' | 'movements'> & Partial<Pick<Projection, 'opening' | 'series' | 'findEntry'>>;
type LedgerFilters = {search: string; month: string; category: string; status: string};
const normalize = (text: string) => text.normalize('NFD').replace(/\p{Mark}/gu, '').toLocaleLowerCase('pt-BR');
const integer = new Intl.NumberFormat('pt-BR');

export function formatAggregateBRL(amount: bigint): string {
  if (amount >= -BigInt(MAX_CENTS) && amount <= BigInt(MAX_CENTS)) return formatBRL(Number(amount));
  const absolute = amount < 0n ? -amount : amount;
  return `${amount < 0n ? '-' : ''}R$ ${integer.format(absolute / 100n)},${String(absolute % 100n).padStart(2, '0')}`;
}

export function monthDates(month: string) {
  const [year, number] = month.split('-').map(Number);
  return {first: month + '-01', last: month + '-' + daysInMonth(year, number)};
}

export function ledgerView(projected: LedgerProjection, filters: LedgerFilters, today: string) {
  const search = normalize(filters.search.trim());
  function matches(entry: WalletEntry['operation'], date: string, status: string) {
    return (!filters.month || date.startsWith(filters.month)) &&
      (!filters.category || entry.category === filters.category) &&
      (!filters.status || filters.status === status) &&
      (!search || normalize(entry.description + ' ' + entry.category).includes(search));
  }
  const listed = new Map(projected.entries.map(entry => [entry.operation.id, entry]));
  if (filters.month && projected.series && projected.findEntry) {
    const {first, last} = monthDates(filters.month);
    for (const series of projected.series) {
      const schedule = createSeries(series);
      const limit = schedule.firstAfter(last);
      for (let ordinal = schedule.firstAtOrAfter(first); ordinal < limit; ordinal++) {
        const id = occurrenceId(series.seriesId, ordinal);
        if (listed.has(id)) continue;
        const entry = projected.findEntry(id);
        if (entry) listed.set(id, entry);
      }
    }
  }
  const entries = [...listed.values()].filter(entry => matches(entry.operation, entry.operation.dueDate,
    entry.cancelled ? 'cancelado' : entry.settlement ? 'realizado' : entry.operation.dueDate < today ? 'atrasado' : 'pendente')).reverse();
  const movements = projected.movements.filter(item =>
    matches(item.entry, item.operation.effectiveDate, item.undone ? 'desfeito' : 'realizado'))
    .sort((a, b) => b.operation.effectiveDate.localeCompare(a.operation.effectiveDate));
  let income = 0n;
  let expense = 0n;
  for (const move of movements) {
    if (move.undone || (projected.opening && move.operation.effectiveDate < projected.opening.referenceDate)) continue;
    if (isIncome(move.entry.category)) income += BigInt(move.effect);
    else expense -= BigInt(move.effect);
  }
  let pendingIncome = 0n;
  let pendingExpense = 0n;
  for (const entry of entries) {
    if (entry.cancelled || entry.settlement) continue;
    if (isIncome(entry.operation.category)) pendingIncome += BigInt(entry.operation.amount);
    else pendingExpense += BigInt(entry.operation.amount);
  }
  return {entries, movements, income, expense, net: income - expense, pendingIncome, pendingExpense};
}

type CalendarDay = {due: WalletEntry[]; movements: WalletMovement[]; income: boolean; expense: boolean};

export function calendarMonth(projected: Projection, month: string) {
  const {first, last} = monthDates(month);
  const days = new Map<string, CalendarDay>();
  function day(date: string) {
    let result = days.get(date);
    if (!result) {
      result = {due: [], movements: [], income: false, expense: false};
      days.set(date, result);
    }
    return result;
  }
  for (const entry of projected.commitments(first, last)) {
    day(entry.operation.dueDate).due.push(entry);
  }
  for (const entry of projected.entries) {
    const operation = entry.operation;
    if (!entry.cancelled && !entry.settlement && isIncome(operation.category) && operation.dueDate.startsWith(month)) {
      day(operation.dueDate).due.push(entry);
    }
  }
  for (const movement of projected.movements) {
    const date = movement.operation.effectiveDate;
    if (movement.undone || !date.startsWith(month)) continue;
    const result = day(date);
    result.movements.push(movement);
    if (movement.effect > 0) result.income = true;
    if (movement.effect < 0) result.expense = true;
  }
  return days;
}

export const reserveTransferLabels = {
  save: 'Guardar dinheiro na reserva',
  withdraw: 'Retirar dinheiro da reserva',
  contribute: 'Guardar dinheiro na meta',
  allocate: 'Transferir da reserva para a meta',
  'return-to-reserve': 'Transferir da meta para a reserva',
} as const;

export function reserveLedger(projected: Pick<Projection, 'reserveEvents'>, filters: LedgerFilters) {
  if (filters.category || (filters.status && filters.status !== 'transferencias')) return [];
  const search = normalize(filters.search.trim());
  const names = new Map<string, string>();
  const rows = projected.reserveEvents.flatMap(({operation, amount}) => {
    if (operation.kind === 'goal-create' || operation.kind === 'goal-edit') names.set(operation.goalId, operation.name);
    const goal = 'goalId' in operation && operation.goalId ? names.get(operation.goalId) : undefined;
    const goalLabel = goal && `Meta: ${goal}`;
    const date = operation.effectiveDate;
    const internal = operation.kind === 'reserve-transfer' || (operation.kind === 'goal-close' && Boolean(amount));
    if ((filters.month && !date.startsWith(filters.month)) || (filters.status === 'transferencias' && !internal)) return [];
    let label: string;
    let origin: string | undefined;
    let destination: string | undefined;
    if (operation.kind === 'reserve-transfer') {
      label = 'Transferir dinheiro';
      switch (operation.transfer) {
        case 'save': origin = 'Saldo livre'; destination = 'Reserva geral'; break;
        case 'withdraw': origin = 'Reserva geral'; destination = 'Saldo livre'; break;
        case 'contribute': origin = 'Saldo livre'; destination = goalLabel; break;
        case 'allocate': origin = 'Reserva geral'; destination = goalLabel; break;
        case 'return-to-reserve': origin = goalLabel; destination = 'Reserva geral'; break;
      }
    } else if (operation.kind === 'goal-close') {
      label = operation.status === 'completed' ? 'Meta concluída' : 'Meta cancelada';
      if (internal) {
        origin = goalLabel;
        destination = operation.destination === 'free' ? 'Saldo livre' : 'Reserva geral';
      }
    } else {
      label = operation.kind === 'goal-create' ? 'Meta criada' : 'Meta editada';
    }
    if (search && !normalize([label, operation.kind === 'reserve-transfer' && reserveTransferLabels[operation.transfer], operation.id, goal, origin, destination].join(' ')).includes(search)) return [];
    return [{id: operation.id, label, date, amount, goal, goalId: operation.goalId, origin, destination, internal}];
  });
  return rows.reverse().sort((a, b) => b.date.localeCompare(a.date));
}
