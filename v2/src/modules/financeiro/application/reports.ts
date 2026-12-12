import {civilDate, daysInMonth, formatBrazilianDate, monthlyDueDate} from '../../../shared/dates/civil-date.ts';
import {expenseCategories, incomeCategories, isIncome, type projectWallet, type WalletCategory, type WalletEntry} from '../domain/wallet.ts';
import {reserveLabels} from '../domain/reserve.ts';

export type WalletProjection = ReturnType<typeof projectWallet>;
export type ReportPeriod = {from: string; through: string};
export type ReportPreset = 'current' | 'previous' | 'year' | 'custom';
export type ReportSection = 'Realizado' | 'Pendente' | 'Transferência';
type Effect = {income: bigint; expense: bigint; result: bigint};
export type ReportRow = {
  id: string; link?: string; section: ReportSection; date: string; due?: string; effective?: string;
  category?: WalletCategory; kind: string; description: string; status: string; amount: bigint; effect: bigint;
};
const monthNumber = (date: string) => Number(date.slice(0, 4)) * 12 + Number(date.slice(5, 7));
const emptyEffect = (): Effect => ({income: 0n, expense: 0n, result: 0n});
const lastDay = (month: string) => month + '-' + daysInMonth(Number(month.slice(0, 4)), Number(month.slice(5, 7)));

export function reportPeriod(preset: ReportPreset, today: string, custom?: ReportPeriod): ReportPeriod {
  const current = civilDate(today).slice(0, 7);
  if (preset === 'custom') {
    const from = civilDate(custom?.from ?? '');
    const through = civilDate(custom?.through ?? '');
    if (from > through) throw new RangeError('A data inicial deve ser anterior ou igual à data final.');
    if (monthNumber(through) - monthNumber(from) >= 12) throw new RangeError('Selecione até 12 meses civis.');
    return {from, through};
  }
  if (preset === 'year') return {from: current.slice(0, 4) + '-01-01', through: current.slice(0, 4) + '-12-31'};
  const month = preset === 'previous' ? monthlyDueDate(current + '-01', -1).slice(0, 7) : current;
  return {from: month + '-01', through: lastDay(month)};
}

function addEffect(totals: Effect, effect: bigint, category: WalletCategory) {
  if (isIncome(category)) totals.income += effect;
  else totals.expense -= effect;
  totals.result += effect;
}

function pendingRow({operation, series}: WalletEntry, today: string): ReportRow {
  return {
    id: operation.id, link: series?.id, section: 'Pendente', date: operation.dueDate, due: operation.dueDate,
    category: operation.category, kind: isIncome(operation.category) ? 'Recebimento' : 'Pagamento',
    description: operation.description, status: operation.dueDate < today ? 'Atrasado' : 'Pendente',
    amount: BigInt(operation.amount), effect: 0n,
  };
}

export function projectReport(wallet: WalletProjection, period: ReportPeriod, today: string) {
  const {from, through} = reportPeriod('custom', today, period);
  const until = today < through ? today : through;
  const reference = wallet.opening?.referenceDate;
  const coveredFrom = reference && reference > from ? reference : from;
  const covered = coveredFrom <= until;
  const totals = emptyEffect();
  const categories = new Map<WalletCategory, bigint>(
    [...incomeCategories, ...expenseCategories].map(category => [category, 0n]),
  );
  const months = new Map<string, Effect & ReportPeriod & {available: boolean}>();
  const rows: ReportRow[] = [];
  let saved = 0n;

  for (let i = 0; i <= monthNumber(through) - monthNumber(from); i++) {
    const month = monthlyDueDate(from.slice(0, 7) + '-01', i).slice(0, 7);
    const first = month === from.slice(0, 7) ? from : month + '-01';
    const last = month === through.slice(0, 7) ? through : lastDay(month);
    months.set(month, {...emptyEffect(), from: first, through: last, available: first <= until && last >= coveredFrom});
  }

  for (const {operation, entry, effect, undone} of wallet.movements) {
    const date = operation.effectiveDate;
    if (undone || date < coveredFrom || date > until) continue;
    const value = BigInt(effect);
    addEffect(totals, value, entry.category);
    addEffect(months.get(date.slice(0, 7))!, value, entry.category);
    categories.set(entry.category, categories.get(entry.category)! + (isIncome(entry.category) ? value : -value));
    rows.push({
      id: operation.id, link: operation.kind === 'reverse' ? operation.settlementId : entry.id,
      section: 'Realizado', date, effective: date, due: entry.dueDate, category: entry.category, status: 'Efetivado',
      kind: operation.kind === 'reverse' ? (operation.reason === 'estorno' ? 'Estorno' : 'Reembolso')
        : isIncome(entry.category) ? 'Recebimento' : 'Pagamento',
      description: entry.description, amount: value < 0n ? -value : value, effect: value,
    });
  }
  for (const {operation, amount, freeEffect} of wallet.reserveEvents) {
    const date = operation.effectiveDate;
    if (date < coveredFrom || date > until) continue;
    saved -= BigInt(freeEffect);
    if (operation.kind !== 'reserve-transfer' && !(operation.kind === 'goal-close' && amount)) continue;
    rows.push({
      id: operation.id, link: operation.goalId, section: 'Transferência', date, effective: date,
      kind: operation.kind === 'reserve-transfer' ? reserveLabels[operation.transfer]
        : operation.destination === 'free' ? 'Encerrar meta para o saldo livre' : 'Encerrar meta para a reserva',
      description: 'Movimentação interna', status: 'Efetivado', amount: BigInt(amount ?? 0), effect: 0n,
    });
  }

  const pendingIncome = wallet.entries.filter(({operation, cancelled, settlement}) =>
    isIncome(operation.category) && !cancelled && !settlement && operation.dueDate >= from && operation.dueDate <= through);
  for (const entry of [...wallet.commitments(from, through), ...pendingIncome]) rows.push(pendingRow(entry, today));
  const sectionOrder = {Realizado: 0, Pendente: 1, Transferência: 2};
  rows.sort((a, b) => sectionOrder[a.section] - sectionOrder[b.section] ||
    b.date.localeCompare(a.date) || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));

  return {from, through, until, reference, coveredFrom, covered, totals, categories, months, saved, rows};
}

export function savedPercentage(value: bigint, income: bigint): string | undefined {
  if (income <= 0n) return;
  const absolute = value < 0n ? -value : value;
  const scaled = (absolute * 10_000n * 2n + income) / (income * 2n);
  const sign = value < 0n && scaled !== 0n ? '−' : '';
  return `${sign}${scaled / 100n},${String(scaled % 100n).padStart(2, '0')}%`;
}

export function reportGraph(excess: bigint, scale: bigint) {
  const magnitude = excess < 0n ? -excess : excess;
  // Only a bounded visual ratio is converted to Number. Amounts stay exact.
  return {negative: excess < 0n, percent: scale > 0n ? Number(magnitude * 10_000n / scale) / 100 : 0};
}

const headers = [
  'Seção', 'Data de apuração', 'Data efetiva', 'Vencimento', 'Tipo', 'Categoria', 'Descrição',
  'Status', 'Valor (R$)', 'Efeito no resultado (R$)', 'Identificador', 'Vínculo',
];
const decimal = (value: bigint) => {
  const magnitude = value < 0n ? -value : value;
  return `${value < 0n ? '-' : ''}${magnitude / 100n},${String(magnitude % 100n).padStart(2, '0')}`;
};

function escapeText(cell = '') {
  // A spreadsheet may treat leading whitespace or control characters as invisible.
  const literal = /^[\s\u0000-\u001f\u007f\u200b\ufeff]*[=+\-@]|^[\t\r\n]/u.test(cell) ? "'" + cell : cell;
  return '"' + literal.replaceAll('"', '""') + '"';
}

export function reportCsv(rows: readonly ReportRow[]) {
  const date = (value?: string) => value ? formatBrazilianDate(value) : '';
  return '\uFEFF' + [
    headers.join(';'),
    ...rows.map(row => [
      ...[row.section, date(row.date), date(row.effective), date(row.due), row.kind, row.category,
        row.description, row.status].map(escapeText),
      decimal(row.amount), decimal(row.effect), escapeText(row.id), escapeText(row.link),
    ].join(';')),
  ].join('\r\n');
}

export type ReportVersion = {ownerId: string; generation: number; mutation: number};

export async function checkedReportCsv(rows: readonly ReportRow[], version: ReportVersion, date: string,
  readVersion: () => Promise<ReportVersion>, getToday: () => string): Promise<string> {
  const current = await readVersion();
  if (current.ownerId !== version.ownerId || current.generation !== version.generation ||
      current.mutation !== version.mutation || getToday() !== date) {
    throw new Error('Os dados mudaram. Atualize a consulta antes de exportar.');
  }
  return reportCsv(rows);
}
