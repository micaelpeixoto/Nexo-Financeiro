import {PreviewPersistenceError} from '../application/persistent-installment-preview.ts';
import {BudgetStoreError} from '../application/budget-store.ts';
import {WalletStoreError} from '../application/wallet-store.ts';
import type {UserContext} from '../application/read-sample.ts';
import {WalletRuleError} from '../domain/wallet.ts';

const DATABASE = 'nexo-v2';
export const PREVIEWS_STORE = 'installment-previews';
export const WALLETS_STORE = 'wallets';
export const WALLET_ATTEMPTS_STORE = 'wallet-attempts';
export const BUDGETS_STORE = 'budgets';
export const BACKUP_CONTROL_STORE = 'backup-control';
const DATABASE_VERSION = 7;
const walletSchema = [PREVIEWS_STORE, WALLETS_STORE];
const attemptsSchema = [...walletSchema, WALLET_ATTEMPTS_STORE];
const financeSchema = [...attemptsSchema, BUDGETS_STORE];
const currentSchema = [...financeSchema, BACKUP_CONTROL_STORE];

export function readStateClock(value: unknown, ownerId: string) {
  if (value === undefined) return {generation: 0, mutation: 0};
  const record = value as {ownerId: string; generation: number; mutation: number; schemaVersion: number} | null;
  if (!record || record.ownerId !== ownerId || record.schemaVersion !== 1 ||
      !Number.isSafeInteger(record.generation) || record.generation < 0 ||
      !Number.isSafeInteger(record.mutation) || record.mutation < record.generation) {
    throw new PreviewPersistenceError('invalid-data', 'Controle de geração do backup incompatível.');
  }
  return {generation: record.generation, mutation: record.mutation};
}

export function advanceStateMutation(mutation: number) {
  if (mutation === Number.MAX_SAFE_INTEGER) throw new PreviewPersistenceError('invalid-data', 'Limite de alterações atingido.');
  return mutation + 1;
}

function validateStores(db: IDBDatabase, tx: IDBTransaction, names: readonly string[]) {
  if (db.objectStoreNames.length !== names.length || names.some(name => !db.objectStoreNames.contains(name))) {
    throw new PreviewPersistenceError('incompatible-version', 'Coleções do IndexedDB incompatíveis.');
  }
  for (const name of names) {
    const store = tx.objectStore(name);
    if (store.keyPath !== 'ownerId' || store.autoIncrement || store.indexNames.length) {
      throw new PreviewPersistenceError('incompatible-version', `Chave ou índices incompatíveis em ${name}.`);
    }
  }
}

function operationalError(cause: unknown, message: string): Error {
  if (cause instanceof PreviewPersistenceError || cause instanceof WalletStoreError || cause instanceof WalletRuleError ||
      cause instanceof BudgetStoreError) return cause;
  const name = (cause as {name?: string} | null)?.name;
  if (name === 'QuotaExceededError') return new PreviewPersistenceError('quota', message, {cause});
  if (name === 'VersionError') return new PreviewPersistenceError('incompatible-version', message, {cause});
  if (name === 'SecurityError' || name === 'NotSupportedError') {
    return new PreviewPersistenceError('unavailable', message, {cause});
  }
  return new PreviewPersistenceError('storage-failure', message, {cause});
}

export async function openNexoDatabase(storeName: typeof PREVIEWS_STORE | typeof WALLETS_STORE | typeof BUDGETS_STORE | typeof BACKUP_CONTROL_STORE, factory?: IDBFactory | null) {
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
      reject(operationalError(error, 'Falha ao abrir o armazenamento do Nexo.'));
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
        const db = request.result;
        const tx = request.transaction!;
        if (cancelled) { tx.abort(); return; }
        if (event.oldVersion === 0) db.createObjectStore(PREVIEWS_STORE, {keyPath: 'ownerId'});
        else validateStores(db, tx, [[PREVIEWS_STORE], walletSchema, attemptsSchema, financeSchema, financeSchema, financeSchema][event.oldVersion - 1]);
        if (event.oldVersion < 2) db.createObjectStore(WALLETS_STORE, {keyPath: 'ownerId'});
        if (event.oldVersion < 3) db.createObjectStore(WALLET_ATTEMPTS_STORE, {keyPath: 'ownerId'});
        if (event.oldVersion < 4) db.createObjectStore(BUDGETS_STORE, {keyPath: 'ownerId'});
        if (event.oldVersion < 7) db.createObjectStore(BACKUP_CONTROL_STORE, {keyPath: 'ownerId'});
        validateStores(db, tx, currentSchema);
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
        if (currentSchema.some(name => !db.objectStoreNames.contains(name))) {
          throw new PreviewPersistenceError('incompatible-version', 'Coleções do IndexedDB incompatíveis.');
        }
        validateStores(db, db.transaction(currentSchema, 'readonly'), currentSchema);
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
    run: (store: IDBObjectStore, done: (result: T) => void, abort: (error: unknown) => void, tx: IDBTransaction) => void,
    extraStores: readonly string[] = [],
  ): Promise<T> {
    return new Promise((resolve, reject) => {
      if (closed) {
        reject(new PreviewPersistenceError('closed', 'Conexão IndexedDB encerrada. Abra uma nova conexão.'));
        return;
      }
      let tx: IDBTransaction;
      const scope = [storeName, ...extraStores];
      try {
        if (mode === 'readwrite') {
          try {
            tx = database.transaction(scope, mode, {durability: 'strict'});
          } catch (error) {
            if (!(error instanceof TypeError)) throw error;
            tx = database.transaction(scope, mode);
          }
        } else {
          tx = database.transaction(scope, mode);
        }
      } catch (error) {
        reject(operationalError(error, 'Falha ao iniciar a transação do Nexo.'));
        return;
      }
      let failure: unknown;
      let result: T;
      let ready = false;
      const abort = (error: unknown) => {
        failure ??= error;
        try { tx.abort(); }
        catch { reject(operationalError(failure, 'Falha na transação do Nexo.')); }
      };
      tx.onabort = () => reject(operationalError(failure ?? tx.error, 'Transação do Nexo cancelada.'));
      tx.onerror = event => {
        const request = event.target as IDBRequest | null;
        failure ??= request?.error ?? tx.error;
      };
      tx.oncomplete = () => {
        if (ready) resolve(result);
        else reject(operationalError(failure, 'Transação finalizada sem resultado.'));
      };
      try {
        run(tx.objectStore(storeName), value => { result = value; ready = true; }, abort, tx);
      } catch (error) {
        abort(error);
      }
    });
  }

  function guardedTransaction<T>(
    context: UserContext, mode: 'readonly' | 'readwrite',
    run: (store: IDBObjectStore, done: (result: T) => void, abort: (error: unknown) => void, tx: IDBTransaction) => void,
    extraStores: readonly string[] = [],
  ) {
    const expected = context.generation === undefined ? 0 : context.generation;
    const ownerId = context.userId;
    return transaction<T>(mode, (store, done, abort, tx) => {
      const control = tx.objectStore(BACKUP_CONTROL_STORE);
      const request = control.get(ownerId);
      request.onsuccess = () => {
        try {
          const {generation, mutation} = readStateClock(request.result, ownerId);
          if (generation !== expected) {
            throw new PreviewPersistenceError('conflict', 'A base foi restaurada. Reabra a tela e revise a operação.');
          }
          // Advance in the same transaction, even when a write resolves as an
          // idempotent no-op. Abort rolls back both the operation and the clock.
          if (mode === 'readwrite') control.put({...request.result, ownerId, schemaVersion: 1,
            generation, mutation: advanceStateMutation(mutation)});
          run(store, done, abort, tx);
        } catch (error) { abort(error); }
      };
    }, [...extraStores, BACKUP_CONTROL_STORE]);
  }

  return {close, transaction, guardedTransaction};
}
