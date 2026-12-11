import {monthlyDueDate} from '../../../shared/dates/civil-date.ts';
import {applyWalletOperation, type WalletRecord} from './wallet-store.ts';
import type {WalletOperation} from '../domain/wallet.ts';
import type {BackupData} from './backup.ts';

export const backupFixtureDate = '2028-01-31';

export function financialBackupFixture(ownerId: string, opening = 35000, date = backupFixtureDate): BackupData {
  const operations: WalletOperation[] = [
    {id: 'inicial', kind: 'opening', amount: opening, referenceDate: date, confirmed: false},
    {id: 'salario', kind: 'entry', category: 'Salário', description: 'Salário fictício', amount: 240000, dueDate: date},
    {id: 'baixa-salario', kind: 'settle', entryId: 'salario', effectiveDate: date},
    {id: 'despesa', kind: 'entry', category: 'Despesas', description: 'Despesa fictícia', amount: 60000, dueDate: date},
    {id: 'baixa-despesa', kind: 'settle', entryId: 'despesa', effectiveDate: date},
    {id: 'reserva', kind: 'reserve-transfer', transfer: 'save', amount: 30000, effectiveDate: date},
    {id: 'criar-meta', kind: 'goal-create', goalId: 'meta', name: 'Meta fictícia', target: 60000, effectiveDate: date},
    {id: 'aporte-meta', kind: 'reserve-transfer', transfer: 'contribute', goalId: 'meta', amount: 20000, effectiveDate: date},
    {id: 'compra-meta', kind: 'goal-pay', goalId: 'meta', amount: 8000, effectiveDate: date,
      entry: {id: 'item-meta', kind: 'entry', category: 'Lazer', description: 'Compra fictícia', amount: 8000, dueDate: date}},
    {id: 'reembolso-meta', kind: 'reverse', settlementId: 'compra-meta', amount: 2000,
      effectiveDate: date, reason: 'reembolso', goalDestination: 'goal'},
    {id: 'criar-parcelamento', kind: 'series-create', seriesId: 'parcelas', mode: 'installments', ruleVersion: 1,
      category: 'Despesas', description: 'Parcelamento fictício', amount: 10000, count: 3, firstDueDate: date},
    {id: 'pagar-parcela', kind: 'settle', entryId: 'series/parcelas/1', effectiveDate: date},
    {id: 'criar-recorrencia', kind: 'series-create', seriesId: 'recorrencia', mode: 'monthly', ruleVersion: 1,
      category: 'Lazer', description: 'Recorrência fictícia', amount: 1234, firstDueDate: monthlyDueDate(date, 1)},
  ];
  let wallet: WalletRecord | undefined;
  for (const operation of operations) wallet = applyWalletOperation({userId: ownerId}, wallet, operation, wallet?.revision ?? 0, date).record;
  return {
    wallet: wallet!,
    budget: {ownerId, schemaVersion: 1, revision: 2, changes: [
      {id: 'orcamento-antigo', expectedRevision: 0, submittedOn: date, month: monthlyDueDate(date, -1).slice(0, 7), scope: 'month',
        correction: 'Correção fictícia', plan: {mode: 'fixed', values: {Despesas: 60000, Lazer: 10000, 'Reserva e Metas': 20000}}},
      {id: 'orcamento-atual', expectedRevision: 1, submittedOn: date, month: date.slice(0, 7), scope: 'following',
        plan: {mode: 'percent', values: {Despesas: 5000, Lazer: 3000, 'Reserva e Metas': 2000}}},
    ]},
    preview: {ownerId, schemaVersion: 1, revision: 1, input: {totalCents: 10000, firstDueDate: date, count: 3}},
  };
}

// One expense plus its settlement per payment, distributed over civil months.
export function multiYearBackupFixture(ownerId: string, payments = 12_000): BackupData {
  const data = financialBackupFixture(ownerId);
  const wallet = data.wallet!;
  const operations = [...wallet.operations];
  for (let i = 0; i < payments; i++) {
    const date = monthlyDueDate(backupFixtureDate, Math.floor(i / 100));
    const id = `despesa-mensal-${i}`;
    operations.push(
      {id, kind: 'entry', category: 'Despesas', description: 'Compra fictícia de supermercado e itens domésticos',
        amount: 1250 + i % 4500, dueDate: date},
      {id: `baixa-mensal-${i}`, kind: 'settle', entryId: id, effectiveDate: date},
    );
  }
  return {...data, wallet: {...wallet, revision: operations.length, operations}};
}
