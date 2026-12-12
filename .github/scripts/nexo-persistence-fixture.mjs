import {openIndexedDbInstallmentPreviews as openStore} from '/v2/src/modules/financeiro/infrastructure/indexeddb-installment-previews.ts';
import {readPersistentInstallmentPreview, savePersistentInstallmentPreview} from '/v2/src/modules/financeiro/application/persistent-installment-preview.ts';

import {openIndexedDbBudgets} from '/v2/src/modules/financeiro/infrastructure/indexeddb-budgets.ts';
import {openIndexedDbWallets} from '/v2/src/modules/financeiro/infrastructure/indexeddb-wallets.ts';
import {projectWallet} from '/v2/src/modules/financeiro/domain/wallet.ts';
import {validateWalletConfirmation, walletAttemptStatus} from '/v2/src/modules/financeiro/application/wallet-store.ts';

const A = {userId: 'ficticio-a'};
const B = {userId: 'ficticio-b'};
const input = {totalCents: 10000, count: 3, firstDueDate: '2028-01-31'};
const changed = {...input, totalCents: 20000};
const database = 'nexo-v2';
const records = 'installment-previews';
const legacyDatabase = 'financas_offline_db';
const legacyKey = 'financas_app_state_v2';
let store;
let wallets;
const backupAvailable = (await fetch('/v2/src/modules/financeiro/application/backup.ts')).ok;
const currentVersion = backupAvailable ? 7 : 6;
const v6Url = '/cliente-v6/v2/src/modules/financeiro/infrastructure/';
async function openV6Target(factory) {
  const {openIndexedDbWallets: target} = backupAvailable ? await import(v6Url + 'indexeddb-wallets.ts') : {openIndexedDbWallets};
  return target(factory);
}
const walletDate = '2028-03-20';
const entry = {kind: 'entry', id: 'ficticio-despesa', description: 'Despesa fictícia', category: 'Despesas',
  amount: 50000, dueDate: '2028-02-12'};
const settlement = {kind: 'settle', id: 'ficticio-baixa', entryId: entry.id, effectiveDate: '2028-02-18'};
const refund = {kind: 'reverse', id: 'ficticio-reembolso', settlementId: settlement.id, amount: 10000,
  effectiveDate: '2028-03-03', reason: 'reembolso'};
const recoveredRefund = {ownerId: A.userId, schemaVersion: 1, expectedRevision: 3, submittedOn: walletDate,
  operation: {...refund, id: 'ficticio-recuperado'}};

function check(condition, message) {
  if (!condition) throw new Error(message);
}

function equal(actual, expected, message) {
  const canonical = value => JSON.stringify(value, (_key, item) =>
    item && typeof item === 'object' && !Array.isArray(item) ?
      Object.fromEntries(Object.keys(item).sort().map(key => [key, item[key]])) : item);
  check(canonical(actual) === canonical(expected), message);
}

async function rejects(operation, code, cause) {
  try { await operation; }
  catch (error) {
    equal(error.code, code, `Erro esperado ${code}, recebido ${error.code}: ${error.message}`);
    if (cause) equal(error.cause?.name, cause, 'Causa original divergente');
    return;
  }
  throw new Error(`A operação deveria rejeitar com ${code}`);
}

function rawOpen(name = database, version, upgrade) {
  return new Promise((resolve, reject) => {
    const request = version === undefined ? indexedDB.open(name) : indexedDB.open(name, version);
    if (upgrade) request.onupgradeneeded = () => upgrade(request.result);
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

async function rawRecord(mode, operation, name = database, table = records) {
  const db = await rawOpen(name);
  try {
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(table, mode);
      const request = operation(tx.objectStore(table));
      tx.oncomplete = () => resolve(request.result);
      tx.onabort = () => reject(tx.error);
    });
  } finally { db.close(); }
}

const concurrentUser = {userId: 'ficticio-recuperacao-concorrente'};
const concurrentAttempt = {ownerId: concurrentUser.userId, schemaVersion: 1, expectedRevision: 0,
  submittedOn: walletDate, operation: entry};

const budgetOwner = {userId: 'ficticio-orcamento'};
const budgetRequest = {id: 'ficticio-config', expectedRevision: 0, submittedOn: walletDate,
  month: '2028-03', scope: 'following', plan: {mode: 'fixed', values: {Despesas: 100, Lazer: 200, 'Reserva e Metas': 300}}};
const nextBudgetRequest = {...budgetRequest, id: 'ficticio-pendente', expectedRevision: 1};

const reserveOwner = {userId: 'ficticio-reserva'};
const v4db = 'ficticio-cliente-anterior';
const tablesV4 = [records, 'wallets', 'wallet-attempts', 'budgets'];
const openAt = name => ({open: (_, version) => indexedDB.open(name, version)});
const openingReserve = {id: 'inicial', kind: 'opening', amount: 100000, referenceDate: walletDate, confirmed: false};
const goal = {kind: 'goal-create', id: 'criar-meta', goalId: 'viagem', name: 'Viagem fictícia', target: 20000, effectiveDate: walletDate};
const funding = {kind: 'reserve-transfer', id: 'guardar-na-meta', goalId: goal.goalId, transfer: 'contribute',
  amount: 25000, effectiveDate: walletDate};
const purchase = {kind: 'goal-pay', id: 'compra-em-meta', goalId: goal.goalId, amount: 8000, effectiveDate: walletDate,
  entry: {...entry, id: 'compra-ficticia-em-meta', amount: 8000, dueDate: walletDate}};
const reserveAttempt = (operation, expectedRevision) => ({ownerId: reserveOwner.userId, schemaVersion: 2, submittedOn: walletDate,
  expectedRevision, operation});
const olderAttempt = {ownerId: reserveOwner.userId, schemaVersion: 1, submittedOn: walletDate, expectedRevision: 1, operation: entry};
const v4Record = {ownerId: reserveOwner.userId, schemaVersion: 1, revision: 1, operations: [openingReserve]};
const v4Preview = {ownerId: reserveOwner.userId, schemaVersion: 1, revision: 1, input};
const v4Budget = {ownerId: reserveOwner.userId, schemaVersion: 1, revision: 0, changes: []};
let oldWallet;
let openOldWallet;

const seriesUser = {userId: 'ficticio-series-ci'};
const seriesCreate = {kind: 'series-create', id: 'criar-palco', seriesId: 'fixture', mode: 'installments',
  ruleVersion: 1, category: 'Despesas', description: 'Compra fictícia', amount: 10001, count: 3, firstDueDate: '2028-01-31'};
const seriesAttempt = {ownerId: seriesUser.userId, schemaVersion: 3, expectedRevision: 0, submittedOn: walletDate, operation: seriesCreate};
const seriesPayment = {ownerId: seriesUser.userId, schemaVersion: 1, expectedRevision: 1, submittedOn: walletDate,
  operation: {kind: 'settle', id: 'pagar-fixture', entryId: 'series/fixture/1', effectiveDate: walletDate}};
const recurrenceUser = {userId: 'ficticio-recorrencia-ci'};
const recurrence = {kind:'series-create',id:'recorrencia-teste',seriesId:'recorrente',mode:'yearly',ruleVersion:1,
  category:'Lazer',description:'Anual fictícia',amount:12000,firstDueDate:'2028-02-29'};
const recurrenceAttempt = {ownerId:recurrenceUser.userId,schemaVersion:3,expectedRevision:0,submittedOn:walletDate,operation:recurrence};
const v5db = 'ficticio-series-v5';
let v5Wallet;
let openV5Wallet;
const v5Owner = {userId: 'ficticio-v5'};
const v5Record = {...v4Record, ownerId: v5Owner.userId};
const v5Attempt = {...olderAttempt, ownerId: v5Owner.userId};
const v5Preview = {...v4Preview, ownerId: v5Owner.userId};
const v5Budget = {...v4Budget, ownerId: v5Owner.userId};
const v5Url = '/cliente-v5/v2/src/modules/financeiro/infrastructure/';

const cases = {
  async prepareV5Client() {
    ({openIndexedDbWallets: openV5Wallet} = await import(v5Url + 'indexeddb-wallets.ts'));
    v5Wallet = await openV5Wallet(openAt(v5db));
    await v5Wallet.dispatch(v5Owner, openingReserve, 0, walletDate);
    await v5Wallet.prepare(v5Owner, v5Attempt, walletDate);
    await rawRecord('readwrite', s => s.put(v5Preview), v5db);
    await rawRecord('readwrite', s => s.put(v5Budget), v5db, 'budgets');
    const db = await rawOpen(v5db);
    try { equal(db.version, 5, 'Código oficial da base precisa abrir v5'); }
    finally { db.close(); }
  },
  async upgradeSeriesFromV5() {
    const wallet = await openV6Target(openAt(v5db));
    try {
      const db = await rawOpen(v5db);
      try {
        equal(db.version, 6, 'Upgrade não abriu v6');
        equal([...db.objectStoreNames].sort(), [...tablesV4].sort(), 'Coleções incompatíveis após upgrade');
      } finally { db.close(); }
      for (const [table, expected] of [[records,v5Preview],['budgets',v5Budget],['wallets',v5Record],['wallet-attempts',v5Attempt]]) {
        equal(await rawRecord('readonly', s => s.get(v5Owner.userId), v5db, table), expected, 'Upgrade alterou registros');
      }
      equal(await wallet.recover(v5Owner), {record:v5Record,attempt:v5Attempt}, 'Tentativa v5 não recuperada');
    } finally { wallet.close(); }
  },
  async rejectV5StaleWrite() {
    try {
      await rejects(v5Wallet.dispatch(v5Owner, entry, 1, walletDate), 'closed');
      await rejects(v5Wallet.confirm(v5Owner, v5Attempt, walletDate), 'closed');
      const {openIndexedDbBudgets: oldBudget} = await import(v5Url + 'indexeddb-budgets.ts');
      const {openIndexedDbInstallmentPreviews: oldPreview} = await import(v5Url + 'indexeddb-installment-previews.ts');
      for (const open of [openV5Wallet, oldBudget, oldPreview]) await rejects(open(openAt(v5db)), 'incompatible-version', 'VersionError');
      equal(await rawRecord('readonly', s => s.get(v5Owner.userId), v5db, 'wallets'), v5Record, 'Cliente v5 mudou a carteira');
    } finally { v5Wallet.close(); }
  },
  async abortAndBlockSeriesUpgrade() {
    const name = 'ficticio-series-abortada';
    const guard = await rawOpen(name, 5, db => tablesV4.forEach(table => db.createObjectStore(table, {keyPath:'ownerId'})));
    await rawRecord('readwrite', s => s.put(v5Record), name, 'wallets');
    let blocked;
    try {
      await rejects(openV6Target({open(_name,version) {
        blocked = indexedDB.open(name,version);
        return blocked;
      }}), 'blocked');
      const aborted = new Promise(resolve => blocked.addEventListener('error', () => resolve(blocked.error.name), {once:true}));
      guard.close();
      equal(await aborted, 'AbortError', 'Upgrade bloqueado avançou');
    } finally { guard.close(); }
    await rejects(openV6Target({open(_name,version) {
      const request = indexedDB.open(name,version);
      request.addEventListener('upgradeneeded', () =>
        request.transaction.objectStore('wallets').delete(v5Owner.userId).onsuccess = () => request.transaction.abort());
      return request;
    }}), 'storage-failure', 'AbortError');
    const db = await rawOpen(name,5);
    try { equal(db.version, 5, 'Versão mudou após aborto'); } finally { db.close(); }
    equal(await rawRecord('readonly',s => s.get(v5Owner.userId),name,'wallets'),v5Record,'Aborto perdeu dados');
  },
  async prepareSeriesAttempt() {
    await wallets.prepare(seriesUser, seriesAttempt, walletDate);
    equal(await wallets.find(seriesUser), undefined, 'Preparação criou compromisso confirmado');
    equal(await wallets.recover(B), {record:undefined,attempt:undefined}, 'Vazamento entre titulares');
  },
  async confirmSeriesFromOtherTab() {
    const response = await wallets.confirm(seriesUser, seriesAttempt, walletDate);
    equal(response.alreadyConfirmed,false,'Primeira confirmação entrou como repetição');
    equal(response.record.revision,1,'Criação composta deve avançar uma revisão');
    equal(projectWallet(response.record.operations).seriesTotals(seriesCreate.seriesId),
      {original:10001,current:10001,paid:0,pending:10001},'Série gravou parcelas parciais');
  },
  async abortSeriesPayment() {
    const original = IDBObjectStore.prototype.put;
    const confirmed = await wallets.find(seriesUser);
    equal((await wallets.confirm(seriesUser,seriesAttempt,walletDate)).alreadyConfirmed,true,'Resposta perdida não recuperada');
    await wallets.dismiss(seriesUser,seriesAttempt);
    await wallets.prepare(seriesUser,seriesPayment,walletDate);
    try {
      IDBObjectStore.prototype.put = function (...args) {
        if (this.name === 'wallets') throw new DOMException('quota fictícia','QuotaExceededError');
        return original.apply(this,args);
      };
      await rejects(wallets.confirm(seriesUser,seriesPayment,walletDate),'quota','QuotaExceededError');
      IDBObjectStore.prototype.put = function (...args) {
        const request = original.apply(this,args);
        if (this.name === 'wallets') request.addEventListener('success', () => this.transaction.abort(),{once:true});
        return request;
      };
      await rejects(wallets.confirm(seriesUser,seriesPayment,walletDate),'storage-failure');
    } finally { IDBObjectStore.prototype.put = original; }
    equal(await wallets.recover(seriesUser),{record:confirmed,attempt:seriesPayment},'Falha alterou carteira ou tentativa');
  },
  async prepareSeriesRecovery() {
    await wallets.prepare(recurrenceUser, recurrenceAttempt, walletDate);
    const state = await wallets.confirm(recurrenceUser, recurrenceAttempt, walletDate);
    await wallets.dismiss(recurrenceUser, recurrenceAttempt);
    for (let repeat = 0; repeat < 2; repeat++) {
      const projected = projectWallet((await wallets.find(recurrenceUser)).operations);
      equal(projected.commitments('2029-02-01','2029-02-28').map(e=>e.operation.dueDate),
        ['2029-02-28'],'Consulta anual incorreta ou duplicada');
      equal(projected.balance,0,'Consulta registrou uma baixa');
      equal(await wallets.find(recurrenceUser),state.record,'Consulta alterou a revisão');
    }
    equal((await wallets.recover(seriesUser)).attempt,seriesPayment,'Tentativa de baixa não foi preservada');
    await rejects(wallets.confirm(seriesUser,{...seriesPayment,operation:{...seriesPayment.operation,effectiveDate:'2028-03-01'}},walletDate),'conflict');
  },
  async recoverSeriesAfterRestart() {
    const wallet = await openIndexedDbWallets();
    try {
      const recurring = await wallet.find(recurrenceUser);
      const projected = projectWallet(recurring.operations);
      equal(projected.commitments('2032-02-01','2032-02-29').map(e=>e.operation.dueDate),
        ['2032-02-29'],'Reinício alterou recorrência bissexta');
      equal(recurring.revision,1,'Reinício criou nova revisão de recorrência');
      const recovered = await wallet.recover(seriesUser);
      equal(recovered.attempt,seriesPayment,'Reinício perdeu a tentativa');
      const paid = await wallet.confirm(seriesUser,seriesPayment,walletDate);
      equal(projectWallet(paid.record.operations).seriesTotals(seriesCreate.seriesId),
        {original:10001,current:10001,paid:3334,pending:6667},'Baixa duplicada ou incompleta');
      equal((await wallet.confirm(seriesUser,seriesPayment,walletDate)).alreadyConfirmed,true,'Repetição duplicou baixa');
      await wallet.dismiss(seriesUser,seriesPayment);
      equal((await wallet.recover(seriesUser)).attempt,undefined,'Tentativa não foi limpa');
    } finally { wallet.close(); }
  },
  async independentReserveContexts() {
    const wallet = await openIndexedDbWallets();
    const users = [{userId: 'ficticio-reserva-isolado-a'}, {userId: 'ficticio-reserva-isolado-b'}];
    try {
      for (const [index, user] of users.entries()) {
        const amount = index === 0 ? 8_000 : 1_500;
        await wallet.dispatch(user, openingReserve, 0, walletDate);
        for (const [revision, operation] of [[1, goal], [2, {...funding, amount}]]) {
          const attempt = {...reserveAttempt(operation, revision), ownerId: user.userId};
          await wallet.prepare(user, attempt, walletDate);
          await wallet.confirm(user, attempt, walletDate);
          await wallet.dismiss(user, attempt);
        }
      }
      const beforeB = await wallet.find(users[1]);
      const transfer = {...funding, id: 'meta-para-reserva', transfer: 'return-to-reserve', amount: 4_000};
      const attempt = {...reserveAttempt(transfer, 3), ownerId: users[0].userId};
      await wallet.prepare(users[0], attempt, walletDate);
      equal((await wallet.recover(users[1])).attempt, undefined, 'Tentativa apareceu no outro contexto');
      await wallet.confirm(users[0], attempt, walletDate);
      await wallet.dismiss(users[0], attempt);
      const a = projectWallet((await wallet.find(users[0])).operations);
      const b = projectWallet((await wallet.find(users[1])).operations);
      equal([a.goals[0].id, a.goals[0].balance, a.reserve], [goal.goalId, 4_000, 4_000], 'Saldo incorreto no contexto A');
      equal([b.goals[0].id, b.goals[0].balance, b.reserve], [goal.goalId, 1_500, 0], 'Saldo incorreto no contexto B');
      equal(await wallet.find(users[1]), beforeB, 'Histórico do outro contexto alterado');
    } finally { wallet.close(); }
  },

  async prepareV4Client() {
    ({openIndexedDbWallets: openOldWallet} = await import('/cliente-v4/v2/src/modules/financeiro/infrastructure/indexeddb-wallets.ts'));
    oldWallet = await openOldWallet(openAt(v4db));
    await oldWallet.dispatch(reserveOwner, openingReserve, 0, walletDate);
    await oldWallet.prepare(reserveOwner, olderAttempt, walletDate);
    await rawRecord('readwrite', table => table.put(v4Preview), v4db);
    await rawRecord('readwrite', table => table.put(v4Budget), v4db, 'budgets');
    equal((await oldWallet.find(reserveOwner)).revision, 1, 'Cliente anterior não carregou a carteira');
    const raw = await rawOpen(v4db);
    try { equal(raw.version, 4, 'O código anterior precisa abrir realmente v4'); }
    finally { raw.close(); }
  },

  async upgradeReserveFromV4() {
    // Preserve the original v4 → v5 native check with the real 02.5 client.
    const {openIndexedDbWallets: target} = await import(v5Url + 'indexeddb-wallets.ts');
    const newWallet = await target(openAt(v4db));
    try {
      equal(await newWallet.recover(reserveOwner), {record: v4Record, attempt: olderAttempt}, 'Migração alterou carteira ou tentativa');
      for (const [table, expected] of [[records, v4Preview], ['budgets', v4Budget], ['wallets', v4Record], ['wallet-attempts', olderAttempt]]) {
        equal(await rawRecord('readonly', store => store.get(reserveOwner.userId), v4db, table), expected, 'Migração regravou dados');
      }
      const raw = await rawOpen(v4db);
      try {
        equal(raw.version, 5, 'Migração não chegou à v5');
        equal([...raw.objectStoreNames].sort(), [...tablesV4].sort(), 'Migração alterou as coleções');
      } finally { raw.close(); }
      await newWallet.confirm(reserveOwner, olderAttempt, walletDate);
      await newWallet.dismiss(reserveOwner, olderAttempt);
      const request = reserveAttempt(goal, 2);
      await newWallet.prepare(reserveOwner, request, walletDate);
      await newWallet.confirm(reserveOwner, request, walletDate);
      equal((await newWallet.find(reserveOwner)).schemaVersion, 2, 'Formato novo não foi gravado');
    } finally { newWallet.close(); }
  },

  async rejectV4StaleWrite() {
    try {
      await rejects(oldWallet.dispatch(reserveOwner, entry, 1, walletDate), 'closed');
      await rejects(oldWallet.confirm(reserveOwner, olderAttempt, walletDate), 'closed');
      await rejects(openOldWallet(openAt(v4db)), 'incompatible-version', 'VersionError');
      equal((await rawRecord('readonly', table => table.get(reserveOwner.userId), v4db, 'wallets')).revision, 3,
        'Cliente antigo sobrescreveu a carteira');
    } finally { oldWallet.close(); }
  },

  async abortAndBlockReserveUpgrade() {
    const {openIndexedDbWallets: target} = await import(v5Url + 'indexeddb-wallets.ts');
    const name = 'ficticio-v4-abortada';
    const guard = await rawOpen(name, 4, db => tablesV4.forEach(table => db.createObjectStore(table, {keyPath: 'ownerId'})));
    await rawRecord('readwrite', table => table.put(v4Record), name, 'wallets');
    let upgrade;
    try {
      await rejects(target({open(nameIgnored, version) {
        upgrade = indexedDB.open(name, version);
        return upgrade;
      }}), 'blocked');
      const rejected = new Promise(resolve => upgrade.addEventListener('error', () => resolve(upgrade.error.name), {once: true}));
      guard.close();
      equal(await rejected, 'AbortError', 'A migração bloqueada avançou após o fechamento');
    } finally { guard.close(); }
    await rejects(target({open(nameIgnored, version) {
      const request = indexedDB.open(name, version);
      request.addEventListener('upgradeneeded', () => {
        const transaction = request.transaction;
        const removal = transaction.objectStore('wallets').delete(reserveOwner.userId);
        removal.onsuccess = () => transaction.abort();
      });
      return request;
    }}), 'storage-failure', 'AbortError');
    const stillV4 = await rawOpen(name, 4);
    try { equal(stillV4.version, 4, 'Migração abortada modificou a versão'); }
    finally { stillV4.close(); }
    equal(await rawRecord('readonly', table => table.get(reserveOwner.userId), name, 'wallets'), v4Record, 'Aborto perdeu saldo anterior');
    const invalid = name + '-incompativel';
    (await rawOpen(invalid, 4, db => tablesV4.forEach(table => db.createObjectStore(table,
      {keyPath: table === 'budgets' ? 'wrongKey' : 'ownerId'})))).close();
    await rejects(target(openAt(invalid)), 'incompatible-version');
    (await rawOpen(invalid, 4)).close();
  },

  async prepareReservePurchase() {
    const wallet = await openIndexedDbWallets();
    try {
      await wallet.dispatch(reserveOwner, openingReserve, 0, walletDate);
      for (const [revision, operation] of [[1, goal], [2, funding]]) {
        const attempt = reserveAttempt(operation, revision);
        await wallet.prepare(reserveOwner, attempt, walletDate);
        await wallet.confirm(reserveOwner, attempt, walletDate);
        await wallet.dismiss(reserveOwner, attempt);
      }
      await rejects(wallet.dispatch(reserveOwner, purchase, 3, walletDate), 'conflict');
      await wallet.prepare(reserveOwner, reserveAttempt(purchase, 3), walletDate);
      await rejects(wallet.dispatch(reserveOwner, entry, 3, walletDate), 'conflict');
      equal((await wallet.find(reserveOwner)).revision, 3, 'Preparação de compra alterou a carteira');
    } finally { wallet.close(); }
  },

  async confirmReservePurchaseFromOtherTab() {
    const wallet = await openIndexedDbWallets();
    const attempt = reserveAttempt(purchase, 3);
    try {
      const original = IDBObjectStore.prototype.put;
      IDBObjectStore.prototype.put = function (...args) {
        const result = original.apply(this, args);
        if (this.name === 'wallets') result.addEventListener('success', () => this.transaction.abort());
        return result;
      };
      try { await rejects(wallet.confirm(reserveOwner, attempt, walletDate), 'storage-failure'); }
      finally { IDBObjectStore.prototype.put = original; }
      equal((await wallet.recover(reserveOwner)).attempt, attempt, 'Aborto apagou tentativa');
      equal((await wallet.find(reserveOwner)).revision, 3, 'Aborto confirmou parcialmente a compra');
      const response = await wallet.confirm(reserveOwner, attempt, walletDate);
      const projection = projectWallet(validateWalletConfirmation(response.record, attempt).operations);
      equal([projection.balance, projection.savedInGoals, projection.patrimony, projection.movements.length, response.record.revision],
        [75000, 17000, 92000, 1, 4], 'Compra composta com efeito financeiro incorreto');
      await rejects(wallet.confirm(reserveOwner, reserveAttempt({...purchase, goalId: 'divergente'}, 3), walletDate), 'conflict');
      equal(await wallet.find({userId: 'ficticio-reserva-b'}), undefined, 'Operação apareceu em outro contexto');
      equal(await wallet.dismiss(reserveOwner, attempt), 'confirmed', 'Descarte desfez ou perdeu confirmação de outra aba');
    } finally { wallet.close(); }
  },

  async prepareReserveRecovery() {
    const wallet = await openIndexedDbWallets();
    try {
      await wallet.prepare(reserveOwner, reserveAttempt({...funding, id: 'apos-reinicio'}, 4), walletDate);
    } finally { wallet.close(); }
  },

  async recoverReserveAfterRestart() {
    const wallet = await openIndexedDbWallets();
    try {
      const attempt = reserveAttempt({...funding, id: 'apos-reinicio'}, 4);
      const recovered = await wallet.recover(reserveOwner);
      equal(recovered.attempt, attempt, 'Perdeu tentativa no reinício');
      equal(recovered.record.revision, 4, 'Reabertura confirmou automaticamente');
      let expired = false;
      try { await wallet.confirm(reserveOwner, attempt, () => '2028-03-21'); }
      catch (error) { expired = error.message.includes('data mudou'); }
      check(expired, 'A tentativa da véspera pôde ser confirmada');
      equal(await wallet.dismiss(reserveOwner, attempt), 'discarded', 'Descarte da tentativa vencida falhou');
      equal((await wallet.confirm(reserveOwner, reserveAttempt(purchase, 3), '2028-03-21')).alreadyConfirmed, true,
        'Compra já confirmada deixou de ser reconhecida');
      const close = reserveAttempt({id: 'encerrar-meta', kind: 'goal-close', effectiveDate: '2028-03-21',
        goalId: goal.goalId, status: 'completed', destination: 'reserve'}, 4);
      close.submittedOn = '2028-03-21';
      await wallet.prepare(reserveOwner, close, close.submittedOn);
      const result = await wallet.confirm(reserveOwner, close, close.submittedOn);
      equal(projectWallet(result.record.operations).reserve, 17000, 'Encerramento perdeu saldo restante');
      equal((await wallet.confirm(reserveOwner, reserveAttempt(purchase, 3), '2028-03-22')).alreadyConfirmed,
        true, 'Revisão posterior alterou a idempotência');
      await wallet.dismiss(reserveOwner, close);
      const reversal = reserveAttempt({id: 'devolver-compra', kind: 'reverse', settlementId: purchase.id, amount: 2000,
        reason: 'reembolso', effectiveDate: '2028-03-22', goalDestination: 'free'}, 5);
      reversal.submittedOn = '2028-03-22';
      await wallet.prepare(reserveOwner, reversal, reversal.submittedOn);
      const reversed = await wallet.confirm(reserveOwner, reversal, reversal.submittedOn);
      const view = projectWallet(reversed.record.operations);
      equal([view.patrimony, view.balance, view.reserve, view.goals[0].status], [94000, 77000, 17000, 'completed'],
        'Reembolso para o saldo livre reabriu a meta ou apurou valores incorretos');
      await wallet.dismiss(reserveOwner, reversal);
    } finally { wallet.close(); }
  },

  async migrateBudgetFromV3() {
    const name = 'ficticio-orcamento-v3';
    const tables = [records, 'wallets', 'wallet-attempts'];
    const prior = await rawOpen(name, 3, db => tables.forEach(table => db.createObjectStore(table, {keyPath: 'ownerId'})));
    prior.close();
    const preview = {ownerId: A.userId, schemaVersion: 1, revision: 1, input};
    const wallet = {ownerId: A.userId, schemaVersion: 1, revision: 2, operations: [entry, settlement]};
    const attempt = {...recoveredRefund, expectedRevision: 2};
    const samples = [preview, wallet, attempt];
    for (const [index, table] of tables.entries()) await rawRecord('readwrite', store => store.put(samples[index]), name, table);
    const budgets = await openIndexedDbBudgets({open: (_, version) => indexedDB.open(name, version)});
    try {
      equal((await budgets.find(A)).revision, 0, 'Orçamento inicial deve estar vazio');
      const raw = await rawOpen(name);
      try {
        equal(raw.version, currentVersion, 'Versão atual incorreta');
        equal([...raw.objectStoreNames].sort(), [...tables, 'budgets', ...(backupAvailable ? ['backup-control'] : [])].sort(), 'Conjuntos migrados divergentes');
      } finally { raw.close(); }
      for (const [index, table] of tables.entries()) {
        equal(await rawRecord('readonly', store => store.get(A.userId), name, table), samples[index], 'Dado anterior alterado no upgrade');
      }
    } finally { budgets.close(); }
  },

  async prepareBudgetAttempt() {
    const budgets = await openIndexedDbBudgets();
    try {
      const result = await budgets.prepare(budgetOwner, budgetRequest);
      equal(result.revision, 0, 'Preparação modificou histórico');
      equal(result.pending, budgetRequest, 'Identidade da tentativa alterada');
    } finally { budgets.close(); }
  },

  async confirmBudgetFromOtherTab() {
    const budgets = await openIndexedDbBudgets();
    try {
      equal((await budgets.find(budgetOwner)).pending, budgetRequest, 'Tentativa ausente na segunda aba');
      await rejects(budgets.prepare(budgetOwner, {...budgetRequest, id: 'ficticio-conflito-orcamento'}), 'conflict');
      const result = await budgets.confirm(budgetOwner, budgetRequest, () => walletDate);
      equal(result.changes, [budgetRequest], 'Segunda aba não confirmou operação');
      equal(result.pending, undefined, 'Confirmação deveria limpar tentativa atomicamente');
    } finally { budgets.close(); }
  },

  async repeatBudgetAndAbort() {
    const budgets = await openIndexedDbBudgets();
    try {
      const saved = await budgets.confirm(budgetOwner, budgetRequest, () => walletDate);
      equal(saved.revision, 1, 'Repetição duplicou o orçamento');
      await rejects(budgets.confirm(budgetOwner, {...budgetRequest, scope: 'month'}, () => walletDate), 'conflict');
      equal(await budgets.find(budgetOwner), saved, 'Conflito entre abas alterou o histórico');
      const original = IDBObjectStore.prototype.put;
      IDBObjectStore.prototype.put = function (...args) {
        const request = original.apply(this, args);
        if (this.name === 'budgets') request.addEventListener('success', () => this.transaction.abort());
        return request;
      };
      try { await rejects(budgets.prepare(budgetOwner, nextBudgetRequest), 'storage-failure'); }
      finally { IDBObjectStore.prototype.put = original; }
      equal(await budgets.find(budgetOwner), saved, 'Aborto alterou configuração ou tentativa');
      await budgets.prepare(budgetOwner, nextBudgetRequest);
    } finally { budgets.close(); }
  },

  async recoverBudgetAfterRestart() {
    const budgets = await openIndexedDbBudgets();
    try {
      const recovered = await budgets.find(budgetOwner);
      equal(recovered.changes, [budgetRequest], 'Leitura de recuperação alterou histórico');
      equal(recovered.pending, nextBudgetRequest, 'Tentativa ou ID se perdeu na reabertura');
      await rejects(budgets.confirm(budgetOwner, nextBudgetRequest, () => '2028-04-01'), 'historical-confirmation');
      equal(await budgets.find(budgetOwner), recovered, 'Virada do mês alterou tentativa ou histórico');
      equal(await budgets.confirm(budgetOwner, budgetRequest, () => '2028-04-01'), recovered,
        'Repetição histórica de operação confirmada afetou tentativa diferente');
      const again = await budgets.confirm(budgetOwner, nextBudgetRequest, () => walletDate);
      equal(again.changes, [budgetRequest, nextBudgetRequest], 'Recuperação não preservou o histórico');
      equal(await budgets.confirm(budgetOwner, nextBudgetRequest, () => walletDate), again, 'Recuperação repetida duplicou a alteração');
      equal((await budgets.find(B)).changes, [], 'Orçamento apareceu em outro contexto');
    } finally { budgets.close(); }
  },

  async stageCrossTabAttempt() {
    await wallets.prepare(concurrentUser, concurrentAttempt, walletDate);
  },
  async confirmCrossTabAttempt() {
    const result = await wallets.confirm(concurrentUser, concurrentAttempt, walletDate);
    equal(result.alreadyConfirmed, false, 'Primeira confirmação classificada como repetição');
    equal(result.record.revision, 1, 'Esperada uma única gravação');
    equal(await wallets.dismiss(concurrentUser, concurrentAttempt), 'confirmed', 'Confirmação ausente ao limpar tentativa');
  },
  async dismissCrossTabAttempt() {
    equal(await wallets.dismiss(concurrentUser, concurrentAttempt), 'confirmed', 'Descarte desatualizado omitiu confirmação da outra aba');
    const repeated = await wallets.confirm(concurrentUser, concurrentAttempt, walletDate);
    equal(repeated.alreadyConfirmed, true, 'Repetição não reconheceu confirmação da outra aba');
    equal(repeated.record.operations, [entry], 'Descarte ou repetição alterou o histórico financeiro');
  },
  async legacySeed() {
    const db = await rawOpen(legacyDatabase, 1, value => value.createObjectStore('kv'));
    db.close();
    await rawRecord('readwrite', table => table.put('sentinela fictícia', 'app_state_v2'), legacyDatabase, 'kv');
    localStorage.setItem(legacyKey, 'sentinela fictícia');
  },

  async legacyPreserved() {
    equal(localStorage.getItem(legacyKey), 'sentinela fictícia', 'localStorage do legado mudou');
    equal(await rawRecord('readonly', table => table.get('app_state_v2'), legacyDatabase, 'kv'),
      'sentinela fictícia', 'IndexedDB do legado mudou');
    if (indexedDB.databases) check(!(await indexedDB.databases()).some(db => db.name === database),
      'O banco V2 apareceu na origem legada');
  },

  async connect() { store = await openStore(); },
  async close() { store.close(); await rejects(store.find(A), 'closed'); },

  async missing() {
    equal(await store.find(A), undefined, 'Contexto novo deveria estar ausente');
  },

  async createRead() {
    const preview = await savePersistentInstallmentPreview(A, input, 0, store);
    equal(preview, {revision: 1, installments: [
      {amountCents: 3334, dueDate: '2028-01-31'},
      {amountCents: 3333, dueDate: '2028-02-29'},
      {amountCents: 3333, dueDate: '2028-03-31'},
    ]}, 'Primeira prévia incorreta');
    equal(await readPersistentInstallmentPreview(A, store), preview, 'Leitura não reproduziu a prévia');
    equal(Object.keys(await rawRecord('readonly', table => table.get(A.userId))).sort(),
      ['input', 'ownerId', 'revision', 'schemaVersion'], 'Foram persistidos campos além da entrada e metadados');
  },

  async update() {
    const saved = await store.save(A, changed, 1);
    equal(saved.revision, 2, 'Revisão não incrementada');
    equal(await store.find(A), saved, 'Gravação não confirmada');
  },

  async creationConflict() {
    await rejects(store.save(A, input, 0), 'conflict');
    equal((await store.find(A)).revision, 2, 'Criação sobrescreveu revisão anterior');
  },

  async race({role, channelName, wallet = false}) {
    const save = wallet
      ? () => wallets.dispatch(A, role === 'a' ? refund : {...refund, id: 'ficticio-concorrente'}, 2, walletDate)
      : () => store.save(A, role === 'a' ? input : changed, 2);
    const channel = new BroadcastChannel(channelName);
    const original = IDBObjectStore.prototype.put;
    try {
      if (role === 'b') {
        const ready = () => channel.postMessage('ready');
        const pulse = setInterval(ready, 100);
        try {
          await new Promise(resolve => {
            channel.onmessage = event => { if (event.data === 'hold') resolve(); };
            ready();
          });
        } finally { clearInterval(pulse); }
        const saving = save();
        channel.postMessage('queued');
        await rejects(saving, 'conflict');
        return 'conflito';
      }

      let queued = false;
      await new Promise(resolve => {
        channel.onmessage = event => {
          if (event.data === 'ready') resolve();
          if (event.data === 'queued') queued = true;
        };
      });
      let overlapped = false;
      IDBObjectStore.prototype.put = function (...args) {
        const request = original.apply(this, args);
        if (this.name === 'backup-control') return request;
        request.addEventListener('success', () => {
          channel.postMessage('hold');
          const deadline = performance.now() + 5000;
          // Test-only barrier. Enqueue a real request in each IDB callback until
          // the other tab confirms its readwrite transaction was requested.
          const hold = () => {
            if (queued) { overlapped = true; return; }
            if (performance.now() > deadline) { this.transaction.abort(); return; }
            this.get(A.userId).onsuccess = hold;
          };
          hold();
        });
        return request;
      };
      const saved = await save();
      check(overlapped, 'A segunda aba não enfileirou a escrita antes do commit da primeira');
      equal(saved.revision, 3, 'Somente uma escrita deve incrementar a revisão');
      return 'transações sobrepostas, revisão 3';
    } finally {
      IDBObjectStore.prototype.put = original;
      channel.close();
    }
  },

  async isolation() {
    equal(await store.find(B), undefined, 'B encontrou dados de A');
    await store.save(B, changed, 0);
    const firstA = await store.find(A);
    const resultB = await store.find(B);
    firstA.input.totalCents = 1;
    equal((await store.find(A)).input, input, 'Mutação de resultado alterou o armazenamento');
    equal(resultB, {ownerId: B.userId, schemaVersion: 1, revision: 1, input: changed}, 'Dados de B misturados');
  },

  async ownerMismatch() {
    const wrong = {ownerId: B.userId, schemaVersion: 1, revision: 1,
      get input() { throw new Error('Entrada de outro contexto acessada'); }};
    await rejects(readPersistentInstallmentPreview(A, {async find() { return wrong; }}), 'invalid-data');
  },

  async invalidRecords() {
    for (const value of [
      {input: {...input, totalCents: 1.5}},
      {input: {...input, firstDueDate: '2028-02-30'}},
      {schemaVersion: 2},
      {revision: 0},
      {revision: Number.MAX_SAFE_INTEGER + 1},
    ]) {
      const context = {userId: 'ficticio-invalido'};
      const record = {ownerId: context.userId, schemaVersion: 1, revision: 1, input, ...value};
      await rawRecord('readwrite', table => table.put(record));
      const code = value.schemaVersion ? 'incompatible-version' : 'invalid-data';
      await rejects(store.find(context), code);
      await rejects(store.save(context, input, 1), code);
      equal(await rawRecord('readonly', table => table.get(context.userId)), record, 'Registro inválido foi substituído');
    }
  },

  async revisionLimit() {
    const context = {userId: 'ficticio-limite'};
    const record = {ownerId: context.userId, schemaVersion: 1, revision: Number.MAX_SAFE_INTEGER, input};
    await rawRecord('readwrite', table => table.put(record));
    await rejects(store.save(context, changed, record.revision), 'invalid-data');
    equal(await store.find(context), record, 'Limite provocou alteração');
  },

  async transactionalAbort() {
    const previous = await store.find(A);
    const original = IDBObjectStore.prototype.put;
    let wrote = false;
    IDBObjectStore.prototype.put = function (...args) {
      const request = original.apply(this, args);
      if (this.name === records) request.addEventListener('success', () => {
        wrote = true;
        this.transaction.abort();
      });
      return request;
    };
    try { await rejects(store.save(A, changed, 3), 'storage-failure'); }
    finally { IDBObjectStore.prototype.put = original; }
    check(wrote, 'Cancelamento deveria ocorrer após sucesso da requisição put');
    equal(await store.find(A), previous, 'Cancelamento descartou a última revisão válida');
    return {put: 'success', transaction: 'abort', previousRevision: previous.revision, injected: true};
  },

  async confirmOnlyOnComplete() {
    const original = IDBDatabase.prototype.transaction;
    const events = [];
    let requestedDurability;
    IDBDatabase.prototype.transaction = function (...args) {
      if (args[1] === 'readwrite') requestedDurability = args[2]?.durability;
      const tx = original.apply(this, args);
      if (tx.mode === 'readwrite') tx.addEventListener('complete', () => events.push('complete'));
      return tx;
    };
    try {
      const saved = await store.save(A, changed, 3);
      events.push('resolved');
      equal(events, ['complete', 'resolved'], 'Gravação confirmada antes de complete');
      equal(saved.revision, 4, 'Gravação confirmada com revisão incorreta');
      equal(requestedDurability, 'strict', 'Durabilidade strict não solicitada');
      return {events, requestedDurability};
    } finally { IDBDatabase.prototype.transaction = original; }
  },

  async reopened() {
    equal(await store.find(A), {ownerId: A.userId, schemaVersion: 1, revision: 4, input: changed},
      'O registro de A não sobreviveu ao encerramento do navegador');
    equal((await store.find(B)).revision, 1, 'Registro de B ausente após reabertura');
  },

  async unavailable() {
    await rejects(openStore(null), 'unavailable');
    return {injected: true};
  },

  async quota() {
    const prior = await store.find(A);
    const put = IDBObjectStore.prototype.put;
    IDBObjectStore.prototype.put = () => { throw new DOMException('Quota simulada', 'QuotaExceededError'); };
    try { await rejects(store.save(A, input, 4), 'quota', 'QuotaExceededError'); }
    finally { IDBObjectStore.prototype.put = put; }
    equal(await store.find(A), prior, 'Falha de quota alterou estado confirmado');
    return {injected: true};
  },

  async migrateWalletSchema() {
    const migration = 'ficticio-migracao-v1';
    const v1 = await rawOpen(migration, 1, db => db.createObjectStore(records, {keyPath: 'ownerId'}));
    v1.close();
    const preview = {ownerId: A.userId, schemaVersion: 1, revision: 1, input};
    await rawRecord('readwrite', table => table.put(preview), migration);
    const factory = {open: (_, version) => indexedDB.open(migration, version)};
    const wallet = await openIndexedDbWallets(factory);
    const previews = await openStore(factory);
    try {
      equal(await previews.find(A), preview, 'Migração deixou de preservar a prévia v1');
      await wallet.dispatch(A, entry, 0, walletDate);
      equal(await previews.find(A), preview, 'Gravação da carteira alterou prévia');
      const db = await rawOpen(migration);
      try {
        equal(db.version, currentVersion, 'Versão atual incorreta');
        equal([...db.objectStoreNames].sort(), [...tablesV4, ...(backupAvailable ? ['backup-control'] : [])].sort(), 'Coleções pós-migração incorretas');
      } finally { db.close(); }
    } finally { previews.close(); wallet.close(); }
  },

  async migrateWalletFromV2() {
    const name = 'ficticio-migracao-v2';
    const v2 = await rawOpen(name, 2, db => {
      db.createObjectStore(records, {keyPath: 'ownerId'});
      db.createObjectStore('wallets', {keyPath: 'ownerId'});
    });
    v2.close();
    const preview = {ownerId: A.userId, schemaVersion: 1, revision: 1, input};
    const wallet = {ownerId: A.userId, schemaVersion: 1, revision: 2, operations: [entry, settlement]};
    await rawRecord('readwrite', table => table.put(preview), name);
    await rawRecord('readwrite', table => table.put(wallet), name, 'wallets');
    const factory = {open: (_, version) => indexedDB.open(name, version)};
    const legacy = await openStore(factory);
    const current = await openIndexedDbWallets(factory);
    try {
      equal(await legacy.find(A), preview, 'Migração v2 alterou a prévia');
      equal(await current.recover(A), {record: wallet, attempt: undefined}, 'Migração v2 alterou a carteira');
      const raw = await rawOpen(name);
      try {
        equal(raw.version, currentVersion, 'Versão atual incorreta');
        check(raw.objectStoreNames.contains('wallet-attempts'), 'Store da tentativa não criado');
      } finally { raw.close(); }
    } finally { legacy.close(); current.close(); }
  },

  async invalidWalletMigration() {
    const name = 'ficticio-migracao-incompativel-v1';
    const v1 = await rawOpen(name, 1, db => db.createObjectStore(records, {keyPath: 'different'}));
    v1.close();
    await rawRecord('readwrite', table => table.put({different: 'ficticio', value: 1}), name);
    await rejects(openIndexedDbWallets({open: (_, version) => indexedDB.open(name, version)}), 'incompatible-version');
    const stillV1 = await rawOpen(name);
    try {
      equal(stillV1.version, 1, 'Esquema incompatível avançou de versão');
      equal([...stillV1.objectStoreNames], [records], 'Migração incompatível criou outra coleção');
    } finally { stillV1.close(); }
    equal(await rawRecord('readonly', table => table.get('ficticio'), name), {different: 'ficticio', value: 1},
      'Migração incompatível alterou o dado original');
  },

  async connectWallet() { wallets = await openIndexedDbWallets(); },
  async closeWallet() { wallets.close(); await rejects(wallets.find(A), 'closed'); },

  async seedWallet() {
    const db = await rawOpen(database);
    try { equal(db.version, currentVersion, 'Versão atual incorreta'); }
    finally { db.close(); }
    equal(await wallets.find(A), undefined, 'Carteira nova deveria estar ausente');
    await wallets.dispatch(A, entry, 0, walletDate);
    const confirmed = await wallets.dispatch(A, settlement, 1, walletDate);
    // Discard the first result and repeat with the original revision and ID.
    equal(await wallets.dispatch(A, settlement, 1, walletDate), confirmed, 'Reenvio gerou um novo efeito');
    await rejects(wallets.dispatch(A, {...settlement, effectiveDate: '2028-02-19'}, 1, walletDate), 'conflict');
    equal(await wallets.find(B), undefined, 'O contexto B encontrou a carteira A');
    equal(projectWallet(confirmed.operations).balance, -50000, 'Saldo antes da concorrência');
  },

  async walletAbort() {
    const previous = await wallets.find(A);
    equal(previous.revision, 3, 'Concorrência deve criar uma única revisão da carteira');
    const original = IDBObjectStore.prototype.put;
    let wrote = false;
    IDBObjectStore.prototype.put = function (...args) {
      const request = original.apply(this, args);
      if (this.name === 'wallets') request.addEventListener('success', () => { wrote = true; this.transaction.abort(); });
      return request;
    };
    try {
      await rejects(wallets.dispatch(A, {...refund, id: 'ficticio-abortado'}, 3, walletDate), 'storage-failure');
    } finally { IDBObjectStore.prototype.put = original; }
    check(wrote, 'Abort da carteira não ocorreu após put');
    equal(await wallets.find(A), previous, 'Abort alterou o agregado anterior');
  },

  async walletReopened() {
    const current = await wallets.find(A);
    equal(current.revision, 3, 'Revisão da carteira mudou após reabrir o processo');
    equal(projectWallet(current.operations).balance, -40000, 'Carteira não persistiu com o mesmo perfil');
    equal(await wallets.find(B), undefined, 'Contexto B encontrou carteira indevida após reabertura');
    equal((await store.find(A)).revision, 4, 'Prévia não foi preservada após reabertura');
  },

  async prepareWalletRecovery() {
    const previous = await wallets.find(A);
    await wallets.prepare(A, recoveredRefund, walletDate);
    equal(await wallets.find(A), previous, 'Preparação produziu movimentação');
    equal(await wallets.recover(B), {record: undefined, attempt: undefined}, 'Outro contexto recebeu a tentativa');

    const original = IDBObjectStore.prototype.put;
    let wrote = false;
    IDBObjectStore.prototype.put = function (...args) {
      const request = original.apply(this, args);
      if (this.name === 'wallets') request.addEventListener('success', () => { wrote = true; this.transaction.abort(); });
      return request;
    };
    try { await rejects(wallets.confirm(A, recoveredRefund, walletDate), 'storage-failure'); }
    finally { IDBObjectStore.prototype.put = original; }
    check(wrote, 'Teste não interrompeu a confirmação após put');
    equal(await wallets.recover(A), {record: previous, attempt: recoveredRefund}, 'Abort perdeu a tentativa ou alterou a carteira');
  },

  async recoverWalletAttempt() {
    const before = await wallets.recover(A);
    equal(before.attempt, recoveredRefund, 'Tentativa não sobreviveu à reabertura');
    equal(walletAttemptStatus(before.record, before.attempt), 'pending', 'A reabertura confirmou a operação automaticamente');
    try {
      await wallets.confirm(A, recoveredRefund, '2028-03-02');
      throw new Error('Relógio anterior permitiu nova gravação com data futura');
    } catch (error) { check(error.message.includes('no futuro'), error.message); }
    equal(await wallets.recover(A), before, 'Recusa por data perdeu o rascunho ou alterou o saldo');
    // Ignore the response to simulate a confirmed write whose reply was lost.
    await wallets.confirm(A, recoveredRefund, walletDate);
    const second = await openIndexedDbWallets();
    try {
      const recovered = await second.recover(A);
      equal(walletAttemptStatus(recovered.record, recovered.attempt), 'confirmed', 'Confirmação persistida não reconciliada');
      const {record: repeated, alreadyConfirmed} = await second.confirm(A, recoveredRefund, '2028-03-02');
      check(alreadyConfirmed, 'Confirmação anterior não foi informada');
      equal(validateWalletConfirmation(repeated, recoveredRefund, before.record), recovered.record, 'Nova confirmação duplicou o efeito');
      equal(repeated.revision, 4, 'Revisão deveria avançar uma única vez');
      equal(projectWallet(repeated.operations).balance, -30000, 'Saldo após recuperação diverge');
      equal(await second.dismiss(A, recoveredRefund), 'confirmed', 'Descarte omitiu a confirmação concorrente');
      equal(await wallets.dismiss(A, recoveredRefund), 'confirmed', 'Outra conexão não reconheceu operação já concluída');
      equal((await wallets.confirm(A, recoveredRefund, walletDate)).alreadyConfirmed, true, 'Confirmação repetida deveria reconhecer o histórico');
      equal(await second.recover(A), {record: repeated, attempt: undefined}, 'Limpeza da tentativa alterou a carteira');
    } finally { second.close(); }
  },

  async walletRecoveryConflict() {
    const pending = {...recoveredRefund, expectedRevision: 4, operation: {...refund, id: 'ficticio-conflito-recuperacao'}};
    await wallets.prepare(A, pending, walletDate);
    const altered = {...pending, operation: {...pending.operation, amount: 1}};
    await rejects(wallets.confirm(A, altered, walletDate), 'conflict');
    await rejects(wallets.dismiss(A, altered), 'conflict');
    const concurrent = {...entry, id: 'ficticio-operacao-concorrente'};
    const record = await wallets.dispatch(A, concurrent, 4, walletDate);
    const state = await wallets.recover(A);
    equal(walletAttemptStatus(state.record, state.attempt), 'conflict', 'Revisão concorrente não identificada');
    await rejects(wallets.confirm(A, pending, walletDate), 'conflict');
    equal(await wallets.recover(A), state, 'Conflito alterou a carteira ou a tentativa');
    await wallets.dismiss(A, pending);
    equal(await wallets.recover(A), {record, attempt: undefined}, 'Descarte alterou a carteira');
  },

  async blockedAndVersionChange() {
    const guard = await rawOpen(database);
    let blockedRequest;
    try {
      // Force a native version-upgrade request while a raw connection refuses
      // to close. The injected factory changes only the requested version.
      await rejects(openStore({open(name) {
        blockedRequest = indexedDB.open(name, guard.version + 1);
        return blockedRequest;
      }}), 'blocked');
      await rejects(store.find(A), 'closed');
      const aborted = new Promise(resolve => blockedRequest.addEventListener('error', () => resolve(blockedRequest.error.name)));
      guard.close();
      equal(await aborted, 'AbortError', 'Abertura rejeitada tentou avançar o esquema posteriormente');
    } finally { guard.close(); }
    store = await openStore();
    equal((await store.find(A)).revision, 4, 'Upgrade bloqueado alterou os dados');
    const newer = await rawOpen(database, guard.version + 1);
    newer.close();
    await rejects(store.find(A), 'closed');
    await rejects(openStore(), 'incompatible-version');
    equal((await rawRecord('readonly', table => table.get(A.userId))).revision, 4, 'Versão incompatível alterou o banco');

    const schema = await rawOpen('ficticio-incompativel', 1, value =>
      value.createObjectStore(records, {keyPath: 'otherKey'}));
    schema.close();
    await rejects(openStore({open: (_, version) => indexedDB.open('ficticio-incompativel', version)}),
      'incompatible-version');
    const preserved = await rawOpen('ficticio-incompativel');
    equal(preserved.transaction(records).objectStore(records).keyPath, 'otherKey', 'Esquema incompatível foi recriado');
    preserved.close();
    return {requestedVersionInjected: true, events: ['blocked', 'versionchange', 'abort']};
  },
};

globalThis.nexoPersistenceTest = async (name, arg) => {
  try {
    const reportCase = name.startsWith('reports') ? (await import('/.github/scripts/nexo-reports-fixture.mjs')).reportCases[name] : undefined;
    const run = reportCase ?? cases[name] ?? (backupAvailable ? (await import('/.github/scripts/nexo-backup-fixture.mjs')).backupCases[name] : undefined);
    return {status: 'aprovado', details: await run(arg)};
  }
  catch (error) { return {status: 'reprovado', error: error.stack, cause: error.cause?.message}; }
};
