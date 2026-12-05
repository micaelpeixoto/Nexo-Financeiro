import assert from 'node:assert/strict';
import test from 'node:test';
import {MAX_CENTS} from '../../../shared/money/money.ts';
import {
  budgetMonth, budgetScope, distributeBudget, parseBudgetValue, projectBudget, remainingDays, resolveBudget, validateBudgetPlan,
  type BudgetPlan,
} from '../domain/budget.ts';
import type {WalletOperation} from '../domain/wallet.ts';
import {budgetNeedsHistoricalCorrection, budgetOperationState, confirmBudget, discardBudget, prepareBudget, readBudgetRecord, readBudgetView, validateBudgetOperation, verifyBudgetResponse} from './budget-store.ts';

const amounts = (despesas: number, lazer: number, reserva: number) =>
  ({Despesas: despesas, Lazer: lazer, 'Reserva e Metas': reserva});
const percent: BudgetPlan = {mode: 'percent', values: amounts(5000, 3000, 2000)};
const fixed: BudgetPlan = {mode: 'fixed', values: amounts(100000, 15000, 0)};
const date = '2028-03-20';
const february = '2028-02';
const march = '2028-03';
const opening: WalletOperation = {id: 'opening', kind: 'opening', amount: 35000, referenceDate: '2028-01-01', confirmed: false};
const salary: WalletOperation = {id: 'salary', kind: 'entry', description: 'Salário fictício', category: 'Salário', amount: 240000, dueDate: '2028-02-01'};
const received: WalletOperation = {id: 'received', kind: 'settle', entryId: 'salary', effectiveDate: '2028-02-01'};
const shopping: WalletOperation = {id: 'shopping', kind: 'entry', description: 'Mercado fictício', category: 'Despesas', amount: 50000, dueDate: '2028-02-11'};
const paid: WalletOperation = {id: 'paid', kind: 'settle', entryId: 'shopping', effectiveDate: '2028-03-03'};
const base = [opening, salary, received, shopping];
const planned = (value: ReturnType<typeof projectBudget>) => Object.values(value.pillars).map(pillar => pillar.planned);

test('receita efetiva de R$ 2.400 distribui 50/30/20 sem incluir saldo inicial, saldo anterior ou recebimento pendente', () => {
  const previous: WalletOperation[] = [{...salary, id: 'old', dueDate: '2028-01-01'},
    {...received, id: 'old-in', entryId: 'old', effectiveDate: '2028-01-03'}];
  const pending: WalletOperation = {...salary, id: 'pending', category: 'Extra'};
  const actual = projectBudget([...previous, ...base, pending], february, date, percent);
  assert.deepEqual(planned(actual), [120000, 72000, 48000]);
  assert.equal(actual.revenue, 240000);
  assert.equal(projectBudget(base, march, date, percent).total.planned, 0);
});

test('centavos residuais seguem os maiores restos e empatam na ordem dos pilares', () => {
  assert.deepEqual(distributeBudget(percent, 10001), amounts(5001, 3000, 2000));
  const tied: BudgetPlan = {mode: 'percent', values: amounts(5000, 5000, 0)};
  assert.deepEqual(distributeBudget(tied, 1), amounts(1, 0, 0));
  assert.deepEqual(distributeBudget({mode: 'percent', values: amounts(0, 0, 10000)}, MAX_CENTS), amounts(0, 0, MAX_CENTS));
  for (const total of [0, 1, 7, 10001, MAX_CENTS]) {
    for (const first of [0, 1, 3333, 5000, 10000]) {
      const split = distributeBudget({mode: 'percent', values: amounts(first, 10000 - first, 0)}, total);
      assert.equal(Object.values(split).reduce((a, b) => a + b), total);
    }
  }
});

test('validação recusa modos, frações inválidas, percentuais fora de faixa e estouro do total', () => {
  for (const values of [amounts(2000, 3000, 2000), amounts(-1, 10001, 0), amounts(5.1, 0, 9995), amounts(10001, 0, 0)]) {
    assert.throws(() => validateBudgetPlan({...percent, values}));
  }
  assert.throws(() => validateBudgetPlan({mode: 'hybrid', values: percent.values}));
  assert.throws(() => validateBudgetPlan({...fixed, values: amounts(MAX_CENTS, 1, 0)}), RangeError);
  assert.throws(() => validateBudgetPlan({...fixed, values: amounts(-1, 0, 0)}), RangeError);
  assert.throws(() => parseBudgetValue('33,333', 'percent'));
  assert.equal(parseBudgetValue('33,33', 'percent'), 3333);
  assert.throws(() => budgetMonth('2028-13'));
});

test('fixo excedente alerta sem bloquear e zero difere de ausência de configuração', () => {
  assert.equal(projectBudget([], march, date, fixed).exceedsRevenue, true);
  assert.equal(projectBudget([], march, date, fixed).total.planned, 115000);
  assert.equal(projectBudget([], march, date).total.planned, undefined);
  const zero = projectBudget([], march, date, {...fixed, values: amounts(0, 0, 0)});
  assert.equal(zero.total.planned, 0);
  assert.equal(zero.total.calendarLimit, 0);
});

test('baixa desloca o efeito para a data efetiva, sem duplicar o compromisso no vencimento', () => {
  const before = projectBudget(base, february, date, fixed);
  const late = projectBudget(base, march, date, fixed);
  assert.equal(before.pillars.Despesas.committed, 50000);
  assert.deepEqual(before.lateInMonth.map(item => item.id), ['shopping']);
  assert.equal(late.pillars.Despesas.committed, 0);
  assert.deepEqual(late.overdue.map(item => item.id), ['shopping']);
  const after = [...base, paid];
  assert.equal(projectBudget(after, february, date, fixed).total.committed, 0);
  assert.equal(projectBudget(after, march, date, fixed).total.realized, 50000);
  assert.equal(projectBudget(after, march, date, fixed).total.remaining, 65000);
  const early = [...base, {...paid, effectiveDate: '2028-01-10'} as WalletOperation];
  assert.equal(projectBudget(early, '2028-01', date, fixed).total.realized, 50000);
  assert.equal(projectBudget(early, february, date, fixed).total.committed, 0);
});

test('desfazer e cancelar reclassificam estado sem novo efeito financeiro', () => {
  const undone: WalletOperation[] = [...base, paid, {id: 'undo', kind: 'undo', settlementId: 'paid'}];
  assert.equal(projectBudget(undone, march, date).total.realized, 0);
  assert.equal(projectBudget(undone, february, date).total.committed, 50000);
  undone.push({id: 'cancel', kind: 'cancel', entryId: 'shopping'});
  assert.equal(projectBudget(undone, february, date).total.committed, 0);
});

test('reembolso e estorno atingem só o mês efetivo e mantêm o pilar original', () => {
  const extra: WalletOperation = {...salary, id: 'extra', category: 'Extra', amount: 3000};
  const extraReceipt: WalletOperation = {...received, id: 'extra-in', entryId: 'extra', effectiveDate: '2028-03-01'};
  const ops: WalletOperation[] = [...base, paid, extra, extraReceipt,
    {id: 're', kind: 'reverse', reason: 'reembolso', settlementId: 'paid', amount: 1900, effectiveDate: '2028-04-03'},
    {id: 'salary-re', kind: 'reverse', reason: 'estorno', settlementId: 'received', amount: 2000, effectiveDate: '2028-03-08'}];
  assert.equal(projectBudget(ops, february, date, percent).revenue, 240000);
  assert.equal(projectBudget(ops, march, date, percent).revenue, 1000);
  assert.equal(projectBudget(ops, march, date, percent).total.realized, 50000);
  const later = projectBudget(ops, '2028-04', '2028-04-04', percent);
  assert.equal(later.pillars.Despesas.realized, -1900);
  assert.equal(later.pillars.Lazer.realized, 0);
  assert.equal(projectBudget(ops.filter(item => item.id !== 'extra-in'), march, date, percent).revenue, 0);
});

test('apuração recusa estouro por agregação entre pilares', () => {
  const history: WalletOperation[] = [{...shopping, amount: MAX_CENTS}, {...shopping, id: 'second', category: 'Lazer', amount: 1}];
  assert.throws(() => projectBudget(history, february, date, fixed), RangeError);
});

test('conta dias civis incluindo hoje, fevereiro bissexto, futuros e fins de semana', () => {
  assert.deepEqual(remainingDays(february, '2028-02-26'), {calendar: 4, business: 2});
  assert.deepEqual(remainingDays('2027-02', '2027-01-01'), {calendar: 28, business: 20});
  assert.deepEqual(remainingDays('2028-04', date), {calendar: 30, business: 20});
  assert.equal(remainingDays('2028-05', date).calendar, 31);
  assert.deepEqual(remainingDays('2028-04', '2028-04-29'), {calendar: 2, business: 0});
  assert.deepEqual(remainingDays(february, date), {calendar: 0, business: 0});
  assert.equal(remainingDays('0001-01', '0001-01-01').business, 23);
});

test('limites truncam centavos, indicam ausência de dias úteis e orçamento excedido permite gastar zero', () => {
  const small: BudgetPlan = {mode: 'fixed', values: amounts(5, 0, 0)};
  const weekend = projectBudget([], '2028-04', '2028-04-29', small);
  assert.equal(weekend.total.calendarLimit, 2);
  assert.equal(weekend.total.businessLimit, undefined);
  const exceeded = projectBudget([...base, paid], march, date, small);
  assert.ok(exceeded.total.remaining! < 0);
  assert.equal(exceeded.total.calendarLimit, 0);
  assert.equal(exceeded.total.businessLimit, 0);
});

const user = {userId: 'ficticio'};
const change = {id: 'first', month: march, scope: 'following', submittedOn: date, plan: fixed, expectedRevision: 0} as const;
const empty = readBudgetRecord(user, undefined);

test('vigência mensal e contínua preserva passado e configurações futuras específicas e contínuas', () => {
  const future = {...change, month: '2028-09'};
  const april = {...change, month: '2028-04', scope: 'month' as const, plan: percent};
  const current = {...change, month: '2028-05'};
  const changes = [future, april, change, current];
  assert.equal(resolveBudget(changes, february), undefined);
  assert.equal(resolveBudget(changes, march), change);
  assert.equal(resolveBudget(changes, '2028-04'), april);
  assert.equal(resolveBudget(changes, '2028-06'), current);
  assert.equal(resolveBudget(changes, '2028-09'), future);
  assert.deepEqual(budgetScope(changes, march, 'following'), {next: '2028-05', exceptions: ['2028-04']});
});

test('correção histórica exige justificativa e acrescenta revisão sem apagar configuração anterior', () => {
  assert.throws(() => validateBudgetOperation({...change, month: february}), /justificativa/);
  const before = confirmBudget(prepareBudget(empty, change), change, date);
  const correction = validateBudgetOperation({...change, id: 'correction',
    month: february, scope: 'following', expectedRevision: 1, correction: 'Ajuste intencional'});
  const after = confirmBudget(prepareBudget(before, correction), correction, date);
  assert.deepEqual(after.changes, [change, correction]);
  assert.equal(resolveBudget(after.changes, march), change);
  assert.equal(resolveBudget(after.changes, february), correction);
});

test('preparação persiste o ID, confirmação explícita deduplica, descarte preserva a operação confirmada', () => {
  const before = prepareBudget(empty, change);
  assert.equal(before.revision, 0);
  assert.throws(() => confirmBudget(empty, change, date), {code: 'conflict'});
  const recovered = readBudgetRecord(user, structuredClone(before));
  assert.equal(recovered.pending?.id, change.id);
  const after = confirmBudget(recovered, change, date);
  assert.equal(after.revision, 1);
  assert.equal(after.pending, undefined);
  assert.equal(confirmBudget(after, change, date), after);
  assert.equal(discardBudget(after, change), after);
  assert.equal(discardBudget(recovered, change).pending, undefined);
});

test('conflitos, titularidade, versão e respostas incompatíveis são rejeitados', () => {
  const before = prepareBudget(empty, change);
  assert.throws(() => prepareBudget(before, {...change, id: 'other'}), {code: 'conflict'});
  const after = confirmBudget(before, change, date);
  assert.throws(() => confirmBudget(after, {...change, plan: percent}, date), {code: 'conflict'});
  assert.throws(() => prepareBudget(after, {...change, id: 'another'}), {code: 'conflict'});
  assert.throws(() => readBudgetRecord({userId: 'other'}, after), {code: 'invalid-data'});
  assert.throws(() => readBudgetRecord(user, {...after, schemaVersion: 2}), {code: 'incompatible-version'});
  assert.throws(() => readBudgetRecord(user, {...after, revision: 2}), {code: 'invalid-data'});
  assert.throws(() => verifyBudgetResponse(user, before, before, after), {code: 'invalid-data'});
  assert.deepEqual(verifyBudgetResponse(user, after, before, after), {...after, pending: undefined});
});

test('releitura explícita usa a carteira e o orçamento mais recentes de outra aba', async () => {
  const marchWallet = [opening, {...salary, dueDate: '2028-03-02'}, {...shopping, dueDate: '2028-03-03'}];
  const ledger = (operations: WalletOperation[]) =>
    ({ownerId: user.userId, schemaVersion: 1 as const, revision: operations.length, operations});
  let storedWallet = ledger(marchWallet);
  let storedBudget = confirmBudget(prepareBudget(empty, change), change, date);
  const reopen = () => readBudgetView(user, {find: async () => storedBudget}, {find: async () => storedWallet});
  const project = (view: Awaited<ReturnType<typeof reopen>>) =>
    projectBudget(view.history, march, date, resolveBudget(view.record.changes, march)?.plan);
  const initial = project(await reopen());
  assert.deepEqual([initial.revenue, initial.total.realized, initial.total.committed, initial.total.calendarLimit],
    [0, 0, 50000, 5416]);
  storedWallet = ledger([...marchWallet, {...received, effectiveDate: '2028-03-03'}, paid]);
  const revised = {...change, id: 'segunda-aba', expectedRevision: 1, plan: percent};
  storedBudget = confirmBudget(prepareBudget(storedBudget, revised), revised, date);
  const refreshed = project(await reopen());
  assert.deepEqual([refreshed.revenue, refreshed.total.realized, refreshed.total.committed, refreshed.total.calendarLimit],
    [240000, 50000, 0, 15833]);
});

test('a consulta rejeita a leitura integral se qualquer registro estiver inválido ou inacessível', async () => {
  const budget = {find: async () => empty};
  const wallet = {find: async () => ({ownerId: 'outro', schemaVersion: 1 as const, revision: 1, operations: [opening]})};
  await assert.rejects(readBudgetView(user, budget, wallet), /Titularidade/);
  await assert.rejects(readBudgetView(user, {find: async () => ({...empty, revision: 1})}, {find: async () => undefined}), /histórico/);
  await assert.rejects(readBudgetView(user, budget, {find: async () => { throw new Error('leitura indisponível'); }}), /indisponível/);
});

test('reconciliação confirma operação idêntica mesmo com revisão posterior e tentativa diferente', () => {
  const first = confirmBudget(prepareBudget(empty, change), change, date);
  const next = {...change, id: 'later', expectedRevision: 1, scope: 'month' as const};
  const later = confirmBudget(prepareBudget(first, next), next, date);
  const pending = {...change, id: 'pending', expectedRevision: 2};
  const fresh = readBudgetRecord(user, prepareBudget(later, pending));
  assert.equal(budgetOperationState(fresh, change), 'confirmed');
  assert.strictEqual(confirmBudget(fresh, change, '2029-01-01'), fresh);
  assert.strictEqual(discardBudget(fresh, change), fresh);
  assert.strictEqual(fresh.pending?.id, pending.id);
});

test('o mesmo ID com divergência em qualquer campo gera conflito na recuperação', () => {
  const saved = {...change, month: '2028-02', correction: 'Ajuste autorizado'};
  const variants = [
    {expectedRevision: 2}, {submittedOn: '2028-03-21'}, {month: '2028-01'}, {scope: 'month' as const},
    {correction: 'Outra justificativa'}, {plan: percent},
    {plan: {...fixed, values: amounts(10, 15000, 0)}},
    {plan: {...fixed, values: amounts(100000, 10, 0)}},
    {plan: {...fixed, values: amounts(100000, 15000, 10)}},
  ];
  const pending = prepareBudget(empty, saved);
  const confirmed = confirmBudget(pending, saved, date);
  for (const patch of variants) {
    for (const record of [pending, confirmed]) {
      const different = {...saved, ...patch};
      assert.throws(() => budgetOperationState(record, different), {code: 'conflict'});
      assert.throws(() => discardBudget(record, different), {code: 'conflict'});
    }
  }
});

test('vigência vencida por virada de mês ou ano preserva tentativa e exige nova correção', () => {
  for (const [original, now] of [['2028-03-31', '2028-04-01'], ['2028-12-31', '2029-01-01']]) {
    const operation = {...change, submittedOn: original, month: original.slice(0, 7)};
    const pending = readBudgetRecord(user, structuredClone(prepareBudget(empty, operation)));
    assert.equal(budgetOperationState(pending, operation), 'pending');
    assert.equal(budgetNeedsHistoricalCorrection(operation, now), true);
    assert.throws(() => confirmBudget(pending, operation, now), {code: 'historical-confirmation'});
    assert.deepEqual(pending.pending, operation);
    const corrected = validateBudgetOperation({...operation, id: 'historical', submittedOn: now, correction: 'Autorizada'});
    const replaced = prepareBudget(discardBudget(pending, operation), corrected);
    assert.equal(confirmBudget(replaced, corrected, now).revision, 1);
    const earlier = confirmBudget(pending, operation, original);
    assert.equal(confirmBudget(earlier, operation, now), earlier);
  }
});
