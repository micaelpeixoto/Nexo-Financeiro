import {deepEqual, equal} from 'node:assert/strict';
import {test} from 'node:test';
import {financialBackupFixture} from '../application/backup-fixture.ts';
import {projectBudget} from '../domain/budget.ts';
import {projectWallet, type WalletOperation} from '../domain/wallet.ts';
import {monthlyWallet} from './monthly-wallet.ts';
import {ledgerView} from './wallet-views.ts';

const fixture = financialBackupFixture('r07-teste');
const base = fixture.wallet!.operations;
const today = '2028-01-31';
const month = (key: string) => ({month: key, search: '', category: '', status: ''});
const entry = (id: string, category: 'Despesas' | 'Extra', amount: number, dueDate: string): WalletOperation =>
  ({id, kind: 'entry', description: id, category, amount, dueDate});

test('concilia referência no fim do mês, transferência, pagamento por meta e reembolso', () => {
  const wallet = projectWallet(base);
  const previous = monthlyWallet(wallet, '2027-12', '2028-02-01');
  equal(previous.beforeReference, true);
  equal(previous.confirmed.total, 0n);
  const january = monthlyWallet(wallet, '2028-01', '2028-02-01');
  equal(january.opening, 35000n);
  equal(january.received, 240000n);
  equal(january.paid, 71334n);
  equal(january.adjustments, 2000n);
  deepEqual(january.confirmed, {total: 205666n, free: 161666n, reserve: 30000n, goals: 14000n});
  equal(january.confirmed.free, BigInt(wallet.balance));
  equal(monthlyWallet(wallet, '2028-02', '2028-02-01').opening, january.confirmed.free);
});

test('transporta pendências dos meses anteriores uma vez, sem mudar o saldo disponível ou a base percentual', () => {
  const history = [...base, entry('receber', 'Extra', 10000, '2028-02-01'), entry('atrasada', 'Despesas', 1000, today)];
  const wallet = projectWallet(history);
  const current = monthlyWallet(wallet, '2028-01', today);
  const february = monthlyWallet(wallet, '2028-02', today);
  const march = monthlyWallet(wallet, '2028-03', today);
  equal(current.confirmed.free, 161666n);
  equal(february.estimatedOpening, 160666n);
  equal(february.receivable, 10000n);
  equal(february.payable, 4567n);
  equal(february.forecast, 166099n);
  equal(march.estimatedOpening, february.forecast);
  equal(march.forecast, 161532n);
  equal(march.confirmed.free, current.confirmed.free);
  const summary = projectBudget(history, '2028-02', today, fixture.budget!.changes[1].plan);
  deepEqual([summary.revenue, summary.total.planned, summary.total.committed], [0, 0, 4567]);
  equal(wallet.entries.some(e => e.operation.id === 'series/parcelas/2'), false);
});

test('aplica o estorno pela data efetiva e preserva resultados anteriores', () => {
  const history: WalletOperation[] = [...base,
    {id: 'estorno', kind: 'reverse', settlementId: 'baixa-salario', reason: 'estorno', amount: 10000, effectiveDate: '2028-02-03'},
    {id: 'retirada', kind: 'reserve-transfer', transfer: 'withdraw', amount: 10000, effectiveDate: '2028-02-04'},
  ];
  const wallet = projectWallet(history);
  const january = monthlyWallet(wallet, '2028-01', '2028-02-05');
  const february = monthlyWallet(wallet, '2028-02', '2028-02-05');
  equal(january.confirmed.total, 205666n);
  equal(february.opening, january.confirmed.free);
  equal(february.adjustments, -10000n);
  equal(february.confirmed.free, january.confirmed.free);
  equal(february.confirmed.reserve, 20000n);
  equal(february.confirmed.total, 195666n);
});

test('extrato mensal inclui parcelas e recorrências virtuais e não duplica ocorrências alteradas ou pagas', () => {
  const history: WalletOperation[] = [...base,
    {id: 'editada', kind: 'series-edit', seriesId: 'parcelas', ordinal: 2, description: 'Parcela adiada', amount: 4000, dueDate: '2028-03-05'},
    {id: 'cancelar', kind: 'series-cancel-future', seriesId: 'recorrencia', ordinal: 2, reviewedOn: today},
  ];
  const wallet = projectWallet(history);
  const january = ledgerView(wallet, month('2028-01'), today);
  equal(january.entries.filter(e => e.operation.id === 'series/parcelas/1').length, 1);
  equal(january.movements.filter(e => e.entry.id === 'series/parcelas/1').length, 1);
  const february = ledgerView(wallet, month('2028-02'), today);
  deepEqual(february.entries.map(e => e.operation.id), ['series/recorrencia/1']);
  equal(february.pendingExpense, 1234n);
  const march = ledgerView(wallet, month('2028-03'), today);
  equal(march.entries.filter(e => e.operation.id === 'series/parcelas/2').length, 1);
  equal(march.entries.find(e => e.operation.id === 'series/recorrencia/2')?.cancelled, true);
  equal(march.pendingExpense, 7333n);
});

test('a referência exclui movimentos anteriores das somas sem removê-los do extrato', () => {
  const wallet = projectWallet([
    entry('antiga', 'Extra', 5000, '2027-12-29'),
    {id: 'recebida', kind: 'settle', entryId: 'antiga', effectiveDate: '2027-12-31'},
    ...base,
  ]);
  const december = ledgerView(wallet, month('2027-12'), today);
  equal(december.movements.length, 1);
  equal(december.income, 0n);
  equal(monthlyWallet(wallet, '2027-12', today).beforeReference, true);
  equal(monthlyWallet(wallet, '2028-01', today).confirmed.free, 161666n);
});
