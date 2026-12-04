import assert from 'node:assert/strict';
import {test} from 'node:test';
import {civilDate} from '../../../shared/dates/civil-date.ts';
import {MAX_CENTS} from '../../../shared/money/money.ts';
import {entryStatus, projectWallet, settlementTiming, validateWalletOperation, type WalletOperation} from '../domain/wallet.ts';
import {
  applyWalletOperation, matchWalletAttempt, validateWalletAttempt, validateWalletConfirmation, validateWalletRecovery,
  validateWalletRecord, walletAttemptStatus, type WalletAttempt, type WalletRecord,
} from './wallet-store.ts';

const context = {userId: 'ficticio-a'};
const today = civilDate('2028-03-20');
const opening = {id: 'opening', kind: 'opening', amount: 35000, referenceDate: '2028-01-01', confirmed: false} as const;
const salary = {id: 'salary', kind: 'entry', category: 'Salário', amount: 240000, dueDate: '2028-02-01', description: 'Salário fictício'} as const;
const expense = {id: 'expense', kind: 'entry', category: 'Despesas', amount: 50000, dueDate: '2028-02-12', description: 'Despesa fictícia'} as const;
const paySalary = {id: 'pay-salary', kind: 'settle', entryId: salary.id, effectiveDate: '2028-02-01'} as const;
const payExpense = {id: 'pay-expense', kind: 'settle', entryId: expense.id, effectiveDate: '2028-02-18'} as const;
const refund = {id: 'refund', kind: 'reverse', settlementId: payExpense.id, amount: 10000, effectiveDate: '2028-03-03', reason: 'reembolso'} as const;

function apply(current: WalletRecord | undefined, op: WalletOperation, expected = current?.revision ?? 0) {
  return applyWalletOperation(context, current, op, expected, today);
}

function history(...operations: WalletOperation[]) {
  let current: WalletRecord | undefined;
  for (const op of operations) current = apply(current, op).record;
  assert.ok(current);
  return current;
}

test('concilia o caso aprovado incluindo baixa repetida e reembolso sem receita adicional', () => {
  const seed = history(opening, salary, paySalary, expense);
  const pending = projectWallet(seed.operations);
  assert.equal(pending.balance, 275000);
  assert.equal(pending.income, 240000);
  assert.equal(entryStatus(pending.entries[1], today), 'Em atraso');
  const paid = apply(seed, payExpense).record;
  assert.equal(projectWallet(paid.operations).balance, 225000);
  assert.deepEqual(apply(paid, payExpense, seed.revision), {record: paid, changed: false});
  const result = projectWallet(apply(paid, refund).record.operations);
  assert.equal(result.balance, 235000);
  assert.equal(result.income, 240000);
  assert.equal(result.expenses, 50000);
  assert.equal(result.adjustments, 10000);
  assert.deepEqual(result.movements.map(m => [m.operation.effectiveDate, m.effect]),
    [['2028-02-01', 240000], ['2028-02-18', -50000], ['2028-03-03', 10000]]);
  assert.equal(result.entries[1].operation.dueDate, '2028-02-12');
});

test('saldo inicial aceita negativos e zero, guarda referência e exige confirmação para alteração', () => {
  const current = history({...opening, amount: -1});
  assert.equal(projectWallet(current.operations).balance, -1);
  assert.equal(projectWallet(current.operations).income, 0);
  const edit = {...opening, id: 'opening-edit', amount: 0, referenceDate: '2028-02-01'} as const;
  assert.throws(() => apply(current, edit), /Confirme/);
  const result = apply(current, {...edit, confirmed: true}).record;
  assert.equal(result.operations.length, 2);
  assert.equal(projectWallet(result.operations).opening?.referenceDate, '2028-02-01');
  assert.equal(projectWallet(result.operations).balance, 0);
});

test('Salário, Extra e os três pilares têm sinais corretos e rejeitam categorias incompatíveis', () => {
  const extra = {...salary, id: 'extra', category: 'Extra', amount: 100} as const;
  const leisure = {...expense, id: 'leisure', category: 'Lazer', amount: 29} as const;
  const goals = {...expense, id: 'goals', category: 'Reserva e Metas', amount: 30} as const;
  const store = history(extra, leisure, goals, {...paySalary, entryId: 'extra'},
    {...payExpense, entryId: 'leisure'}, {...payExpense, id: 'pay-goals', entryId: 'goals'});
  assert.equal(projectWallet(store.operations).balance, 41);
  assert.throws(() => validateWalletOperation({...extra, category: 'Cartão'}), /categoria/);
});

test('baixa antecipada, pontual e atrasada conserva vencimento e recusa data futura ou inexistente', () => {
  const current = history(expense);
  for (const effectiveDate of ['2028-02-11', expense.dueDate, '2028-02-13']) {
    const result = projectWallet(apply(current, {...payExpense, effectiveDate}).record.operations);
    assert.equal(result.entries[0].operation.dueDate, expense.dueDate);
    assert.equal(result.entries[0].settlement?.operation.effectiveDate, effectiveDate);
    assert.equal(entryStatus(result.entries[0], today), 'Baixado');
  }
  assert.equal(entryStatus(projectWallet(current.operations).entries[0], civilDate(expense.dueDate)), 'Pendente');
  assert.throws(() => apply(current, {...payExpense, effectiveDate: '2028-03-21'}), /futuro/);
  assert.throws(() => apply(current, {...payExpense, effectiveDate: '2028-02-30'}), /dia não existe/);
});

test('cancelar pendência preserva o original e impede baixa posterior', () => {
  const current = history(opening, expense, {id: 'cancel', kind: 'cancel', entryId: expense.id});
  const result = projectWallet(current.operations);
  assert.equal(result.balance, opening.amount);
  assert.equal(result.entries[0].operation.id, expense.id);
  assert.equal(entryStatus(result.entries[0], today), 'Cancelado');
  assert.throws(() => apply(current, payExpense), /pendente/);
});

test('desfazer e refazer a baixa preserva o histórico e remove o efeito da data original', () => {
  const undo = {id: 'undo', kind: 'undo', settlementId: payExpense.id} as const;
  const current = history(opening, expense, payExpense, undo);
  const result = projectWallet(current.operations);
  assert.equal(result.balance, opening.amount);
  assert.equal(result.expenses, 0);
  assert.equal(result.movements[0].undone, true);
  assert.equal(entryStatus(result.entries[0], today), 'Em atraso');
  const repaid = apply(current, {...payExpense, id: 'repaid', effectiveDate: '2028-03-03'}).record;
  assert.equal(projectWallet(repaid.operations).balance, -15000);
  assert.throws(() => apply(repaid, {...refund, id: 'wrong'}), /baixa ativa/);
});

test('estorno de recebimento fica separado de receita e estorno total respeita o limite disponível', () => {
  const current = history(salary, paySalary);
  const correction = {...refund, reason: 'estorno', settlementId: paySalary.id, amount: salary.amount} as const;
  const result = projectWallet(apply(current, correction).record.operations);
  assert.equal(result.balance, 0);
  assert.equal(result.income, salary.amount);
  assert.equal(result.adjustments, -salary.amount);
  const partially = history(expense, payExpense, refund);
  assert.throws(() => apply(partially, {...refund, id: 'excess', amount: 40001}), /excede/);
  assert.throws(() => apply(partially, {id: 'undo', kind: 'undo', settlementId: payExpense.id}), /reversões vinculadas/);
  const full = projectWallet(apply(partially, {...refund, id: 'rest', amount: 40000}).record.operations);
  assert.equal(full.balance, 0);
});

test('rejeita vínculos órfãos, edição por ID ou baixa repetida sob outro comando', () => {
  assert.throws(() => apply(undefined, paySalary), /pendente/);
  assert.throws(() => apply(undefined, refund), /baixa ativa/);
  const paid = history(expense, payExpense);
  assert.throws(() => apply(paid, {...expense, amount: 1}), {code: 'conflict'});
  assert.throws(() => apply(paid, {...payExpense, id: 'other'}), /pendente/);
  assert.throws(() => apply(paid, {...refund, effectiveDate: '2028-02-17'}), /anteceder/);
});

test('resposta perdida e revisão velha só aceitam reenvio com ID e dados iguais', () => {
  const current = history(expense, payExpense, refund);
  assert.equal(apply(current, payExpense, 1).changed, false);
  assert.throws(() => apply(current, {...payExpense, effectiveDate: '2028-02-17'}, 1), {code: 'conflict'});
  assert.throws(() => apply(current, {...expense, id: 'novo'}, 1), {code: 'conflict'});
  assert.throws(() => apply(current, {...expense, id: 'novo'}, -1), {code: 'invalid-data'});
  assert.equal(current.revision, 3);
});

test('valida carteira de outro contexto antes do histórico e rejeita históricos inválidos', () => {
  const record = history(expense);
  assert.throws(() => validateWalletRecord({...record, get operations() { throw new Error('entrada lida'); }}, 'ficticio-b'),
    {code: 'invalid-data'});
  assert.throws(() => validateWalletRecord({...record, schemaVersion: 2}, context.userId), {code: 'incompatible-version'});
  assert.throws(() => validateWalletRecord({...record, revision: 2}, context.userId), {code: 'invalid-data'});
  assert.throws(() => validateWalletRecord({...record, operations: [payExpense]}, context.userId), /pendente/);
  assert.throws(() => validateWalletRecord({...record, revision: 2, operations: [expense, expense]}, context.userId), /identificador repetido/);
  assert.throws(() => validateWalletRecord({...record, operations: Array(1)}, context.userId), /inválido/);
});

test('centavos fracionários, lançamentos nulos e saldo fora do limite são rejeitados', () => {
  assert.throws(() => apply(undefined, {...expense, amount: 1.5}), RangeError);
  assert.throws(() => apply(undefined, {...expense, amount: 0}), RangeError);
  const current = history({...opening, amount: MAX_CENTS}, salary);
  assert.throws(() => apply(current, paySalary), {code: 'invalid-data'});
});

test('referência inicial recusa futuro e limite civil inválido, e permite a data de hoje', () => {
  assert.throws(() => apply(undefined, {...opening, referenceDate: '2028-03-21'}), /futuro/);
  assert.throws(() => apply(undefined, {...opening, referenceDate: '2028-02-30'}), /dia não existe/);
  const atLimit = history({...opening, referenceDate: today});
  assert.equal(projectWallet(atLimit.operations).balance, opening.amount);
});

test('vencimento anterior é permitido; baixa exige data efetiva no período a partir da referência inclusive', () => {
  const current = history({...opening, referenceDate: '2028-02-18'}, expense);
  assert.equal(entryStatus(projectWallet(current.operations).entries[0], today), 'Em atraso');
  assert.throws(() => apply(current, {...payExpense, effectiveDate: '2028-02-17'}), /referência/);
  const paid = apply(current, payExpense).record;
  const result = projectWallet(paid.operations);
  assert.equal(result.entries[0].operation.dueDate, '2028-02-12');
  assert.equal(result.balance, -15000);
  assert.equal(apply(paid, payExpense, current.revision).changed, false);
});

test('configuração ou correção da referência não pode sobrepor baixas existentes nem baixas desfeitas', () => {
  const existing = history(expense, payExpense);
  const overlap = {...opening, referenceDate: '2028-02-19'};
  assert.throws(() => apply(existing, overlap), /sobrepõe/);
  const valid = apply(existing, {...opening, referenceDate: payExpense.effectiveDate}).record;
  assert.equal(projectWallet(valid.operations).balance, -15000);
  assert.throws(() => apply(valid, {...overlap, id: 'corrigir', confirmed: true}), /sobrepõe/);
  const undone = apply(valid, {id: 'undo', kind: 'undo', settlementId: payExpense.id}).record;
  assert.throws(() => apply(undone, {...overlap, id: 'corrigir', confirmed: true}), /sobrepõe/);
  const correction = apply(valid, {...opening, id: 'corrigir', confirmed: true, amount: 40000}).record;
  assert.equal(projectWallet(correction.operations).balance, -10000);
  assert.deepEqual(correction.operations.slice(0, valid.revision), valid.operations);
});

test('histórico experimental anterior à referência fica no extrato e fora dos totais da carteira', () => {
  const existing = history(salary, paySalary, expense, payExpense, refund);
  const oldOpening = {...opening, referenceDate: '2028-02-19'};
  const record = validateWalletRecord({...existing, revision: 6, operations: [...existing.operations, oldOpening]}, context.userId);
  const view = projectWallet(record.operations);
  assert.equal(view.entries.length, 2);
  assert.equal(view.movements.length, 3);
  assert.equal(view.income, 0);
  assert.equal(view.expenses, 0);
  assert.equal(view.adjustments, 10000);
  assert.equal(view.balance, 45000);
  assert.throws(() => apply(record, {...refund, id: 'anterior', effectiveDate: '2028-02-18'}), /referência/);
});

test('o prazo permanece derivado do vencimento e da data efetiva, para pagamentos e recebimentos', () => {
  for (const [entry, label] of [[expense, 'Pagamento'], [salary, 'Recebimento']] as const) {
    assert.equal(settlementTiming(entry, '2028-01-31'), `${label} antecipado`);
    assert.equal(settlementTiming(entry, entry.dueDate), `${label} no vencimento`);
    assert.equal(settlementTiming(entry, '2028-03-01'), `${label} em atraso`);
  }
});

function attempt(operation: WalletOperation = payExpense, expectedRevision = 1): WalletAttempt {
  return {ownerId: context.userId, schemaVersion: 1, expectedRevision, submittedOn: today, operation};
}

test('reabertura reconcilia tentativa ausente no histórico, operação confirmada e revisão concorrente', () => {
  const saved = history(expense);
  const request = validateWalletAttempt(attempt(), context.userId);
  const restored = validateWalletRecovery({record: saved, attempt: request}, context.userId);
  assert.equal(walletAttemptStatus(restored.record, request), 'pending');
  const written = apply(saved, request.operation).record;
  assert.equal(walletAttemptStatus(written, request), 'confirmed');
  assert.equal(walletAttemptStatus(apply(saved, salary).record, request), 'conflict');
  assert.equal(walletAttemptStatus(apply(saved, {...payExpense, effectiveDate: '2028-02-15'}).record, request), 'conflict');
  assert.throws(() => matchWalletAttempt({...request, submittedOn: '2028-03-19'}, request), {code: 'conflict'});
  assert.throws(() => matchWalletAttempt(undefined, request), {code: 'conflict'});
  assert.doesNotThrow(() => matchWalletAttempt(request, request));
});

test('confirmação exige titularidade, revisão, operação exata, vínculos válidos e histórico anterior idêntico', () => {
  const saved = history(expense);
  const request = attempt();
  const paid = apply(saved, payExpense).record;
  assert.deepEqual(validateWalletConfirmation(paid, request, saved), paid);
  const reordered = attempt({kind: 'settle', effectiveDate: payExpense.effectiveDate, entryId: expense.id, id: payExpense.id});
  assert.deepEqual(validateWalletConfirmation(paid, reordered, saved), paid);
  assert.deepEqual(validateWalletConfirmation(apply(paid, refund).record, request, saved).revision, 3);
  for (const wrong of [undefined, saved, {...paid, ownerId: 'ficticio-b'}, {...paid, revision: 3},
    {...paid, operations: [expense, {...payExpense, entryId: 'orfao'}]},
    {...paid, operations: [expense, {...payExpense, effectiveDate: '2028-02-17'}]},
    {...paid, operations: [{...expense, amount: 10}, payExpense]}, history(salary, expense, payExpense)]) {
    assert.throws(() => validateWalletConfirmation(wrong, request, saved), {code: 'invalid-data'});
  }
  assert.throws(() => validateWalletConfirmation({...paid, schemaVersion: 2}, request, saved), {code: 'incompatible-version'});
});

test('validação da recuperação rejeita titularidade, tentativa futura na origem, histórico ausente e operação órfã', () => {
  const saved = history(expense);
  const request = attempt();
  assert.throws(() => validateWalletAttempt({...request, ownerId: 'ficticio-b'}, context.userId), {code: 'invalid-data'});
  assert.throws(() => validateWalletAttempt({...request, submittedOn: '2028-02-17'}, context.userId), {code: 'invalid-data'});
  for (const wrong of [{}, {record: undefined, attempt: request}, {record: saved, attempt: attempt(paySalary)},
    {record: undefined, attempt: undefined}]) {
    assert.throws(() => validateWalletRecovery(wrong, context.userId, saved), {code: 'invalid-data'});
  }
  assert.throws(() => validateWalletRecovery({record: undefined, attempt: request}, context.userId), {code: 'invalid-data'});
});

test('relógio recuado mantém registros confirmados e bloqueia apenas a nova gravação com data efetiva futura', () => {
  const before = history(expense);
  const clockReset = '2028-02-17';
  assert.throws(() => applyWalletOperation(context, before, payExpense, 1, clockReset), /futuro/);
  const paid = apply(before, payExpense).record;
  assert.deepEqual(validateWalletRecovery({record: paid, attempt: attempt()}, context.userId).record, paid);
  assert.equal(applyWalletOperation(context, paid, payExpense, 1, clockReset).changed, false);
  const posted = applyWalletOperation(context, paid, salary, 2, clockReset);
  assert.equal(posted.record.revision, 3);
});

test('recuperação identifica o lançamento, baixa original e valores de cada operação', () => {
  const pending = history(expense);
  const paid = history(expense, payExpense);
  for (const op of [payExpense, {kind: 'cancel', id: 'cancelar', entryId: expense.id}] as const) {
    const view = validateWalletRecovery({record: pending, attempt: attempt(op)}, context.userId);
    assert.deepEqual(view.details?.entry, expense);
    assert.equal(view.attempt?.operation.kind, op.kind);
  }
  for (const op of [refund, {...refund, reason: 'estorno'}, {kind: 'undo', id: 'desfazer', settlementId: payExpense.id}] as const) {
    const view = validateWalletRecovery({record: paid, attempt: attempt(op, 2)}, context.userId);
    assert.deepEqual(view.details, {entry: expense, settlement: payExpense});
    assert.deepEqual(view.attempt?.operation, op);
  }
  const newEntry = validateWalletRecovery({record: undefined, attempt: attempt(salary, 0)}, context.userId);
  assert.deepEqual(newEntry.details?.entry, salary);
});

test('uma revisão concorrente não permite resolver vínculos inexistentes na revisão solicitada', () => {
  const current = history(expense, salary, paySalary);
  for (const invalid of [attempt(paySalary, 1), attempt({...refund, settlementId: paySalary.id}, 2)]) {
    assert.throws(() => validateWalletRecovery({record: current, attempt: invalid}, context.userId), {code: 'invalid-data'});
  }
  const actual = validateWalletRecovery({record: current, attempt: attempt(payExpense, 1)}, context.userId);
  assert.deepEqual(actual.details?.entry, expense);
  assert.equal(walletAttemptStatus(actual.record, actual.attempt!), 'conflict');
});
