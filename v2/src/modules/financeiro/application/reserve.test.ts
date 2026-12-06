import {test} from 'node:test';
import assert from 'node:assert/strict';
import {applyWalletOperation, validateWalletAttempt, validateWalletConfirmation, validateWalletRecord,
  validateWalletRecovery, walletAttemptStatus, type WalletAttempt, type WalletRecord} from './wallet-store.ts';
import {projectWallet, type WalletOperation} from '../domain/wallet.ts';
import {projectBudget} from '../domain/budget.ts';
import {reserveIndicator} from '../domain/reserve.ts';
import {MAX_CENTS} from '../../../shared/money/money.ts';

const context = {userId: 'teste-a'};
const date = '2028-01-31';
const next = '2028-02-01';
const opening: WalletOperation = {id: 'saldo', kind: 'opening', amount: 100_000, referenceDate: date, confirmed: false};
const create: WalletOperation = {id: 'criar', kind: 'goal-create', goalId: 'meta', name: 'Viagem', target: 50_000,
  effectiveDate: date};
const deposit: WalletOperation = {id: 'guardar', kind: 'reserve-transfer', transfer: 'save', amount: 30_000, effectiveDate: date};
const contribute: WalletOperation = {id: 'aporte', kind: 'reserve-transfer', transfer: 'contribute', amount: 10_000, goalId: 'meta', effectiveDate: date};
const withdrawal: WalletOperation = {id: 'resgate', kind: 'reserve-transfer', transfer: 'withdraw', amount: 5_000, effectiveDate: date};
const entry = {id: 'compra', kind: 'entry', category: 'Lazer', description: 'Compra fictícia', amount: 6_000, dueDate: date} as const;
const buy = {kind: 'goal-pay', id: 'pagar', effectiveDate: date, entry, amount: 6_000, goalId: 'meta'} as const;
const refund = {kind: 'reverse', id: 'reembolso', settlementId: buy.id, reason: 'reembolso', amount: 2_000,
  effectiveDate: next, goalDestination: 'goal'} as const;

function append(record: WalletRecord | undefined, operation: WalletOperation, today = date) {
  return applyWalletOperation(context, record, operation, record?.revision ?? 0, today).record;
}
function ledger(...operations: WalletOperation[]) {
  return operations.reduce<WalletRecord | undefined>((record, operation) =>
    append(record, operation, 'effectiveDate' in operation ? operation.effectiveDate : date), undefined)!;
}
function view(...operations: WalletOperation[]) { return projectWallet(ledger(...operations).operations); }

test('R01: aporte à reserva conserva patrimônio sem baixa ou despesa', () => {
  const result = view(opening, deposit);
  assert.deepEqual([result.balance, result.reserve, result.patrimony, result.movements.length], [70_000, 30_000, 100_000, 0]);
});

test('R02–R03: resgate cabe integralmente na origem e nunca cria receita', () => {
  const result = view(opening, deposit, withdrawal);
  assert.deepEqual([result.balance, result.reserve, result.patrimony, result.income], [75_000, 25_000, 100_000, 0]);
  assert.throws(() => view(opening, deposit, withdrawal, {...withdrawal, id: 'acima', amount: 25_001}), /saldo disponível/);
  assert.equal(view(opening, deposit, withdrawal, {...withdrawal, id: 'exato', amount: 25_000}).reserve, 0);
});

test('R04: aporte direto pode superar alvo, edição preserva histórico e meta continua ativa', () => {
  const result = view(opening, create, {...contribute, amount: 60_000},
    {...create, id: 'editar', kind: 'goal-edit', target: 55_000, name: 'Viagem em família', dueDate: next});
  assert.deepEqual(result.goals[0], {id: 'meta', name: 'Viagem em família', target: 55_000, dueDate: next,
    balance: 60_000, status: 'active'});
  assert.equal(result.reserveEvents.length, 3);
  assert.throws(() => view(opening, create, {...create, id: 'nova', goalId: 'outra', target: 0}));
});

test('R05: realocação nos dois sentidos conserva o patrimônio e o líquido mensal', () => {
  const result = view(opening, deposit, create, contribute,
    {id: 'alocar', kind: 'reserve-transfer', transfer: 'allocate', goalId: 'meta', amount: 4_000, effectiveDate: date},
    {id: 'devolver', kind: 'reserve-transfer', transfer: 'return-to-reserve', goalId: 'meta', amount: 1_000, effectiveDate: date});
  assert.deepEqual([result.balance, result.reserve, result.savedInGoals, result.patrimony], [60_000, 27_000, 13_000, 100_000]);
  assert.equal(reserveIndicator(result.reserveEvents, '2028-01', 100_000).net, 40_000);
});

test('R06: compra composta avança revisão uma vez e gera uma única saída para carteira e orçamento', () => {
  const previous = ledger(opening, create, contribute);
  const result = append(previous, buy);
  const wallet = projectWallet(result.operations);
  assert.equal(result.revision, previous.revision + 1);
  assert.deepEqual([wallet.balance, wallet.savedInGoals, wallet.patrimony, wallet.movements.length, wallet.entries.length],
    [90_000, 4_000, 94_000, 1, 1]);
  assert.equal(projectBudget(result.operations, '2028-01', date).pillars.Lazer.realized, 6_000);
  assert.equal(reserveIndicator(wallet.reserveEvents, '2028-01', 0).net, 10_000);
  assert.throws(() => append(previous, {...buy, amount: 1}), /incompatíveis/);
});

test('R06: pagamento integral quita o comprometido e o reembolso afeta somente o mês efetivo', () => {
  const original = ledger(opening, create, contribute, entry);
  assert.equal(projectBudget(original.operations, '2028-01', date).pillars.Lazer.committed, 6_000);
  const paid = append(original, {kind: 'goal-pay', id: buy.id, amount: buy.amount, effectiveDate: date,
    goalId: create.goalId, entryId: entry.id});
  assert.equal(projectBudget(paid.operations, '2028-01', date).pillars.Lazer.committed, 0);
  const result = append(paid, refund, next);
  assert.equal(projectBudget(result.operations, '2028-01', next).pillars.Lazer.realized, 6_000);
  assert.equal(projectBudget(result.operations, '2028-02', next).pillars.Lazer.realized, -2_000);
  assert.equal(projectWallet(result.operations).goals[0].balance, 6_000);
  assert.equal(reserveIndicator(projectWallet(result.operations).reserveEvents, '2028-02', 0).net, 0);
});

test('bloqueia desfazimento genérico e reversão sem destino em pagamento de meta', () => {
  const paid = ledger(opening, create, contribute, buy);
  assert.throws(() => append(paid, {kind: 'undo', id: 'desfazer', settlementId: buy.id}), /vinculada/);
  assert.throws(() => append(paid, {...refund, goalDestination: undefined}, next), /destino/);
  assert.throws(() => append(paid, {...refund, goalDestination: 'reserve'}, next), /meta original/);
  assert.throws(() => append(paid, {...refund, effectiveDate: '2028-01-30'}), /anteceder/);
  assert.throws(() => append(paid, refund, date), /futuro/);
  assert.throws(() => append(append(paid, refund, next), {...refund, id: 'excesso', amount: 4_001}, next), /excede/);
  const ordinary = ledger(opening, entry, {id: 'baixa', kind: 'settle', entryId: entry.id, effectiveDate: date});
  assert.equal(projectWallet(append(ordinary, {id: 'undo', kind: 'undo', settlementId: 'baixa'}).operations).patrimony, 100_000);
});

test('R07: encerrar exige destino, zera a meta sem perda e mantém estado terminal', () => {
  const close = {id: 'encerrar', kind: 'goal-close', effectiveDate: date, goalId: 'meta', status: 'completed'} as const;
  const record = ledger(opening, create, contribute);
  assert.throws(() => append(record, close), /destino/);
  for (const destination of ['reserve', 'free'] as const) {
    const ended = append(record, {...close, destination, status: destination === 'free' ? 'cancelled' : 'completed'});
    const result = projectWallet(ended.operations);
    assert.deepEqual([result.savedInGoals, result.reserve, result.patrimony], [0, destination === 'reserve' ? 10_000 : 0, 100_000]);
    assert.equal(reserveIndicator(result.reserveEvents, '2028-01', 0).net, destination === 'free' ? 0 : 10_000);
    assert.throws(() => append(ended, {...create, id: 'editar-fechada', kind: 'goal-edit'}), /ativa/);
    assert.throws(() => append(ended, {...close, id: 'segunda-conclusão'}), /ativa/);
  }
  assert.equal(view(opening, create, close).goals[0].status, 'completed');
});

test('reembolso de meta fechada tem destino escolhido e não reabre a meta', () => {
  const closed = ledger(opening, create, contribute, buy,
    {id: 'fechar', kind: 'goal-close', goalId: 'meta', effectiveDate: date, status: 'completed', destination: 'free'});
  assert.throws(() => append(closed, refund, next), /encerrada/);
  for (const destination of ['reserve', 'free'] as const) {
    const result = projectWallet(append(closed, {...refund, goalDestination: destination}, next).operations);
    assert.equal(result.goals[0].status, 'completed');
    assert.equal(result.goals[0].balance, 0);
    assert.equal(result.patrimony, 96_000);
    assert.equal(result.reserve, destination === 'reserve' ? 2_000 : 0);
    assert.equal(reserveIndicator(result.reserveEvents, '2028-02', 0).net, 0);
  }
});

test('R08–R09: percentual usa receita líquida, sem piso no líquido nem teto de 100%', () => {
  const salary = {...entry, id: 'receita', category: 'Salário', amount: 100_000} as const;
  const record = ledger(opening, salary, {id: 'receber', kind: 'settle', entryId: salary.id, effectiveDate: date},
    {id: 'estornar', kind: 'reverse', settlementId: 'receber', amount: 10_000, reason: 'estorno', effectiveDate: date},
    deposit, {...withdrawal, amount: 12_000});
  const result = projectWallet(record.operations);
  assert.deepEqual(reserveIndicator(result.reserveEvents, '2028-01', projectBudget(record.operations, '2028-01', date).revenue),
    {net: 18_000, percentage: 20});
  assert.deepEqual(reserveIndicator(result.reserveEvents, '2028-01', 0), {net: 18_000, percentage: undefined});
  assert.equal(reserveIndicator(result.reserveEvents, '2028-01', 9_000).percentage, 200);
  const feb = append(record, {...withdrawal, id: 'fev', amount: 18_000, effectiveDate: next}, next);
  assert.deepEqual(reserveIndicator(projectWallet(feb.operations).reserveEvents, '2028-02', 90_000), {net: -18_000, percentage: -20});
});

test('R10: centavos, limites, valores inválidos e saldos livres negativos', () => {
  const one = {...deposit, amount: 2};
  const result = view({...opening, amount: 5}, one, {...one, id: 'segundo'}, {...one, id: 'terceiro', amount: 1});
  assert.equal(result.reserve, 5);
  assert.equal(result.balance, 0);
  assert.equal(view({...opening, amount: MAX_CENTS}, {...deposit, amount: MAX_CENTS}).reserve, MAX_CENTS);
  for (const amount of [0, -1, 1.25, MAX_CENTS + 1, '10'] as const) {
    assert.throws(() => view(opening, {...deposit, amount: amount as number}));
  }
  const negative = ledger(opening, deposit, {...opening, id: 'redução', amount: 1, confirmed: true});
  assert.equal(projectWallet(negative.operations).balance, -29_999);
  assert.equal(projectWallet(negative.operations).reserve, 30_000);
  assert.throws(() => append(negative, {...deposit, id: 'novo'}), /saldo disponível/);
  assert.throws(() => append(negative, {...opening, id: 'referência', referenceDate: next, confirmed: true}, next), /sobrepõe/);
});

test('identificadores internos de compra e meta não podem colidir com operações ou outros vínculos', () => {
  const before = ledger(opening, create, contribute);
  assert.throws(() => append(before, {...buy, entry: {...entry, id: 'saldo'}}), /repetido/);
  assert.throws(() => append(before, {...buy, entry: {...entry, id: buy.id}}), /repetido/);
  assert.throws(() => append(before, {...buy, id: create.goalId}), /repetido/);
  assert.throws(() => append(append(before, buy), {...deposit, id: entry.id}), /repetido/);
});

test('R11–R12: reconhecimento após outra revisão exige mesmo conteúdo, data e posição', () => {
  const before = ledger(opening, create, contribute);
  const request: WalletAttempt = {ownerId: context.userId, schemaVersion: 2, expectedRevision: before.revision,
    submittedOn: date, operation: buy};
  const confirmed = append(before, buy);
  const later = append(confirmed, {...deposit, effectiveDate: next}, next);
  assert.equal(walletAttemptStatus(later, request), 'confirmed');
  assert.deepEqual(validateWalletConfirmation(later, request, before), later);
  assert.equal(applyWalletOperation(context, later, buy, before.revision, next).changed, false);
  assert.equal(walletAttemptStatus(later, {...request, operation: {...buy, goalId: 'divergente'}}), 'conflict');
  assert.throws(() => applyWalletOperation(context, later, {...buy, goalId: 'divergente'}, before.revision, next), /diferentes/);
  assert.throws(() => append(before, buy, next), /data mudou/);
  assert.equal(validateWalletRecovery({record: before, attempt: request}, context.userId).details?.entry?.id, entry.id);
  assert.throws(() => validateWalletConfirmation(later, {...request, expectedRevision: 1}, before));
});

test('R13–R14: preserva formato 1, recusa dados da reserva nesse formato e valida titularidade', () => {
  const old = ledger(opening, entry);
  const oldAttempt = {ownerId: context.userId, schemaVersion: 1, expectedRevision: 1, submittedOn: date, operation: entry};
  assert.deepEqual(validateWalletRecord(old, context.userId), old);
  assert.deepEqual(validateWalletAttempt(oldAttempt, context.userId), oldAttempt);
  assert.throws(() => validateWalletAttempt(oldAttempt, 'teste-b'), /Titularidade/);
  assert.throws(() => validateWalletRecord(old, 'teste-b'), /Titularidade/);
  assert.throws(() => validateWalletRecord({...ledger(opening, create), schemaVersion: 1}, context.userId), /formato/);
});

test('R15: aportes não alteram a divisão 50/30/20 sobre receitas efetivas', () => {
  const income = {...entry, id: 'receita', category: 'Salário', amount: 240_000} as const;
  const record = ledger({...opening, amount: 35_000}, income,
    {id: 'receber', kind: 'settle', entryId: income.id, effectiveDate: date}, deposit);
  const result = projectBudget(record.operations, '2028-01', date, {mode: 'percent',
    values: {Despesas: 5000, Lazer: 3000, 'Reserva e Metas': 2000}});
  assert.deepEqual(Object.values(result.pillars).map(row => row.planned), [120_000, 72_000, 48_000]);
  assert.equal(result.total.realized, 0);
});

test('R01: revisão de encerramento usa o saldo validado na revisão original', () => {
  const previous = ledger(opening, create, contribute);
  const closing = {id: 'fechar-revisao', kind: 'goal-close', goalId: 'meta', status: 'completed',
    destination: 'reserve', effectiveDate: date} as const;
  const attempt = {ownerId: context.userId, schemaVersion: 2, expectedRevision: previous.revision, submittedOn: date, operation: closing};
  const details = validateWalletRecovery({record: previous, attempt}, context.userId).details;
  assert.deepEqual(details?.movement, {origin: 'goal', destination: 'reserve', amount: 10_000});
  assert.equal(details?.after?.reserve, 10_000);
  assert.equal(details?.goal?.balance, 0);
  const later = append(append(previous, closing), deposit);
  const recovered = validateWalletRecovery({record: later, attempt}, context.userId);
  assert.deepEqual(recovered.details?.movement, details?.movement);
  assert.equal(recovered.details?.after?.reserve, 10_000);
  assert.equal(projectWallet(later.operations).reserve, 40_000);
});

test('R01: revisão de meta sem saldo explicita zero e ausência de transferência', () => {
  const previous = ledger(opening, create);
  const operation = {id: 'fechar-vazia', kind: 'goal-close', goalId: 'meta', status: 'cancelled', effectiveDate: date};
  const attempt = {ownerId: context.userId, schemaVersion: 2, expectedRevision: previous.revision, submittedOn: date, operation};
  const recovered = validateWalletRecovery({record: previous, attempt}, context.userId);
  assert.deepEqual(recovered.details?.movement, {origin: 'goal', destination: undefined, amount: 0});
});

test('R01: revisão identifica origem, destino, vínculo e valor em aporte, compra e reembolso', () => {
  const operations = [opening, create, contribute, buy, refund] as const;
  const movements = [
    {origin: 'free', destination: 'goal', amount: 10_000},
    {origin: 'goal', destination: 'expense', amount: 6_000},
    {origin: 'reversal', destination: 'goal', amount: 2_000},
  ];
  for (const [index, operation] of operations.slice(2).entries()) {
    const record = ledger(...operations.slice(0, index + 2));
    const attempt = {ownerId: context.userId, schemaVersion: 2, expectedRevision: record.revision,
      submittedOn: index === 2 ? next : date, operation};
    const {details} = validateWalletRecovery({record, attempt}, context.userId);
    assert.deepEqual(details?.movement, movements[index]);
    assert.equal(details?.goal?.id, 'meta');
    if (index > 0) assert.equal(details?.entry?.id, entry.id);
    if (index === 2) assert.equal(details?.settlement?.id, buy.id);
  }
});
