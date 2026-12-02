import assert from 'node:assert/strict';
import test from 'node:test';
import {
  PreviewPersistenceError, readPersistentInstallmentPreview, savePersistentInstallmentPreview, validateExpectedRevision,
  validatePersistedPreview, type PersistedInstallmentPreview, type PersistentInstallmentPreviewStore,
} from './persistent-installment-preview.ts';
import {openIndexedDbInstallmentPreviews} from '../infrastructure/indexeddb-installment-previews.ts';

const context = {userId: 'teste-a'};
const input = {totalCents: 10000, count: 3, firstDueDate: '2028-01-31'};
const record: PersistedInstallmentPreview = {ownerId: context.userId, schemaVersion: 1, revision: 1, input};

function store(overrides: Partial<PersistentInstallmentPreviewStore> = {}): PersistentInstallmentPreviewStore {
  return {
    async find() { return record; },
    async save() { return record; },
    close() {},
    ...overrides,
  };
}

test('reutiliza centavos e datas aprovados para calcular a prévia persistida', async () => {
  const result = await readPersistentInstallmentPreview(context, store());
  assert.deepEqual(result, {revision: 1, installments: [
    {amountCents: 3334, dueDate: '2028-01-31'},
    {amountCents: 3333, dueDate: '2028-02-29'},
    {amountCents: 3333, dueDate: '2028-03-31'},
  ]});
  assert.equal(await readPersistentInstallmentPreview(context, store({async find() { return undefined; }})), undefined);
});

test('preserva a revisão esperada, o contexto explícito e os dados normalizados na escrita', async () => {
  const result = await savePersistentInstallmentPreview(context, input, 3, store({
    async save(scope, saved, expected) {
      assert.deepEqual(scope, context);
      assert.deepEqual(saved, input);
      assert.notEqual(saved, input);
      assert.equal(expected, 3);
      return {...record, revision: 4};
    },
  }));
  assert.deepEqual(result, {revision: 4, installments: [
    {amountCents: 3334, dueDate: '2028-01-31'},
    {amountCents: 3333, dueDate: '2028-02-29'},
    {amountCents: 3333, dueDate: '2028-03-31'},
  ]});
  await assert.rejects(savePersistentInstallmentPreview(context, input, 2, store()), {
    code: 'invalid-data',
    message: 'Revisão retornada após a gravação incompatível.',
  });
});

for (const [field, returnedInput] of [
  ['totalCents', {...input, totalCents: 20000}],
  ['count', {...input, count: 4}],
  ['firstDueDate', {...input, firstDueDate: '2028-02-29'}],
] as const) {
  test(`rejeita resposta de gravação com ${field} válido e divergente`, async () => {
    let saves = 0;
    const adapter = store({
      async find() { assert.fail('leitura compensatória inesperada'); },
      async save() {
        saves += 1;
        return {...record, input: returnedInput};
      },
      close() { assert.fail('encerramento compensatório inesperado'); },
    });
    await assert.rejects(savePersistentInstallmentPreview(context, input, 0, adapter), {code: 'integrity'});
    assert.equal(saves, 1);
  });
}

test('rejeita resposta que reutiliza a entrada alterada pelo adaptador', async () => {
  const requested = {...input};
  const adapter = store({
    async save(_scope, received) {
      assert.notEqual(received, requested);
      Object.assign(received, {totalCents: 20000});
      return {...record, input: received};
    },
  });
  await assert.rejects(savePersistentInstallmentPreview(context, requested, 0, adapter), {code: 'integrity'});
  assert.deepEqual(requested, input);
});

test('a escrita mantém a validação de titularidade e versão da resposta', async () => {
  const otherOwner = store({
    async save() {
      return {...record, ownerId: 'teste-b', get input(): never { throw new Error('entrada alheia acessada'); }};
    },
  });
  await assert.rejects(savePersistentInstallmentPreview(context, input, 0, otherOwner), {
    code: 'invalid-data',
    message: 'Titularidade da prévia incompatível com o contexto.',
  });
  const otherVersion = store({
    async save() { return Object.defineProperty({...record}, 'schemaVersion', {value: 2}); },
  });
  await assert.rejects(savePersistentInstallmentPreview(context, input, 0, otherVersion), {code: 'incompatible-version'});
});

test('conflito e falha operacional na escrita são propagados sem nova tentativa', async () => {
  for (const error of [
    new PreviewPersistenceError('conflict', 'conflito fictício'),
    new PreviewPersistenceError('storage-failure', 'falha fictícia'),
  ]) {
    let saves = 0;
    const adapter = store({
      async save() { saves += 1; throw error; },
    });
    await assert.rejects(savePersistentInstallmentPreview(context, input, 0, adapter), received => received === error);
    assert.equal(saves, 1);
  }
});

test('rejeita proprietário incompatível antes de acessar os dados', async () => {
  await assert.rejects(readPersistentInstallmentPreview({userId: 'teste-b'}, store({
    async find() {
      return {...record, get input(): never { throw new Error('entrada de outro proprietário foi acessada'); }};
    },
  })), {code: 'invalid-data'});
});

test('distingue versão de registro, revisão, valores e datas inválidos', () => {
  assert.throws(() => validatePersistedPreview({...record, schemaVersion: 2}, context.userId),
    {code: 'incompatible-version'});
  for (const revision of [0, -1, 1.5, Number.MAX_SAFE_INTEGER + 1, '1']) {
    assert.throws(() => validatePersistedPreview({...record, revision}, context.userId), {code: 'invalid-data'});
  }
  for (const badInput of [{...input, totalCents: 1.5}, {...input, count: 0}, {...input, firstDueDate: '2028-02-30'}]) {
    assert.throws(() => validatePersistedPreview({...record, input: badInput}, context.userId), {code: 'invalid-data'});
  }
  for (const revision of [-1, 0.5, NaN, Number.MAX_SAFE_INTEGER + 1]) {
    assert.throws(() => validateExpectedRevision(revision), {code: 'invalid-data'});
  }
  const normalized = validatePersistedPreview(record, context.userId);
  assert.notEqual(normalized, record);
  assert.notEqual(normalized.input, input);
});

test('entrada inválida não chega à escrita e falhas da leitura não se tornam ausência', async () => {
  const failingStore = store({
    async find() { throw new Error('falha operacional fictícia'); },
    async save() { assert.fail('escrita inesperada'); },
  });
  await assert.rejects(readPersistentInstallmentPreview(context, failingStore), /falha operacional fictícia/);
  await assert.rejects(savePersistentInstallmentPreview(context, input, -1, failingStore), {code: 'invalid-data'});
  await assert.rejects(savePersistentInstallmentPreview({userId: ' '}, input, 0, failingStore), {code: 'invalid-data'});
});

test('IndexedDB ausente ou bloqueado pela política do ambiente gera erro explícito', async () => {
  await assert.rejects(openIndexedDbInstallmentPreviews(null), {code: 'unavailable'});
  const denied = {open() {throw new DOMException('bloqueio fictício', 'SecurityError');}} as unknown as IDBFactory;
  await assert.rejects(openIndexedDbInstallmentPreviews(denied), {code: 'unavailable'});
});
