import {civilDate} from '../../../shared/dates/civil-date.ts';
import {budgetMonth, pillars, validateBudgetPlan, type BudgetChange} from '../domain/budget.ts';
import {walletObject} from '../domain/wallet.ts';
import {previewUserId} from './installment-preview.ts';
import {validateWalletRecord, type WalletStore} from './wallet-store.ts';
import type {UserContext} from './read-sample.ts';

export type BudgetOperation = BudgetChange & {
  readonly id: string;
  readonly expectedRevision: number;
  readonly submittedOn: string;
  readonly correction?: string;
};

export interface BudgetRecord {
  readonly ownerId: string;
  readonly schemaVersion: 1;
  readonly revision: number;
  readonly changes: readonly BudgetOperation[];
  readonly pending?: BudgetOperation;
}

export class BudgetStoreError extends Error {
  readonly code: 'invalid-data' | 'incompatible-version' | 'conflict' | 'historical-confirmation';

  constructor(code: BudgetStoreError['code'], message: string) {
    super(message);
    this.code = code;
  }
}

function invalid(message: string): never { throw new BudgetStoreError('invalid-data', message); }
function conflict(message: string): never { throw new BudgetStoreError('conflict', message); }

export function validateBudgetOperation(value: unknown): BudgetOperation {
  const {id, expectedRevision, submittedOn, month, scope, correction, plan} = walletObject(value);
  if (typeof id !== 'string' || !id.trim()) invalid('Identificador de orçamento inválido.');
  if (typeof expectedRevision !== 'number' || !Number.isSafeInteger(expectedRevision) ||
      expectedRevision < 0 || expectedRevision === Number.MAX_SAFE_INTEGER) invalid('Revisão de orçamento inválida.');
  if (scope !== 'month' && scope !== 'following') invalid('Selecione o alcance do orçamento.');
  const date = civilDate(submittedOn as string);
  const period = budgetMonth(month);
  if (correction !== undefined && (typeof correction !== 'string' || !correction.trim())) invalid('Informe uma justificativa.');
  if (period < date.slice(0, 7) && correction === undefined) invalid('Confirme a correção histórica e informe a justificativa.');
  return {id, expectedRevision, submittedOn: date, month: period, scope, plan: validateBudgetPlan(plan),
    ...(typeof correction === 'string' ? {correction: correction.trim()} : {})};
}

function same(left: BudgetOperation, right: BudgetOperation) {
  return left.id === right.id && left.expectedRevision === right.expectedRevision &&
    left.submittedOn === right.submittedOn && left.month === right.month && left.scope === right.scope &&
    left.correction === right.correction && left.plan.mode === right.plan.mode &&
    pillars.every(pillar => left.plan.values[pillar] === right.plan.values[pillar]);
}

export function readBudgetRecord(context: UserContext, value: unknown): BudgetRecord {
  const ownerId = previewUserId(context);
  if (value === undefined) return {ownerId, schemaVersion: 1, revision: 0, changes: []};
  const r = walletObject(value);
  if (r.ownerId !== ownerId) invalid('Titularidade do orçamento incompatível.');
  if (r.schemaVersion !== 1) throw new BudgetStoreError('incompatible-version', 'Versão do orçamento incompatível.');
  if (typeof r.revision !== 'number' || !Number.isSafeInteger(r.revision) || !Array.isArray(r.changes) ||
      r.changes.length !== r.revision) invalid('Revisão e histórico de orçamento incompatíveis.');
  const ids = new Set<string>();
  const changes = Array.from(r.changes, (item, index) => {
    const op = validateBudgetOperation(item);
    if (op.expectedRevision !== index || ids.has(op.id)) invalid('Histórico de orçamento incompatível.');
    ids.add(op.id);
    return op;
  });
  const pending = r.pending === undefined ? undefined : validateBudgetOperation(r.pending);
  if (pending && (ids.has(pending.id) || pending.expectedRevision !== r.revision)) invalid('Tentativa de orçamento incompatível.');
  return {ownerId, schemaVersion: 1, revision: r.revision, changes, pending};
}

export function budgetOperationState(record: BudgetRecord, operation: BudgetOperation): 'confirmed' | 'pending' | 'missing' {
  const confirmed = record.changes.find(item => item.id === operation.id);
  const existing = confirmed ?? (record.pending?.id === operation.id ? record.pending : undefined);
  if (!existing) return 'missing';
  if (!same(existing, operation)) conflict('Conflito: este identificador já foi usado com dados diferentes.');
  return confirmed ? 'confirmed' : 'pending';
}

export function budgetNeedsHistoricalCorrection(operation: BudgetOperation, now: string) {
  return operation.month < civilDate(now).slice(0, 7) &&
    !(operation.correction && operation.month < operation.submittedOn.slice(0, 7));
}

export function prepareBudget(record: BudgetRecord, operation: BudgetOperation): BudgetRecord {
  const state = budgetOperationState(record, operation);
  if (state !== 'missing') return record;
  if (record.pending) conflict('Já existe uma tentativa. Revise-a antes de configurar novamente.');
  if (record.revision !== operation.expectedRevision) conflict('O orçamento mudou em outra aba. Revise os valores.');
  return {...record, pending: operation};
}

export function confirmBudget(record: BudgetRecord, operation: BudgetOperation, now: string): BudgetRecord {
  const state = budgetOperationState(record, operation);
  if (state === 'confirmed') return record;
  if (state !== 'pending') conflict('A tentativa mudou, já foi descartada ou ainda não foi registrada.');
  if (budgetNeedsHistoricalCorrection(operation, now)) {
    throw new BudgetStoreError('historical-confirmation',
      'O mês tornou-se histórico. Descarte esta tentativa e revise uma nova correção com justificativa.');
  }
  return {...record, revision: record.revision + 1, changes: [...record.changes, operation], pending: undefined};
}

export function discardBudget(record: BudgetRecord, operation: BudgetOperation): BudgetRecord {
  const state = budgetOperationState(record, operation);
  if (state === 'confirmed') return record;
  if (record.pending && state !== 'pending') conflict('A tentativa em outra aba é diferente.');
  return state === 'pending' ? {...record, pending: undefined} : record;
}

export function verifyBudgetHistory(record: BudgetRecord, previous: BudgetRecord) {
  if (record.revision < previous.revision || !previous.changes.every((item, i) => same(item, record.changes[i]))) {
    invalid('A resposta não preserva o histórico de orçamento já conferido.');
  }
}

export async function readBudgetView(context: UserContext, budget: Pick<BudgetStore, 'find'>, wallet: Pick<WalletStore, 'find'>) {
  const [saved, ledger] = await Promise.all([budget.find(context), wallet.find(context)]);
  const record = readBudgetRecord(context, saved);
  const history = ledger === undefined ? [] : validateWalletRecord(ledger, context.userId).operations;
  return {record, history};
}

export function verifyBudgetResponse(context: UserContext, data: unknown, previous: BudgetRecord, expected: BudgetRecord) {
  const record = readBudgetRecord(context, data);
  verifyBudgetHistory(record, previous);
  if (record.revision !== expected.revision || !expected.changes.every((item, i) => same(item, record.changes[i])) ||
      (expected.pending ? !record.pending || !same(expected.pending, record.pending) : record.pending !== undefined)) invalid('A resposta não corresponde à operação ou ao histórico de orçamento.');
  return record;
}

export interface BudgetStore {
  find(context: UserContext): Promise<BudgetRecord>;
  prepare(context: UserContext, operation: BudgetOperation): Promise<BudgetRecord>;
  confirm(context: UserContext, operation: BudgetOperation, getToday: () => string): Promise<BudgetRecord>;
  discard(context: UserContext, operation: BudgetOperation): Promise<BudgetRecord>;
  close(): void;
}
