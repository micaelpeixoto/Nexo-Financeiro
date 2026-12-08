import {civilDate, daysInMonth, monthlyDueDate} from '../../../shared/dates/civil-date.ts';
import {addCents, cents, parseBRLCents, subtractCents} from '../../../shared/money/money.ts';
import {expenseCategories, isIncome, projectWallet, walletObject, type WalletOperation} from './wallet.ts';

export const pillars = expenseCategories;
export type Pillar = typeof pillars[number];
export type PillarValues = Readonly<Record<Pillar, number>>;
export type BudgetPlan = {readonly mode: 'fixed' | 'percent'; readonly values: PillarValues};
export type BudgetChange = {
  readonly month: string;
  readonly scope: 'month' | 'following';
  readonly plan: BudgetPlan;
};

const PERCENT_SCALE = 10_000;
const byPillar = <T>(value: (pillar: Pillar) => T): Record<Pillar, T> => ({
  Despesas: value('Despesas'), Lazer: value('Lazer'), 'Reserva e Metas': value('Reserva e Metas'),
});

export function budgetMonth(value: unknown): string {
  if (typeof value !== 'string' || value.length !== 7) throw new TypeError('Informe um mês válido.');
  return civilDate(value + '-01').slice(0, 7);
}

export function validateBudgetPlan(input: unknown): BudgetPlan {
  const {mode, values} = walletObject(input);
  if (mode !== 'fixed' && mode !== 'percent') throw new TypeError('Escolha um modo de orçamento.');
  const fields = walletObject(values);
  if (Object.keys(fields).length !== pillars.length) throw new TypeError('Informe os três pilares.');
  const normalized = byPillar(pillar => {
    const value = cents(fields[pillar] as number);
    if (value < 0) throw new RangeError('Os valores dos pilares devem ser não negativos.');
    if (mode === 'percent' && value > PERCENT_SCALE) throw new RangeError('Cada percentual deve estar entre 0% e 100%.');
    return value;
  });
  if (mode === 'percent' && sum(normalized) !== PERCENT_SCALE) throw new RangeError('Os percentuais devem somar exatamente 100%.');
  if (mode === 'fixed') sum(normalized);
  return {mode, values: normalized};
}

export function parseBudgetValue(value: string, mode: BudgetPlan['mode']) {
  // The decimal parts have the same two-digit precision. Here 1,00% is 100 hundredths of a percent.
  const parsed = parseBRLCents(value);
  if (mode === 'percent' && (parsed < 0 || parsed > PERCENT_SCALE)) {
    throw new RangeError('Cada percentual deve estar entre 0% e 100%.');
  }
  return parsed;
}

function sum(values: PillarValues) {
  return pillars.reduce((total, pillar) => addCents(total, values[pillar]), cents(0));
}

export function distributeBudget(input: BudgetPlan, revenue: number): PillarValues {
  const plan = validateBudgetPlan(input);
  if (plan.mode === 'fixed') return plan.values;
  const base = Math.max(0, cents(revenue));
  const products = byPillar(pillar => base * plan.values[pillar]);
  // MAX_CENTS * 10_000 fits in a safe integer. Compare integer remainders, never floating percentages.
  const allocated = byPillar(pillar => Math.floor(products[pillar] / PERCENT_SCALE));
  const rest = base - sum(allocated);
  const order = [...pillars].sort((left, right) =>
    products[right] % PERCENT_SCALE - products[left] % PERCENT_SCALE || pillars.indexOf(left) - pillars.indexOf(right));
  for (const pillar of order.slice(0, rest)) allocated[pillar]++;
  return allocated;
}

export function resolveBudget<T extends BudgetChange>(changes: readonly T[], month: string): T | undefined {
  let selected: T | undefined;
  for (const change of changes) {
    if (change.month === month || (change.scope === 'following' && change.month < month)) {
      if (!selected || change.month >= selected.month) selected = change;
    }
  }
  return selected;
}

export function budgetScope(changes: readonly BudgetChange[], month: string, scope: BudgetChange['scope']) {
  if (scope === 'month') return {next: undefined, exceptions: [] as string[]};
  const next = changes.filter(change => change.scope === 'following' && change.month > month)
    .map(change => change.month).sort()[0];
  const exceptions = [...new Set(changes.filter(change =>
    change.scope === 'month' && change.month > month && (!next || change.month < next))
    .map(change => change.month))].sort();
  return {next, exceptions};
}

export function remainingDays(selected: string, now: string) {
  const month = budgetMonth(selected);
  const today = civilDate(now);
  if (month < today.slice(0, 7)) return {calendar: 0, business: 0};
  const [year, number] = month.split('-').map(Number);
  const first = month === today.slice(0, 7) ? Number(today.slice(8)) : 1;
  const last = daysInMonth(year, number);
  const date = new Date(0);
  let business = 0;
  for (let day = first; day <= last; day++) {
    date.setUTCFullYear(year, number - 1, day);
    if (date.getUTCDay() >= 1 && date.getUTCDay() <= 5) business++;
  }
  return {calendar: last - first + 1, business};
}

export function projectBudget(history: readonly WalletOperation[], selected: string, now: string, plan?: BudgetPlan,
  overdueAfter?: {date: string; id: string}) {
  const month = budgetMonth(selected);
  const today = civilDate(now);
  const wallet = projectWallet(history);
  const realized = byPillar(() => cents(0));
  const committed = byPillar(() => cents(0));
  let netRevenue = cents(0);

  for (const move of wallet.movements) {
    const date = move.operation.effectiveDate;
    if (move.undone || date.slice(0, 7) !== month || (wallet.opening && date < wallet.opening.referenceDate)) continue;
    const category = move.entry.category;
    if (isIncome(category)) netRevenue = addCents(netRevenue, move.effect);
    else {
      const pillar = category as Pillar;
      realized[pillar] = subtractCents(realized[pillar], move.effect);
    }
  }

  const lateInMonth = [];
  const [year, monthNumber] = month.split('-').map(Number);
  for (const {operation: entry} of wallet.commitments(month + '-01', month + '-' + daysInMonth(year, monthNumber))) {
    const pillar = entry.category as Pillar;
    committed[pillar] = addCents(committed[pillar], entry.amount);
    if (entry.dueDate < today) lateInMonth.push(entry);
  }
  const before = today < month + '-01' ? today : month + '-01';
  const previous = Number(before.slice(-2)) > 1
    ? before.slice(0,8) + String(Number(before.slice(-2)) - 1).padStart(2,'0')
    : before === '0001-01-01' ? undefined : monthlyDueDate(before, -1).slice(0,7);
  const cutoff = previous?.length === 7
    ? previous + '-' + daysInMonth(Number(previous.slice(0,4)), Number(previous.slice(5,7)))
    : previous;
  const overduePage = cutoff ? wallet.commitments('0001-01-01', cutoff, {limit: 25, after: overdueAfter}) : [];
  const overdue = overduePage.slice(0,24).map(e => e.operation);
  const lastOverdue = overdue.at(-1);
  const nextOverdue = overduePage.length > 24 && lastOverdue ? {date: lastOverdue.dueDate, id: lastOverdue.id} : undefined;
  const revenue = cents(Math.max(0, netRevenue));
  const planned = plan && distributeBudget(plan, revenue);
  const days = remainingDays(month, today);
  const row = (plannedAmount: number | undefined, actual: number, pending: number) => {
    const remaining = plannedAmount === undefined ? undefined : cents(plannedAmount - actual - pending);
    const limit = (count: number) => remaining === undefined || count === 0 ? undefined : Math.floor(Math.max(0, remaining) / count);
    return {planned: plannedAmount, realized: actual, committed: pending, remaining,
      businessLimit: limit(days.business), calendarLimit: limit(days.calendar)};
  };
  const total = row(planned && sum(planned), sum(realized), sum(committed));
  return {revenue, days, overdue, nextOverdue, lateInMonth, total, pillars: byPillar(pillar => row(planned?.[pillar], realized[pillar], committed[pillar])),
    exceedsRevenue: plan?.mode === 'fixed' && total.planned !== undefined && total.planned > revenue};
}
