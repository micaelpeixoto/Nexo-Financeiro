import assert from 'node:assert/strict';
import {test} from 'node:test';
import {BACKUP_BUDGET_LIMIT, BACKUP_LIMIT, BACKUP_NODE_LIMIT, BACKUP_WALLET_LIMIT, canonicalBackupJson, decodeBackup, encodeBackup, summarizeBackup, validateBackupData} from './backup.ts';
import {financialBackupFixture, multiYearBackupFixture} from './backup-fixture.ts';
import {reserveIndicator} from '../domain/reserve.ts';
import {projectWallet} from '../domain/wallet.ts';
import {monthlyWallet} from '../presentation/monthly-wallet.ts';

const owner = 'backup-ficticio';
const date = '2028-01-31T12:00:00.000Z';
const empty = {wallet: null, budget: null, preview: null};
const data = financialBackupFixture(owner);

test('B01/B13: preserva histórico, valores, vínculos e projeção financeira', async () => {
  const file = await decodeBackup(owner, await encodeBackup(owner, data, date));
  const recovered = file.modules.financeiro;
  assert.equal(canonicalBackupJson(recovered), canonicalBackupJson(data));
  const info = summarizeBackup(recovered);
  assert.deepEqual([info.free, info.reserve, info.goals[0].balance, info.patrimony], [161666, 30000, 14000, 205666]);
  assert.deepEqual([info.series, info.budgets, info.preview], [2, 2, true]);
  const wallet = projectWallet(recovered.wallet!.operations);
  const indicator = reserveIndicator(wallet.reserveEvents, '2028-01', 240000);
  assert.equal(indicator.net, 50000);
  assert.equal(indicator.percentage?.toFixed(2), '20.83');
  assert.equal(wallet.entries.find(entry => entry.operation.id === 'series/parcelas/1')?.operation.amount, 3334);
  assert.equal(wallet.entries.find(entry => entry.operation.id === 'series/parcelas/2')?.settlement, undefined);
});

test('R08-03: a fixture restaurada na data do piloto mostra o saldo disponível no mês atual', async () => {
  const today = '2026-12-11';
  const month = today.slice(0, 7);
  const fixture = financialBackupFixture(owner, undefined, today);
  const restored = (await decodeBackup(owner, await encodeBackup(owner, fixture))).modules.financeiro;
  assert.equal(restored.wallet!.operations[0].kind, 'opening');
  const wallet = projectWallet(restored.wallet!.operations);
  const current = monthlyWallet(wallet, month, today);
  assert.equal(current.timing, 'current');
  assert.equal(current.beforeReference, false);
  assert.deepEqual(current.confirmed, {free: 161666n, total: 205666n, reserve: 30000n, goals: 14000n});
  assert.equal(restored.budget!.changes[0].month, '2026-11');
  assert.equal(wallet.findEntry('series/recorrencia/1')?.operation.dueDate, '2027-01-11');
});

test('B01/B02: diferencia registro vazio de ausência e canoniza chaves, sem reordenar listas', async () => {
  const json = await encodeBackup(owner, {preview: null, wallet: null,
    budget: {ownerId: owner, schemaVersion: 1, revision: 0, changes: []}}, date);
  const file = await decodeBackup(owner, json);
  assert.equal(file.version, 1);
  assert.equal(file.modules.financeiro.wallet, null);
  assert.equal(file.modules.financeiro.budget?.revision, 0);
  assert.notEqual(json, await encodeBackup(owner, empty, date));
  assert.equal(canonicalBackupJson({z: [2, 1], a: 'ção'}), '{"a":"ção","z":[2,1]}');
  const {digest, ...payload} = file;
  const expected = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(canonicalBackupJson(payload)));
  assert.equal(digest, Buffer.from(expected).toString('hex'));
  assert.equal(await encodeBackup(owner, file.modules.financeiro, date), json);
});

test('B03/B04/B05: rejeita digest divergente, JSON incompleto e versão incompatível', async () => {
  const json = await encodeBackup(owner, data, date);
  await assert.rejects(decodeBackup(owner, json.replace(date, '2028-01-31T13:00:00.000Z')), /SHA-256/);
  await assert.rejects(decodeBackup(owner, '{'), /JSON/);
  await assert.rejects(decodeBackup(owner, '{}'), /Estrutura/);
  await assert.rejects(decodeBackup(owner, json.replace('"version":1', '"version":2')), /Versão/);
  await assert.rejects(decodeBackup(owner, json.replace('"financeiro":', '"incompatível":')), /Estrutura/);
});

test('B06: rejeita valores, IDs, vínculos, tentativas e campos inesperados', () => {
  const changed = (index: number, patch: object) => {
    const wallet = data.wallet!;
    return {...data, wallet: {...wallet, operations: wallet.operations.map((op, i) => i === index ? {...op, ...patch} : op)}};
  };
  assert.throws(() => validateBackupData(owner, changed(1, {amount: 1.5})));
  assert.throws(() => validateBackupData(owner, changed(1, {id: 'inicial'})));
  assert.throws(() => validateBackupData(owner, changed(2, {entryId: 'inexistente'})));
  assert.throws(() => validateBackupData(owner, changed(0, {unknown: true})));
  assert.throws(() => validateBackupData(owner, {...data, budget: {...data.budget,
    pending: {...data.budget!.changes[1], id: 'pendente', expectedRevision: 2}}}), /não confirmada/);
});

test('B07: rejeita tanto titularidade externa do envelope quanto interna de cada registro', async () => {
  await assert.rejects(decodeBackup('outro', await encodeBackup(owner, data, date)), /outro contexto/);
  for (const key of ['wallet', 'budget', 'preview'] as const) {
    await assert.rejects(encodeBackup(owner, {...data, [key]: {...data[key], ownerId: 'outro'}}, date));
  }
});

test('B20: limita bytes UTF-8, profundidade, quantidade de nós e tamanho do histórico', async () => {
  await assert.rejects(decodeBackup(owner, 'ç'.repeat(BACKUP_LIMIT / 2 + 1)), /8 MiB/);
  assert.throws(() => canonicalBackupJson(Array.from({length: BACKUP_NODE_LIMIT}, () => null)), /complexidade/);
  let deep: unknown = null;
  for (let i = 0; i < 26; i++) deep = [deep];
  assert.throws(() => canonicalBackupJson(deep), /complexidade/);
  assert.throws(() => validateBackupData(owner, {...data, wallet: {...data.wallet,
    operations: Array.from({length: BACKUP_WALLET_LIMIT + 1}, () => null)}}), /limite de operações/);
  assert.throws(() => validateBackupData(owner, {...data, budget: {...data.budget,
    changes: Array.from({length: BACKUP_BUDGET_LIMIT + 1}, () => null)}}), /limite de operações/);
});

test('F01: dez anos de pagamentos mantêm os registros e os vínculos em um backup íntegro', async () => {
  const history = multiYearBackupFixture(owner);
  const json = await encodeBackup(owner, history, date);
  const restored = (await decodeBackup(owner, json)).modules.financeiro;
  assert.equal(restored.wallet?.revision, 24_013);
  assert.ok(Buffer.byteLength(json) < BACKUP_LIMIT);
  assert.equal(canonicalBackupJson(restored), canonicalBackupJson(history));
  assert.deepEqual(restored.wallet?.operations.at(-1), {kind: 'settle', id: 'baixa-mensal-11999',
    entryId: 'despesa-mensal-11999', effectiveDate: '2037-12-31'});
});
