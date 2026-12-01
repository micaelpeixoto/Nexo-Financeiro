import assert from 'node:assert/strict';
import {test} from 'node:test';
import {MAX_CENTS, parseBRLCents} from '../../../shared/money/money.ts';
import {parseBrazilianDate} from '../../../shared/dates/civil-date.ts';
import {inMemoryInstallmentPreviews} from '../infrastructure/in-memory-installment-previews.ts';
import {readInstallmentPreview, saveInstallmentPreview, type InstallmentPreviewStore, type StoredInstallmentPreview} from './installment-preview.ts';

const ana = {userId: 'ficticio-a'};
const bia = {userId: 'ficticio-b'};
const january = {totalCents: parseBRLCents('100,00'), count: 3, firstDueDate: parseBrazilianDate('31/01/2028')};

test('consulta e gravação integram a divisão exata e o calendário civil', () => {
  const store = inMemoryInstallmentPreviews();
  const preview = saveInstallmentPreview(ana, january, store);
  assert.deepEqual(preview, [
    {amountCents: 3334, dueDate: '2028-01-31'},
    {amountCents: 3333, dueDate: '2028-02-29'},
    {amountCents: 3333, dueDate: '2028-03-31'},
  ]);
  assert.deepEqual(readInstallmentPreview(ana, store), preview);
});

test('contextos fictícios têm prévias separadas e instâncias novas iniciam vazias', () => {
  const store = inMemoryInstallmentPreviews();
  saveInstallmentPreview(ana, january, store);
  assert.equal(readInstallmentPreview(bia, store), undefined);
  saveInstallmentPreview(bia, {totalCents: 5, count: 3, firstDueDate: '2027-12-31'}, store);
  assert.deepEqual(readInstallmentPreview(bia, store)?.map(item => item.amountCents), [2, 2, 1]);
  assert.equal(readInstallmentPreview(ana, store)?.[0].amountCents, 3334);
  assert.deepEqual(readInstallmentPreview(bia, store)?.map(item => item.amountCents), [2, 2, 1]);
  assert.equal(readInstallmentPreview(ana, inMemoryInstallmentPreviews()), undefined);
});

test('resultado e dados fornecidos ficam isolados do estado interno mutável', () => {
  const store = inMemoryInstallmentPreviews();
  const input = {...january};
  const preview = saveInstallmentPreview(ana, input, store);
  input.count = 1;
  preview.pop();
  const snapshot = store.find(ana);
  assert.ok(snapshot);
  assert.equal(snapshot.ownerId, ana.userId);
  Object.assign(snapshot, {ownerId: bia.userId});
  Object.assign(snapshot.input, {totalCents: 1});
  assert.equal(readInstallmentPreview(ana, store)?.length, 3);
  assert.equal(readInstallmentPreview(ana, store)?.[0].amountCents, 3334);
});

test('fronteiras rejeitam contextos, dinheiro, quantidade e datas inválidos', () => {
  const store = inMemoryInstallmentPreviews();
  assert.throws(() => saveInstallmentPreview({userId: ' '}, january, store), TypeError);
  assert.throws(() => store.find({userId: ''}), TypeError);
  for (const input of [
    {...january, totalCents: MAX_CENTS + 1}, {...january, totalCents: 0}, {...january, count: 121},
    {...january, count: 1.5}, {...january, totalCents: 2}, {...january, firstDueDate: '2027-02-29'},
    {...january, firstDueDate: '9999-11-30'},
  ]) {
    assert.throws(() => saveInstallmentPreview(ana, input, store), RangeError);
    assert.throws(() => store.save(ana, input), RangeError);
  }
  assert.equal(readInstallmentPreview(ana, store), undefined);
});

test('entrada inválida não apaga a prévia anterior', () => {
  const store = inMemoryInstallmentPreviews();
  const previous = saveInstallmentPreview(ana, january, store);
  assert.throws(() => saveInstallmentPreview(ana, {...january, totalCents: -1}, store), RangeError);
  assert.deepEqual(readInstallmentPreview(ana, store), previous);
});

test('adaptador que devolve prévia válida de A para B tem a resposta rejeitada', () => {
  const store: InstallmentPreviewStore = {
    find: context => {
      assert.equal(context.userId, bia.userId);
      return {ownerId: ana.userId, input: january};
    },
    save: () => {},
  };
  assert.throws(() => readInstallmentPreview(bia, store), /não pertence ao contexto solicitado/);
});

test('titularidade é verificada antes de acessar os dados da prévia', () => {
  for (const owner of [{}, {ownerId: ''}, {ownerId: ' '}, {ownerId: 123}]) {
    const response = {
      ...owner,
      get input(): never { throw new Error('Acesso indevido aos dados'); },
    };
    const store: InstallmentPreviewStore = {
      find: () => response as unknown as StoredInstallmentPreview,
      save: () => {},
    };
    assert.throws(() => readInstallmentPreview(ana, store), {
      name: 'TypeError', message: /não identifica um proprietário válido/,
    });
  }
});

test('contrato injetado valida os valores e datas lidos do proprietário correto', () => {
  for (const input of [{...january, totalCents: NaN}, {...january, firstDueDate: '2027-02-29'}]) {
    const store: InstallmentPreviewStore = {
      find: () => ({ownerId: ana.userId, input}),
      save: () => {},
    };
    assert.throws(() => readInstallmentPreview(ana, store), RangeError);
  }
});

test('contrato injetado propaga falhas de leitura e de gravação', () => {
  const failure = new Error('Falha de teste do adaptador');
  const store: InstallmentPreviewStore = {
    find: () => {throw failure;},
    save: () => {throw failure;},
  };
  assert.throws(() => readInstallmentPreview(ana, store), error => error === failure);
  assert.throws(() => saveInstallmentPreview(ana, january, store), error => error === failure);
});
