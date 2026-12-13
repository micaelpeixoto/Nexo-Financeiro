import assert from 'node:assert/strict';
import {test} from 'node:test';
import {
  activateReservePage, diagnoseReserveEnter, dispatchPilotKey, observeEnterActivation,
  reserveChecks, reserveFormChecks, waitForReserveChecks,
} from './nexo-v2-browser.mjs';

const ready = {
  documentFocused: true, visibility: 'visible', navigation: 'Metas', heading: 'Reserva e Metas',
  panelMounted: true, title: 'Reserva e Metas', titleFocused: true, storageRead: 'validada',
  novaMetaPresent: true, novaMetaEnabled: true, formPresent: false, formEnabled: false,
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
  const loading = {...ready, storageRead: 'aguardando', novaMetaPresent: false, novaMetaEnabled: false};
  let first = true;
  await waitForReserveChecks(async () => {
    if (!first) return ready;
    first = false;
    return loading;
  }, report, reserveChecks, timing());

  const firstSatisfied = Object.fromEntries(report.steps.map(step => [step.name, step.firstSatisfiedMs]));
  assert.equal(firstSatisfied['foco no título'], 0);
  assert.equal(firstSatisfied['leitura do armazenamento'], 100);
  assert.equal(firstSatisfied['presença do gatilho Nova meta'], 100);
  assert.equal(firstSatisfied['habilitação do gatilho Nova meta'], 100);
});

test('preserva última leitura e distingue navegação, foco, armazenamento e formulário', async () => {
  const cases = [
    [{navigation: 'Início'}, 'navegação selecionada'],
    [{panelMounted: false}, 'montagem do painel'],
    [{titleFocused: false, activeElement: {tag: 'BODY'}}, 'foco no título'],
    [{storageRead: 'indisponível', alerts: ['Leitura inválida']}, 'leitura do armazenamento'],
    [{novaMetaPresent: false}, 'presença do gatilho Nova meta'],
    [{novaMetaEnabled: false}, 'habilitação do gatilho Nova meta'],
    [{formPresent: true}, 'formulário fechado na chegada'],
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
    ? {...ready, titleFocused: false} : {...ready, novaMetaEnabled: false}, report, reserveChecks, timing()));
  assert.equal(report.steps.find(step => step.name === 'foco no título').firstSatisfiedMs, 100);
  assert.equal(report.steps.find(step => step.name === 'habilitação do gatilho Nova meta').firstSatisfiedMs, 0);
});

test('Enter envia um único caractere no keyDown seguido do keyUp sem texto', async () => {
  const calls = [];
  await dispatchPilotKey(async (...args) => { calls.push(args); }, 'Enter', 'Enter', 13);
  const common = {key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13, nativeVirtualKeyCode: 13};
  assert.deepEqual(calls, [
    ['Input.dispatchKeyEvent', {...common, type: 'keyDown', text: '\r', unmodifiedText: '\r'}],
    ['Input.dispatchKeyEvent', {...common, type: 'keyUp'}],
  ]);
});

test('as demais teclas preservam rawKeyDown e keyUp sem texto', async () => {
  for (const [key, code, windowsVirtualKeyCode] of [['Tab', 'Tab', 9], ['Home', 'Home', 36], ['ArrowDown', 'ArrowDown', 40]]) {
    const calls = [];
    await dispatchPilotKey(async (...args) => { calls.push(args); }, key, code, windowsVirtualKeyCode);
    assert.deepEqual(calls, ['rawKeyDown', 'keyUp'].map(type =>
      ['Input.dispatchKeyEvent', {key, code, windowsVirtualKeyCode, type}]));
  }
});

test('aguarda a resposta do keyDown antes de enviar keyUp', async () => {
  const calls = [];
  const {promise, resolve} = Promise.withResolvers();
  const dispatch = dispatchPilotKey(async (_, {type}) => {
    calls.push(type);
    if (type === 'keyDown') await promise;
  }, 'Enter', 'Enter', 13);
  assert.deepEqual(calls, ['keyDown']);
  resolve();
  await dispatch;
  assert.deepEqual(calls, ['keyDown', 'keyUp']);
});

test('propaga falha de CDP sem emitir uma segunda tentativa de tecla', async () => {
  for (const failure of ['keyDown', 'keyUp']) {
    const calls = [];
    const error = new Error('Falha CDP');
    await assert.rejects(dispatchPilotKey(async (_, {type}) => {
      calls.push(type);
      if (type === failure) throw error;
    }, 'Enter', 'Enter', 13), expected => expected === error);
    assert.deepEqual(calls, failure === 'keyDown' ? ['keyDown'] : ['keyDown', 'keyUp']);
  }
});

test('observa passivamente o cancelamento posterior e permite remover a observação', () => {
  const target = new EventTarget();
  const registration = [];
  const probe = observeEnterActivation({
    addEventListener(type, listener, options) {
      registration.push({type, options});
      target.addEventListener(type, listener, options);
    },
    removeEventListener(type, listener, capture) {
      target.removeEventListener(type, listener, {capture});
    },
  });
  target.addEventListener('keypress', event => event.preventDefault());
  const character = new Event('keypress', {cancelable: true});
  Object.defineProperties(character, {key: {value: 'Enter'}, charCode: {value: 13}});
  target.dispatchEvent(character);
  assert.deepEqual(registration, ['keydown', 'keypress', 'keyup', 'click'].map(type =>
    ({type, options: {capture: true, passive: true}})));
  assert.deepEqual(probe.read().map(({type, charCode, defaultPrevented, trusted}) =>
    ({type, charCode, defaultPrevented, trusted})),
  [{type: 'keypress', charCode: 13, defaultPrevented: true, trusted: false}]);
  probe.stop();
  target.dispatchEvent(new Event('click'));
  assert.equal(probe.read().length, 1);
});

test('diagnóstico separa tecla, caractere, ativação nativa e navegação', () => {
  const down = {type: 'keydown', key: 'Enter', trusted: true};
  const up = {...down, type: 'keyup'};
  const character = {...down, type: 'keypress', charCode: 13};
  const nativeClick = {type: 'click', detail: 0, trusted: true};
  const before = {navigation: 'Início', panelMounted: false};
  const expected = {
    keydown: true, keyup: true, carriageReturn: false, nativeClicks: 0, cancelledEvents: [],
    navigated: false, panelMounted: false,
  };
  assert.deepEqual(diagnoseReserveEnter({...before, enterEvents: [down, up]}), expected);
  assert.deepEqual(diagnoseReserveEnter({...before, enterEvents: [
    down, {...character, defaultPrevented: true}, {...nativeClick, trusted: false}, up,
  ]}), {...expected, carriageReturn: true, cancelledEvents: ['keypress']});
  assert.deepEqual(diagnoseReserveEnter({...ready, enterEvents: [down, character, nativeClick, up]}),
    {...expected, carriageReturn: true, nativeClicks: 1, navigated: true, panelMounted: true});
});

test('formulário sob demanda precisa estar montado e habilitado após o acionamento', async () => {
  const report = {};
  let reads = 0;
  await waitForReserveChecks(async () => ({...ready, formPresent: reads >= 1, formEnabled: reads++ >= 2}),
    report, reserveFormChecks, timing());
  assert.deepEqual(report.steps.map(step => step.firstSatisfiedMs), [100, 200]);
});

test('na volta à carteira, o clique deve atingir o botão Início', async () => {
  const {assertBackupHomeClick} = await import('./nexo-v2-browser.mjs');
  const home = {type: 'click', target: {tag: 'BUTTON', label: 'Início'}};
  assert.doesNotThrow(() => assertBackupHomeClick([home]));
  assert.throws(() => assertBackupHomeClick([{...home, target: {tag: 'INPUT', label: null}}]), /não atingiu Início/);
  assert.throws(() => assertBackupHomeClick([{...home, target: {tag: 'BUTTON', label: 'Mais'}}]), /não atingiu Início/);
});
