import {civilDate, type CivilDate} from '../../../shared/dates/civil-date.ts';
import {addCents, cents, positiveCents, subtractCents, type Cents} from '../../../shared/money/money.ts';

import {invalid, requiredText, reserveDestination, reserveProjection, validateReserveOperation,
  type ReserveDestination, type ReserveOperation} from './reserve.ts';
import {createSeries, isSeriesOperation, occurrenceId, occurrencePrefix, validateSeriesOperation,
  type SeriesOperation, type SeriesRange} from './series.ts';
export {isSeriesOperation} from './series.ts';
export {WalletRuleError} from './reserve.ts';

export const incomeCategories = ['Salário', 'Extra'] as const;
export const expenseCategories = ['Despesas', 'Lazer', 'Reserva e Metas'] as const;
export type ExpenseCategory = typeof expenseCategories[number];
export type WalletCategory = typeof incomeCategories[number] | typeof expenseCategories[number];

type Entry = {id: string; kind: 'entry'; category: WalletCategory; description: string; amount: number; dueDate: string};
type GoalPayment = {id: string; kind: 'goal-pay'; goalId: string; effectiveDate: string; amount: number}
  & ({entry: Entry} | {entryId: string});
export type WalletOperation =
  | ReserveOperation
  | SeriesOperation
  | GoalPayment
  | {id: string; kind: 'opening'; amount: number; referenceDate: string; confirmed: boolean}
  | Entry
  | {id: string; kind: 'settle'; entryId: string; effectiveDate: string}
  | {id: string; kind: 'cancel'; entryId: string}
  | {id: string; kind: 'undo'; settlementId: string}
  | {id: string; kind: 'reverse'; settlementId: string; amount: number; effectiveDate: string; reason: 'estorno' | 'reembolso'; goalDestination?: ReserveDestination | 'goal'};

type Operation<K extends WalletOperation['kind']> = Extract<WalletOperation, {kind: K}>;
type Settlement = {operation: Operation<'settle'>; reversed: Cents; undone: boolean; goalId?: string};
export type WalletEntry = {operation: Operation<'entry'>; cancelled: boolean; settlement?: Settlement;
  series?: {id: string; ordinal: number; nominalDate: string; total?: number}; hasSettlement?: boolean};
export type WalletMovement = {
  operation: Operation<'settle' | 'reverse'>;
  entry: Operation<'entry'>;
  effect: Cents;
  undone: boolean;
  goalId?: string;
};

export function isIncome(category: WalletCategory): boolean {
  return category === 'Salário' || category === 'Extra';
}

export function isReserveOperation(operation: WalletOperation): boolean {
  return operation.kind.startsWith('goal-') || operation.kind === 'reserve-transfer' ||
    (operation.kind === 'reverse' && operation.goalDestination !== undefined);
}

export function requiresCurrentDate(operation: WalletOperation): boolean {
  return operation.kind === 'reserve-transfer' || operation.kind === 'goal-close' || operation.kind === 'goal-pay';
}

export function walletObject(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) invalid('Registro de carteira inválido.');
  return value as Record<string, unknown>;
}

/** Read only known fields, in canonical order, before comparing repeated operation IDs. */
export function validateWalletOperation(value: unknown): WalletOperation {
  const o = walletObject(value);
  const id = requiredText(o.id);
  if (isSeriesOperation({kind: o.kind as string})) return validateSeriesOperation(o, id, expenseCategories);
  const entries: readonly unknown[] = [...incomeCategories, ...expenseCategories];
  switch (o.kind) {
    case 'opening':
      if (typeof o.confirmed !== 'boolean') invalid('Confirmação do saldo inicial inválida.');
      return {id, kind: o.kind, amount: cents(o.amount as number), referenceDate: civilDate(o.referenceDate as string), confirmed: o.confirmed};
    case 'entry':
      if (!entries.includes(o.category)) invalid('Selecione uma categoria da carteira.');
      return {id, kind: o.kind, category: o.category as WalletCategory, description: requiredText(o.description).trim(),
        amount: positiveCents(o.amount as number), dueDate: civilDate(o.dueDate as string)};
    case 'settle':
      return {id, kind: o.kind, entryId: requiredText(o.entryId), effectiveDate: civilDate(o.effectiveDate as string)};
    case 'cancel':
      return {id, kind: o.kind, entryId: requiredText(o.entryId)};
    case 'undo':
      return {id, kind: o.kind, settlementId: requiredText(o.settlementId)};
    case 'reverse':
      if (o.reason !== 'estorno' && o.reason !== 'reembolso') invalid('Informe o tipo da reversão.');
      return {id, kind: o.kind, settlementId: requiredText(o.settlementId), amount: positiveCents(o.amount as number),
        effectiveDate: civilDate(o.effectiveDate as string), reason: o.reason,
        ...(o.goalDestination === undefined ? {} : {
          goalDestination: o.goalDestination === 'goal' ? 'goal' : reserveDestination(o.goalDestination),
        })};
    case 'goal-pay': {
      const payment = {id, kind: o.kind, goalId: requiredText(o.goalId),
        effectiveDate: civilDate(o.effectiveDate as string), amount: positiveCents(o.amount as number)} as const;
      if (o.entry === undefined) return {...payment, entryId: requiredText(o.entryId)};
      if (o.entryId !== undefined) invalid('Escolha uma compra direta ou um lançamento existente.');
      const rawEntry = walletObject(o.entry);
      if (rawEntry.kind !== 'entry') invalid('Dados da compra direta incompatíveis com o pagamento.');
      const entry = validateWalletOperation(rawEntry);
      if (entry.kind !== 'entry' || entry.amount !== payment.amount || entry.dueDate !== payment.effectiveDate ||
          isIncome(entry.category)) invalid('Dados da compra direta incompatíveis com o pagamento.');
      return {...payment, entry};
    }
    default:
      return validateReserveOperation(o, id);
  }
}

export function validateWalletOperationDate(operation: WalletOperation, today: string): void {
  const limit = civilDate(today);
  if (isSeriesOperation(operation) && 'reviewedOn' in operation && operation.reviewedOn > limit) {
    invalid('A data da revisão não pode estar no futuro.');
  }
  if (operation.kind === 'opening' && operation.referenceDate > limit) invalid('A data de referência não pode estar no futuro.');
  if (requiresCurrentDate(operation) && 'effectiveDate' in operation && operation.effectiveDate !== limit) {
    invalid('A data mudou. Descarte a tentativa pendente e revise uma nova operação.');
  }
  if ('effectiveDate' in operation && civilDate(operation.effectiveDate) > limit) invalid('A data efetiva não pode estar no futuro.');
}

export function validateWalletPeriod(operation: WalletOperation, current: ReturnType<typeof projectWallet>): void {
  if (operation.kind === 'opening' && operation.referenceDate !== current.opening?.referenceDate &&
      (current.movements.some(movement => movement.operation.effectiveDate < operation.referenceDate) ||
       current.reserveEvents.some(({operation: event}) => event.effectiveDate < operation.referenceDate))) {
    invalid('A referência sobrepõe movimentações existentes. Escolha uma data até a primeira movimentação.');
  }
  if ('effectiveDate' in operation && current.opening && operation.effectiveDate < current.opening.referenceDate) {
    invalid('A data efetiva não pode anteceder a referência do saldo inicial.');
  }
}

export function settlementTiming(entry: Operation<'entry'>, effectiveDate: string): string {
  const income = isIncome(entry.category);
  if (effectiveDate === entry.dueDate) return income ? 'Recebimento no vencimento' : 'Pagamento no vencimento';
  if (effectiveDate < entry.dueDate) return income ? 'Recebimento antecipado' : 'Pagamento antecipado';
  return income ? 'Recebimento em atraso' : 'Pagamento em atraso';
}

export function entryStatus(entry: WalletEntry, today: CivilDate): 'Cancelado' | 'Baixado' | 'Em atraso' | 'Pendente' {
  if (entry.cancelled) return 'Cancelado';
  if (entry.settlement) return 'Baixado';
  return entry.operation.dueDate < today ? 'Em atraso' : 'Pendente';
}

export function projectWallet(history: readonly WalletOperation[]) {
  const entries = new Map<string, WalletEntry>();
  const settlements = new Map<string, {entry: WalletEntry; settlement: Settlement; movement: WalletMovement}>();
  const movements: WalletMovement[] = [];
  const ids = new Set<string>();
  const series = new Map<string, ReturnType<typeof createSeries>>();
  let opening: Operation<'opening'> | undefined;

  const reserve = reserveProjection();
  let running = 0;
  const useId = (id: string) => {
    if (ids.has(id) || findSeriesId(id)) invalid('Histórico contém um identificador repetido.');
    ids.add(id);
  };
  function findSeriesId(id: string) {
    const match = /^series\/([^/]+)\/(\d+)$/.exec(id);
    if (!match) return undefined;
    try {
      const definition = series.get(decodeURIComponent(match[1]));
      const ordinal = Number(match[2]);
      return definition && id === occurrenceId(definition.definition.seriesId, ordinal) &&
        ordinal >= 1 && ordinal <= definition.count ? {definition, ordinal} : undefined;
    } catch {
      return undefined;
    }
  }
  function occurrence(definition: ReturnType<typeof createSeries>, ordinal: number): WalletEntry | undefined {
    const existing = entries.get(occurrenceId(definition.definition.seriesId, ordinal));
    if (existing) return existing;
    const value = definition.terms(ordinal);
    if (!value || value.suppressed) return undefined;
    return {operation: value.operation, cancelled: value.cancelled,
      series: {id: definition.definition.seriesId, ordinal, nominalDate: value.operation.dueDate,
        ...(definition.definition.mode === 'installments' ? {total: definition.count} : {})}};
  }
  function findEntry(id: string): WalletEntry | undefined {
    const existing = entries.get(id);
    if (existing) return existing;
    const link = findSeriesId(id);
    return link && occurrence(link.definition, link.ordinal);
  }
  function editable(entry: WalletEntry | undefined): entry is WalletEntry {
    return Boolean(entry && !entry.cancelled && !entry.hasSettlement && !entry.settlement);
  }
  function endExceptions(id: string, start: number, date: string) {
    return [...entries.values()].filter(e => e.series?.id === id && e.series.ordinal >= start &&
      e.operation.dueDate > date && editable(e)).map(e => e.series!.ordinal).sort((a,b) => a - b);
  }
  function rangeStart(change: SeriesRange, date: string) {
    const definition = series.get(change.seriesId);
    if (!definition) return invalid('Série financeira inexistente.');
    return Math.max(change.ordinal, definition.firstAfter(date));
  }
  function seriesWindows(definition: ReturnType<typeof createSeries>, first: number) {
    const materialized = [...entries.values()].filter(e => e.series?.id === definition.definition.seriesId &&
      e.series.ordinal >= first);
    const excluded = new Set(materialized.map(e => e.series!.ordinal));
    const end = definition.count + 1;
    // Terms only change at a previous cut, an individual exception or an installment boundary.
    const breaks = new Set([first, end]);
    for (const previous of definition.ranges) {
      const start = rangeStart(previous, previous.reviewedOn);
      if (start > first && start < end) breaks.add(start);
    }
    for (const index of excluded) { breaks.add(index); breaks.add(index + 1); }
    if (definition.definition.mode === 'installments') {
      for (let i = first + 1; i < end; i++) breaks.add(i);
    }
    const ordered = [...breaks].sort((a,b) => a - b);
    return {materialized, ranges: ordered.slice(0,-1).flatMap((start,i) => {
      const row = definition.terms(start);
      if (!row || row.cancelled || excluded.has(start)) return [];
      const last = ordered[i + 1] - 1;
      return [{first: start, last, dueDate: row.operation.dueDate, lastDueDate: definition.nominalDate(last),
        previous: row.operation.amount, description: row.operation.description,
        openEnd: definition.definition.mode !== 'installments' && !definition.definition.endDate && last === definition.count}];
    })};
  }

  function seriesImpact(change: SeriesRange) {
    const definition = series.get(change.seriesId);
    if (!definition) return invalid('Série financeira inexistente.');
    const first = rangeStart(change, change.reviewedOn);
    const ranges = seriesWindows(definition, first).ranges.map(row => change.kind === 'series-edit-future'
      ? {...row, amount: change.changes.amount ?? row.previous, nextDescription: change.changes.description ?? row.description}
      : {...row, amount: undefined, nextDescription: undefined});
    const exceptions = change.kind === 'series-end' ? endExceptions(change.seriesId, change.ordinal, change.reviewedOn)
      .map(i => entries.get(occurrenceId(change.seriesId, i))!) : [];
    return {ranges, exceptions, count: ranges.reduce((count,r) => count + r.last - r.first + 1, exceptions.length)};
  }

  function seriesPreserved(change: SeriesRange) {
    const definition = series.get(change.seriesId);
    if (!definition) return invalid('Série financeira inexistente.');
    const exceptions = new Set(change.kind === 'series-end' ? change.exceptions : []);
    return [...entries.values()].filter(entry => entry.series?.id === change.seriesId &&
      !exceptions.has(entry.series.ordinal)).sort((a, b) => a.series!.ordinal - b.series!.ordinal).map(entry => ({
      ordinal: entry.series!.ordinal, operation: entry.operation,
      reason: entry.hasSettlement ? 'Histórico de baixa' : entry.cancelled ? 'Já cancelada' :
        entry.series!.ordinal < change.ordinal ? 'Ordinal anterior ao corte' :
        entry.operation.dueDate <= change.reviewedOn ? 'Vencimento até o corte' : 'Exceção individual preservada',
    }));
  }

  function seriesSummary(id: string) {
    const definition = series.get(id);
    if (!definition) return undefined;
    const {mode} = definition.definition;
    const {ranges, materialized} = seriesWindows(definition, 1);
    let paid = 0n;
    let current = ranges.reduce((sum, row) => sum + BigInt(row.previous) * BigInt(row.last - row.first + 1), 0n);
    for (const entry of materialized) {
      if (entry.cancelled) continue;
      current += BigInt(entry.operation.amount);
      if (entry.settlement) paid += BigInt(entry.operation.amount);
    }
    const totalKnown = mode === 'installments' || Boolean(definition.definition.endDate) ||
      definition.ranges.some(range => range.kind === 'series-end');
    const original = mode === 'installments' ? BigInt(definition.definition.amount) : definition.definition.endDate
      ? BigInt(definition.definition.amount) * BigInt(definition.count) : undefined;
    return {original, paid, current: totalKnown ? current : undefined, pending: totalKnown ? current - paid : undefined};
  }

  type SeriesHistoryEvent = {operation: SeriesOperation; previous?: Operation<'entry'>;
    current?: Operation<'entry'>; impact?: ReturnType<typeof seriesImpact>};
  const seriesEvents = new Map<string, SeriesHistoryEvent[]>();
  function recordSeriesEvent(event: SeriesHistoryEvent) {
    const events = seriesEvents.get(event.operation.seriesId) ?? [];
    events.push(event);
    seriesEvents.set(event.operation.seriesId, events);
  }

  function applySeries(operation: SeriesOperation) {
    if (operation.kind === 'series-create') {
      const prefix = occurrencePrefix(operation.seriesId);
      if ([...ids].some(id => id.startsWith(prefix))) invalid('Identificador em conflito com as ocorrências da série.');
      useId(operation.seriesId);
      series.set(operation.seriesId, createSeries(operation));
      recordSeriesEvent({operation});
      return;
    }
    const definition = series.get(operation.seriesId);
    if (!definition || operation.ordinal > definition.count) return invalid('Ocorrência da série inexistente.');
    if ('reviewedOn' in operation) {
      const impact = seriesImpact(operation);
      if (!impact.count) invalid('Nenhuma ocorrência futura elegível nesse intervalo.');
      recordSeriesEvent({operation, impact: {...impact, exceptions: impact.exceptions.map(entry => ({...entry}))}});
      if (operation.kind === 'series-end') {
        if (definition.definition.mode === 'installments') invalid('Encerre somente uma recorrência.');
        const expected = endExceptions(operation.seriesId, operation.ordinal, operation.reviewedOn);
        if (expected.join(',') !== operation.exceptions.join(',')) invalid('Revise as exceções futuras antes de encerrar.');
        for (const ordinal of expected) {
          const entry = entries.get(occurrenceId(operation.seriesId, ordinal))!;
          entry.cancelled = true;
        }
      }
      definition.ranges.push(operation);
      return;
    }
    const entry = occurrence(definition, operation.ordinal);
    if (!editable(entry)) return invalid('A ocorrência está cancelada ou possui histórico de baixa.');
    const previous = entry.operation;
    if (operation.kind === 'series-cancel') entry.cancelled = true;
    else {
      const {description, amount, dueDate} = operation;
      entry.operation = {...entry.operation, description, amount, dueDate};
    }
    entries.set(entry.operation.id, entry);
    recordSeriesEvent({operation, previous, current: entry.cancelled ? undefined : entry.operation});
  }
  const inPeriod = (date: string) => !opening || date >= opening.referenceDate;
  function settle(operation: Operation<'settle'>, entry: WalletEntry, goalId?: string) {
    const settlement = {operation, reversed: cents(0), undone: false, goalId};
    const effect = cents(isIncome(entry.operation.category) ? entry.operation.amount : -entry.operation.amount);
    const movement = {operation, entry: entry.operation, effect, undone: false, goalId};
    entry.settlement = settlement;
    if (entry.series) {
      entry.hasSettlement = true;
      entries.set(entry.operation.id, entry);
    }
    settlements.set(operation.id, {entry, settlement, movement});
    movements.push(movement);
    if (inPeriod(operation.effectiveDate)) running += effect;
  }

  for (const operation of history) {
    useId(operation.id);
    if (isSeriesOperation(operation)) {
      applySeries(operation);
      if (series.get(operation.seriesId)?.definition.mode === 'installments') seriesTotals(operation.seriesId);
      continue;
    }
    if (isReserveOperation(operation) && 'effectiveDate' in operation && !inPeriod(operation.effectiveDate)) {
      invalid('A movimentação da reserva não pode anteceder o saldo inicial.');
    }
    switch (operation.kind) {
      case 'opening':
        if (opening && !operation.confirmed) invalid('Confirme a alteração do saldo inicial.');
        if (reserve.events.some(event => event.operation.effectiveDate < operation.referenceDate) ||
            movements.some(m => m.goalId && m.operation.effectiveDate < operation.referenceDate)) {
          invalid('A referência sobrepõe movimentações de reserva existentes.');
        }
        opening = operation;
        running = movements.reduce((sum, move) => !move.undone && inPeriod(move.operation.effectiveDate)
          ? sum + move.effect : sum, operation.amount);
        break;
      case 'entry':
        entries.set(operation.id, {operation, cancelled: false});
        break;
      case 'cancel':
      case 'settle': {
        const entry = findEntry(operation.entryId);
        if (!entry || entry.cancelled || entry.settlement) invalid('A operação exige um lançamento pendente.');
        if (operation.kind === 'cancel') {
          if (entry.series) invalid('Cancele no fluxo da série financeira.');
          entry.cancelled = true;
        }
        else settle(operation, entry);
        break;
      }
      case 'goal-pay': {
        const entryId = 'entry' in operation ? operation.entry.id : operation.entryId;
        if ('entry' in operation) {
          useId(entryId);
          entries.set(entryId, {operation: operation.entry, cancelled: false});
        }
        const entry = findEntry(entryId);
        if (!entry || entry.cancelled || entry.settlement || isIncome(entry.operation.category) ||
            entry.operation.amount !== operation.amount) invalid('A meta só pode quitar integralmente uma despesa pendente.');
        reserve.spend(operation.goalId, operation.amount);
        settle({id: operation.id, kind: 'settle', entryId, effectiveDate: operation.effectiveDate}, entry, operation.goalId);
        break;
      }
      case 'undo':
      case 'reverse': {
        const original = settlements.get(operation.settlementId);
        if (!original || original.settlement.undone) invalid('A operação exige uma baixa ativa.');
        const {entry, settlement, movement} = original;
        if (operation.kind === 'undo') {
          if (settlement.goalId) invalid('Use a reversão vinculada para uma baixa paga por meta.');
          if (settlement.reversed !== 0) invalid('A baixa já possui reversões vinculadas.');
          settlement.undone = true;
          movement.undone = true;
          entry.settlement = undefined;
          if (inPeriod(movement.operation.effectiveDate)) running -= movement.effect;
          break;
        }
        if (operation.effectiveDate < settlement.operation.effectiveDate) invalid('A reversão não pode anteceder a baixa.');
        if (operation.amount > subtractCents(entry.operation.amount, settlement.reversed)) invalid('O valor excede o disponível para reversão.');
        if (settlement.goalId && operation.goalDestination) {
          reserve.refund(settlement.goalId, operation.goalDestination, operation.amount);
        } else if (settlement.goalId || operation.goalDestination) {
          invalid('Confira o destino da reversão e o vínculo com a meta original.');
        }
        settlement.reversed = addCents(settlement.reversed, operation.amount);
        const effect = cents(isIncome(entry.operation.category) ? -operation.amount : operation.amount);
        movements.push({operation, entry: entry.operation, effect, undone: false, goalId: settlement.goalId});
        if (inPeriod(operation.effectiveDate)) running += effect;
        break;
      }
      default:
        if (operation.kind === 'goal-create') useId(operation.goalId);
        reserve.apply(operation, running);
    }
  }

  let balance = cents(opening?.amount ?? 0);
  let income = cents(0);
  let expenses = cents(0);
  let adjustments = cents(0);
  for (const m of movements) {
    if (m.undone || (opening && m.operation.effectiveDate < opening.referenceDate)) continue;
    balance = addCents(balance, m.effect);
    if (m.operation.kind === 'reverse') adjustments = addCents(adjustments, m.effect);
    else if (isIncome(m.entry.category)) income = addCents(income, m.effect);
    else expenses = subtractCents(expenses, m.effect);
  }
  function seriesPage(id: string, start = 1, limit = 24) {
    const definition = series.get(id);
    const rows: WalletEntry[] = [];
    if (!definition) return rows;
    for (let ordinal = Math.max(1, start); ordinal <= definition.count && rows.length < limit; ordinal++) {
      const entry = occurrence(definition, ordinal);
      if (entry) rows.push(entry);
      else if (definition.ranges.some(r => r.kind === 'series-end' && ordinal >= r.ordinal &&
          definition.nominalDate(ordinal) > r.reviewedOn)) {
        // Only conserved materialized exceptions can remain after a closing cut.
        for (const saved of [...entries.values()].filter(e => e.series?.id === id && e.series.ordinal >= ordinal)
          .sort((a,b) => a.series!.ordinal - b.series!.ordinal).slice(0, limit - rows.length)) rows.push(saved);
        break;
      }
    }
    return rows;
  }

  function seriesTotals(id: string) {
    const definition = series.get(id)?.definition;
    if (!definition || definition.mode !== 'installments') return undefined;
    let current = cents(0), paid = cents(0), pending = cents(0);
    for (const entry of seriesPage(id, 1, definition.count)) {
      if (entry.cancelled) continue;
      current = addCents(current, entry.operation.amount);
      if (entry.settlement) paid = addCents(paid, entry.operation.amount);
      else pending = addCents(pending, entry.operation.amount);
    }
    return {original: definition.amount, current, paid, pending};
  }

  function seriesReview(change: SeriesRange, today: string) {
    if (today !== change.reviewedOn && JSON.stringify(seriesImpact(change)) !==
        JSON.stringify(seriesImpact({...change, reviewedOn: today}))) {
      invalid('A data mudou e os alvos são diferentes. Descarte a tentativa e faça nova revisão.');
    }
  }

  function commitments(from: string, through: string, options?: {limit: number; after?: {date: string; id: string}}) {
    const before = options?.after;
    const date = before && before.date > from ? before.date : from;
    const eligible = (e: WalletEntry) => {
      const {dueDate, id, category} = e.operation;
      return !e.cancelled && !e.settlement && !isIncome(category) && dueDate >= from && dueDate <= through &&
        (!before || dueDate > before.date || (dueDate === before.date && id > before.id));
    };
    const result = [...entries.values()].filter(eligible);
    for (const definition of series.values()) {
      const id = definition.definition.seriesId;
      const last = definition.firstAfter(through);
      let found = 0;
      for (let ordinal = definition.firstAtOrAfter(date); ordinal < last && found < (options?.limit ?? Infinity); ordinal++) {
        const key = occurrenceId(id, ordinal);
        if (entries.has(key)) continue;
        const entry = occurrence(definition, ordinal);
        // A cancelled nominal suffix has no eligible virtual occurrences after this point.
        if (!entry || entry.cancelled) break;
        if (eligible(entry)) { result.push(entry); found++; }
      }
    }
    result.sort((a,b) => a.operation.dueDate.localeCompare(b.operation.dueDate) ||
      (a.operation.id < b.operation.id ? -1 : a.operation.id === b.operation.id ? 0 : 1));
    return options ? result.slice(0, options.limit) : result;
  }

  return {opening, entries: [...entries.values()], movements, findEntry, commitments, seriesPage, seriesTotals,
    seriesSummary, seriesPreserved, seriesHistory: (id: string) => seriesEvents.get(id) ?? [],
    series: [...series.values()].map(s => s.definition), endExceptions, seriesReview, seriesImpact, balance: reserve.free(balance), patrimony: balance,
    ...reserve.figures(), reserveEvents: reserve.events, income, expenses, adjustments};
}
