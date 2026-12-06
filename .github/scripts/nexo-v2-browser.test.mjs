import assert from 'node:assert/strict';
import {test} from 'node:test';
import {activateReservePage, reserveChecks, waitForReserveChecks} from './nexo-v2-browser.mjs';

const ready = {
  documentFocused: true, visibility: 'visible', navigation: 'Metas', heading: 'Reserva e Metas',
  panelMounted: true, title: 'Resumo patrimonial', titleFocused: true, storageRead: 'validada',
  formPresent: true, formEnabled: true,
};

function timing() {
  let current = 0;
  return {now: () => current, sleep: async ms => { current += ms; }, budget: 300};
}

test('reativa a sessão principal antes de consultar foco e visibilidade', async () => {
  const events = [];
  const report = {};
  await activateReservePage(async method => { events.push(method); }, async () => {
    events.push('inspecionar');
    return ready;
  }, report, timing());
  assert.deepEqual(events, ['Page.bringToFront', 'inspecionar']);
  assert.equal(report.last.documentFocused, true);
  assert.deepEqual(report.pending, []);
});

test('comando CDP bem-sucedido não aprova um documento que continua sem foco real', async () => {
  const report = {};
  await assert.rejects(
    activateReservePage(async () => {}, async () => ({...ready, documentFocused: false, visibility: 'hidden'}),
      report, timing()),
    /documento ativo e visível/,
  );
  assert.equal(report.last.visibility, 'hidden');
  assert.deepEqual(report.pending, ['documento ativo e visível']);
});

test('registra cada verificação em separado enquanto o armazenamento carrega', async () => {
  const report = {};
  const loading = {...ready, storageRead: 'aguardando', formPresent: false, formEnabled: false};
  let first = true;
  await waitForReserveChecks(async () => {
    if (!first) return ready;
    first = false;
    return loading;
  }, report, reserveChecks, timing());

  const firstSatisfied = Object.fromEntries(report.steps.map(step => [step.name, step.firstSatisfiedMs]));
  assert.equal(firstSatisfied['foco no título'], 0);
  assert.equal(firstSatisfied['leitura do armazenamento'], 100);
  assert.equal(firstSatisfied['presença do formulário'], 100);
  assert.equal(firstSatisfied['habilitação do formulário'], 100);
});

test('preserva última leitura e distingue navegação, foco, armazenamento e formulário', async () => {
  const cases = [
    [{navigation: 'Início'}, 'navegação selecionada'],
    [{panelMounted: false}, 'montagem do painel'],
    [{titleFocused: false, activeElement: {tag: 'BODY'}}, 'foco no título'],
    [{storageRead: 'indisponível', alerts: ['Leitura inválida']}, 'leitura do armazenamento'],
    [{formPresent: false}, 'presença do formulário'],
    [{formEnabled: false}, 'habilitação do formulário'],
  ];
  for (const [failure, condition] of cases) {
    const last = {...ready, ...failure};
    const report = {};
    await assert.rejects(waitForReserveChecks(async () => last, report, reserveChecks, timing()),
      new RegExp(condition));
    assert.deepEqual(report.last, last);
    assert.deepEqual(report.pending, [condition]);
  }
});

test('não aprova verificações que nunca estiveram satisfeitas na mesma observação', async () => {
  const report = {};
  let index = 0;
  await assert.rejects(waitForReserveChecks(async () => index++ % 2 === 0
    ? {...ready, titleFocused: false} : {...ready, formEnabled: false}, report, reserveChecks, timing()));
  assert.equal(report.steps.find(step => step.name === 'foco no título').firstSatisfiedMs, 100);
  assert.equal(report.steps.find(step => step.name === 'habilitação do formulário').firstSatisfiedMs, 0);
});
