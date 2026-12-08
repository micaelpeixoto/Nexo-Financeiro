import {civilDate, monthlyDueDate} from '../../../shared/dates/civil-date.ts';
import {positiveCents, splitInstallments} from '../../../shared/money/money.ts';
import {invalid, requiredText} from './reserve.ts';
import type {ExpenseCategory} from './wallet.ts';

type Terms = {description: string; amount: number};
type Target = {id: string; seriesId: string; ordinal: number};
export type SeriesCreate = {id: string; kind: 'series-create'; seriesId: string; ruleVersion: 1;
  category: ExpenseCategory; description: string; amount: number; firstDueDate: string}
  & ({mode: 'installments'; count: number} | {mode: 'monthly' | 'yearly'; endDate?: string});
export type SeriesOperation =
  | SeriesCreate
  | (Target & {kind: 'series-edit'; description: string; amount: number; dueDate: string})
  | (Target & {kind: 'series-cancel'})
  | (Target & {kind: 'series-edit-future'; reviewedOn: string; changes: Partial<Terms>})
  | (Target & {kind: 'series-cancel-future'; reviewedOn: string})
  | (Target & {kind: 'series-end'; reviewedOn: string; exceptions: number[]});
export type SeriesRange = Extract<SeriesOperation, {reviewedOn: string}>;

export function isSeriesOperation<T extends {kind: string}>(operation: T): operation is T & SeriesOperation {
  return operation.kind === 'series-create' || operation.kind === 'series-edit' || operation.kind === 'series-cancel' ||
    operation.kind === 'series-edit-future' || operation.kind === 'series-cancel-future' || operation.kind === 'series-end';
}

function ordinal(value: unknown): number {
  if (typeof value !== 'number' || !Number.isSafeInteger(value) || value < 1 || value > 119_988) {
    invalid('Selecione uma ocorrência válida.');
  }
  return value;
}

export const occurrencePrefix = (seriesId: string) => `series/${encodeURIComponent(seriesId)}/`;
export const occurrenceId = (seriesId: string, index: number) => occurrencePrefix(seriesId) + index;

export function validateSeriesOperation(o: Record<string, unknown>, id: string,
  categories: readonly ExpenseCategory[]): SeriesOperation {
  const seriesId = requiredText(o.seriesId);
  if (o.kind === 'series-create') {
    const {mode} = o;
    if (o.ruleVersion !== 1 || !categories.includes(o.category as ExpenseCategory)) invalid('Regra ou pilar da série inválido.');
    const firstDueDate = civilDate(o.firstDueDate as string);
    const amount = positiveCents(o.amount as number);
    const common = {kind: 'series-create' as const, id, seriesId, ruleVersion: 1 as const,
      category: o.category as ExpenseCategory, description: requiredText(o.description).trim(), amount, firstDueDate};
    if (mode === 'installments') {
      const count = o.count as number;
      splitInstallments(amount, count);
      monthlyDueDate(firstDueDate, count - 1);
      return {...common, mode, count};
    }
    if (mode !== 'monthly' && mode !== 'yearly') invalid('Escolha recorrência mensal ou anual.');
    const endDate = o.endDate === undefined ? undefined : civilDate(o.endDate as string);
    if (endDate && endDate < firstDueDate) invalid('O término deve ser igual ou posterior ao primeiro vencimento.');
    return {...common, mode, endDate};
  }

  const target = {id, seriesId, ordinal: ordinal(o.ordinal)};
  if (o.kind === 'series-cancel') return {...target, kind: o.kind};
  if (o.kind === 'series-edit') return {...target, kind: o.kind, description: requiredText(o.description).trim(),
    amount: positiveCents(o.amount as number), dueDate: civilDate(o.dueDate as string)};

  const reviewedOn = civilDate(o.reviewedOn as string);
  if (o.kind === 'series-end') {
    if (!Array.isArray(o.exceptions)) invalid('Identifique as exceções do encerramento.');
    const exceptions = Array.from(o.exceptions, ordinal).sort((a,b) => a - b);
    if (new Set(exceptions).size !== exceptions.length) invalid('Exceções repetidas no encerramento.');
    return {...target, kind: o.kind, reviewedOn, exceptions};
  }
  if (o.kind === 'series-cancel-future') return {...target, kind: o.kind, reviewedOn};
  if (o.kind !== 'series-edit-future' || !o.changes || typeof o.changes !== 'object' ||
    Array.isArray(o.changes)) return invalid('Alteração da série inválida.');
  const raw = o.changes as Record<string, unknown>;
  const changes: Partial<Terms> = {};
  if (raw.description !== undefined) changes.description = requiredText(raw.description).trim();
  if (raw.amount !== undefined) changes.amount = positiveCents(raw.amount as number);
  if (!Object.keys(changes).length) invalid('Informe o novo valor ou descrição.');
  return {...target, kind: o.kind, reviewedOn, changes};
}

export function createSeries(operation: SeriesCreate) {
  const step = operation.mode === 'yearly' ? 12 : 1;
  const initialAmounts = operation.mode === 'installments' ? splitInstallments(operation.amount, operation.count) : undefined;
  const nominalDate = (index: number) => monthlyDueDate(operation.firstDueDate, (index - 1) * step);
  const lastDate = operation.mode === 'installments' ? nominalDate(operation.count) : operation.endDate ?? '9999-12-31';
  const monthIndex = (date: string) => Number(date.slice(0,4)) * 12 + Number(date.slice(5,7));
  const nearest = (date: string) => Math.floor((monthIndex(date) - monthIndex(operation.firstDueDate)) / step) + 1;
  const candidate = nearest(lastDate);
  const count = candidate - Number(nominalDate(candidate) > lastDate);
  function firstAtOrAfter(date: string) {
    const index = Math.min(count + 1, Math.max(1, nearest(date)));
    return index + Number(index <= count && nominalDate(index) < date);
  }
  function firstAfter(date: string) {
    const index = firstAtOrAfter(date);
    return index + Number(index <= count && nominalDate(index) === date);
  }
  const ranges: SeriesRange[] = [];
  function terms(index: number) {
    if (index < 1 || index > count) return undefined;
    const dueDate = nominalDate(index);
    let description = operation.description;
    let amount = initialAmounts?.[index - 1] ?? operation.amount;
    let cancelled = false;
    let suppressed = false;
    for (const change of ranges) {
      if (index < change.ordinal || dueDate <= change.reviewedOn || cancelled) continue;
      if (change.kind === 'series-edit-future') {
        description = change.changes.description ?? description;
        amount = change.changes.amount ?? amount;
      } else {
        cancelled = true;
        suppressed = change.kind === 'series-end';
      }
    }
    return {operation: {kind: 'entry' as const, id: occurrenceId(operation.seriesId, index),
      category: operation.category, amount, description, dueDate}, cancelled, suppressed};
  }
  return {definition: operation, count, nominalDate, firstAtOrAfter, firstAfter, terms, ranges};
}
