import {readBudgetRecord, type BudgetRecord} from '../application/budget-store.ts';
import {previewUserId} from '../application/installment-preview.ts';
import type {UserContext} from '../application/read-sample.ts';
import {validateWalletRecord, type WalletRecord} from '../application/wallet-store.ts';
import {BACKUP_CONTROL_STORE, BUDGETS_STORE, openNexoDatabase, readStateClock, WALLETS_STORE} from './nexo-database.ts';

export type ReportSnapshot = {
  ownerId: string; generation: number; mutation: number; wallet?: WalletRecord; budget?: BudgetRecord; budgetInvalid: boolean;
};

export async function readReportSnapshot(context: UserContext, factory?: IDBFactory | null): Promise<ReportSnapshot> {
  const ownerId = previewUserId(context);
  const {transaction, close} = await openNexoDatabase(BACKUP_CONTROL_STORE, factory);
  try {
    return await transaction<ReportSnapshot>('readonly', (store, done, abort, tx) => {
      const clock = store.get(ownerId);
      const wallet = tx.objectStore(WALLETS_STORE).get(ownerId);
      const budget = tx.objectStore(BUDGETS_STORE).get(ownerId);
      budget.onsuccess = () => {
        try {
          const {generation, mutation} = readStateClock(clock.result, ownerId);
          if (generation !== (context.generation ?? 0)) throw new Error('A base foi restaurada. Atualize a consulta.');
          const snapshot: ReportSnapshot = {ownerId, generation, mutation, budgetInvalid: false,
            wallet: wallet.result === undefined ? undefined : validateWalletRecord(wallet.result, ownerId)};
          try { snapshot.budget = readBudgetRecord(context, budget.result); }
          catch { snapshot.budgetInvalid = true; }
          done(snapshot);
        } catch (error) { abort(error); }
      };
    }, [WALLETS_STORE, BUDGETS_STORE]);
  } finally { close(); }
}
