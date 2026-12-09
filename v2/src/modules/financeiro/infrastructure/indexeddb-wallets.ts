import type {UserContext} from '../application/read-sample.ts';
import {previewUserId} from '../application/installment-preview.ts';
import {
  applyWalletOperation, matchWalletAttempt, validateWalletAttempt, validateWalletRecord, walletAttemptStatus,
  WalletStoreError, type WalletRecord, type WalletStore,
} from '../application/wallet-store.ts';
import {isReserveOperation, isSeriesOperation, validateWalletOperation, validateWalletOperationDate} from '../domain/wallet.ts';
import {openNexoDatabase, WALLET_ATTEMPTS_STORE, WALLETS_STORE} from './nexo-database.ts';

export async function openIndexedDbWallets(factory?: IDBFactory | null): Promise<WalletStore> {
  const {close, guardedTransaction} = await openNexoDatabase(WALLETS_STORE, factory);

  function withAttempt<T>(
    context: UserContext,
    mode: 'readonly' | 'readwrite',
    use: (record: WalletRecord | undefined, stored: unknown, ledger: IDBObjectStore, attempts: IDBObjectStore, done: (value: T) => void) => void,
  ): Promise<T> {
    const ownerId = previewUserId(context);
    return guardedTransaction<T>(context, mode, (ledger, done, abort, tx) => {
      const attempts = tx.objectStore(WALLET_ATTEMPTS_STORE);
      const wallet = ledger.get(ownerId);
      const pending = attempts.get(ownerId);
      pending.onsuccess = () => {
        try {
          const record = wallet.result === undefined ? undefined : validateWalletRecord(wallet.result, ownerId);
          use(record, pending.result, ledger, attempts, done);
        } catch (error) { abort(error); }
      };
    }, [WALLET_ATTEMPTS_STORE]);
  }

  return {
    close,
    async find(context) {
      const ownerId = previewUserId(context);
      return guardedTransaction<WalletRecord | undefined>(context, 'readonly', (store, done, abort) => {
        const request = store.get(ownerId);
        request.onsuccess = () => {
          try {
            done(request.result === undefined ? undefined : validateWalletRecord(request.result, ownerId));
          } catch (error) { abort(error); }
        };
      });
    },
    async dispatch(context, operation, expectedRevision, today) {
      const ownerId = previewUserId(context);
      const requested = validateWalletOperation(operation);
      return withAttempt<WalletRecord>(context, 'readwrite', (record, stored, ledger, _attempts, done) => {
        const pending = stored === undefined ? undefined : validateWalletAttempt(stored, ownerId);
        if (isReserveOperation(requested) || isSeriesOperation(requested) ||
            (requested.kind === 'settle' && requested.entryId.startsWith('series/')) || (pending &&
            (pending.operation.id === requested.id || isReserveOperation(pending.operation) || isSeriesOperation(pending.operation) ||
              (pending.operation.kind === 'settle' && pending.operation.entryId.startsWith('series/'))) &&
            walletAttemptStatus(record, pending) !== 'confirmed')) {
          throw new WalletStoreError('conflict', 'Revise a tentativa no fluxo da carteira ou de Reserva e Metas.');
        }
        const result = applyWalletOperation(context, record, requested, expectedRevision, today);
        if (!result.changed) { done(result.record); return; }
        ledger.put(result.record).onsuccess = () => done(result.record);
      });
    },
    async recover(context) {
      const ownerId = previewUserId(context);
      return withAttempt<Awaited<ReturnType<WalletStore['recover']>>>(context, 'readonly', (record, stored, _ledger, _attempts, done) => {
        const attempt = stored === undefined ? undefined : validateWalletAttempt(stored, ownerId);
        done({record, attempt});
      });
    },
    async prepare(context, input, today) {
      const ownerId = previewUserId(context);
      const attempt = validateWalletAttempt(input, ownerId);
      return withAttempt<void>(context, 'readwrite', (record, stored, _ledger, attempts, done) => {
        if (stored !== undefined) {
          matchWalletAttempt(stored, attempt);
          if (walletAttemptStatus(record, attempt) !== 'confirmed') {
            validateWalletOperationDate(attempt.operation, typeof today === 'function' ? today() : today);
          }
          done(undefined);
          return;
        }
        if (walletAttemptStatus(record, attempt) !== 'pending') {
          throw new WalletStoreError('conflict', 'A carteira mudou. Recarregue antes de iniciar a operação.');
        }
        applyWalletOperation({userId: ownerId}, record, attempt.operation, attempt.expectedRevision, typeof today === 'function' ? today() : today);
        attempts.add(attempt).onsuccess = () => done(undefined);
      });
    },
    async confirm(context, input, today) {
      const ownerId = previewUserId(context);
      const attempt = validateWalletAttempt(input, ownerId);
      return withAttempt<Awaited<ReturnType<WalletStore['confirm']>>>(context, 'readwrite', (record, stored, ledger, _attempts, done) => {
        const pending = stored === undefined ? undefined : validateWalletAttempt(stored, ownerId);
        const status = walletAttemptStatus(record, attempt);
        if (status === 'confirmed' && record) {
          if (pending?.operation.id === attempt.operation.id) matchWalletAttempt(pending, attempt);
          done({record, alreadyConfirmed: true});
          return;
        }
        matchWalletAttempt(stored, attempt);
        if (status === 'conflict') throw new WalletStoreError('conflict', 'A carteira mudou antes da confirmação.');
        const result = applyWalletOperation({userId: ownerId}, record, attempt.operation, attempt.expectedRevision, typeof today === 'function' ? today() : today);
        ledger.put(result.record).onsuccess = () => done({record: result.record, alreadyConfirmed: false});
      });
    },
    async dismiss(context, input) {
      const ownerId = previewUserId(context);
      const attempt = validateWalletAttempt(input, ownerId);
      return withAttempt<'confirmed' | 'discarded'>(context, 'readwrite', (record, stored, _ledger, attempts, done) => {
        const outcome = walletAttemptStatus(record, attempt) === 'confirmed' ? 'confirmed' : 'discarded';
        if (stored === undefined) { done(outcome); return; }
        const current = validateWalletAttempt(stored, ownerId);
        if (outcome === 'confirmed' && current.operation.id !== attempt.operation.id) { done(outcome); return; }
        matchWalletAttempt(current, attempt);
        attempts.delete(ownerId).onsuccess = () => done(outcome);
      });
    },
  };
}
