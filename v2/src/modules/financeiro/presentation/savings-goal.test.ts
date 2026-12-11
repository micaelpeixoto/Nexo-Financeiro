import {deepEqual, equal} from 'node:assert/strict';
import {test} from 'node:test';
import {financialBackupFixture} from '../application/backup-fixture.ts';
import {projectBudget} from '../domain/budget.ts';
import {reserveIndicator} from '../domain/reserve.ts';
import {projectWallet, type WalletOperation} from '../domain/wallet.ts';
import {savingsGoal} from './savings-goal.ts';

test('mostra 772,22% de cumprimento e 154,44% da renda sem lançar transferências como despesas', () => {
  const history: WalletOperation[] = [...financialBackupFixture('r08').wallet!.operations,
    {kind: 'entry', id: 'extra', category: 'Extra', description: 'Receita fictícia', amount: 45000, dueDate: '2028-02-05'},
    {kind: 'settle', id: 'receber', entryId: 'extra', effectiveDate: '2028-02-05'},
    {kind: 'reserve-transfer', transfer: 'save', id: 'guardar', amount: 69500, effectiveDate: '2028-02-05'},
    {kind: 'reserve-transfer', transfer: 'allocate', id: 'realocar', goalId: 'meta', amount: 2000, effectiveDate: '2028-02-05'},
  ];
  const month = '2028-02';
  const budget = projectBudget(history, month, '2028-02-06', {
    mode: 'percent', values: {Despesas: 5000, Lazer: 3000, 'Reserva e Metas': 2000},
  });
  const row = budget.pillars['Reserva e Metas'];
  const saved = reserveIndicator(projectWallet(history).reserveEvents, month, budget.revenue);
  const indicator = savingsGoal(row.planned, saved.net);
  deepEqual([budget.revenue, row.planned, row.realized, row.committed, saved.net], [45000, 9000, 0, 0, 69500]);
  equal(indicator.status, 'measurable');
  if (indicator.status !== 'measurable') return;
  const percentage = new Intl.NumberFormat('pt-BR', {style: 'percent', maximumFractionDigits: 2});
  equal(percentage.format(indicator.ratio), '772,22%');
  equal(percentage.format(saved.percentage! / 100), '154,44%');
  equal(indicator.difference, 60500n);
  equal(indicator.progress, 9000);
});

test('distingue meta ausente, meta zerada e valor guardado indisponível', () => {
  deepEqual(savingsGoal(undefined, 69500), {status: 'unconfigured'});
  deepEqual(savingsGoal(0, 69500), {status: 'zero'});
  deepEqual(savingsGoal(9000, undefined), {status: 'unavailable'});
});

test('preserva percentuais negativos e calcula quanto falta sem preencher a barra', () => {
  deepEqual(savingsGoal(9000, -4500), {status: 'measurable', ratio: -0.5, progress: 0, difference: -13500n});
});

test('distingue meta parcial, atingida e economia líquida zero', () => {
  deepEqual(savingsGoal(9000, 4500), {status: 'measurable', ratio: 0.5, progress: 4500, difference: -4500n});
  deepEqual(savingsGoal(9000, 9000), {status: 'measurable', ratio: 1, progress: 9000, difference: 0n});
  deepEqual(savingsGoal(9000, 0), {status: 'measurable', ratio: 0, progress: 0, difference: -9000n});
});
