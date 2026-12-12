import {civilDate} from '../../../shared/dates/civil-date.ts';
import {pillars, type projectBudget} from '../domain/budget.ts';
import type {WalletProjection} from './reports.ts';

type Insight = {
  kind: 'overdue' | 'forecast' | 'budget' | 'soon' | 'goal';
  destination: 'extrato' | 'orcamento' | 'metas';
  amount: bigint; date?: string; count?: number; subject?: string;
  realized?: bigint; committed?: bigint; forecast?: bigint;
};
const sum = (entries: ReturnType<WalletProjection['commitments']>) =>
  entries.reduce((total, entry) => total + BigInt(entry.operation.amount), 0n);

export function momentInsights(wallet: WalletProjection, date: string,
  budget?: ReturnType<typeof projectBudget>, forecast?: {free: bigint; hasPayable: boolean}): Insight[] {
  const today = civilDate(date);
  const limit = new Date(today + 'T00:00:00Z');
  limit.setUTCDate(limit.getUTCDate() + 3);
  const through = limit.getUTCFullYear() > 9999 ? '9999-12-31' : limit.toISOString().slice(0, 10);

  // The opening reference limits realized effects. Debts can legitimately predate it.
  const pending = wallet.commitments('0001-01-01', through);
  const overdue = pending.filter(({operation}) => operation.dueDate < today);
  const soon = pending.filter(({operation}) => operation.dueDate >= today);
  const insights: Insight[] = [];
  const deficit = forecast?.hasPayable && forecast.free < 0n ? forecast.free : undefined;
  if (overdue.length) insights.push({kind: 'overdue', destination: 'extrato', count: overdue.length, amount: sum(overdue),
    date: overdue[0].operation.dueDate, forecast: deficit});
  else if (deficit !== undefined) insights.push({kind: 'forecast', destination: 'extrato', amount: deficit});

  const exceeded = budget && [...pillars]
    .filter(pillar => (budget.pillars[pillar].remaining ?? 0) < 0)
    .sort((a, b) => budget.pillars[a].remaining! - budget.pillars[b].remaining!)[0];
  if (exceeded && budget) {
    const row = budget.pillars[exceeded];
    insights.push({kind: 'budget', destination: 'orcamento', subject: exceeded, amount: BigInt(-row.remaining!),
      realized: BigInt(row.realized), committed: BigInt(row.committed)});
  }
  if (soon.length && !overdue.length) insights.push({kind: 'soon', destination: 'extrato', count: soon.length, amount: sum(soon),
    date: soon[0].operation.dueDate});
  const goal = [...wallet.goals].filter(goal => goal.status === 'active' && goal.target > 0 && goal.balance >= goal.target)
    .sort((a, b) => a.id < b.id ? -1 : a.id > b.id ? 1 : 0)[0];
  if (goal) insights.push({kind: 'goal', destination: 'metas', subject: goal.name, amount: BigInt(goal.balance)});

  return insights.slice(0, 3);
}
