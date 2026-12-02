import {openIndexedDbInstallmentPreviews as openStore} from '/v2/src/modules/financeiro/infrastructure/indexeddb-installment-previews.ts';
import {readPersistentInstallmentPreview, savePersistentInstallmentPreview} from '/v2/src/modules/financeiro/application/persistent-installment-preview.ts';

const A = {userId: 'ficticio-a'};
const B = {userId: 'ficticio-b'};
const input = {totalCents: 10000, count: 3, firstDueDate: '2028-01-31'};
const changed = {...input, totalCents: 20000};
const database = 'nexo-v2';
const records = 'installment-previews';
const legacyDatabase = 'financas_offline_db';
const legacyKey = 'financas_app_state_v2';
let store;

function check(condition, message) {
  if (!condition) throw new Error(message);
}

function equal(actual, expected, message) {
  check(JSON.stringify(actual) === JSON.stringify(expected), message);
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

const cases = {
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

  async race({role, channelName}) {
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
        const saving = store.save(A, changed, 2);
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
      const saved = await store.save(A, input, 2);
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
      request.addEventListener('success', () => {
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

  async blockedAndVersionChange() {
    const guard = await rawOpen(database);
    let blockedRequest;
    try {
      // Force a native version-upgrade request while a raw connection refuses
      // to close. The injected factory changes only the requested version.
      await rejects(openStore({open(name) {
        blockedRequest = indexedDB.open(name, 2);
        return blockedRequest;
      }}), 'blocked');
      await rejects(store.find(A), 'closed');
      const aborted = new Promise(resolve => blockedRequest.addEventListener('error', () => resolve(blockedRequest.error.name)));
      guard.close();
      equal(await aborted, 'AbortError', 'Abertura rejeitada tentou avançar o esquema posteriormente');
    } finally { guard.close(); }
    store = await openStore();
    equal((await store.find(A)).revision, 4, 'Upgrade bloqueado alterou os dados');
    const newer = await rawOpen(database, 2);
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
  try { return {status: 'aprovado', details: await cases[name](arg)}; }
  catch (error) { return {status: 'reprovado', error: error.stack, cause: error.cause?.message}; }
};
