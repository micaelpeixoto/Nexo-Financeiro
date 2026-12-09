import {
  BudgetStoreError, confirmBudget, discardBudget, prepareBudget, readBudgetRecord, validateBudgetOperation,
  type BudgetOperation, type BudgetRecord,
} from '../application/budget-store.ts';
import {previewUserId} from '../application/installment-preview.ts';
import type {UserContext} from '../application/read-sample.ts';
import {BUDGETS_STORE, openNexoDatabase} from './nexo-database.ts';

export async function openIndexedDbBudgets(factory?: IDBFactory | null) {
  const {close, guardedTransaction} = await openNexoDatabase(BUDGETS_STORE, factory);
  function access(context: UserContext, update?: (record: BudgetRecord) => BudgetRecord) {
    const ownerId = previewUserId(context);
    return guardedTransaction<BudgetRecord>(context, update ? 'readwrite' : 'readonly', (store, done, abort) => {
      const request = store.get(ownerId);
      request.onsuccess = () => {
        try {
          const record = readBudgetRecord({userId: ownerId}, request.result);
          const next = update ? update(record) : record;
          if (next === record) done(record);
          else store.put(next).onsuccess = () => done(next);
        } catch (error) {
          abort(error instanceof RangeError || error instanceof TypeError
            ? new BudgetStoreError('invalid-data', error.message) : error);
        }
      };
    });
  }
  const write = (apply: (record: BudgetRecord, operation: BudgetOperation) => BudgetRecord) =>
    (context: UserContext, input: BudgetOperation) => {
      const request = validateBudgetOperation(input);
      return access(context, record => apply(record, request));
    };
  return {close, find: (context: UserContext) => access(context),
    prepare: write(prepareBudget),
    confirm(context: UserContext, input: BudgetOperation, getToday: () => string) {
      const request = validateBudgetOperation(input);
      return access(context, record => confirmBudget(record, request, getToday()));
    },
    discard: write(discardBudget)};
}
