import assert from 'node:assert/strict';
import {test} from 'node:test';
import {MAX_CENTS} from '../../../shared/money/money.ts';
import {projectWallet, type WalletCategory, type WalletOperation} from '../domain/wallet.ts';
import {calendarMonth, formatAggregateBRL, ledgerView, reserveLedger} from './wallet-views.ts';

const jan = '2028-01-10';
const feb = '2028-02-02';
const filters = {search: '', month: '', category: '', status: ''};
function entry(id: string, category: WalletCategory, amount: number, dueDate: string): WalletOperation {
  return {kind: 'entry', id, description: id, category, amount, dueDate};
}
const history: WalletOperation[] = [
  entry('Salário', 'Salário', 10000, jan),
  {kind: 'settle', id: 'recebimento', entryId: 'Salário', effectiveDate: feb},
  {kind: 'reverse', id: 'estorno', settlementId: 'recebimento', amount: 2500, effectiveDate: '2028-03-01', reason: 'estorno'},
  entry('Luz', 'Despesas', 4000, jan),
  {kind: 'settle', id: 'pagamento', entryId: 'Luz', effectiveDate: feb},
  {kind: 'reverse', id: 'reembolso', settlementId: 'pagamento', amount: 1000, effectiveDate: '2028-03-01', reason: 'reembolso'},
  entry('Cancelado', 'Despesas', 5000, jan),
  {kind: 'cancel', id: 'cancelamento', entryId: 'Cancelado'},
  entry('Pendente', 'Extra', 8000, '2028-02-04'),
  entry('Desfeito', 'Despesas', 6000, jan),
  {kind: 'settle', id: 'baixa-desfeita', entryId: 'Desfeito', effectiveDate: '2028-02-05'},
  {kind: 'undo', id: 'desfazer', settlementId: 'baixa-desfeita'},
  {kind: 'series-create', id: 'criar', seriesId: 'internet', mode: 'monthly', ruleVersion: 1,
    category: 'Despesas', description: 'Internet', amount: 2000, firstDueDate: '2028-02-06'},
];
const projection = projectWallet(history);

test('separa pendências de baixas e deduz reversões da categoria original', () => {
  const result = ledgerView(projection, filters, '2028-01-01');
  assert.deepEqual([result.income, result.expense, result.net], [7500n, 3000n, 4500n]);
  assert.deepEqual([result.pendingIncome, result.pendingExpense], [8000n, 6000n]);
  assert.equal(result.movements.length, 5);
});

test('aplica mês por vencimento ou data efetiva, e respeita situação, busca e categoria', () => {
  const january = ledgerView(projection, {...filters, month: '2028-01'}, '2028-01-01');
  assert.equal(january.entries.length, 4);
  assert.equal(january.net, 0n);
  const february = ledgerView(projection, {...filters, month: '2028-02', category: 'Salário', search: 'salario', status: 'realizado'}, '2028-01-01');
  assert.equal(february.entries.length, 0);
  assert.equal(february.income, 10000n);
  const march = ledgerView(projection, {...filters, month: '2028-03'}, '2028-01-01');
  assert.deepEqual([march.income, march.expense, march.net], [-2500n, -1000n, -1500n]);
  const undone = ledgerView(projection, {...filters, status: 'desfeito'}, '2028-01-01');
  assert.equal(undone.movements.length, 1);
  assert.equal(undone.net, 0n);
  const cancelled = ledgerView(projection, {...filters, status: 'cancelado'}, '2028-01-01');
  assert.equal(cancelled.entries.length, 1);
  assert.equal(cancelled.pendingExpense, 0n);
});

test('formata totais acima do limite monetário e da precisão de Number sem quebrar a tela', () => {
  const many = projectWallet([entry('a', 'Extra', MAX_CENTS, jan), entry('b', 'Extra', MAX_CENTS, jan)]);
  assert.equal(formatAggregateBRL(ledgerView(many, filters, '2028-01-01').pendingIncome), 'R$ 1.999.999.999,98');
  assert.equal(formatAggregateBRL(-900719925474099301n), '-R$ 9.007.199.254.740.993,01');
  assert.equal(formatAggregateBRL(-1n), '-R$ 0,01');
});

test('calendário usa vencimento para pendência e data efetiva para baixa e reversão', () => {
  const january = calendarMonth(projection, '2028-01');
  assert.deepEqual(january.get(jan)?.due.map(item => item.operation.id), ['Desfeito']);
  assert.deepEqual([january.get(jan)?.income, january.get(jan)?.expense], [false, false]);
  const february = calendarMonth(projection, '2028-02');
  assert.deepEqual([february.get(feb)?.income, february.get(feb)?.expense], [true, true]);
  assert.equal(february.get('2028-02-04')?.due[0].operation.id, 'Pendente');
  assert.equal(february.has('2028-02-05'), false);
  assert.equal(february.get('2028-02-06')?.due[0].operation.description, 'Internet');
  assert.deepEqual(calendarMonth(projection, '2028-03').get('2028-03-01')?.movements
    .map(item => item.operation.id), ['estorno', 'reembolso']);
});

test('centraliza transferências por data e mantém vínculos com o nome histórico da meta', () => {
  const fixture = projectWallet([
    ...history,
    {kind: 'reserve-transfer', id: 'reserva', transfer: 'save', amount: 2000, effectiveDate: feb},
    {kind: 'goal-create', id: 'cria-meta', goalId: 'viagem', name: 'Férias', target: 5000, effectiveDate: feb},
    {kind: 'reserve-transfer', id: 'realoca', transfer: 'allocate', goalId: 'viagem', amount: 1000, effectiveDate: feb},
    {kind: 'goal-edit', id: 'renomeia', goalId: 'viagem', name: 'Praia', target: 5000, effectiveDate: '2028-03-01'},
    {kind: 'goal-close', id: 'encerra', goalId: 'viagem', status: 'completed', destination: 'free', effectiveDate: '2028-03-02'},
  ]);
  const rows = reserveLedger(fixture, {...filters, status: 'transferencias'});
  assert.deepEqual(rows.map(row => [row.id, row.date, row.amount, row.origin, row.destination, row.goalId]), [
    ['encerra', '2028-03-02', 1000, 'Meta: Praia', 'Saldo livre', 'viagem'],
    ['realoca', feb, 1000, 'Reserva geral', 'Meta: Férias', 'viagem'],
    ['reserva', feb, 2000, 'Saldo livre', 'Reserva geral', undefined],
  ]);
  assert.deepEqual(reserveLedger(fixture, {...filters, month: '2028-02', search: 'ferias'}).map(row => row.id),
    ['realoca', 'cria-meta']);
  assert.equal(reserveLedger(fixture, {...filters, category: 'Reserva e Metas'}).length, 0);
  assert.equal(reserveLedger(fixture, {...filters, status: 'realizado'}).length, 0);
  assert.equal(fixture.patrimony, projection.patrimony);
  const {income, expense, net} = ledgerView(fixture, filters, feb);
  assert.deepEqual([income, expense, net], [7500n, 3000n, 4500n]);
  const filtered = ledgerView(fixture, {...filters, status: 'transferencias'}, feb);
  assert.deepEqual([filtered.income, filtered.expense, filtered.net], [0n, 0n, 0n]);
});

test('exibe pagamento por meta e reembolso uma vez sem transformar essas operações em transferências', () => {
  const withGoal = projectWallet([
    ...history,
    {kind: 'goal-create', id: 'cria-meta', goalId: 'viagem', name: 'Férias', target: 5000, effectiveDate: feb},
    {kind: 'reserve-transfer', id: 'guarda', transfer: 'contribute', goalId: 'viagem', amount: 2000, effectiveDate: feb},
    {kind: 'goal-pay', id: 'compra', goalId: 'viagem', amount: 1000, effectiveDate: feb,
      entry: {kind: 'entry', id: 'passeio', description: 'Passeio', category: 'Lazer', amount: 1000, dueDate: feb}},
    {kind: 'reverse', id: 'devolucao', settlementId: 'compra', amount: 500, effectiveDate: feb,
      reason: 'reembolso', goalDestination: 'goal'},
  ]);
  const movements = ledgerView(withGoal, {...filters, category: 'Lazer'}, feb);
  assert.deepEqual(movements.movements.map(row => row.operation.id), ['compra', 'devolucao']);
  assert.equal(movements.expense, 500n);
  assert.deepEqual(reserveLedger(withGoal, {...filters, status: 'transferencias'}).map(row => row.id), ['guarda']);
  assert.equal(withGoal.patrimony, projection.patrimony - 500);
});
