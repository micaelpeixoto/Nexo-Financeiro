import {reserveBrowserFixture} from './nexo-reserve-browser-fixture.mjs';
import {assertWalletStorage, instrumentWalletStorage} from './nexo-wallet-probe.mjs';
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {existsSync} from 'node:fs';
import {mkdtemp, rm, writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import {setTimeout as delay} from 'node:timers/promises';

const plan = [320, 360, 390].flatMap(width => [false, true].map(blockFonts => ({
  width, blockFonts, screenshot: `nexo-${width}-fonte-${blockFonts ? 'bloqueada' : 'permitida'}.png`,
})));

function errorDetails(error) {
  return {message: error.message, code: error.code, cause: error.cause?.message ?? error.cause};
}

export async function runScenarios(check, infrastructureFailure) {
  const results = [];
  for (const scenario of plan) {
    const fatal = infrastructureFailure();
    if (fatal) {
      results.push({...scenario, status: 'não executado', screenshot: null, error: errorDetails(fatal)});
      continue;
    }

    const result = {...scenario, screenshot: null};
    try {
      await check(scenario, result);
      result.status = 'aprovado';
    } catch (error) {
      result.status = (result.failedWithInfrastructure ?? Boolean(infrastructureFailure()))
        ? 'falha de infraestrutura' : 'reprovado';
      delete result.failedWithInfrastructure;
      result.error = errorDetails(error);
    }
    results.push(result);
  }
  return results;
}

const snapshot = `(() => {
  const origin = location.origin;
  const root = document.documentElement;
  const body = document.body;
  if (!root || !body) return {origin, ready: false, domAvailable: false};

  const nav = document.querySelector('nav[aria-label="Navegação principal"]');
  const active = nav?.querySelectorAll('[aria-current="page"]') ?? [];
  return {
    origin,
    domAvailable: true,
    ready: document.readyState === 'complete',
    heading: document.querySelector('#root h1')?.textContent.trim(),
    development: document.querySelector('.environment-label')?.textContent.trim(),
    width: innerWidth,
    height: innerHeight,
    scrollWidth: Math.max(root.scrollWidth, body.scrollWidth),
    positions: nav?.children.length,
    active: [...active].map(item => item.textContent.trim()),
    budgetEnabled: Boolean(nav?.querySelector('button[aria-label="Orçamento"]:enabled')),
    disabled: nav?.querySelectorAll('button:disabled').length,
    fonts: document.fonts.status,
    loadedJakartaFaces: [...document.fonts].filter(face =>
      face.family.replace(/['"]/g, '') === 'Plus Jakarta Sans' && face.status === 'loaded').length,
    storageAccesses: window.__nexoWalletStorage,
    balance: document.querySelector('[data-testid="wallet-balance"]')?.textContent.trim(),
  };
})()`;

export async function waitForSnapshot(send, origin, result, now = Date.now, sleep = delay) {
  const deadline = now() + 20_000;
  do {
    const response = await send('Runtime.evaluate', {expression: snapshot, returnByValue: true});
    assert.equal(response.exceptionDetails, undefined, 'Falha ao inspecionar o DOM');
    const actual = response.result.value;
    result.actual = actual;
    if (actual.domAvailable && actual.ready && actual.origin !== 'null') {
      assert.equal(actual.origin, origin, 'Origem inesperada no documento');
      if (actual.heading && actual.development && actual.positions !== undefined && actual.fonts === 'loaded' && actual.balance && actual.balance !== '—') {
        return actual;
      }
    }
    const remaining = deadline - now();
    if (remaining <= 0) break;
    await sleep(Math.min(200, remaining));
  } while (now() < deadline);

  const last = result.actual;
  throw new Error(`Prazo de 20 s excedido ao aguardar o DOM e a montagem do React. Última inspeção: ${JSON.stringify({
    origin: last?.origin, domAvailable: last?.domAvailable, ready: last?.ready,
    heading: last?.heading, development: last?.development, positions: last?.positions, fonts: last?.fonts,
  })}`);
}

export async function checkChromeReadiness(cdp, report, budget = 15_000) {
  const started = performance.now();
  const deadline = started + budget;
  report.status = 'em execução';
  report.timeoutMs = budget;
  report.commands = [];
  for (const method of ['Browser.getVersion', 'Target.getTargets']) {
    const step = {method, startedMs: Math.round(performance.now() - started)};
    report.commands.push(step);
    try {
      const remaining = Math.floor(deadline - performance.now());
      if (remaining <= 0) throw Object.assign(new Error(`Timeout em ${method}`), {code: 'CDP_TIMEOUT'});
      const result = await cdp(method, {}, undefined, remaining);
      if (performance.now() >= deadline) throw Object.assign(new Error(`Timeout em ${method}`), {code: 'CDP_TIMEOUT'});
      if (method === 'Browser.getVersion') {
        assert.ok(result?.product && result?.protocolVersion, 'Resposta de versão CDP inválida');
        report.product = result.product;
        report.protocolVersion = result.protocolVersion;
      } else {
        assert.ok(Array.isArray(result?.targetInfos), 'Resposta de alvos CDP inválida');
        report.targetCount = result.targetInfos.length;
      }
      step.status = 'aprovado';
    } catch (error) {
      step.status = 'reprovado';
      report.status = 'reprovado';
      report.failure = {kind: error.code === 'CDP_TIMEOUT' ? 'timeout'
        : error.code === 'CHROME_EXIT' ? 'processo encerrado' : 'comunicação', ...errorDetails(error)};
      throw error;
    } finally {
      report.elapsedMs = Math.round(performance.now() - started);
      step.elapsedMs = report.elapsedMs - step.startedMs;
    }
  }
  report.status = 'aprovado';
}

export async function dispatchPilotKey(send, key, code, virtualKey) {
  const event = {key, code, windowsVirtualKeyCode: virtualKey};
  if (key === 'Enter') {
    // Chromium needs the carriage return on keyDown for native button activation.
    event.nativeVirtualKeyCode = virtualKey;
    await send('Input.dispatchKeyEvent', {...event, type: 'keyDown', text: '\r', unmodifiedText: '\r'});
  } else {
    await send('Input.dispatchKeyEvent', {...event, type: 'rawKeyDown'});
  }
  await send('Input.dispatchKeyEvent', {...event, type: 'keyUp'});
}

export function observeEnterActivation(document) {
  const events = [];
  const target = event => ({
    tag: event.target?.tagName ?? null,
    id: event.target?.id || null,
    label: event.target?.getAttribute?.('aria-label') ?? null,
    text: event.target?.textContent?.trim().slice(0, 100) ?? null,
  });
  const observe = event => {
    if (event.type === 'click' || event.key === 'Enter' || event.charCode === 13) {
      // Bound the diagnostic and keep the event until inspection so cancellation by later handlers is visible.
      if (events.length < 24) events.push({event, target: target(event)});
    }
  };
  const types = ['keydown', 'keypress', 'keyup', 'click'];
  for (const type of types) document.addEventListener(type, observe, {capture: true, passive: true});
  return {
    read: () => events.map(({event, target}) => ({
      type: event.type, key: event.key ?? null, code: event.code ?? null,
      charCode: event.charCode ?? null, target, trusted: event.isTrusted,
      defaultPrevented: event.defaultPrevented, detail: event.detail ?? null,
    })),
    stop: () => {
      for (const type of types) document.removeEventListener(type, observe, true);
    },
  };
}

export function diagnoseReserveEnter(state) {
  const events = state?.enterEvents ?? [];
  const enter = type => events.some(event => event.type === type && event.key === 'Enter' && event.trusted);
  return {
    keydown: enter('keydown'),
    carriageReturn: events.some(event => event.type === 'keypress' && event.charCode === 13 && event.trusted),
    keyup: enter('keyup'),
    nativeClicks: events.filter(event => event.type === 'click' && event.trusted && event.detail === 0).length,
    cancelledEvents: events.filter(event => event.defaultPrevented).map(event => event.type),
    navigated: state?.navigation === 'Metas',
    panelMounted: state?.panelMounted ?? false,
  };
}

const reserveSnapshot = `(() => {
  const panel = document.querySelector('.reserve-panel');
  const title = panel?.querySelector('h2');
  const summary = panel?.firstElementChild;
  const status = summary?.querySelector('[role="status"]')?.textContent.trim();
  const form = panel?.querySelector('form');
  const active = document.activeElement;
  const selected = document.querySelector('nav button[aria-current="page"]');
  return {
    documentFocused: document.hasFocus(),
    visibility: document.visibilityState,
    activeElement: active && {
      tag: active.tagName,
      label: active.getAttribute('aria-label'),
      text: active === document.body ? null : active.textContent.trim().slice(0, 100),
    },
    navigation: selected?.getAttribute('aria-label') ?? null,
    heading: document.querySelector('main h1')?.textContent.trim() ?? null,
    panelMounted: Boolean(panel),
    title: title?.textContent.trim() ?? null,
    titleFocused: Boolean(title && active === title),
    storageRead: summary?.querySelector('.reserve-balances') ? 'validada'
      : status === 'Dados indisponíveis.' ? 'indisponível' : panel ? 'aguardando' : 'não iniciada',
    storageStatus: status ?? null,
    formPresent: Boolean(form),
    formEnabled: Boolean(form?.querySelector('fieldset:enabled')),
    enterEvents: window.__nexoEnterProbe?.read() ?? [],
    alerts: [...(panel?.querySelectorAll('[role="alert"]') ?? [])].map(element => element.textContent.trim().slice(0, 240)),
  };
})()`;

const isActiveDocument = state => state.documentFocused && state.visibility === 'visible';
const activationCheck = ['documento ativo e visível', isActiveDocument];

export const reserveChecks = [
  activationCheck,
  ['navegação selecionada', state => state.navigation === 'Metas' && state.heading === 'Reserva e Metas'],
  ['montagem do painel', state => state.panelMounted && state.title === 'Resumo patrimonial'],
  ['foco no título', state => state.titleFocused],
  ['leitura do armazenamento', state => state.storageRead === 'validada'],
  ['presença do formulário', state => state.formPresent],
  ['habilitação do formulário', state => state.formEnabled],
];

export async function waitForReserveChecks(read, report, checks, {budget = 10_000, now = Date.now, sleep = delay} = {}) {
  const started = now();
  const deadline = started + budget;
  const steps = checks.map(([name]) => ({name, satisfied: false, firstSatisfiedMs: null}));
  report.steps = steps;
  do {
    const state = await read();
    report.last = state;
    const elapsed = now() - started;
    for (const [index, [, criterion]] of checks.entries()) {
      const step = steps[index];
      step.satisfied = Boolean(criterion(state));
      if (step.satisfied && step.firstSatisfiedMs === null) step.firstSatisfiedMs = elapsed;
    }
    const pending = steps.filter(step => !step.satisfied).map(step => step.name);
    report.pending = pending;
    if (!pending.length) return state;
    const remaining = deadline - now();
    if (remaining <= 0) break;
    await sleep(Math.min(100, remaining));
  } while (now() < deadline);
  throw new Error(`Prazo excedido em Metas: ${report.pending.join(', ')}`);
}

export async function activateReservePage(send, read, report, timing = {}) {
  await send('Page.bringToFront');
  report.command = 'Page.bringToFront';
  await waitForReserveChecks(read, report, [activationCheck], {budget: 2_000, ...timing});
}

async function main() {
  const [executable, evidence, runnerTemp] = process.argv.slice(2);
  const origin = 'http://127.0.0.1:3001';
  const profile = await mkdtemp(join(runnerTemp, 'nexo-chrome-'));
  const chrome = spawn(executable, [
    '--headless', '--remote-debugging-pipe', '--no-first-run',
    '--no-default-browser-check', '--disable-background-networking',
    `--user-data-dir=${profile}`, 'about:blank',
  ], {stdio: ['ignore', 'inherit', 'inherit', 'pipe', 'pipe']});

  const [sendPipe, receivePipe] = chrome.stdio.slice(3);
  const responses = new Map();
  const scenarios = new Map();
  const secondaryErrors = [];
  let fatalError;
  let shuttingDown = false;
  const closed = new Promise(resolve => chrome.once('close', () => resolve(true)));
  let sequence = 0;
  let buffer = '';

  function failPending(error) {
    for (const callback of responses.values()) callback(error);
    responses.clear();
  }
  function failInfrastructure(error) {
    if (shuttingDown) return;
    fatalError ??= error;
    failPending(fatalError);
  }

  chrome.on('error', failInfrastructure);
  chrome.on('exit', (code, signal) => failInfrastructure(Object.assign(new Error(`Chrome encerrou: ${code ?? signal}`), {code: 'CHROME_EXIT'})));
  sendPipe.on('error', failInfrastructure);
  receivePipe.on('error', failInfrastructure);
  receivePipe.on('end', () => {
    const exit = chrome.exitCode ?? chrome.signalCode;
    failInfrastructure(exit === null ? new Error('Pipe de leitura CDP encerrado')
      : Object.assign(new Error(`Chrome encerrou: ${exit}`), {code: 'CHROME_EXIT'}));
  });
  const onInterrupt = () => failInfrastructure(new Error('Piloto interrompido por SIGINT'));
  const onTerminate = () => failInfrastructure(new Error('Piloto interrompido por SIGTERM'));
  process.on('SIGINT', onInterrupt);
  process.on('SIGTERM', onTerminate);

  receivePipe.setEncoding('utf8').on('data', chunk => {
    buffer += chunk;
    let boundary = buffer.indexOf('\0');
    while (boundary !== -1) {
      let message;
      try {
        message = JSON.parse(buffer.slice(0, boundary));
      } catch (error) {
        failInfrastructure(new Error('Resposta CDP inválida', {cause: error}));
        return;
      }
      buffer = buffer.slice(boundary + 1);
      boundary = buffer.indexOf('\0');

      if (message.id !== undefined) {
        responses.get(message.id)?.(message.error, message.result);
        continue;
      }

      const scenario = scenarios.get(message.sessionId);
      if (!scenario) continue;
      const event = message.params;
      if (message.method === 'Runtime.exceptionThrown') {
        scenario.errors.push(event.exceptionDetails.exception?.description ?? event.exceptionDetails.text);
      }
      if (message.method === 'Runtime.consoleAPICalled' && event.type === 'error') {
        scenario.errors.push(event.args.map(arg => arg.description ?? arg.value ?? arg.type).join(' '));
      }
      if (message.method === 'Network.requestWillBeSent') {
        scenario.requests.set(event.requestId, event.request.url);
      }
      if (message.method === 'Network.loadingFailed') {
        const url = scenario.requests.get(event.requestId) ?? '';
        const error = {url, reason: event.errorText, blockedReason: event.blockedReason};
        if (/^https:\/\/fonts\.(googleapis|gstatic)\.com\//.test(url)) {
          scenario.fontFailures.push(error);
        } else if (url.startsWith(origin + '/') && !event.canceled) {
          scenario.errors.push(`${url}: ${event.errorText}`);
        }
      }
      if (message.method === 'Network.responseReceived' && event.response.status >= 400
          && ['Document', 'Script', 'Stylesheet'].includes(event.type)
          && event.response.url.startsWith(origin + '/')) {
        scenario.errors.push(`${event.response.url}: HTTP ${event.response.status}`);
      }
    }
  });

  function cdp(method, params = {}, sessionId, timeoutMs = 8_000) {
    if (fatalError) return Promise.reject(fatalError);
    const id = ++sequence;
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => failInfrastructure(Object.assign(new Error(`Timeout em ${method}`), {code: 'CDP_TIMEOUT'})), timeoutMs);
      function complete(error, result) {
        clearTimeout(timer);
        responses.delete(id);
        if (error) reject(error instanceof Error ? error : new Error(`${method}: ${error.message}`));
        else resolve(result);
      }
      responses.set(id, complete);
      sendPipe.write(JSON.stringify({id, method, params, sessionId}) + '\0', error => {
        if (error) failInfrastructure(error);
      });
    });
  }

  const storageProbe = `(${instrumentWalletStorage})()`;

  async function capture(send, screenshot, result) {
    const {data} = await send('Page.captureScreenshot', {format: 'png'});
    await writeFile(join(evidence, screenshot), Buffer.from(data, 'base64'));
    result.screenshot = screenshot;
  }

  async function checkReserve(send, other, readReserve, width, name, result) {
    async function evaluate(expression) {
      const response = await send('Runtime.evaluate', {expression, returnByValue: true});
      const exception = response.exceptionDetails;
      assert.equal(exception, undefined, exception?.exception?.description ?? exception?.text ?? 'Falha ao testar Reserva e Metas');
      return response.result.value;
    }
    async function waitFor(expression, label) {
      result.reserveFlow.lastCondition = label;
      const deadline = Date.now() + 10_000;
      do {
        if (await evaluate(expression)) return;
        await delay(100);
      } while (Date.now() < deadline);
      throw new Error(`Prazo excedido: ${label}`);
    }
    const key = (key, code, virtualKey) => dispatchPilotKey(send, key, code, virtualKey);
    const {reserveFlow} = result;
    reserveFlow.enters = [];
    async function pressEnter(action) {
      reserveFlow.lastCondition = action;
      await evaluate(`(() => {
        window.__nexoEnterProbe?.stop();
        window.__nexoEnterProbe = (${observeEnterActivation})(document);
      })()`);
      const entry = {action, before: await readReserve()};
      reserveFlow.enters.push(entry);
      if (action === 'abrir Metas') {
        reserveFlow.beforeEnter = entry.before;
        assert.ok(isActiveDocument(entry.before) && entry.before.activeElement?.tag === 'BUTTON' &&
          entry.before.activeElement.label === 'Metas',
          'O botão Metas não recebeu foco em um documento ativo');
      }
      await key('Enter', 'Enter', 13);
      entry.after = await readReserve();
      return entry;
    }
    reserveFlow.lastCondition = 'foco no botão Metas antes do Enter';
    await evaluate(`document.querySelector('nav button[aria-label="Metas"]:enabled')?.focus()`);
    const navigation = await pressEnter('abrir Metas');
    reserveFlow.afterEnter = navigation.after;
    reserveFlow.lastCondition = 'carregamento de Metas após Enter';
    reserveFlow.arrival = {};
    try {
      await waitForReserveChecks(readReserve, reserveFlow.arrival, reserveChecks);
    } finally {
      reserveFlow.arrival.input = diagnoseReserveEnter(reserveFlow.arrival.last ?? navigation.after);
    }
    await key('Tab', 'Tab', 9);
    assert.equal(await evaluate('document.activeElement?.type'), 'month', 'Ordem de foco incorreta');
    const goalsBefore = await evaluate(`document.querySelectorAll('.reserve-goals li').length`);
    await evaluate(`(() => {
      const mode = document.querySelector('.reserve-panel form select');
      mode.focus();
    })()`);
    const optionIndex = await evaluate(`[...document.querySelector('.reserve-panel form select').options]
      .findIndex(option => option.value === 'create')`);
    assert.ok(optionIndex >= 0, 'Opção Criar meta ausente');
    await key('Home', 'Home', 36);
    for (let index = 0; index < optionIndex; index++) await key('ArrowDown', 'ArrowDown', 40);
    await waitFor(`!!document.querySelector('.reserve-panel input[name="target"]')`, 'formulário de meta');
    for (const [field, value] of [['name', 'Meta fictícia'], ['target', '999999999,99']]) {
      await evaluate(`document.querySelector('.reserve-panel input[name="${field}"]').focus()`);
      await send('Input.insertText', {text: value});
    }
    await evaluate(`document.querySelector('.reserve-panel button[type="submit"]').focus()`);
    await pressEnter('revisar meta');
    await waitFor(`document.activeElement?.textContent === 'Revisar operação'`, 'revisão com foco');
    await evaluate(`[...document.querySelectorAll('.reserve-panel button')]
      .find(button => button.textContent === 'Confirmar operação').focus()`);
    await pressEnter('confirmar meta');
    await waitFor(`document.querySelectorAll('.reserve-goals li').length === ${goalsBefore + 1} &&
      document.querySelector('.reserve-goals li:last-child')?.textContent.includes('999.999.999,99')`, 'confirmação da meta');
    const runOther = async (action, goalId) => {
      const response = await other('Runtime.evaluate', {expression:
        `(${reserveBrowserFixture})(${JSON.stringify(action)}, ${JSON.stringify(goalId)})`,
        awaitPromise: true, returnByValue: true});
      assert.equal(response.exceptionDetails, undefined, JSON.stringify(response.exceptionDetails));
      return response.result.value;
    };
    const consult = async () => {
      await evaluate(`[...document.querySelectorAll('.reserve-panel button')]
        .find(button => button.textContent === 'Consultar dados atuais').focus()`);
      await pressEnter('consultar dados atuais');
    };
    const textIncludes = (selector, text) =>
      `document.querySelector(${JSON.stringify(selector)})?.textContent.includes(${JSON.stringify(text)})`;
    const balances = '.reserve-panel > section:first-child .reserve-balances';
    const review = '[aria-label="Revisão da operação de reserva"]';
    const goalId = await runOther('fund');
    assert.ok(await evaluate(textIncludes(balances, 'R$ 0,00')), 'Histórico atualizou sem consulta explícita');
    const selectedMonth = await evaluate('document.querySelector("input[type=month]").value');
    await consult();
    for (const value of ['1.350,00', '100,00', '50,00', '1.500,00']) {
      await waitFor(textIncludes(balances, value), 'saldo atualizado ' + value);
    }
    await waitFor(textIncludes('.reserve-panel', '30%'), 'percentual após aporte em outra aba');
    assert.equal(await evaluate('document.querySelector("input[type=month]").value'), selectedMonth);
    const closing = await runOther('prepare-close', goalId);
    await consult();
    await waitFor(`document.activeElement?.textContent === 'Recuperar operação'`, 'foco na tentativa recuperada');
    for (const value of [closing, 'OrigemMeta vinculada', 'DestinoReserva geral', 'Saldo residualR$ 50,00', 'Saldos após a operação']) {
      await waitFor(textIncludes(review, value), 'revisão de encerramento ' + value);
    }
    const confirmed = await runOther('confirm-close');
    await consult();
    await waitFor(textIncludes(review, 'A operação já consta no histórico.'), 'confirmação em outra aba');
    assert.ok(!(await evaluate(textIncludes(review, 'Confirmar operação'))), 'Confirmação repetida exposta');
    await waitFor(textIncludes(balances, '150,00'), 'destino residual atualizado');
    await runOther('discard');
    await consult();
    await waitFor(textIncludes('.reserve-panel', 'A tentativa anterior foi confirmada.'), 'tentativa confirmada dispensada em outra aba');
    const pending = await runOther('prepare-save');
    await consult();
    await waitFor(textIncludes(review, pending), 'tentativa pendente em outra aba');
    assert.equal(await runOther('discard'), 'discarded');
    await consult();
    await waitFor(textIncludes('.reserve-panel', 'A tentativa anterior não está mais pendente.'), 'tentativa descartada em outra aba');
    assert.equal(await runOther('revision'), confirmed, 'Consulta repetiu ou gravou uma operação');
    await runOther('corrupt');
    await consult();
    await waitFor(textIncludes('.reserve-panel', 'Dados indisponíveis.'), 'registro inválido rejeitado');
    assert.ok(!(await evaluate(`!!document.querySelector('.reserve-panel form') || !!document.querySelector(${JSON.stringify(balances)})`)),
      'Leitura inválida manteve saldos ou formulário');
    await runOther('restore');
    await consult();
    await waitFor(textIncludes(balances, '150,00'), 'saldos restaurados após consulta válida');
    assert.ok(await evaluate(`!!document.querySelector('.reserve-panel form fieldset:enabled')`));
    assert.ok(await evaluate(`Math.max(document.documentElement.scrollWidth, document.body.scrollWidth) <= ${width}`),
      'Overflow horizontal em Reserva e Metas');
    assert.equal(await evaluate(`document.querySelector('nav button[aria-current="page"]')?.textContent.trim()`), 'Metas');
    const screenshot = name.replace('nexo-', 'metas-');
    const {data} = await send('Page.captureScreenshot', {format: 'png'});
    await writeFile(join(evidence, screenshot), Buffer.from(data, 'base64'));
    result.reserve = {status: 'aprovado', screenshot, keyboard: true, crossTab: true, invalidRead: true};
  }

  async function check({width, blockFonts, screenshot}, result) {
    let browserContextId;
    let targetId;
    let sessionId;
    let primaryError;
    const state = {errors: [], fontFailures: [], requests: new Map()};
    result.errors = state.errors;
    result.fontFailures = state.fontFailures;
    const send = (method, params) => cdp(method, params, sessionId);

    const readReserve = async () => {
      const response = await send('Runtime.evaluate', {expression: reserveSnapshot, returnByValue: true});
      const exception = response.exceptionDetails;
      if (exception) throw new Error(exception.exception?.description ?? exception.text);
      return response.result.value;
    };

    try {
      ({browserContextId} = await cdp('Target.createBrowserContext'));
      ({targetId} = await cdp('Target.createTarget', {url: 'about:blank', browserContextId}));
      ({sessionId} = await cdp('Target.attachToTarget', {targetId, flatten: true}));
      scenarios.set(sessionId, state);
      await send('Runtime.enable');
      await send('Page.enable');
      await send('Network.enable');
      await send('Network.setCacheDisabled', {cacheDisabled: true});
      await send('Emulation.setDeviceMetricsOverride', {width, height: 850, deviceScaleFactor: 1, mobile: true});
      if (blockFonts) {
        await send('Network.setBlockedURLs', {urls: ['*://fonts.googleapis.com/*', '*://fonts.gstatic.com/*']});
      }
      await send('Page.addScriptToEvaluateOnNewDocument', {source: storageProbe});
      const navigation = await send('Page.navigate', {url: origin + '/'});
      assert.equal(navigation.errorText, undefined, 'Falha de navegação');
      const actual = await waitForSnapshot(send, origin, result);

      assert.equal(actual.heading, 'Carteira pessoal');
      assert.equal(actual.development, 'Ambiente de desenvolvimento');
      assert.equal(actual.width, width);
      assert.equal(actual.height, 850);
      assert.ok(actual.scrollWidth <= width, 'Overflow horizontal');
      assert.equal(actual.positions, 6);
      assert.deepEqual(actual.active, ['Início']);
      assert.equal(actual.disabled, 1);
      assert.ok(actual.budgetEnabled, 'Orçamento deve estar habilitado');
      assert.equal(actual.balance, 'R$ 0,00');
      assertWalletStorage(actual.storageAccesses);
      if (blockFonts) {
        assert.ok(state.fontFailures.some(failure => failure.blockedReason === 'inspector'),
          'Bloqueio da fonte externa não observado');
      }
      assert.deepEqual(state.errors, [], 'Erros em JavaScript ou carregamento de recursos locais');

      await capture(send, screenshot, result);
      result.reserveFlow = {lastCondition: 'preparar aba auxiliar', beforeAuxiliary: await readReserve()};
      const {targetId: auxiliaryId} = await cdp('Target.createTarget', {url: 'about:blank', browserContextId});
      const {sessionId: auxiliarySession} = await cdp('Target.attachToTarget', {targetId: auxiliaryId, flatten: true});
      const other = (method, params) => cdp(method, params, auxiliarySession);
      const auxiliaryNavigation = await other('Page.navigate', {url: origin + '/'});
      assert.equal(auxiliaryNavigation.errorText, undefined, 'Falha ao abrir a aba auxiliar');
      await waitForSnapshot(other, origin, {});
      result.reserveFlow.afterAuxiliary = await readReserve();
      result.reserveFlow.lastCondition = 'reativar aba principal';
      result.reserveFlow.activation = {};
      await activateReservePage(send, readReserve, result.reserveFlow.activation);
      await checkReserve(send, other, readReserve, width, screenshot, result);
      assertWalletStorage((await send('Runtime.evaluate', {expression: 'window.__nexoWalletStorage', returnByValue: true})).result.value);
      assert.deepEqual(state.errors, [], 'Erro observado durante a captura');
    } catch (error) {
      primaryError = error;
      result.failedWithInfrastructure = Boolean(fatalError);
      if (sessionId && !fatalError) {
        try {
          const failedCapture = {};
          await capture(send, `falha-${screenshot}`, failedCapture);
          result.failureScreenshot = failedCapture.screenshot;
        } catch (captureError) {
          secondaryErrors.push({operation: 'captura da falha', width, blockFonts, ...errorDetails(captureError)});
        }
        try {
          result.failureState = await readReserve();
          result.failureInput = diagnoseReserveEnter(result.failureState);
        } catch (inspectionError) {
          result.failureInspectionError = errorDetails(inspectionError);
        }
      }
      throw primaryError;
    } finally {
      scenarios.delete(sessionId);
      if (browserContextId && !fatalError) {
        try {
          await cdp('Target.disposeBrowserContext', {browserContextId});
        } catch (error) {
          secondaryErrors.push({operation: 'fechar aba', width, blockFonts, ...errorDetails(error)});
          if (!primaryError) throw error;
        }
      }
    }
  }

  async function cleanup() {
    shuttingDown = true;
    failPending(new Error('Finalização do piloto'));
    try {
      chrome.kill('SIGTERM');
      if (!await Promise.race([closed, delay(2_000, false)])) {
        chrome.kill('SIGKILL');
        if (!await Promise.race([closed, delay(2_000, false)])) {
          throw new Error('Chrome não confirmou o encerramento após SIGKILL');
        }
      }
    } catch (error) {
      secondaryErrors.push({operation: 'encerrar Chrome', ...errorDetails(error)});
    } finally {
      sendPipe.destroy();
      receivePipe.destroy();
      try {
        await rm(profile, {recursive: true, force: true});
      } catch (error) {
        secondaryErrors.push({operation: 'limpar perfil', ...errorDetails(error)});
      }
    }
  }

  let results;
  const readiness = {};
  try {
    try {
      await checkChromeReadiness(cdp, readiness);
    } catch (error) {
      failInfrastructure(error);
    }
    results = await runScenarios(check, () => fatalError);
  } finally {
    await cleanup();
    process.off('SIGINT', onInterrupt);
    process.off('SIGTERM', onTerminate);
    const summary = {
      origin, executable, v2CacheObserved: existsSync('v2/.vite-cache'),
      readiness, infrastructureFailure: fatalError ? errorDetails(fatalError) : null, secondaryErrors, results,
    };
    const report = JSON.stringify(summary, null, 2) + '\n';
    console.log(report);
    await writeFile(join(evidence, 'relatorio.json'), report);
  }
  if (fatalError || secondaryErrors.length || results.some(result => result.status !== 'aprovado')) {
    process.exitCode = 1;
  }
}

if (import.meta.main) await main();
