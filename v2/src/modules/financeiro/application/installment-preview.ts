import {civilDate, monthlyDueDate, type CivilDate} from '../../../shared/dates/civil-date.ts';
import {positiveCents, splitInstallments, validateInstallmentCount, type PositiveCents} from '../../../shared/money/money.ts';
import type {UserContext} from './read-sample.ts';

export interface InstallmentPreviewInput {
  readonly totalCents: number;
  readonly count: number;
  readonly firstDueDate: string;
}

export interface StoredInstallmentPreview {
  readonly ownerId: string;
  readonly input: InstallmentPreviewInput;
}

export interface InstallmentPreviewStore {
  save(context: UserContext, input: InstallmentPreviewInput): void;
  find(context: UserContext): StoredInstallmentPreview | undefined;
}

export interface PreviewInstallment {
  readonly amountCents: PositiveCents;
  readonly dueDate: CivilDate;
}

export function previewUserId(context: UserContext): string {
  const id = context?.userId;
  if (typeof id !== 'string' || id.trim() === '') {
    throw new TypeError('Informe um contexto fictício de usuário com identificador não vazio.');
  }
  return id;
}

export function validatePreviewInput(input: InstallmentPreviewInput): InstallmentPreviewInput {
  const totalCents = positiveCents(input.totalCents);
  const {count} = input;
  validateInstallmentCount(totalCents, count);
  const firstDueDate = civilDate(input.firstDueDate);
  monthlyDueDate(firstDueDate, count - 1);
  return {totalCents, count, firstDueDate};
}

export function calculatePreview(input: InstallmentPreviewInput): PreviewInstallment[] {
  return splitInstallments(input.totalCents, input.count).map((amountCents, index) => ({
    amountCents,
    dueDate: monthlyDueDate(input.firstDueDate, index),
  }));
}

export function saveInstallmentPreview(
  context: UserContext, input: InstallmentPreviewInput, store: InstallmentPreviewStore,
): PreviewInstallment[] {
  const scope = {userId: previewUserId(context)};
  const validated = validatePreviewInput(input);
  const preview = calculatePreview(validated);
  store.save(scope, validated);
  return preview;
}

export function readInstallmentPreview(
  context: UserContext, store: InstallmentPreviewStore,
): PreviewInstallment[] | undefined {
  const userId = previewUserId(context);
  const stored = store.find({userId});
  if (stored === undefined) return undefined;
  const ownerId = stored?.ownerId;
  if (typeof ownerId !== 'string' || ownerId.trim() === '') {
    throw new TypeError('A resposta do adaptador não identifica um proprietário válido.');
  }
  if (ownerId !== userId) {
    throw new Error('A prévia retornada não pertence ao contexto solicitado.');
  }
  return calculatePreview(validatePreviewInput(stored.input));
}
