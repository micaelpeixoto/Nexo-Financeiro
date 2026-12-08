import {previewUserId} from './installment-preview.ts';
import type {UserContext} from './read-sample.ts';
import {civilDate} from '../../../shared/dates/civil-date.ts';
import {isReserveOperation, isSeriesOperation, projectWallet, validateWalletOperation, validateWalletOperationDate, validateWalletPeriod, walletObject, type WalletOperation} from '../domain/wallet.ts';

export interface WalletRecord {
  readonly ownerId: string;
  readonly schemaVersion: 1 | 2 | 3;
  readonly revision: number;
  readonly operations: readonly WalletOperation[];
}

export function walletOperationVersion(operation: WalletOperation): WalletRecord['schemaVersion'] {
  return isSeriesOperation(operation) ? 3 : isReserveOperation(operation) ? 2 : 1;
}

function historyVersion(history: readonly WalletOperation[]): WalletRecord['schemaVersion'] {
  return history.some(isSeriesOperation) ? 3 : history.some(isReserveOperation) ? 2 : 1;
}

export interface WalletStore {
  find(context: UserContext): Promise<WalletRecord | undefined>;
  dispatch(context: UserContext, operation: WalletOperation, expectedRevision: number, today: string): Promise<WalletRecord>;
  recover(context: UserContext): Promise<{record: WalletRecord | undefined; attempt: WalletAttempt | undefined}>;
  prepare(context: UserContext, attempt: WalletAttempt, today: string | (() => string)): Promise<void>;
  confirm(context: UserContext, attempt: WalletAttempt, today: string | (() => string)): Promise<{record: WalletRecord; alreadyConfirmed: boolean}>;
  dismiss(context: UserContext, attempt: WalletAttempt): Promise<'confirmed' | 'discarded'>;
  close(): void;
}

/** Present each result only while the connection that started it still owns the view. */
export async function runWalletConfirmation(
  connection: Pick<WalletStore, 'prepare' | 'confirm' | 'dismiss'>,
  context: UserContext, attempt: WalletAttempt, prepare: boolean, today: () => string,
  {current, sameView}: {current: () => boolean; sameView: () => boolean},
  events: {
    prepared: () => void;
    confirmed: (result: Awaited<ReturnType<WalletStore['confirm']>>, sameView: boolean) => void;
    dismissed: (sameView: boolean) => void;
    failed: (error: unknown) => void;
    finished: () => void;
  },
) {
  try {
    if (prepare) await connection.prepare(context, attempt, today);
    if (!current()) return;
    events.prepared();
    const result = await connection.confirm(context, attempt, today);
    if (!current()) return;
    events.confirmed(result, sameView());
    if (!current()) return;
    await connection.dismiss(context, attempt);
    if (current()) events.dismissed(sameView());
  } catch (error) {
    if (current()) events.failed(error);
  } finally {
    if (current()) events.finished();
  }
}

export interface WalletAttempt {
  readonly ownerId: string;
  readonly schemaVersion: 1 | 2 | 3;
  readonly expectedRevision: number;
  readonly submittedOn: string;
  readonly operation: WalletOperation;
}

export class WalletStoreError extends Error {
  constructor(code: WalletStoreError['code'], message: string, cause?: unknown) {
    super(message, {cause});
    this.code = code;
  }

  readonly code: 'invalid-data' | 'incompatible-version' | 'conflict';
}

export function validateWalletRecord(value: unknown, ownerId: string): WalletRecord {
  return validateStoredData(() => {
    const r = walletObject(value);
    if (r.ownerId !== ownerId) throw new WalletStoreError('invalid-data', 'Titularidade da carteira incompatível.');
    if (r.schemaVersion !== 1 && r.schemaVersion !== 2 && r.schemaVersion !== 3) throw new WalletStoreError('incompatible-version', 'Versão do registro de carteira incompatível.');
    const revision = r.revision;
    if (typeof revision !== 'number' || !Number.isSafeInteger(revision) || revision < 1 ||
        !Array.isArray(r.operations) || r.operations.length !== revision) {
      throw new WalletStoreError('invalid-data', 'Revisão e histórico da carteira incompatíveis.');
    }
    const operations = Array.from(r.operations, validateWalletOperation);
    // Calendar ordering is intrinsic to the record; the current device clock is for new writes.
    projectWallet(operations);
    if (r.schemaVersion !== historyVersion(operations)) {
      throw new WalletStoreError(r.schemaVersion === 1 ? 'invalid-data' : 'incompatible-version',
        'O formato do histórico diverge das operações da carteira.');
    }
    return {ownerId, schemaVersion: r.schemaVersion, revision, operations};
  });
}

function validateStoredData<T>(validate: () => T): T {
  try { return validate(); }
  catch (error) {
    if (error instanceof WalletStoreError) throw error;
    throw new WalletStoreError('invalid-data', error instanceof Error ? error.message : 'Dados inválidos na carteira.', error);
  }
}

export function validateWalletAttempt(value: unknown, ownerId: string): WalletAttempt {
  return validateStoredData(() => {
    const item = walletObject(value);
    if (item.ownerId !== ownerId) throw new WalletStoreError('invalid-data', 'Titularidade da tentativa incompatível.');
    if (item.schemaVersion !== 1 && item.schemaVersion !== 2 && item.schemaVersion !== 3) throw new WalletStoreError('incompatible-version', 'Versão da tentativa incompatível.');
    const expectedRevision = item.expectedRevision;
    if (typeof expectedRevision !== 'number' || !Number.isSafeInteger(expectedRevision) || expectedRevision < 0 ||
        expectedRevision === Number.MAX_SAFE_INTEGER) {
      throw new WalletStoreError('invalid-data', 'Revisão esperada da tentativa inválida.');
    }
    const submittedOn = civilDate(item.submittedOn as string);
    const operation = validateWalletOperation(item.operation);
    validateWalletOperationDate(operation, submittedOn);
    if (isSeriesOperation(operation) && 'reviewedOn' in operation && operation.reviewedOn !== submittedOn) {
      throw new WalletStoreError('invalid-data', 'O corte deve corresponder à data da revisão da tentativa.');
    }
    if (item.schemaVersion !== walletOperationVersion(operation)) {
      throw new WalletStoreError('invalid-data', 'O formato da tentativa diverge da operação.');
    }
    return {ownerId, schemaVersion: item.schemaVersion, expectedRevision, submittedOn, operation};
  });
}

export function matchWalletAttempt(stored: unknown, attempt: WalletAttempt): void {
  if (stored === undefined || JSON.stringify(validateWalletAttempt(stored, attempt.ownerId)) !== JSON.stringify(attempt)) {
    throw new WalletStoreError('conflict', 'A tentativa mudou em outra aba. Recarregue os dados.');
  }
}

function sameOperation(left: WalletOperation, right: WalletOperation) {
  return JSON.stringify(validateWalletOperation(left)) === JSON.stringify(validateWalletOperation(right));
}

export function walletAttemptStatus(record: WalletRecord | undefined, attempt: WalletAttempt): 'pending' | 'confirmed' | 'conflict' {
  const position = record?.operations.findIndex(item => item.id === attempt.operation.id) ?? -1;
  if (record && position >= 0) {
    return position === attempt.expectedRevision && sameOperation(record.operations[position], attempt.operation)
      ? 'confirmed' : 'conflict';
  }
  return (record?.revision ?? 0) === attempt.expectedRevision ? 'pending' : 'conflict';
}

export function validateWalletConfirmation(value: unknown, attempt: WalletAttempt, previous?: WalletRecord): WalletRecord {
  const requested = validateWalletAttempt(attempt, attempt.ownerId);
  const record = validateWalletRecord(value, requested.ownerId);
  if (walletAttemptStatus(record, requested) !== 'confirmed' || !extendsWalletHistory(record, previous)) {
    throw new WalletStoreError('invalid-data', 'A resposta do armazenamento diverge da operação ou do histórico esperado.');
  }
  return record;
}

function extendsWalletHistory(record?: WalletRecord, previous?: WalletRecord): boolean {
  return !previous || Boolean(record && previous.operations.every((operation, index) => {
    const returned = record.operations[index];
    return returned && sameOperation(operation, returned);
  }));
}

function describeAttempt(record: WalletRecord | undefined, attempt: WalletAttempt) {
  const {operation, expectedRevision, ownerId} = attempt;
  const history = record?.operations.slice(0, expectedRevision) ?? [];
  const prefix = expectedRevision ? {ownerId, schemaVersion: historyVersion(history), revision: expectedRevision, operations: history} : undefined;
  // Resolve the operation as it was requested, including when another tab has since advanced the revision.
  const result = applyWalletOperation({userId: ownerId}, prefix, operation, expectedRevision, attempt.submittedOn);
  if (!result.changed) throw new WalletStoreError('invalid-data', 'Identificador já presente antes da tentativa.');
  const before = projectWallet(history);
  if (isSeriesOperation(operation)) {
    const after = projectWallet(result.record.operations);
    return {entry: undefined, settlement: undefined, series: {
      operation, before, after, impact: 'reviewedOn' in operation ? before.seriesImpact(operation) : undefined}};
  }
  const related = 'settlementId' in operation
    ? before.movements.find(movement => movement.operation.kind === 'settle' && movement.operation.id === operation.settlementId)
    : undefined;
  const settlement = related?.operation.kind === 'settle' ? related.operation : undefined;
  const entryId = 'entryId' in operation ? operation.entryId : undefined;
  const entry = operation.kind === 'entry' ? operation :
    operation.kind === 'goal-pay' && 'entry' in operation ? operation.entry :
    related?.entry ?? (entryId ? before.findEntry(entryId)?.operation : undefined);
  if (operation.kind !== 'opening' && !isReserveOperation(operation) && !entry) {
    throw new WalletStoreError('invalid-data', 'Lançamento vinculado à tentativa indisponível.');
  }
  if (!isReserveOperation(operation)) return {entry, settlement};
  const after = projectWallet(result.record.operations);
  const goalId = 'goalId' in operation ? operation.goalId : related?.goalId;
  const goal = after.goals.find(goal => goal.id === goalId);
  const movement = (() => {
    switch (operation.kind) {
      case 'reserve-transfer': {
        const routes = {
          save: ['free', 'reserve'], withdraw: ['reserve', 'free'], contribute: ['free', 'goal'],
          allocate: ['reserve', 'goal'], 'return-to-reserve': ['goal', 'reserve'],
        } as const;
        const [origin, destination] = routes[operation.transfer];
        return {origin, destination, amount: operation.amount} as const;
      }
      case 'goal-pay':
        return {origin: 'goal', destination: 'expense', amount: operation.amount} as const;
      case 'reverse':
        return {origin: 'reversal', destination: operation.goalDestination, amount: operation.amount} as const;
      case 'goal-close':
        return {origin: 'goal', destination: operation.destination,
          amount: before.goals.find(item => item.id === operation.goalId)!.balance} as const;
      default:
        return undefined;
    }
  })();
  return {entry, settlement, goal, after, movement};
}

export function validateWalletRecovery(value: unknown, ownerId: string, previous?: WalletRecord) {
  return validateStoredData(() => {
    const view = walletObject(value);
    if (!Object.hasOwn(view, 'record') || !Object.hasOwn(view, 'attempt')) {
      throw new WalletStoreError('invalid-data', 'A resposta de recuperação está incompleta.');
    }
    const record = view.record === undefined ? undefined : validateWalletRecord(view.record, ownerId);
    if (!extendsWalletHistory(record, previous)) {
      throw new WalletStoreError('invalid-data', 'A recuperação diverge do histórico já conferido.');
    }
    const attempt = view.attempt === undefined ? undefined : validateWalletAttempt(view.attempt, ownerId);
    if (attempt && attempt.expectedRevision > (record?.revision ?? 0)) {
      throw new WalletStoreError('invalid-data', 'A tentativa aponta para uma revisão ausente da carteira.');
    }
    const details = attempt ? describeAttempt(record, attempt) : undefined;
    return {record, attempt, details};
  });
}

function validateWalletProjection(operations: readonly WalletOperation[]): void {
  try { projectWallet(operations); }
  catch (error) {
    if (error instanceof RangeError) throw new WalletStoreError('invalid-data', error.message, error);
    throw error;
  }
}

export function applyWalletOperation(
  context: UserContext, stored: unknown, input: WalletOperation, expectedRevision: number, today: string,
): {record: WalletRecord; changed: boolean} {
  const ownerId = previewUserId(context);
  const current = stored === undefined ? undefined : validateWalletRecord(stored, ownerId);
  const operation = validateWalletOperation(input);
  if (!Number.isSafeInteger(expectedRevision) || expectedRevision < 0) {
    throw new WalletStoreError('invalid-data', 'Revisão esperada inválida.');
  }
  const previous = current?.operations.find(item => item.id === operation.id);
  if (previous) {
    if (!sameOperation(previous, operation)) {
      throw new WalletStoreError('conflict', 'Este identificador já foi usado com dados diferentes.');
    }
    return {record: current!, changed: false};
  }

  const revision = current?.revision ?? 0;
  if (revision !== expectedRevision) throw new WalletStoreError('conflict', 'A carteira mudou em outra aba. Recarregue os dados.');
  if (revision === Number.MAX_SAFE_INTEGER) throw new WalletStoreError('invalid-data', 'Revisão da carteira excede o limite seguro.');
  validateWalletOperationDate(operation, today);
  const projection = projectWallet(current?.operations ?? []);
  validateWalletPeriod(operation, projection);
  if (isSeriesOperation(operation) && 'reviewedOn' in operation) projection.seriesReview(operation, today);
  const operations = [...(current?.operations ?? []), operation];
  validateWalletProjection(operations);
  return {record: {ownerId, schemaVersion: historyVersion(operations),
    revision: revision + 1, operations}, changed: true};
}
