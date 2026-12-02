import {
  calculatePreview, previewUserId, validatePreviewInput,
  type InstallmentPreviewInput,
} from './installment-preview.ts';
import type {UserContext} from './read-sample.ts';

export const PREVIEW_SCHEMA_VERSION = 1;

export type PreviewPersistenceFailure =
  | 'invalid-data' | 'incompatible-version' | 'conflict' | 'integrity'
  | 'unavailable' | 'blocked' | 'closed' | 'quota' | 'storage-failure';

export class PreviewPersistenceError extends Error {
  readonly code: PreviewPersistenceFailure;

  constructor(code: PreviewPersistenceFailure, message: string, options?: ErrorOptions) {
    super(message, options);
    this.name = 'PreviewPersistenceError';
    this.code = code;
  }
}

export interface PersistedInstallmentPreview {
  readonly ownerId: string;
  readonly schemaVersion: typeof PREVIEW_SCHEMA_VERSION;
  readonly revision: number;
  readonly input: InstallmentPreviewInput;
}

export interface PersistentInstallmentPreviewStore {
  find(context: UserContext): Promise<PersistedInstallmentPreview | undefined>;
  save(
    context: UserContext, input: InstallmentPreviewInput, expectedRevision: number,
  ): Promise<PersistedInstallmentPreview>;
  close(): void;
}

export function persistentPreviewOwner(context: UserContext): string {
  try {
    return previewUserId(context);
  } catch (cause) {
    throw new PreviewPersistenceError('invalid-data', 'Contexto de prévia inválido.', {cause});
  }
}

export function persistentPreviewInput(value: unknown): InstallmentPreviewInput {
  try {
    return validatePreviewInput(value as InstallmentPreviewInput);
  } catch (cause) {
    throw new PreviewPersistenceError('invalid-data', 'Entrada da prévia inválida.', {cause});
  }
}

export function validateExpectedRevision(expectedRevision: number): void {
  if (!Number.isSafeInteger(expectedRevision) || expectedRevision < 0) {
    throw new PreviewPersistenceError('invalid-data', 'Revisão esperada deve ser um inteiro seguro não negativo.');
  }
}

export function validatePersistedPreview(value: unknown, ownerId: string): PersistedInstallmentPreview {
  const record = value as Partial<PersistedInstallmentPreview> | null | undefined;
  if (!record || record.ownerId !== ownerId) {
    throw new PreviewPersistenceError('invalid-data', 'Titularidade da prévia incompatível com o contexto.');
  }
  if (record.schemaVersion !== PREVIEW_SCHEMA_VERSION) {
    throw new PreviewPersistenceError('incompatible-version', 'Versão do registro de prévia incompatível.');
  }
  const revision = record.revision;
  if (typeof revision !== 'number' || !Number.isSafeInteger(revision) || revision < 1) {
    throw new PreviewPersistenceError('invalid-data', 'Revisão persistida inválida.');
  }
  return {ownerId, schemaVersion: PREVIEW_SCHEMA_VERSION, revision, input: persistentPreviewInput(record.input)};
}

function toPreview(record: PersistedInstallmentPreview) {
  return {revision: record.revision, installments: calculatePreview(record.input)};
}

export async function readPersistentInstallmentPreview(
  context: UserContext, store: PersistentInstallmentPreviewStore,
) {
  const ownerId = persistentPreviewOwner(context);
  const record = await store.find({userId: ownerId});
  return record === undefined ? undefined : toPreview(validatePersistedPreview(record, ownerId));
}

export async function savePersistentInstallmentPreview(
  context: UserContext, input: InstallmentPreviewInput, expectedRevision: number,
  store: PersistentInstallmentPreviewStore,
) {
  const ownerId = persistentPreviewOwner(context);
  validateExpectedRevision(expectedRevision);
  const requestedInput = persistentPreviewInput(input);
  const record = await store.save({userId: ownerId}, {...requestedInput}, expectedRevision);
  const validated = validatePersistedPreview(record, ownerId);
  if (validated.revision !== expectedRevision + 1) {
    throw new PreviewPersistenceError('invalid-data', 'Revisão retornada após a gravação incompatível.');
  }
  const savedInput = validated.input;
  if (savedInput.totalCents !== requestedInput.totalCents ||
      savedInput.count !== requestedInput.count ||
      savedInput.firstDueDate !== requestedInput.firstDueDate) {
    throw new PreviewPersistenceError('integrity', 'A entrada retornada após a gravação diverge da solicitação.');
  }
  return toPreview(validated);
}
