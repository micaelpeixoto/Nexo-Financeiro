import {
  PREVIEW_SCHEMA_VERSION, PreviewPersistenceError,
  persistentPreviewInput, persistentPreviewOwner, validateExpectedRevision, validatePersistedPreview,
  type PersistedInstallmentPreview, type PersistentInstallmentPreviewStore,
} from '../application/persistent-installment-preview.ts';

const DATABASE = 'nexo-v2';
const STORE = 'installment-previews';
const DATABASE_VERSION = 1;

function operationalError(cause: unknown, message: string): PreviewPersistenceError {
  if (cause instanceof PreviewPersistenceError) return cause;
  const name = (cause as {name?: string} | null)?.name;
  if (name === 'QuotaExceededError') return new PreviewPersistenceError('quota', message, {cause});
  if (name === 'VersionError') return new PreviewPersistenceError('incompatible-version', message, {cause});
  if (name === 'SecurityError' || name === 'NotSupportedError') {
    return new PreviewPersistenceError('unavailable', message, {cause});
  }
  return new PreviewPersistenceError('storage-failure', message, {cause});
}

export async function openIndexedDbInstallmentPreviews(
  factory?: IDBFactory | null,
): Promise<PersistentInstallmentPreviewStore> {
  try {
    if (factory === undefined) factory = globalThis.indexedDB;
  } catch (error) {
    throw operationalError(error, 'IndexedDB indisponível.');
  }
  if (!factory) throw new PreviewPersistenceError('unavailable', 'IndexedDB indisponível.');
  const indexedDb = factory;
  const database = await new Promise<IDBDatabase>((resolve, reject) => {
    let cancelled = false;
    let upgradeFailure: unknown;
    const fail = (error: unknown) => {
      cancelled = true;
      reject(operationalError(error, 'Falha ao abrir o armazenamento de prévias.'));
    };
    let request: IDBOpenDBRequest;
    try {
      request = indexedDb.open(DATABASE, DATABASE_VERSION);
    } catch (error) {
      fail(error);
      return;
    }
    request.onblocked = () => fail(new PreviewPersistenceError('blocked', 'Abertura bloqueada por outra conexão.'));
    request.onupgradeneeded = event => {
      try {
        if (cancelled) request.transaction!.abort();
        else if (event.oldVersion === 0) request.result.createObjectStore(STORE, {keyPath: 'ownerId'});
      } catch (error) {
        upgradeFailure = error;
        request.transaction?.abort();
      }
    };
    request.onerror = () => fail(upgradeFailure ?? request.error);
    request.onsuccess = () => {
      const db = request.result;
      if (cancelled) {
        db.close();
        return;
      }
      try {
        if (db.objectStoreNames.length !== 1 || !db.objectStoreNames.contains(STORE)) {
          throw new PreviewPersistenceError('incompatible-version', 'Object store de prévias incompatível.');
        }
        const store = db.transaction(STORE, 'readonly').objectStore(STORE);
        if (store.keyPath !== 'ownerId' || store.autoIncrement || store.indexNames.length) {
          throw new PreviewPersistenceError('incompatible-version', 'Chave primária de prévias incompatível.');
        }
        resolve(db);
      } catch (error) {
        db.close();
        fail(error);
      }
    };
  });

  let closed = false;
  const close = () => {
    closed = true;
    database.close();
  };
  database.onversionchange = close;
  database.onclose = () => { closed = true; };

  function transaction<T>(
    mode: 'readonly' | 'readwrite',
    run: (store: IDBObjectStore, done: (result: T) => void, abort: (error: unknown) => void) => void,
  ): Promise<T> {
    return new Promise((resolve, reject) => {
      if (closed) {
        reject(new PreviewPersistenceError('closed', 'Conexão IndexedDB encerrada. Abra uma nova conexão.'));
        return;
      }
      let tx: IDBTransaction;
      try {
        if (mode === 'readwrite') {
          try {
            tx = database.transaction(STORE, mode, {durability: 'strict'});
          } catch (error) {
            if (!(error instanceof TypeError)) throw error;
            tx = database.transaction(STORE, mode);
          }
        } else {
          tx = database.transaction(STORE, mode);
        }
      } catch (error) {
        reject(operationalError(error, 'Falha ao iniciar a transação de prévias.'));
        return;
      }
      let failure: unknown;
      let result: T;
      let ready = false;
      const abort = (error: unknown) => {
        failure ??= error;
        try { tx.abort(); }
        catch { reject(operationalError(failure, 'Falha na transação de prévias.')); }
      };
      tx.onabort = () => reject(operationalError(failure ?? tx.error, 'Transação de prévias cancelada.'));
      tx.onerror = event => {
        const request = event.target as IDBRequest | null;
        failure ??= request?.error ?? tx.error;
      };
      tx.oncomplete = () => {
        if (ready) resolve(result);
        else reject(operationalError(failure, 'Transação finalizada sem resultado.'));
      };
      try {
        run(tx.objectStore(STORE), value => { result = value; ready = true; }, abort);
      } catch (error) {
        abort(error);
      }
    });
  }

  return {
    close,
    async find(context) {
      const ownerId = persistentPreviewOwner(context);
      return transaction<PersistedInstallmentPreview | undefined>('readonly', (store, done, abort) => {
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
      return transaction<PersistedInstallmentPreview>('readwrite', (store, done, abort) => {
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
