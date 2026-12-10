import {canonicalBackupJson, decodeBackup, encodeBackup, validateBackupData, type BackupData, type BackupFile} from '../application/backup.ts';
import {readBudgetRecord} from '../application/budget-store.ts';
import {PreviewPersistenceError} from '../application/persistent-installment-preview.ts';
import {previewUserId} from '../application/installment-preview.ts';
import type {UserContext} from '../application/read-sample.ts';
import {validateWalletRecovery} from '../application/wallet-store.ts';
import {BACKUP_CONTROL_STORE, BUDGETS_STORE, PREVIEWS_STORE, WALLET_ATTEMPTS_STORE, WALLETS_STORE,
  advanceStateMutation, openNexoDatabase, readStateClock} from './nexo-database.ts';

const stores = [WALLETS_STORE, BUDGETS_STORE, PREVIEWS_STORE, WALLET_ATTEMPTS_STORE] as const;
type Scope = {ownerId: string; generation: number; mutation: number};
type Preventive = {data: BackupData; createdAt: string};
type Control = Scope & {schemaVersion: 1; previous: Preventive; receipt: {id: string; digest: string}};
type Snapshot = {generation: number; mutation: number; data: BackupData; unresolved: boolean;
  fingerprint: string; receipt?: Control['receipt']; previous: unknown};
export type RestorePreview = {file: BackupFile; current: BackupData; preventive: boolean; generation: number};

function readReceipt(raw: unknown): Control['receipt'] {
  const receipt = (raw as Control).receipt;
  if (!receipt || typeof receipt.id !== 'string' || !/^[a-f0-9-]{36}$/.test(receipt.id) ||
      typeof receipt.digest !== 'string' || !/^[a-f0-9]{64}$/.test(receipt.digest)) {
    throw new PreviewPersistenceError('invalid-data', 'Recibo da restauração incompatível.');
  }
  return receipt;
}

function validatePreventive(raw: unknown, ownerId: string): Preventive {
  try {
    const saved = raw as Preventive | undefined;
    if (!saved || typeof saved.createdAt !== 'string' || !Number.isFinite(Date.parse(saved.createdAt)) ||
        new Date(saved.createdAt).toISOString() !== saved.createdAt) {
      throw new Error('Data da cópia preventiva inválida.');
    }
    return {createdAt: saved.createdAt, data: validateBackupData(ownerId, saved.data)};
  } catch (cause) {
    throw new PreviewPersistenceError('invalid-data',
      'A cópia preventiva é incompatível. Ela foi preservada e está indisponível para recuperação.', {cause});
  }
}

export async function openIndexedDbBackup(context: UserContext, factory?: IDBFactory | null) {
  const ownerId = previewUserId(context);
  const {close, transaction} = await openNexoDatabase(BACKUP_CONTROL_STORE, factory);
  const plans = new WeakMap<RestorePreview, {initial: Snapshot; file: BackupFile; id: string}>();

  function access<T>(mode: 'readonly' | 'readwrite',
    run: (snapshot: Snapshot, tx: IDBTransaction) => T): Promise<T> {
    return transaction<T>(mode, (controlStore, done, abort, tx) => {
      const requests = stores.map(name => tx.objectStore(name).get(ownerId));
      const controlRequest = controlStore.get(ownerId);
      controlRequest.onsuccess = () => {
        try {
          const [wallet, budget, preview, attempt] = requests.map(r => r.result);
          const clock = readStateClock(controlRequest.result, ownerId);
          const receipt = clock.generation ? readReceipt(controlRequest.result) : undefined;
          const previous: unknown = clock.generation ? (controlRequest.result as Control).previous : undefined;
          const currentBudget = budget === undefined ? null : readBudgetRecord({userId: ownerId}, budget);
          if (currentBudget && canonicalBackupJson(budget) !== canonicalBackupJson(currentBudget)) {
            throw new Error('O orçamento ativo contém campos incompatíveis.');
          }
          const data = validateBackupData(ownerId, {wallet: wallet ?? null, preview: preview ?? null,
            budget: currentBudget && {...currentBudget, pending: undefined}});
          // Keep absent records distinct from a corrupt persisted null.
          if (wallet === null || preview === null) throw new Error('Registro ativo inválido.');
          const pending = attempt === undefined ? undefined :
            validateWalletRecovery({record: data.wallet ?? undefined, attempt}, ownerId).attempt;
          const unresolved = pending !== undefined || currentBudget?.pending !== undefined;
          const fingerprint = canonicalBackupJson([data, pending ?? null, currentBudget?.pending ?? null]);
          done(run({...clock, data, unresolved, fingerprint, receipt, previous}, tx));
        } catch (error) {
          abort(error instanceof DOMException || error instanceof PreviewPersistenceError ? error :
            new PreviewPersistenceError('invalid-data',
              'O estado financeiro local é incompatível: ' + (error instanceof Error ? error.message : String(error)), {cause: error}));
        }
      };
    }, stores);
  }

  const read = () => access('readonly', snapshot => snapshot);
  function readGeneration() {
    return transaction<number>('readonly', (store, done, abort) => {
      const request = store.get(ownerId);
      request.onsuccess = () => {
        try { done(readStateClock(request.result, ownerId).generation); } catch (error) { abort(error); }
      };
    });
  }
  function preventive() {
    return transaction<Preventive | undefined>('readonly', (store, done, abort) => {
      const request = store.get(ownerId);
      request.onsuccess = () => {
        try {
          const {generation} = readStateClock(request.result, ownerId);
          done(generation ? validatePreventive((request.result as Control).previous, ownerId) : undefined);
        } catch (error) { abort(error); }
      };
    });
  }
  function requireResolved(snapshot: Snapshot) {
    if (snapshot.unresolved) throw new PreviewPersistenceError('conflict', 'Resolva as tentativas da carteira e do orçamento antes de restaurar.');
  }
  async function plan(file: BackupFile, fromPreventive: boolean, initial: Snapshot) {
    requireResolved(initial);
    if (!fromPreventive && initial.generation) validatePreventive(initial.previous, ownerId);
    const view = structuredClone({file, current: initial.data, preventive: fromPreventive, generation: initial.generation});
    plans.set(view, {initial, file, id: crypto.randomUUID()});
    return view;
  }
  return {
    close, readGeneration, preventive,
    async export() { return encodeBackup(ownerId, (await read()).data); },
    async exportPreventive() {
      const saved = await preventive();
      if (!saved) throw new Error('Não há cópia preventiva.');
      return encodeBackup(ownerId, saved.data, saved.createdAt);
    },
    async inspect() {
      const snapshot = await read();
      return {data: snapshot.data, unresolved: snapshot.unresolved, generation: snapshot.generation, receipt: snapshot.receipt};
    },
    async preview(input: string) {
      const file = await decodeBackup(ownerId, input);
      return plan(file, false, await read());
    },
    async previewPreventive() {
      const initial = await read();
      if (!initial.generation) throw new Error('Não há cópia preventiva.');
      const saved = validatePreventive(initial.previous, ownerId);
      const file = await decodeBackup(ownerId, await encodeBackup(ownerId, saved.data, saved.createdAt));
      return plan(file, true, initial);
    },
    async restore(view: RestorePreview) {
      const review = plans.get(view);
      if (!review) throw new Error('A revisão não pertence à conexão atual. Revise novamente.');
      const target = review.file.modules.financeiro;
      const id = review.id;
      const digest = review.file.digest;
      const result = await access('readwrite', (current, tx) => {
        const receipt = current.receipt;
        if (receipt?.digest === digest && (receipt.id === id ||
            canonicalBackupJson(current.data) === canonicalBackupJson(target))) {
          return {generation: current.generation, alreadyRestored: true, receiptId: receipt.id};
        }
        requireResolved(current);
        if (current.generation !== review.initial.generation || current.mutation !== review.initial.mutation ||
            current.fingerprint !== review.initial.fingerprint) {
          throw new PreviewPersistenceError('conflict', 'Os dados ativos mudaram desde a prévia. Revise novamente.');
        }
        // Keep an incompatible stored copy intact rather than overwriting it.
        if (current.generation) validatePreventive(current.previous, ownerId);
        if (current.generation >= Number.MAX_SAFE_INTEGER) throw new Error('Limite de gerações atingido.');
        const generation = current.generation + 1;
        const control: Control = {ownerId, schemaVersion: 1, generation, mutation: advanceStateMutation(current.mutation),
          previous: {data: current.data, createdAt: new Date().toISOString()}, receipt: {id, digest}};
        tx.objectStore(BACKUP_CONTROL_STORE).put(control);
        for (const [storeName, value] of [[WALLETS_STORE,target.wallet],[BUDGETS_STORE,target.budget],[PREVIEWS_STORE,target.preview]] as const) {
          const store = tx.objectStore(storeName);
          if (value === null) store.delete(ownerId);
          else store.put(value);
        }
        return {generation, alreadyRestored: false, receiptId: id};
      });
      // A failed reread reports uncertainty. There is no compensating write.
      const observed = await read();
      if (observed.generation !== result.generation || observed.receipt?.id !== result.receiptId ||
          (!result.alreadyRestored && canonicalBackupJson(observed.data) !== canonicalBackupJson(target))) {
        throw new Error('A transação terminou, mas a releitura divergiu. Consulte o estado atual antes de tentar novamente.');
      }
      return {generation: result.generation, alreadyRestored: result.alreadyRestored};
    },
  };
}
