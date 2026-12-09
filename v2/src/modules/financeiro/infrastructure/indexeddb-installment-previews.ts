import {
  PREVIEW_SCHEMA_VERSION, PreviewPersistenceError,
  persistentPreviewInput, persistentPreviewOwner, validateExpectedRevision, validatePersistedPreview,
  type PersistedInstallmentPreview, type PersistentInstallmentPreviewStore,
} from '../application/persistent-installment-preview.ts';

import {openNexoDatabase, PREVIEWS_STORE} from './nexo-database.ts';

export async function openIndexedDbInstallmentPreviews(
  factory?: IDBFactory | null,
): Promise<PersistentInstallmentPreviewStore> {
  const {close, guardedTransaction} = await openNexoDatabase(PREVIEWS_STORE, factory);
  return {
    close,
    async find(context) {
      const ownerId = persistentPreviewOwner(context);
      return guardedTransaction<PersistedInstallmentPreview | undefined>(context, 'readonly', (store, done, abort) => {
        const request = store.get(ownerId);
        request.onsuccess = () => {
          try {
            done(request.result === undefined ? undefined : validatePersistedPreview(request.result, ownerId));
          } catch (error) { abort(error); }
        };
      });
    },
    async save(context, input, expectedRevision) {
      const ownerId = persistentPreviewOwner(context);
      validateExpectedRevision(expectedRevision);
      const validatedInput = persistentPreviewInput(input);
      return guardedTransaction<PersistedInstallmentPreview>(context, 'readwrite', (store, done, abort) => {
        const request = store.get(ownerId);
        request.onsuccess = () => {
          try {
            const current = request.result === undefined ? undefined : validatePersistedPreview(request.result, ownerId);
            const revision = current?.revision ?? 0;
            if (revision !== expectedRevision) {
              throw new PreviewPersistenceError('conflict', 'A revisão da prévia mudou ou o registro já existe.');
            }
            if (revision === Number.MAX_SAFE_INTEGER) {
              throw new PreviewPersistenceError('invalid-data', 'O incremento da revisão excederia o limite seguro.');
            }
            const value: PersistedInstallmentPreview = {
              ownerId,
              schemaVersion: PREVIEW_SCHEMA_VERSION,
              revision: revision + 1,
              input: validatedInput,
            };
            const write = store.put(value);
            write.onsuccess = () => done(value);
          } catch (error) { abort(error); }
        };
      });
    },
  };
}
