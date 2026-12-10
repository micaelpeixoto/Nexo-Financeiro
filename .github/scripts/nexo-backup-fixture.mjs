import {canonicalBackupJson, decodeBackup, encodeBackup, summarizeBackup} from '/v2/src/modules/financeiro/application/backup.ts';
import {backupFixtureDate as date, financialBackupFixture, multiYearBackupFixture} from '/v2/src/modules/financeiro/application/backup-fixture.ts';
import {openIndexedDbBackup} from '/v2/src/modules/financeiro/infrastructure/indexeddb-backup.ts';
import {openIndexedDbWallets} from '/v2/src/modules/financeiro/infrastructure/indexeddb-wallets.ts';
import {openIndexedDbBudgets} from '/v2/src/modules/financeiro/infrastructure/indexeddb-budgets.ts';
import {openIndexedDbInstallmentPreviews} from '/v2/src/modules/financeiro/infrastructure/indexeddb-installment-previews.ts';

const owner = {userId: 'ficticio-backup'};
const other = {userId: ' ficticio-backup '};
const corrupt = {userId: 'ficticio-corrompido'};
const migrated = 'ficticio-backup-migrado';
const recovery = 'ficticio-backup-restaurado';
const four = ['budgets', 'installment-previews', 'wallet-attempts', 'wallets'];
const empty = {wallet: null, budget: null, preview: null};
const initial = financialBackupFixture(owner.userId);
const target = financialBackupFixture(owner.userId, 45000);
const sibling = financialBackupFixture(other.userId);
const operation = {id: 'pendente-ficticia', kind: 'entry', category: 'Lazer', description: 'Pendente fictícia', amount: 150, dueDate: date};
const attempt = {operation, ownerId: owner.userId, schemaVersion: 1, expectedRevision: initial.wallet.revision, submittedOn: date};
const budgetAttempt = {...initial.budget.changes[1], id: 'orcamento-pendente', expectedRevision: 2};
const previousUrl = '/cliente-v6/v2/src/modules/financeiro/infrastructure/';
const at = name => ({open: (_, version) => indexedDB.open(name, version)});
let old;
let reviewed;

function check(value, message) {
  if (!value) throw new Error(message);
}
function equal(value, expected, message) {
  check(canonicalBackupJson(value ?? null) === canonicalBackupJson(expected ?? null), message);
}
async function rejects(run, code, message) {
  try { await run(); } catch (error) {
    check(error.code === code, `${message}: ${error.code} ${error.message}`);
    return error;
  }
  throw new Error(`${message}: não rejeitada`);
}
function rawOpen(name, version, initialize) {
  return new Promise((resolve, reject) => {
    const req = version ? indexedDB.open(name, version) : indexedDB.open(name);
    req.onupgradeneeded = () => initialize?.(req.result);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}
async function record(name, mode, action) {
  const db = await rawOpen(name);
  try {
    return await new Promise((resolve, reject) => {
      const tx = db.transaction([...db.objectStoreNames], mode);
      const request = action(tx);
      tx.oncomplete = () => resolve(request?.result);
      tx.onabort = () => reject(tx.error);
    });
  } finally { db.close(); }
}
function seed(name, data, pending) {
  return record(name, 'readwrite', tx => {
    tx.objectStore('wallets').put(data.wallet);
    tx.objectStore('budgets').put(data.budget);
    tx.objectStore('installment-previews').put(data.preview);
    if (pending) tx.objectStore('wallet-attempts').put(pending);
  });
}
async function use(name, act, context = owner) {
  const factory = at(name);
  const backup = await openIndexedDbBackup(context, factory);
  try { return await act(backup, factory); }
  finally { backup.close(); }
}

export const backupCases = {
  async backupSeedV6() {
    const {openIndexedDbWallets: openOld} = await import(previousUrl + 'indexeddb-wallets.ts');
    old = await openOld(at(migrated));
    const db = await rawOpen(migrated);
    try { equal(db.version, 6, 'Cliente anterior não abriu v6'); } finally { db.close(); }
    await seed(migrated, initial, attempt);
    equal(await old.find(owner), initial.wallet, 'Dados não estavam legíveis pelo cliente v6');
    return {version: 6, records: four};
  },
  async backupUpgradeV7() {
    return use(migrated, async backup => {
      const db = await rawOpen(migrated);
      try {
        equal(db.version, 7, 'Versão não avançou');
        equal([...db.objectStoreNames], ['backup-control', ...four], 'Coleções alteradas');
      } finally { db.close(); }
      equal((await backup.inspect()).data, initial, 'Migração mudou dados confirmados');
      equal(await record(migrated, 'readonly', tx => tx.objectStore('wallet-attempts').get(owner.userId)),
        attempt, 'Migração mudou tentativa anterior');
      check((await backup.inspect()).unresolved, 'Tentativa não foi reconhecida');
      equal((await decodeBackup(owner.userId, await backup.export())).modules.financeiro, initial, 'Exportação divergiu');
      return {version: 7, pendingPreserved: true};
    });
  },
  async backupRejectV6() {
    try {
      await rejects(() => old.dispatch(owner, operation, initial.wallet.revision, date), 'closed', 'Conexão v6 não encerrou');
      for (const [file, factory] of [['indexeddb-wallets.ts','openIndexedDbWallets'],
        ['indexeddb-budgets.ts','openIndexedDbBudgets'], ['indexeddb-installment-previews.ts','openIndexedDbInstallmentPreviews']]) {
        const api = await import(previousUrl + file);
        const error = await rejects(() => api[factory](at(migrated)), 'incompatible-version', 'Cliente v6 reabriu');
        equal(error.cause?.name, 'VersionError', 'Erro do cliente antigo divergente');
      }
      return {rejectedClients: 3, staleWriteRejected: true};
    } finally { old.close(); }
  },
  async backupBlockedAndAbortedUpgrade() {
    const name = 'ficticio-backup-upgrade-bloqueado';
    const guard = await rawOpen(name, 6, db => four.forEach(store => db.createObjectStore(store, {keyPath: 'ownerId'})));
    let request;
    try {
      await seed(name, initial, attempt);
      await rejects(() => openIndexedDbBackup(owner, {open(_, version) {
        return request = indexedDB.open(name, version);
      }}), 'blocked', 'Upgrade bloqueado não rejeitou');
      const aborted = new Promise(resolve => request.addEventListener('error', () => resolve(request.error.name), {once: true}));
      guard.close();
      equal(await aborted, 'AbortError', 'Upgrade avançou após bloqueio');
    } finally { guard.close(); }
    await rejects(() => openIndexedDbBackup(owner, {open(_, version) {
      const aborting = indexedDB.open(name, version);
      aborting.addEventListener('upgradeneeded', () => {
        aborting.transaction.objectStore('wallets').delete(owner.userId).onsuccess = () => aborting.transaction.abort();
      });
      return aborting;
    }}), 'storage-failure', 'Upgrade abortado não rejeitou');
    const db = await rawOpen(name);
    try { equal(db.version, 6, 'Versão v6 não foi preservada'); } finally { db.close(); }
    equal(await record(name, 'readonly', tx => tx.objectStore('wallets').get(owner.userId)), initial.wallet, 'Aborto perdeu carteira');
    equal(await record(name, 'readonly', tx => tx.objectStore('wallet-attempts').get(owner.userId)), attempt, 'Aborto perdeu tentativa');
    return {blocked: true, aborted: true};
  },
  async backupReview() {
    const backup = await openIndexedDbBackup(owner, at(recovery));
    try {
      await seed(recovery, initial);
      await seed(recovery, sibling);
      const text = await encodeBackup(owner.userId, target);
      const cancelled = await backup.preview(text);
      check(summarizeBackup(cancelled.file.modules.financeiro).free === 171666, 'Prévia incorreta');
      equal(await backup.inspect(), {generation: 0, data: initial, unresolved: false}, 'Prévia gravou dados');
      check(!await backup.preventive(), 'Cancelar sem confirmar gravou cópia preventiva');
      reviewed = {backup, plan: await backup.preview(text)};
    } catch (error) { backup.close(); throw error; }
    return {preview: true, writesOnCancel: 0};
  },
  async backupConcurrentChange() {
    const budgets = await openIndexedDbBudgets(at(recovery));
    try {
      await budgets.prepare(owner, budgetAttempt);
      await budgets.discard(owner, budgetAttempt);
      equal(await budgets.find(owner), initial.budget, 'O teste exige volta ao mesmo conteúdo');
      return {sameRevisionsAndPayload: true, twoCommittedChanges: true};
    } finally { budgets.close(); }
  },
  async backupRejectStaleReview() {
    try {
      const {backup, plan} = reviewed;
      await rejects(() => backup.restore(plan), 'conflict', 'Prévia concorrente aceitou estado obsoleto');
      equal((await backup.inspect()).data, initial, 'Conflito alterou dados');
      return {rejectedDespiteEqualPayload: true};
    } finally { reviewed.backup.close(); reviewed = undefined; }
  },
  async backupAtomicRestore() {
    return use(recovery, async (backup, factory) => {
      const input = await encodeBackup(owner.userId, target);
      const wallet = await openIndexedDbWallets(factory);
      const budgets = await openIndexedDbBudgets(factory);
      try {
        await wallet.prepare(owner, attempt, date);
        await budgets.prepare(owner, budgetAttempt);
        const exported = await decodeBackup(owner.userId, await backup.export());
        equal(exported.modules.financeiro, initial, 'Tentativas apareceram no arquivo');
        await rejects(() => backup.preview(input), 'conflict', 'Aceitou tentativa não resolvida da carteira');
        await wallet.dismiss(owner, attempt);
        await rejects(() => backup.preview(input), 'conflict', 'Aceitou tentativa não resolvida do orçamento');
        await budgets.discard(owner, budgetAttempt);
        const plan = await backup.preview(input);
        // Abort after the transaction has already scheduled the preventive copy and wallet.
        const original = IDBObjectStore.prototype.put;
        try {
          IDBObjectStore.prototype.put = function (...args) {
            if (this.name === 'budgets') throw new DOMException('Quota fictícia', 'QuotaExceededError');
            return original.apply(this, args);
          };
          await rejects(() => backup.restore(plan), 'quota', 'A falha de gravação não abortou');
        } finally { IDBObjectStore.prototype.put = original; }
        equal((await backup.inspect()).data, initial, 'Falha deixou dados parcialmente gravados');
        check(!await backup.preventive(), 'Falha deixou cópia preventiva gravada');
        equal(await backup.readGeneration(), 0, 'Falha avançou a geração');
        plan.file.modules.financeiro.wallet.operations[0].amount = 1;
        equal(await backup.restore(plan), {generation: 1, alreadyRestored: false}, 'Confirmação não avançou');
        equal((await backup.inspect()).data, target, 'Resultado do restauro divergiu dos dados validados');
        equal((await backup.preventive()).data, initial, 'Cópia preventiva divergiu');
        equal(await backup.restore(plan), {generation: 1, alreadyRestored: true}, 'Repetiu restauração já confirmada');
        await use(recovery, async reconnected => {
          equal(await reconnected.restore(await reconnected.preview(input)),
            {generation: 1, alreadyRestored: true}, 'Reconexão repetiu restauração já confirmada');
        });
        equal((await decodeBackup(owner.userId, await backup.exportPreventive())).modules.financeiro, initial, 'Exportação preventiva');
        equal(await use(recovery, read => read.inspect().then(value => value.data), other), sibling, 'Outro contexto mudou');
        return {excludedAttempts: true, atomicAbort: true, generation: 1, duplicateWrites: 0, isolated: true};
      } finally { wallet.close(); budgets.close(); }
    });
  },
  async backupRejectOldGeneration() {
    const factory = at(recovery);
    const wallet = await openIndexedDbWallets(factory);
    const budgets = await openIndexedDbBudgets(factory);
    const previews = await openIndexedDbInstallmentPreviews(factory);
    try {
      const fresh = {...owner, generation: 1};
      equal((await wallet.find(fresh)).revision, initial.wallet.revision, 'Revisões da carteira não coincidem');
      equal((await budgets.find(fresh)).revision, initial.budget.revision, 'Revisões do orçamento não coincidem');
      equal((await previews.find(fresh)).revision, initial.preview.revision, 'Revisões de prévia não coincidem');
      for (const run of [
        () => wallet.dispatch(owner, operation, initial.wallet.revision, date), () => wallet.prepare(owner, attempt, date),
        () => wallet.confirm(owner, attempt, date), () => wallet.dismiss(owner, attempt), () => wallet.recover(owner),
        () => budgets.prepare(owner, budgetAttempt), () => budgets.confirm(owner, budgetAttempt, () => date),
        () => budgets.discard(owner, budgetAttempt), () => previews.save(owner, initial.preview.input, initial.preview.revision),
      ]) await rejects(run, 'conflict', 'Conexão nova aceitou comando de geração antiga');
      await record(recovery, 'readwrite', tx => tx.objectStore('wallets').put({...initial.wallet, ownerId: corrupt.userId, revision: 42}));
      const damaged = await record(recovery, 'readonly', tx => tx.objectStore('wallets').get(corrupt.userId));
      await use(recovery, async backup => {
        await rejects(async () => backup.preview(await encodeBackup(corrupt.userId, empty)), 'invalid-data', 'Aceitou estado corrompido');
        equal(await record(recovery, 'readonly', tx => tx.objectStore('wallets').get(corrupt.userId)), damaged, 'Substituiu estado incompatível');
      }, corrupt);
      return {equalRevisions: true, rejectedOldCommands: 9, corruptStatePreserved: true};
    } finally { wallet.close(); budgets.close(); previews.close(); }
  },
  async backupLargeHistory() {
    const name = 'ficticio-backup-multianual';
    const history = multiYearBackupFixture(owner.userId, 3000);
    return use(name, async backup => {
      await seed(name, history);
      const exported = await backup.export();
      equal((await decodeBackup(owner.userId, exported)).modules.financeiro, history, 'Exportação perdeu operações');
      await backup.restore(await backup.preview(await encodeBackup(owner.userId, target)));
      equal((await backup.preventive()).data, history, 'Cópia preventiva perdeu operações');
      equal((await decodeBackup(owner.userId, await backup.exportPreventive())).modules.financeiro, history,
        'Exportação da cópia preventiva perdeu operações');
      const recoveryPlan = await backup.previewPreventive();
      await backup.restore(recoveryPlan);
      equal((await backup.inspect()).data, history, 'Recuperação perdeu operações');
      await backup.restore(await backup.preview(await encodeBackup(owner.userId, target)));
      await backup.restore(await backup.preview(exported));
      equal((await backup.inspect()).data, history, 'Importação perdeu operações');
      return {operations: history.wallet.revision, bytes: new TextEncoder().encode(exported).length,
        exported: true, preventive: true, restored: true};
    });
  },
  async backupInvalidPreventive() {
    const name = 'ficticio-backup-copia-incompativel';
    return use(name, async backup => {
      await seed(name, initial);
      await backup.restore(await backup.preview(await encodeBackup(owner.userId, target)));
      const plan = await backup.preview(await encodeBackup(owner.userId, empty));
      const readControl = () => record(name, 'readonly', tx => tx.objectStore('backup-control').get(owner.userId));
      const control = await readControl();
      control.previous.data.wallet.ownerId = other.userId;
      await record(name, 'readwrite', tx => tx.objectStore('backup-control').put(control));
      equal((await backup.inspect()).data, target, 'Cópia inválida bloqueou inspeção ativa');
      equal((await decodeBackup(owner.userId, await backup.export())).modules.financeiro, target,
        'Cópia inválida afetou exportação ativa');
      for (const run of [() => backup.preventive(), () => backup.previewPreventive(), () => backup.exportPreventive(),
        () => backup.restore(plan)]) {
        const error = await rejects(run, 'invalid-data', 'Cópia incompatível foi aceita');
        check(error.message.includes('cópia preventiva é incompatível'), 'Mensagem específica ausente');
      }
      equal(await readControl(), control, 'Cópia incompatível foi alterada ou apagada');
      equal(await backup.readGeneration(), 1, 'Falha mudou a geração');
      return {activeExported: true, recoveryBlocked: true, invalidCopyPreserved: true, generation: 1};
    });
  },
  async recoverBackupAfterRestart() {
    return use(recovery, async backup => {
      const current = await backup.inspect();
      equal(current.generation, 1, 'Reinício perdeu geração');
      check(current.receipt?.id && current.receipt?.digest, 'Reinício perdeu o recibo');
      equal(current.data, target, 'Reinício perdeu dados restaurados');
      const plan = await backup.previewPreventive();
      equal(plan.file.modules.financeiro, initial, 'Reinício perdeu cópia preventiva');
      equal(await backup.restore(plan), {generation: 2, alreadyRestored: false}, 'Recuperação explícita falhou');
      equal((await backup.inspect()).data, initial, 'Recuperação não restaurou integralmente');
      equal((await backup.preventive()).data, target, 'Nova cópia preventiva não contém estado substituído');
      const clear = await backup.preview(await encodeBackup(owner.userId, empty));
      await backup.restore(clear);
      equal((await backup.inspect()).data, empty, 'Restauração de ausências ficou incompleta');
      return {receiptAfterRestart: true, recoveredGeneration: 2, emptyRestored: true};
    });
  },
};
