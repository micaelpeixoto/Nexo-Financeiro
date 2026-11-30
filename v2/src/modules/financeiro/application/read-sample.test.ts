import assert from 'node:assert/strict';
import test from 'node:test';
import {readSample, type SampleReader, type UserContext} from './read-sample.ts';
import type {Sample} from '../domain/sample.ts';

const userA: UserContext = {userId: 'teste-a'};
const userB: UserContext = {userId: 'teste-b'};
const sampleA: Sample = {ownerId: userA.userId, label: 'Amostra A'};
const sampleB: Sample = {ownerId: userB.userId, label: 'Amostra B'};

function fixture(samples: readonly Sample[] = [sampleA, sampleB]) {
  const calls: UserContext[] = [];
  const reader: SampleReader = {
    async findByUser(context) {
      calls.push(context);
      return samples.find(sample => sample.ownerId === context.userId);
    },
  };
  return {reader, calls};
}

test('consulta A retorna apenas a amostra A', async () => {
  const {reader} = fixture();
  assert.deepEqual(await readSample(userA, reader), {status: 'found', label: 'Amostra A'});
});

test('consulta B retorna apenas a amostra B', async () => {
  const {reader} = fixture();
  assert.deepEqual(await readSample(userB, reader), {status: 'found', label: 'Amostra B'});
});

test('consultas alternadas usam o contexto de cada chamada', async () => {
  const {reader, calls} = fixture();
  const results = [];
  for (const context of [userA, userB, userA, userB]) {
    results.push(await readSample(context, reader));
  }
  assert.deepEqual(results, ['Amostra A', 'Amostra B', 'Amostra A', 'Amostra B']
    .map(label => ({status: 'found', label})));
  assert.deepEqual(calls.map(context => context.userId), ['teste-a', 'teste-b', 'teste-a', 'teste-b']);
});

test('contexto desconhecido não recebe registros de A ou B', async () => {
  const {reader} = fixture();
  assert.deepEqual(await readSample({userId: 'teste-desconhecido'}, reader), {status: 'not-found'});
});

test('ausência de amostra para A tem resultado explícito', async () => {
  const {reader} = fixture([sampleB]);
  assert.deepEqual(await readSample(userA, reader), {status: 'not-found'});
});

test('o contrato recebe exatamente o contexto fornecido', async () => {
  const {reader, calls} = fixture();
  const context: UserContext = {userId: userB.userId};
  await readSample(context, reader);
  assert.equal(calls.length, 1);
  assert.strictEqual(calls[0], context);
});

test('a falha original do fornecedor é propagada após uma consulta bem-sucedida', async () => {
  const {reader} = fixture();
  const failure = new Error('Falha fictícia do fornecedor');
  const failingReader: SampleReader = {
    async findByUser(context) {
      if (context.userId === userB.userId) throw failure;
      return reader.findByUser(context);
    },
  };
  assert.deepEqual(await readSample(userA, failingReader), {status: 'found', label: 'Amostra A'});
  await assert.rejects(readSample(userB, failingReader), error => error === failure);
});

test('uma resposta incorreta do fornecedor não é exposta a outro contexto', async () => {
  const wrongReader: SampleReader = {
    async findByUser() {
      return sampleB;
    },
  };
  assert.deepEqual(await readSample(userA, wrongReader), {status: 'not-found'});
});
