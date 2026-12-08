import assert from 'node:assert/strict';
import {test} from 'node:test';

import {projectBudget} from '../domain/budget.ts';
import {occurrenceId, type SeriesCreate} from '../domain/series.ts';
import {projectWallet, type WalletOperation} from '../domain/wallet.ts';
import {applyWalletOperation, validateWalletAttempt, validateWalletConfirmation, validateWalletRecord,
  runWalletConfirmation, validateWalletRecovery, walletAttemptStatus, type WalletRecord} from './wallet-store.ts';

const owner = {userId: 'ficticio-series'};
const today = '2027-02-15';
const create = {id: 'create', seriesId: 's', kind: 'series-create', ruleVersion: 1, category: 'Despesas',
  mode: 'installments', description: 'Compra de teste', amount: 10_000, count: 3, firstDueDate: '2027-01-31'} satisfies SeriesCreate;
const recurring = {id: 'annual', seriesId: 'r', kind: 'series-create', ruleVersion: 1, category: 'Lazer',
  mode: 'monthly', description: 'Mensal fictícia', amount: 8_000, firstDueDate: '2027-01-31'} satisfies SeriesCreate;
const opening = {id: 'initial', kind: 'opening', amount: 50_000, referenceDate: '2027-01-01', confirmed: false} satisfies WalletOperation;
const entryId = (ordinal: number) => occurrenceId('s', ordinal);
const settle = {id: 'pay', kind: 'settle', entryId: entryId(1), effectiveDate: '2027-02-02'} satisfies WalletOperation;
const edit = {id: 'edit', kind: 'series-edit', seriesId: 's', ordinal: 2, amount: 4_000,
  description: 'Segunda parcela', dueDate: '2027-02-28'} satisfies WalletOperation;
const apply = (record: WalletRecord | undefined, operation: WalletOperation, date = today) =>
  applyWalletOperation(owner, record, operation, record?.revision ?? 0, date).record;
const from = (...operations: WalletOperation[]) => operations.reduce<WalletRecord | undefined>(
  (record, operation) => apply(record, operation), undefined)!;

test('parcelas preservam centavos e âncora de janeiro através de fevereiro', () => {
  const wallet = projectWallet(from(create).operations);
  assert.deepEqual(wallet.seriesPage('s').map(({operation}) => [operation.amount, operation.dueDate]),
    [[3334, '2027-01-31'],[3333, '2027-02-28'],[3333, '2027-03-31']]);
  assert.deepEqual(wallet.seriesTotals('s'), {original: 10000, current: 10000, pending: 10000, paid: 0});
  const leap = projectWallet(from({...create, amount: 10001, firstDueDate: '2028-01-31'}).operations);
  assert.deepEqual(leap.seriesPage('s').map(({operation}) => [operation.amount, operation.dueDate]),
    [[3334, '2028-01-31'],[3334, '2028-02-29'],[3333, '2028-03-31']]);
});

test('valida quantidade, valor mínimo, limite civil e monetário', () => {
  for (const count of [0, 121, 1.5]) assert.throws(() => from({...create, count}), /quantidade/);
  assert.throws(() => from({...create, amount: 2}), /um centavo/);
  assert.throws(() => from({...create, firstDueDate: '9999-12-31'}), /faixa/);
  assert.throws(() => from({...create, amount: 100_000_000_000}), /limite monetário/);
  const limited = projectWallet(from({...create, count: 120, amount: 120}).operations);
  assert.deepEqual(limited.seriesPage('s', 1, 120).map(e => e.operation.amount), Array(120).fill(1));
  assert.equal(projectWallet(from({...create, count: 1, amount: 1}).operations).seriesPage('s').length, 1);
});

test('recorrência anual retorna ao 29/02 e respeita término inclusivo', () => {
  const annual = {...recurring, mode: 'yearly', firstDueDate: '2028-02-29', endDate: '2032-02-29'} as const;
  assert.deepEqual(projectWallet(from(annual).operations).seriesPage('r').map(e => e.operation.dueDate),
    ['2028-02-29','2029-02-28','2030-02-28','2031-02-28','2032-02-29']);
  assert.equal(projectWallet(from({...annual, endDate: '2031-02-27'}).operations).seriesPage('r').length, 3);
});

test('criação integra ou rejeita a série inteira em uma revisão', () => {
  const record = from(opening);
  assert.throws(() => apply(record, {...create, amount: 2}), /um centavo/);
  assert.equal(record.revision, 1);
  const created = apply(record, create);
  assert.equal(created.revision, 2);
  assert.equal(created.schemaVersion, 3);
  assert.equal(projectWallet(created.operations).balance, 50_000);
  assert.equal(projectWallet(created.operations).seriesPage('s').length, 3);
});

test('baixa, edição e cancelamento individual preservam totais e efeito único', () => {
  const history = from(opening, create, settle, edit);
  const projection = projectWallet(history.operations);
  assert.deepEqual(projection.seriesTotals('s'), {original: 10000, current: 10667, pending: 7333, paid: 3334});
  assert.equal(projection.balance, 46_666);
  assert.equal(projectBudget(history.operations, '2027-02', today).total.realized, 3334);
  const after = projectWallet(apply(history, {id: 'cancel', kind: 'series-cancel', seriesId: 's', ordinal: 3}).operations);
  assert.deepEqual(after.seriesTotals('s'), {original: 10000, current: 7334, pending: 4000, paid: 3334});
  assert.equal(after.balance, 46_666);
  assert.equal(after.movements.length, 1);
});

test('edição coletiva conserva exceções individuais e não muda vencimentos', () => {
  const operation = {id: 'all', kind: 'series-edit-future', seriesId: 's', ordinal: 1,
    reviewedOn: today, changes: {amount: 3500, description: 'Novo termo'}} satisfies WalletOperation;
  const record = from(create, settle, edit, operation);
  const result = projectWallet(record.operations).seriesPage('s');
  assert.deepEqual(result.map(e => e.operation.amount), [3334,4000,3500]);
  assert.deepEqual(result.map(e => e.operation.dueDate), ['2027-01-31','2027-02-28','2027-03-31']);
});

test('cancelamento coletivo por ordinal preserva vencidas, data de hoje e exceções', () => {
  const record = from({...create, firstDueDate: '2027-01-15', count: 5},
    {...edit, ordinal: 3, dueDate: '2027-03-16'}, {id: 'all', kind: 'series-cancel-future', seriesId: 's',
      ordinal: 2, reviewedOn: today});
  assert.deepEqual(projectWallet(record.operations).seriesPage('s').map(e=>e.cancelled), [false,false,false,true,true]);
});

test('ocorrência deslocada entre meses tem um compromisso e preserva identidade', () => {
  const record = from(recurring, {...edit, seriesId: 'r', ordinal: 1, dueDate: '2027-03-01'});
  const id = occurrenceId('r', 1);
  assert.equal(projectBudget(record.operations, '2027-01', today).total.committed, 0);
  assert.equal(projectBudget(record.operations, '2027-03', today).total.committed, 12_000);
  const wallet = projectWallet(record.operations);
  assert.equal(wallet.findEntry(id)?.series?.nominalDate, '2027-01-31');
  assert.equal(wallet.commitments('2027-03-01','2027-03-31').filter(x=>x.operation.id===id).length, 1);
  const paid = apply(record, {...settle, entryId: id});
  assert.equal(projectBudget(paid.operations,'2027-03',today).total.committed, 8000);
  assert.equal(projectBudget(paid.operations,'2027-02',today).total.realized, 4000);
});

test('encerrar exige exceções explícitas e conserva vencidas e vencimento hoje', () => {
  const record = from({...recurring, firstDueDate: '2027-01-15'},
    {...edit, seriesId: 'r', ordinal: 3, dueDate: '2027-03-20'});
  const op = {id: 'end', kind: 'series-end', seriesId: 'r', ordinal: 1, reviewedOn: today,
    exceptions: []} satisfies WalletOperation;
  assert.throws(() => apply(record, op), /exceções/);
  const closed = projectWallet(apply(record, {...op, exceptions: [3]}).operations);
  assert.deepEqual(closed.seriesPage('r').map(e=>[e.series?.ordinal,e.cancelled]), [[1,false],[2,false],[3,true]]);
  assert.equal(closed.findEntry(occurrenceId('r', 4)), undefined);
});

test('desfazer baixa permite nova baixa e mantém proteção contra edição e cancelamento', () => {
  const record = from(create, settle, {id:'undo',kind:'undo',settlementId:'pay'});
  assert.throws(() => apply(record, {...edit, ordinal: 1}), /histórico de baixa/);
  assert.throws(() => apply(record, {id:'generic',kind:'cancel',entryId:entryId(1)}), /fluxo da série/);
  assert.throws(() => apply(record, {id:'cancel',kind:'series-cancel',seriesId:'s',ordinal:1}), /histórico de baixa/);
  const paid = projectWallet(apply(record, {...settle,id:'new-payment'}).operations);
  assert.equal(paid.balance, -3334);
  assert.equal(paid.movements.filter(e=>!e.undone).length, 1);
});

test('quita por meta e preserva nominal após reembolso posterior', () => {
  const record = from(opening, create, {id:'goal', kind:'goal-create', goalId:'g', name:'Meta',
    target: 10_000, effectiveDate: today}, {id:'deposit',kind:'reserve-transfer',transfer:'contribute',goalId:'g',
    amount:10_000,effectiveDate:today}, {id:'meta-pay',kind:'goal-pay',goalId:'g',entryId:entryId(1),amount:3334,effectiveDate:today});
  const wallet = projectWallet(record.operations);
  assert.equal(wallet.balance, 40_000);
  assert.equal(wallet.goals[0].balance, 6666);
  assert.equal(wallet.patrimony, 46_666);
  const adjustment = apply(record, {id:'refund',kind:'reverse',reason:'reembolso',settlementId:'meta-pay',
    goalDestination:'goal',amount:1000,effectiveDate:'2027-03-01'}, '2027-03-01');
  const after = projectWallet(adjustment.operations);
  assert.equal(after.goals[0].balance, 7666);
  assert.equal(after.seriesTotals('s')?.paid, 3334);
  assert.equal(projectBudget(adjustment.operations,'2027-03','2027-03-01').total.realized, -1000);
});

test('reserva IDs virtuais contra colisão com operação, meta e lançamento', () => {
  const key = occurrenceId('r', 391);
  assert.throws(() => from(recurring, {...opening,id:key}), /identificador/);
  assert.throws(() => from(recurring, {kind:'goal-create',id:'g',goalId:key,name:'Meta',target:50,effectiveDate:today}), /identificador/);
  const ordinary = from({kind:'entry',id:key,amount:100,description:'Despesa',category:'Despesas',dueDate:today});
  assert.throws(() => apply(ordinary, recurring), /conflito/);
});

test('reprodução de regras coletivas sempre usa a data da revisão gravada', () => {
  const record = from(recurring, {id:'all',kind:'series-edit-future',seriesId:'r',ordinal:1,reviewedOn:today,changes:{amount:9000}});
  assert.deepEqual(validateWalletRecord(record,owner.userId), record);
  assert.equal(projectBudget(record.operations,'2027-01','2028-01-01').total.committed,8000);
  assert.equal(projectBudget(record.operations,'2027-02','2028-01-01').total.committed,9000);
  assert.equal(projectBudget(record.operations,'2027-02',today).total.committed,9000);
});

test('virada do dia com alvos mudados bloqueia tentativa, que segue recuperável', () => {
  const record = from({...recurring, firstDueDate:'2027-01-16'});
  const operation = {id:'edit-next',kind:'series-edit-future',seriesId:'r',ordinal:2,reviewedOn:today,changes:{amount:9900}} satisfies WalletOperation;
  const attempt = validateWalletAttempt({ownerId:owner.userId,schemaVersion:3,expectedRevision:record.revision,
    submittedOn:today,operation},owner.userId);
  assert.throws(() => apply(record,operation,'2027-02-16'), /alvos/);
  assert.equal(walletAttemptStatus(record,attempt),'pending');
  assert.equal(validateWalletRecovery({record,attempt},owner.userId).details?.series?.operation.kind,'series-edit-future');
});

test('repetição, revisão concorrente, titularidade e prefixo', () => {
  const record = from(opening);
  const request = {ownerId:owner.userId,schemaVersion:3,expectedRevision:record.revision,submittedOn:today,operation:create};
  const confirmed = apply(record,create);
  const later = apply(confirmed,edit);
  assert.equal(walletAttemptStatus(later,validateWalletAttempt(request,owner.userId)),'confirmed');
  assert.deepEqual(validateWalletConfirmation(later,validateWalletAttempt(request,owner.userId),record),later);
  assert.equal(applyWalletOperation(owner,later,create,record.revision,today).changed,false);
  assert.throws(() => apply(later,{...create,amount:10001}),/dados diferentes/);
  assert.throws(() => applyWalletOperation(owner,later,settle,record.revision,today),/outra aba/);
  assert.throws(() => validateWalletRecord(later,'ficticio-outro'),/Titularidade/);
});

test('paginação na faixa civil antiga e limite das agregações', () => {
  const record = from({...recurring,firstDueDate:'0001-01-31'});
  const wallet = projectWallet(record.operations);
  const page = wallet.commitments('0001-01-01','2027-01-31',{limit:3});
  assert.equal(page.length,3);
  const last = page[2].operation;
  const next = wallet.commitments('0001-01-01','2027-01-31',{limit:3,after:{date:last.dueDate,id:last.id}});
  assert.equal(next[0].operation.dueDate,'0001-04-30');
  assert.equal(record.operations.length,1);
  assert.equal(wallet.entries.length,0);
  assert.equal(projectBudget(record.operations,'2027-02',today).total.committed,8000);
  const extreme = from({...create,amount:99_999_999_999});
  assert.throws(() => apply(extreme,{...edit,amount:99_999_999_999}),/limite monetário/);
});

test('a revisão recuperada mantém conteúdo, revisão, saldo e compromissos até confirmar', () => {
  const record = from(opening);
  const request = validateWalletAttempt({ownerId: owner.userId, schemaVersion: 3,
    expectedRevision: record.revision, submittedOn: today, operation: create}, owner.userId);
  const recovered = validateWalletRecovery(structuredClone({record, attempt: request}), owner.userId, record);
  assert.deepEqual(recovered.attempt, request);
  assert.deepEqual(recovered.record, record);
  const review = recovered.details!.series!;
  assert.equal(review.before.balance, review.after.balance);
  assert.equal(review.before.commitments('2027-02-01', '2027-02-28').length, 0);
  assert.equal(review.after.commitments('2027-02-01', '2027-02-28').length, 1);
  assert.equal(walletAttemptStatus(record, request), 'pending');
  const saved = apply(record, create);
  assert.equal(walletAttemptStatus(saved, request), 'confirmed');
  assert.deepEqual(projectWallet(saved.operations).seriesSummary('s'), review.after.seriesSummary('s'));
});

test('uma resposta inválida de recuperação bloqueia a revisão e o conflito conserva seus termos', () => {
  const record = from(opening, create);
  const attempt = validateWalletAttempt({ownerId: owner.userId, schemaVersion: 3,
    expectedRevision: record.revision, submittedOn: today, operation: edit}, owner.userId);
  assert.throws(() => validateWalletRecovery({record: {...record, revision: 99}, attempt}, owner.userId), /Revisão/);
  assert.throws(() => validateWalletRecovery({record, attempt: {...attempt, ownerId: 'outra'}}, owner.userId), /Titularidade/);
  const updated = apply(record, {...edit, id: 'outra-aba', amount: 6400});
  const recovery = validateWalletRecovery({record: updated, attempt}, owner.userId, record);
  assert.equal(walletAttemptStatus(recovery.record, attempt), 'conflict');
  assert.equal(recovery.details!.series!.before.findEntry(entryId(2))!.operation.amount, 3333);
  assert.equal(recovery.details!.series!.after.findEntry(entryId(2))!.operation.amount, 4000);
  assert.notEqual(recovery.details!.series!.after.findEntry(entryId(2))!.operation.amount,
    projectWallet(updated.operations).findEntry(entryId(2))!.operation.amount);
});

test('revisão coletiva informa intervalos, valores e as causas que preservam exceções e baixas', () => {
  const record = from(create, settle, edit);
  const op = {id: 'revisao-grupo', kind: 'series-edit-future', seriesId: 's', ordinal: 1,
    changes: {amount: 3500}, reviewedOn: today} as const;
  const attempt = validateWalletAttempt({ownerId: owner.userId, schemaVersion: 3, expectedRevision: record.revision,
    submittedOn: today, operation: op}, owner.userId);
  const review = validateWalletRecovery({record, attempt}, owner.userId).details!.series!;
  assert.deepEqual(review.before.seriesPreserved(op).map(({ordinal, reason}) => [ordinal, reason]),
    [[1, 'Histórico de baixa'], [2, 'Exceção individual preservada']]);
  assert.deepEqual(review.impact!.ranges.map(r => [r.first, r.last, r.dueDate, r.lastDueDate, r.previous, r.amount]),
    [[3, 3, '2027-03-31', '2027-03-31', 3333, 3500]]);
  assert.deepEqual(review.before.seriesSummary('s'), {original: 10000n, current: 10667n, paid: 3334n, pending: 7333n});
  const saved = apply(record, op);
  assert.deepEqual(review.after.seriesSummary('s'), {original: 10000n, current: 10834n, paid: 3334n, pending: 7500n});
  assert.deepEqual(review.after.seriesSummary('s'), projectWallet(saved.operations).seriesSummary('s'));
});

test('histórico preserva o termo anterior em edições sucessivas e mantém cancelamentos rastreáveis', () => {
  const record = from(create, edit, {...edit, id: 'nova-edicao', dueDate: '2027-03-09', amount: 4560},
    {kind: 'series-cancel', id: 'cancelar-segunda', seriesId: 's', ordinal: 2});
  const wallet = projectWallet(record.operations);
  const events = wallet.seriesHistory('s');
  assert.deepEqual(events.map(event => event.operation.id), ['create', 'edit', 'nova-edicao', 'cancelar-segunda']);
  assert.deepEqual(events.slice(1).map(e => [e.previous?.amount, e.current?.amount]),
    [[3333, 4000], [4000, 4560], [4560, undefined]]);
  assert.equal(events.at(-1)!.previous!.dueDate, '2027-03-09');
  assert.equal(wallet.findEntry(entryId(2))?.cancelled, true);
});

test('recorrência indeterminada tem cauda aberta e o encerramento explicita exceções atingidas', () => {
  const record = from({...recurring, firstDueDate: '0001-01-31'},
    {...edit, seriesId: 'r', ordinal: 1, dueDate: '2027-03-01'});
  const wallet = projectWallet(record.operations);
  const close = {kind: 'series-end', id: 'fim', seriesId: 'r', ordinal: 1, reviewedOn: today, exceptions: [1]} as const;
  const operation = {...close, exceptions: [...close.exceptions]};
  assert.deepEqual(wallet.seriesSummary('r'), {original: undefined, current: undefined, paid: 0n, pending: undefined});
  const impact = wallet.seriesImpact(operation);
  assert.equal(impact.ranges.length, 1);
  assert.equal(impact.ranges[0].openEnd, true);
  assert.deepEqual(impact.exceptions.map(e => e.operation.id), [occurrenceId('r', 1)]);
  const after = projectWallet(apply(record, operation).operations);
  assert.equal(after.seriesSummary('r')?.original, undefined);
  assert.equal(typeof after.seriesSummary('r')?.pending, 'bigint');
  assert.equal(after.seriesHistory('r').at(-1)?.impact?.exceptions[0].cancelled, false);
  assert.equal(after.findEntry(occurrenceId('r', 1))?.cancelled, true);
});

test('recorrência finita apresenta somas nominais exatas, mesmo acima de um inteiro seguro', () => {
  const record = from({...recurring, amount: 99_999_999_999, firstDueDate: '0001-01-01', endDate: '9999-12-31'});
  const wallet = projectWallet(record.operations);
  assert.equal(wallet.entries.length, 0);
  assert.deepEqual(wallet.seriesSummary('r'), {original: 11_998_799_999_880_012n,
    current: 11_998_799_999_880_012n, pending: 11_998_799_999_880_012n, paid: 0n});
});

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (error: unknown) => void;
  const promise = new Promise<T>((done, fail) => { resolve = done; reject = fail; });
  return {promise, resolve, reject};
}

function confirmationFlow() {
  const base = from(opening);
  const attempt = validateWalletAttempt({ownerId: owner.userId, schemaVersion: 3,
    expectedRevision: base.revision, submittedOn: today, operation: create}, owner.userId);
  const confirmed = apply(base, create);
  const later = apply(confirmed, edit);
  const preparation = deferred<void>();
  const confirmation = deferred<{record: WalletRecord; alreadyConfirmed: boolean}>();
  const dismissal = deferred<'confirmed'>();
  const reachedConfirm = deferred<void>();
  const reachedDismiss = deferred<void>();
  const state = {current: true, sameView: true, busy: true, record: base, attempt: undefined as string | undefined,
    message: 'Gravando…', navigations: 0, focus: 0, retries: 0, calls: [] as string[]};
  function run(prepare = false) {
    return runWalletConfirmation({
      prepare() { state.calls.push('prepare'); return preparation.promise; },
      confirm() { state.calls.push('confirm'); reachedConfirm.resolve(); return confirmation.promise; },
      dismiss() { state.calls.push('dismiss'); reachedDismiss.resolve(); return dismissal.promise; },
    }, owner, attempt, prepare, () => today, {current: () => state.current, sameView: () => state.sameView}, {
      prepared() { state.attempt = attempt.operation.id; },
      confirmed(response, sameView) {
        state.record = validateWalletConfirmation(response.record, attempt, state.record);
        state.message = 'Confirmada';
        state.navigations += Number(sameView);
      },
      dismissed(sameView) { state.attempt = undefined; state.focus += Number(sameView); },
      failed() { state.message = 'Erro'; state.retries++; },
      finished() { state.busy = false; },
    });
  }
  function replace() {
    Object.assign(state, {current: false, busy: true, record: later, attempt: 'nova-tentativa', message: 'Fluxo atual'});
  }
  return {state, run, replace, attempt, confirmed, later, preparation, confirmation, dismissal, reachedConfirm, reachedDismiss};
}

test('preparação tardia jamais inicia confirmação na conexão substituída', async () => {
  const flow = confirmationFlow();
  const pending = flow.run(true);
  flow.replace();
  flow.preparation.resolve();
  await pending;
  assert.deepEqual(flow.state.calls, ['prepare']);
  assert.equal(flow.state.attempt, 'nova-tentativa');
  assert.equal(flow.state.busy, true);
});

test('confirmação tardia preserva revisão 3, tentativa, mensagens, foco e bloqueio atuais', async () => {
  const flow = confirmationFlow();
  const pending = flow.run();
  await flow.reachedConfirm.promise;
  flow.replace();
  flow.confirmation.resolve({record: flow.confirmed, alreadyConfirmed: false});
  await pending;
  assert.deepEqual(flow.state, {current: false, sameView: true, busy: true, record: flow.later,
    attempt: 'nova-tentativa', message: 'Fluxo atual', navigations: 0, focus: 0, retries: 0, calls: ['confirm']});
});

test('mudança de tela na mesma conexão preserva confirmação sem redirecionar nem roubar foco', async () => {
  const flow = confirmationFlow();
  const pending = flow.run();
  flow.state.sameView = false;
  flow.confirmation.resolve({record: flow.confirmed, alreadyConfirmed: false});
  flow.dismissal.resolve('confirmed');
  await pending;
  assert.equal(flow.state.record.revision, 2);
  assert.equal(flow.state.navigations, 0);
  assert.equal(flow.state.focus, 0);
  assert.equal(flow.state.busy, false);
});

test('descarte tardio deixa a tentativa e o bloqueio da conexão nova intactos', async () => {
  const flow = confirmationFlow();
  const pending = flow.run();
  flow.confirmation.resolve({record: flow.confirmed, alreadyConfirmed: false});
  await flow.reachedDismiss.promise;
  flow.replace();
  flow.dismissal.resolve('confirmed');
  await pending;
  assert.equal(flow.state.attempt, 'nova-tentativa');
  assert.equal(flow.state.focus, 0);
  assert.equal(flow.state.record.revision, 3);
  assert.equal(flow.state.busy, true);
});

test('erro tardio em preparação, confirmação ou descarte não pede reconexão nem muda a mensagem', async () => {
  for (const phase of ['prepare', 'confirm', 'dismiss']) {
    const flow = confirmationFlow();
    const pending = flow.run(phase === 'prepare');
    if (phase === 'dismiss') {
      flow.confirmation.resolve({record: flow.confirmed, alreadyConfirmed: false});
      await flow.reachedDismiss.promise;
    }
    flow.replace();
    (phase === 'prepare' ? flow.preparation : phase === 'confirm' ? flow.confirmation : flow.dismissal).reject(new Error(phase));
    await pending;
    assert.equal(flow.state.message, 'Fluxo atual');
    assert.equal(flow.state.retries, 0);
    assert.equal(flow.state.busy, true);
  }
});

test('recuperação de confirmação persistida ignora retorno antigo e não repete operação', async () => {
  const flow = confirmationFlow();
  const pending = flow.run();
  const recovered = validateWalletRecovery({record: flow.later, attempt: flow.attempt}, owner.userId);
  flow.replace();
  flow.confirmation.resolve({record: flow.confirmed, alreadyConfirmed: false});
  await pending;
  assert.deepEqual(flow.state.calls, ['confirm']);
  assert.equal(walletAttemptStatus(recovered.record, recovered.attempt!), 'confirmed');
  assert.equal(recovered.record!.operations.filter(op => op.id === flow.attempt.operation.id).length, 1);
});

test('fluxo ativo mantém preparação, confirmação e descarte, e libera o bloqueio', async () => {
  const flow = confirmationFlow();
  const pending = flow.run(true);
  flow.preparation.resolve();
  flow.confirmation.resolve({record: flow.confirmed, alreadyConfirmed: false});
  flow.dismissal.resolve('confirmed');
  await pending;
  assert.deepEqual(flow.state.calls, ['prepare', 'confirm', 'dismiss']);
  assert.equal(flow.state.record.revision, 2);
  assert.equal(flow.state.navigations, 1);
  assert.equal(flow.state.focus, 1);
  assert.equal(flow.state.attempt, undefined);
  assert.equal(flow.state.busy, false);
});
