import {reserveBrowserFixture} from './nexo-reserve-browser-fixture.mjs';
import {assertWalletStorage, instrumentWalletStorage} from './nexo-wallet-probe.mjs';
const seriesPresent = existsSync('v2/src/modules/financeiro/domain/series.ts');
const backupPresent = existsSync('v2/src/modules/financeiro/application/backup.ts');
const storageVersion = backupPresent ? 7 : seriesPresent ? 6 : 5;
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
    active: [...active].map(item => item.getAttribute('aria-label')),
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

export function assertBackupHomeClick(events) {
  const click = events.find(event => event.type === 'click');
  assert.ok(click?.target?.tag === 'BUTTON' && click.target.label === 'Início',
    'O clique nativo ao voltar da recuperação não atingiu Início');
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
  const summary = panel?.querySelector('[aria-labelledby="reserve-general-title"]');
  const status = summary?.querySelector('[role="status"]')?.textContent.trim();
  const form = panel?.querySelector('form');
  const novaMeta = panel?.querySelector('[data-testid="reserve-new-goal"]');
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
    storageRead: summary?.querySelector('[data-testid="reserve-total"]') ? 'validada'
      : status === 'Dados indisponíveis.' ? 'indisponível' : panel ? 'aguardando' : 'não iniciada',
    storageStatus: status ?? null,
    novaMetaPresent: Boolean(novaMeta),
    novaMetaEnabled: Boolean(novaMeta && !novaMeta.disabled),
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
  ['montagem do painel', state => state.panelMounted && state.title === 'Reserva e Metas'],
  ['foco no título', state => state.titleFocused],
  ['leitura do armazenamento', state => state.storageRead === 'validada'],
  ['presença do gatilho Nova meta', state => state.novaMetaPresent],
  ['habilitação do gatilho Nova meta', state => state.novaMetaEnabled],
  ['formulário fechado na chegada', state => !state.formPresent],
];

export const reserveFormChecks = [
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
    assert.equal(await evaluate('document.activeElement?.textContent.trim()'), 'Consultar dados atuais', 'Ordem de foco incorreta');
    const goalsBefore = await evaluate(`document.querySelectorAll('.reserve-goals li').length`);
    async function openGoalForm(action) {
      await evaluate(`document.querySelector('[data-testid="reserve-new-goal"]:enabled')?.focus()`);
      const activation = await pressEnter(action);
      assert.equal(activation.before.activeElement?.text, 'Nova meta', 'Gatilho Nova meta sem foco');
      await waitForReserveChecks(readReserve, activation.form = {}, reserveFormChecks);
      assert.ok(await evaluate(`document.querySelector('.reserve-panel dialog[open] form')?.dataset.mode === 'create'
        && Boolean(document.querySelector('.reserve-panel input[name="target"]'))`), 'Formulário de criação e alvo ausentes');
    }
    await openGoalForm('abrir Nova meta');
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
        `(${reserveBrowserFixture})(${JSON.stringify(action)}, ${JSON.stringify(goalId)}, ${storageVersion})`,
        awaitPromise: true, returnByValue: true});
      assert.equal(response.exceptionDetails, undefined, JSON.stringify(response.exceptionDetails));
      return response.result.value;
    };
    const consult = async () => {
      await evaluate(`[...document.querySelectorAll('.reserve-panel button')]
        .find(button => button.textContent.trim() === 'Consultar dados atuais').focus()`);
      await pressEnter('consultar dados atuais');
    };
    const textIncludes = (selector, text) =>
      `document.querySelector(${JSON.stringify(selector)})?.textContent.includes(${JSON.stringify(text)})`;
    const balances = '[data-testid="reserve-total"]';
    const review = '[aria-label="Revisão da operação de reserva"]';
    const goalId = await runOther('fund');
    assert.ok(await evaluate(textIncludes(balances, 'R$ 0,00')), 'Histórico atualizou sem consulta explícita');
    await consult();
    await waitFor(textIncludes(balances, '100,00'), 'reserva geral atualizada');
    await waitFor(textIncludes('.reserve-goals', '50,00'), 'saldo da meta atualizado');
    async function navigateReserveFlow(label) {
      const selector = 'nav button[aria-label="' + label + '"]:enabled';
      await evaluate('document.querySelector(' + JSON.stringify(selector) + ')?.focus()');
      await pressEnter('abrir ' + label + ' durante consulta');
      await waitFor('document.querySelector(\'nav button[aria-current="page"]\')?.getAttribute("aria-label") === ' +
        JSON.stringify(label), 'navegação para ' + label);
    }
    await navigateReserveFlow('Início');
    await waitFor(textIncludes('[data-testid="wallet-balance"]', '1.350,00'), 'saldo livre após aporte');
    await waitFor(textIncludes('[data-testid="home-total"]', '1.500,00'), 'saldo total conciliado');
    await evaluate(`document.querySelector('.balance-details summary')?.focus()`);
    await pressEnter('abrir detalhes do saldo');
    await waitFor(`document.querySelector('.balance-details')?.open === true`, 'detalhes abertos');
    for (const value of ['100,00', '50,00']) {
      await waitFor(textIncludes('[data-testid="home-balance-details"]', value), 'saldo conciliado ' + value);
    }
    const monthLabel = '.header-period .period-bar [id] span';
    const selectedMonth = await evaluate('document.querySelector(' + JSON.stringify(monthLabel) + ')?.textContent.trim()');
    assert.ok(selectedMonth, 'Rótulo do mês de planejamento ausente');
    await evaluate(`document.querySelector('[aria-label="Ajuda: Saldo livre"]')?.focus()`);
    await pressEnter('abrir ajuda de saldo livre');
    await waitFor(`document.activeElement?.matches('dialog[open] [data-detail-title]')`, 'foco na ajuda');
    await key('Escape', 'Escape', 27);
    await waitFor(`document.activeElement?.getAttribute('aria-label') === 'Ajuda: Saldo livre'`, 'foco devolvido à ajuda');
    await navigateReserveFlow('Orçamento');
    await waitFor(textIncludes('[data-testid="budget-reserve-month"]', '30%'), 'percentual após aporte em outra aba');
    await waitFor(textIncludes(monthLabel, selectedMonth), 'mês compartilhado com Orçamento');
    await evaluate(`document.querySelector('.header-period [aria-label="Próximo mês"]')?.focus()`);
    await pressEnter('consultar mês futuro');
    const futureMonth = await evaluate('document.querySelector(' + JSON.stringify(monthLabel) + ')?.textContent.trim()');
    assert.notEqual(futureMonth, selectedMonth);
    await navigateReserveFlow('Início');
    await waitFor(textIncludes(monthLabel, futureMonth), 'mês futuro compartilhado com Início');
    await waitFor(textIncludes('#balance-title', 'Saldo livre previsto'), 'saldo identificado como previsão');
    await evaluate(`document.querySelector('.header-period [aria-label="Mês anterior"]')?.focus()`);
    await pressEnter('voltar ao mês atual');
    await waitFor(textIncludes(monthLabel, selectedMonth), 'mês atual restaurado');
    await navigateReserveFlow('Metas');
    await waitFor(textIncludes(balances, '100,00'), 'reserva disponível após voltar');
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
    assert.ok(await evaluate(`Boolean(document.querySelector('[data-testid="reserve-new-goal"]:enabled'))`));
    await navigateReserveFlow('Início');
    await waitFor(textIncludes(monthLabel, selectedMonth), 'mês de planejamento preservado');
    await navigateReserveFlow('Metas');
    await waitFor(textIncludes(balances, '150,00'), 'reserva após voltar do planejamento');
    await evaluate(`document.querySelector('.reserve-goals button')?.focus()`);
    await pressEnter('abrir detalhes da meta');
    await waitFor(`document.activeElement?.matches('.reserve-panel dialog[open] [data-detail-title]')`, 'foco no título da meta');
    assert.ok(await evaluate(`document.querySelector('.reserve-panel dialog[open]')?.textContent.includes('Saldo da meta')`));
    await key('Escape', 'Escape', 27);
    await waitFor(`document.activeElement?.matches('.reserve-goals button')`, 'foco devolvido à meta');
    const beforeReopening = await runOther('series-state');
    assert.equal(beforeReopening.attempt, undefined, 'Havia uma tentativa pendente antes de reabrir Nova meta');
    await openGoalForm('reabrir formulário após restauração');
    assert.ok(await evaluate(`Math.max(document.documentElement.scrollWidth, document.body.scrollWidth) <= ${width}`),
      'Overflow horizontal em Reserva e Metas');
    assert.equal(await evaluate(`document.querySelector('nav button[aria-current="page"]')?.getAttribute('aria-label')`), 'Metas');
    const screenshot = name.replace('nexo-', 'metas-');
    const {data} = await send('Page.captureScreenshot', {format: 'png'});
    await writeFile(join(evidence, screenshot), Buffer.from(data, 'base64'));
    reserveFlow.lastCondition = 'fechar Nova meta por Escape após a captura';
    await key('Escape', 'Escape', 27);
    await waitFor("!document.querySelector('dialog[open]') && !document.querySelector('.reserve-panel form')",
      'modal Nova meta fechado');
    await waitFor("document.activeElement?.matches('[data-testid=reserve-new-goal]:enabled')",
      'foco devolvido ao botão Nova meta');
    assert.deepEqual(await runOther('series-state'), beforeReopening, 'Abrir e fechar Nova meta alterou a carteira ou a tentativa');
    result.reserve = {status: 'aprovado', screenshot, keyboard: true, crossTab: true, invalidRead: true,
      closedWithEscape: true, focusRestored: true, unchangedAfterClose: true};
  }

  async function checkSeries(mainTab, other, width, name, result) {
    const flow = result.seriesFlow = {inputs: [], checks: {}, lastCondition: 'navegação'};
    let send = mainTab;
    async function evaluate(expression, tab = send, awaitPromise = false) {
      const {result, exceptionDetails} = await tab('Runtime.evaluate', {expression, returnByValue: true, awaitPromise});
      assert.equal(exceptionDetails, undefined, JSON.stringify(exceptionDetails));
      return result.value;
    }
    async function waitFor(expression, condition) {
      flow.lastCondition = condition;
      const until = Date.now() + 5_000;
      do {
        const observation = await evaluate(expression);
        flow.lastObservation = observation ?? null;
        if (observation) return;
        await delay(50);
      } while (Date.now() < until);
      throw new Error(`Prazo excedido: ${condition}`);
    }
    async function enter(elementExpression, label) {
      flow.lastCondition = label;
      const activation = {label};
      flow.inputs.push(activation);
      activation.before = await evaluate(`(() => {
        const element = ${elementExpression};
        element?.focus();
        window.__nexoSeriesProbe?.stop();
        window.__nexoSeriesProbe = (${observeEnterActivation})(document);
        return {enabled: Boolean(element && !element.matches(':disabled')), focused: Boolean(element && element === document.activeElement),
          activeDocument: document.hasFocus(), visible: document.visibilityState === 'visible'};
      })()`);
      assert.ok(Object.values(activation.before).every(Boolean), `Foco real ausente em ${label}`);
      await dispatchPilotKey(send, 'Enter', 'Enter', 13);
      const events = activation.events = await evaluate('window.__nexoSeriesProbe.read()');
      assert.deepEqual(events.map(event => event.type), ['keydown','keypress','click','keyup']);
      assert.ok(events.every(event => event.trusted && !event.defaultPrevented));
      assert.equal(events[1].charCode, 13);
      assert.equal(events[2].detail, 0);
    }
    const byText = (label, tag = 'button') =>
      `[...document.querySelectorAll(${JSON.stringify(tag)})].find(el => el.textContent.trim() === ${JSON.stringify(label)})`;
    const includes = (selector, value) =>
      `document.querySelector(${JSON.stringify(selector)})?.textContent.includes(${JSON.stringify(value)})`;
    const fixture = action => evaluate(`(${reserveBrowserFixture})(${JSON.stringify(action)}, undefined, ${storageVersion})`, other, true);
    const review = '#series-review-title, #wallet-attempt-title';
    const card = heading => `document.querySelector(${JSON.stringify(heading)})?.parentElement`;
    const reviewText = () => evaluate(`${card(review)}?.textContent`);
    const atHeading = id => waitFor(`document.activeElement?.id === ${JSON.stringify(id)}`, 'foco em ' + id);
    const press = (label, action = label) => enter(byText(label), action);
    const stable = async () => {
      const {record, attempt} = await fixture('series-state');
      return {record, attempt};
    };
    async function reload(tab) {
      await tab('Page.reload', {ignoreCache: true});
      await waitFor(`document.readyState === 'complete' && Boolean(document.querySelector('nav'))`, 'aplicação após recarga');
      await tab('Page.bringToFront');
    }
    async function type(selector, value) {
      assert.ok(await evaluate(`(() => {
        const input = document.querySelector(${JSON.stringify(selector)});
        if (!input || input.matches(':disabled')) return false;
        input.focus();
        if (input.type !== 'number') input.select();
        return true;
      })()`));
      if (await evaluate(`document.activeElement.type === 'number'`)) {
        const controlA = {key: 'a', code: 'KeyA', windowsVirtualKeyCode: 65, modifiers: 2};
        await send('Input.dispatchKeyEvent', {...controlA, type: 'rawKeyDown'});
        await send('Input.dispatchKeyEvent', {...controlA, type: 'keyUp'});
      }
      await send('Input.insertText', {text: value});
    }
    async function choose(selector, index) {
      assert.ok(await evaluate(`(() => {
        const select = document.querySelector(${JSON.stringify(selector)});
        if (!select || !select.options[${index}]) return false;
        select.focus();
        return true;
      })()`));
      await dispatchPilotKey(send, 'Home', 'Home', 36);
      for (let i = 0; i < index; i++) await dispatchPilotKey(send, 'ArrowDown', 'ArrowDown', 40);
      await waitFor(`document.activeElement?.selectedIndex === ${index}`, 'seleção por teclado');
    }
    async function consult(label, expectingInvalid = false) {
      await press('Consultar carteira', label);
      if (expectingInvalid) return;
      await waitFor(`${byText('Consultar carteira')} && !(${byText('Consultar carteira')}).disabled`, 'consulta concluída');
    }
    async function create(mode, title) {
      await enter(`document.querySelector('nav button[aria-label="Adicionar lançamento"]')`, 'abrir ' + mode);
      await waitFor(`${byText('Criar parcelamento ou recorrência')} && !(${byText('Criar parcelamento ou recorrência')}).disabled`,
        'formulário de lançamento pronto');
      await press('Criar parcelamento ou recorrência', 'nova série ' + mode);
      await atHeading('new-series-title');
      const form = 'section[aria-labelledby="new-series-title"]';
      if (mode === 'recorrência') {
        await choose(`${form} select`, 2);
        await type(`${form} input[name="start"]`, '29/02/2028');
      } else await type(`${form} input[name="count"]`, '3');
      await type(`${form} input[name="description"]`, title);
      await type(`${form} input[name="amount"]`, mode === 'recorrência' ? '120,00' : '100,01');
      await press('Revisar série', 'preparar ' + mode);
      await atHeading('series-review-title');
      assert.ok((await reviewText()).includes(mode === 'recorrência' ? '28/02/2029' : 'R$ 33,34'));
      assert.ok(await evaluate(`Math.max(document.documentElement.scrollWidth, document.body.scrollWidth) <= ${width}`));
    }
    async function selectSeries(title) {
      const panel = 'section[aria-label="Séries de despesas"]';
      if (await evaluate(includes(panel, title))) return;
      const archive = byText('Ver recorrência · ' + title);
      if (await evaluate('Boolean(' + archive + ')')) {
        await enter(archive, 'consultar recorrência encerrada');
      } else {
        const entry = '[...document.querySelectorAll(".ledger-row[data-entry-series]")].find(el => el.querySelector("strong")?.textContent === ' +
          JSON.stringify(title) + ')';
        await waitFor('Boolean(' + entry + ')', 'lançamento vinculado no extrato');
        const see = 'document.querySelector("[data-see-series]")';
        if (!(await evaluate('(' + entry + ')?.getAttribute("aria-expanded") === "true"'))) {
          await enter(entry, 'abrir lançamento de ' + title);
        }
        await waitFor('Boolean(' + see + ')', 'atalho da série nos detalhes');
        await enter(see, 'consultar série vinculada');
      }
      await waitFor(includes(panel, title), 'série aberta pelo lançamento');
    }
    async function occurrence(title, ordinal) {
      await selectSeries(title);
      await enter(`document.querySelectorAll('[aria-label="Ocorrências da série"] button')[${ordinal - 1}]`, `selecionar ${title} ${ordinal}`);
      const occurrenceLabel = title === parcel ? `Parcela ${ordinal} de 3` : `Ocorrência ${ordinal}`;
      await waitFor(`(() => {
        const heading = document.activeElement;
        const details = heading?.closest('[aria-label="Detalhes do lançamento"]');
        return heading?.matches('[data-detail-title]') && heading.textContent === ${JSON.stringify(title)}
          && details?.textContent.includes(${JSON.stringify(occurrenceLabel)});
      })()`, `foco nos detalhes de ${occurrenceLabel}`);
    }
    async function confirm(label, initial = true) {
      await press(initial ? 'Confirmar série' : 'Confirmar mesma operação', label);
      await waitFor(`!${card(review)} && ${includes('[role="status"]', 'Alteração confirmada.')}`, 'confirmação concluída');
    }
    async function showHistory() {
      const summary = byText('Histórico da série', 'summary');
      if (await evaluate(`!(${summary})?.parentElement.open`)) await enter(summary, 'abrir histórico da série');
      await waitFor(`(${summary})?.parentElement.open`, 'histórico expandido');
    }

    const parcel = 'Parcelamento fictício';
    const annual = 'Recorrência anual fictícia';
    async function checkOccurrenceSelection(title, first, second) {
      const snapshot = await stable();
      for (const ordinal of [first, first, second]) await occurrence(title, ordinal);
      assert.deepEqual(await stable(), snapshot, 'Selecionar ocorrências alterou a carteira ou a tentativa');
    }

    const before = await stable();
    await create('parcelamento', parcel);
    const prepared = await stable();
    assert.equal(prepared.attempt.expectedRevision, before.record.revision);
    assert.equal(prepared.attempt.operation.description, parcel);
    assert.deepEqual(prepared.record, before.record);
    flow.checks.preparacaoSemEfeito = true;

    await reload(mainTab);
    await atHeading('wallet-attempt-title');
    assert.deepEqual(await stable(), prepared);
    assert.ok((await reviewText()).includes(prepared.attempt.operation.id));
    assert.ok((await reviewText()).includes('R$ 100,01'));
    const recovered = name.replace('nexo-', 'series-recuperada-');
    const image = await mainTab('Page.captureScreenshot', {format: 'png'});
    await writeFile(join(evidence, recovered), Buffer.from(image.data, 'base64'));
    flow.checks.recuperacaoAntesConfirmar = true;

    await confirm('confirmar após recarregar', false);
    const created = await stable();
    assert.equal(created.record.revision, before.record.revision + 1);
    assert.deepEqual(created.record.operations.at(-1), prepared.attempt.operation);
    assert.equal(created.attempt, undefined);
    flow.checks.confirmacaoUnica = true;

    await checkOccurrenceSelection(parcel, 2, 1);
    flow.checks.focoParcelamentoSemGravacao = true;
    await press('Registrar pagamento');
    await press('Confirmar pagamento');
    await waitFor(includes('[aria-label="Detalhes do lançamento"]', 'Desfazer pagamento'), 'primeira parcela paga');
    await occurrence(parcel, 2);
    await press('Editar somente esta');
    const changeAmount = 'section[aria-label="Séries de despesas"] input[name="amount"]';
    await type(changeAmount, '40,00');
    await press('Revisar alteração da série', 'preparar edição individual');
    await atHeading('series-review-title');
    const editDraft = await stable();
    assert.ok((await reviewText()).includes('R$ 106,67'));
    await press('Descartar tentativa e voltar à edição', 'descartar e voltar à edição');
    await waitFor(`!${card(review)} && document.querySelector(${JSON.stringify(changeAmount)})?.value === '40,00'
      && document.activeElement?.textContent === 'Revisar alteração da série'`, 'rascunho preservado e foco restaurado');
    assert.deepEqual(await stable(), {record: editDraft.record, attempt: undefined});
    flow.checks.descarteExplicito = true;

    await press('Revisar alteração da série', 'repreparar edição individual');
    await atHeading('series-review-title');
    const edit = await stable();
    assert.notEqual(edit.attempt.operation.id, editDraft.attempt.operation.id);
    send = other;
    await reload(other);
    await atHeading('wallet-attempt-title');
    assert.ok((await reviewText()).includes(edit.attempt.operation.id));
    await confirm('confirmar edição na outra aba', false);
    send = mainTab;
    await mainTab('Page.bringToFront');
    await consult('consultar confirmação da outra aba');
    await waitFor(includes('[role="status"]', 'A série já foi confirmada em outra aba.'), 'confirmação concorrente reconhecida');
    const individual = await stable();
    assert.equal(individual.record.revision, edit.record.revision + 1);
    assert.deepEqual(individual.record.operations.at(-1), edit.attempt.operation);
    flow.checks.concorrencia = true;
    flow.checks.edicaoIndividual = true;

    await occurrence(parcel, 1);
    await press('Editar futuras pendentes');
    await type(changeAmount, '35,00');
    await press('Revisar alteração da série', 'preparar edição coletiva');
    await atHeading('series-review-title');
    const groupText = await reviewText();
    for (const expected of ['Histórico de baixa', 'Exceção individual preservada', 'R$ 108,34']) assert.ok(groupText.includes(expected), expected);
    await confirm('confirmar edição coletiva');
    await selectSeries(parcel);
    const terms = await evaluate(`[...document.querySelectorAll('[aria-label="Ocorrências da série"] button')].map(button => button.textContent)`);
    for (const [index, value] of ['33,34', '40,00', '35,00'].entries()) assert.ok(terms[index].includes(value));
    flow.checks.edicaoColetiva = true;
    flow.checks.preservacao = true;

    await occurrence(parcel, 3);
    await press('Cancelar somente esta');
    await press('Revisar alteração da série', 'preparar cancelamento');
    await atHeading('series-review-title');
    assert.ok((await reviewText()).includes('R$ 73,34'));
    await confirm('confirmar cancelamento');
    await selectSeries(parcel);
    await showHistory();
    for (const value of ['Criação da série', 'Edição individual', 'Edição coletiva', 'Cancelamento individual']) {
      assert.ok(await evaluate(includes('ol[aria-label="Histórico da série"]', value)), value);
    }
    flow.checks.cancelamento = true;
    flow.checks.historico = true;

    await create('recorrência', annual);
    await confirm('confirmar recorrência');
    await checkOccurrenceSelection(annual, 2, 1);
    flow.checks.focoRecorrenciaSemGravacao = true;
    await press('Encerrar recorrência');
    await press('Revisar alteração da série', 'preparar encerramento');
    await atHeading('series-review-title');
    const closing = await reviewText();
    assert.ok(closing.includes('Sem total definido') && closing.includes('sem término definido'));
    assert.ok(!closing.includes('9999'));
    await confirm('confirmar encerramento');
    await selectSeries(annual);
    assert.ok(await evaluate(includes('section[aria-label="Séries de despesas"]', 'Recorrência encerrada')));
    flow.checks.encerramento = true;
    const screenshot = name.replace('nexo-', 'series-');
    const {data} = await mainTab('Page.captureScreenshot', {format: 'png'});
    await writeFile(join(evidence, screenshot), Buffer.from(data, 'base64'));

    const valid = await stable();
    await fixture('corrupt');
    await consult('consultar leitura inválida', true);
    await waitFor(includes('[role="status"]', 'Carteira indisponível.'), 'bloqueio por leitura inválida');
    assert.ok(await evaluate(`!document.querySelector('section[aria-label="Séries de despesas"]') && !${card(review)}`));
    await enter(`document.querySelector('nav button[aria-label="Adicionar lançamento"]')`, 'verificar gravação bloqueada');
    await waitFor(`document.querySelector('button:disabled') && (${byText('Criar parcelamento ou recorrência')})?.disabled`, 'formulário bloqueado');
    await fixture('restore');
    await press('Reconectar armazenamento', 'restaurar leitura válida');
    await waitFor(`(${byText('Criar parcelamento ou recorrência')})?.disabled === false`, 'formulário restaurado');
    assert.deepEqual(await stable(), valid);
    flow.checks.leituraInvalida = true;
    assert.ok(await evaluate(`Math.max(document.documentElement.scrollWidth, document.body.scrollWidth) <= ${width}`));
    result.series = {status: 'aprovado', screenshot, recovered};
  }

  async function checkBackup(send, width, name, result) {
    const flow = result.backup = {status: 'em execução', keys: []};
    const title = '#backup-title';
    const fileSelector = 'input[type="file"]';
    const button = text => `[...document.querySelectorAll('button')].find(el => el.textContent.trim() === ${JSON.stringify(text)})`;
    const heading = text => `document.querySelector('${title}')?.textContent === ${JSON.stringify(text)} && document.activeElement.id === 'backup-title'`;
    async function evaluate(expression) {
      const response = await send('Runtime.evaluate', {expression, returnByValue: true});
      assert.equal(response.exceptionDetails, undefined, response.exceptionDetails?.exception?.description);
      return response.result.value;
    }
    async function wait(expression, label) {
      flow.lastCondition = label;
      const deadline = Date.now() + 10_000;
      do {
        if (await evaluate(expression)) return;
        await delay(100);
      } while (Date.now() < deadline);
      throw new Error(`Prazo excedido: ${label}`);
    }
    async function enter(expression, label) {
      await wait(`Boolean((${expression}) && !(${expression}).disabled)`, label);
      assert.ok(await evaluate(`(() => {
        const element = ${expression};
        element.focus();
        window.__nexoBackupProbe?.stop();
        window.__nexoBackupProbe = (${observeEnterActivation})(document);
        return element === document.activeElement && document.hasFocus() && document.visibilityState === 'visible';
      })()`), `Foco real ausente: ${label}`);
      await dispatchPilotKey(send, 'Enter', 'Enter', 13);
      const events = await evaluate('window.__nexoBackupProbe.read()');
      flow.keys.push({label, events});
      assert.deepEqual(events.map(event => event.type), ['keydown', 'keypress', 'click', 'keyup']);
      assert.equal(events[1].charCode, 13);
      assert.equal(events[2].detail, 0);
      assert.ok(events.every(event => event.trusted && !event.defaultPrevented));
      return events;
    }
    const noOverflow = () => evaluate(`Math.max(document.documentElement.scrollWidth, document.body.scrollWidth) <= ${width}`);
    await send('Page.bringToFront');
    await enter("document.querySelector('nav button[aria-label=Mais]')", 'abrir Mais');
    await wait("document.activeElement.id === 'more-title'", 'foco no menu Mais');
    await enter("[...document.querySelectorAll('.more-list button')].find(button => button.querySelector('strong')?.textContent === 'Backup e restauração')",
      'abrir backup pelo menu');
    flow.menuKey = flow.keys.pop();
    await wait(heading('Backup e restauração'), 'foco no título de backup');
    await wait(`document.querySelector('${fileSelector}')?.disabled === false`, 'leitura e seleção disponíveis');
    assert.ok(await noOverflow());
    const {encodeBackup} = await import('../../v2/src/modules/financeiro/application/backup.ts');
    const {financialBackupFixture} = await import('../../v2/src/modules/financeiro/application/backup-fixture.ts');
    const owner = 'carteira-ficticia-v2';
    const fixturePath = join(profile, 'backup-ficticio.json');
    const today = await evaluate(`new Intl.DateTimeFormat('sv-SE', {
      year: 'numeric', month: '2-digit', day: '2-digit',
    }).format(new Date())`);
    await writeFile(fixturePath, await encodeBackup(owner, financialBackupFixture(owner, undefined, today)));
    async function preview() {
      const {root} = await send('DOM.getDocument');
      const {nodeId} = await send('DOM.querySelector', {nodeId: root.nodeId, selector: fileSelector});
      assert.ok(nodeId, 'Seletor de arquivo ausente');
      await send('DOM.setFileInputFiles', {nodeId, files: [fixturePath]});
      await wait(heading('Revisar substituição'), 'foco na prévia');
      assert.ok(await noOverflow());
      for (const label of ['1.616,66', '300,00', '140,00', '2.056,66', 'Dados atuais', 'Dados que serão restaurados']) {
        assert.ok(await evaluate(`document.querySelector('[aria-labelledby=backup-title]').textContent.includes(${JSON.stringify(label)})`), label);
      }
    }
    await preview();
    await capture(send, name.replace('nexo-', 'backup-'), flow);
    await enter(button('Cancelar restauração'), 'cancelar pela prévia');
    await wait(`document.querySelector('${fileSelector}') === document.activeElement`, 'devolução de foco ao seletor');
    assert.ok(await evaluate("document.body.textContent.includes('Nenhuma cópia preventiva disponível.')"), 'Cancelar registrou gravação');
    await preview();
    await enter(button('Confirmar substituição'), 'confirmar substituição');
    await wait("document.body.textContent.includes('Restauração confirmada e conferida.')", 'confirmação e releitura');
    await enter(button('Revisar recuperação desta cópia'), 'revisar cópia preventiva');
    await wait(heading('Revisar substituição'), 'foco na recuperação');
    assert.ok(await evaluate("document.querySelector('[aria-labelledby=backup-title]').textContent.includes('cópia preventiva')"));
    await enter(button('Cancelar restauração'), 'cancelar recuperação');
    await wait(`document.querySelector('${fileSelector}') === document.activeElement`, 'devolução de foco após cancelar recuperação');
    const homeEvents = await enter("document.querySelector('nav button[aria-label=Início]')", 'voltar à carteira');
    assertBackupHomeClick(homeEvents);
    await wait("Boolean(document.querySelector('nav button[aria-label=Início][aria-current=page]'))", 'navegação para carteira');
    // A criação da recorrência seleciona seu mês futuro. A recarga retorna ao mês atual.
    const currentMonth = new Intl.DateTimeFormat('pt-BR', {month: 'long', year: 'numeric', timeZone: 'UTC'})
      .format(new Date(`${today}T00:00:00Z`));
    const monthIsCurrent = `document.querySelector('.header-period .period-bar [id] span')?.textContent.toLowerCase()
      === ${JSON.stringify(currentMonth)}`;
    if (!(await evaluate(monthIsCurrent))) {
      await send('Page.reload', {ignoreCache: true});
      await wait(monthIsCurrent, 'mês atual após recarregar a carteira');
    }
    await wait("document.querySelector('#balance-title')?.textContent === 'Saldo livre' && document.querySelector('[data-testid=wallet-balance]')?.textContent.includes('1.616,66')",
      'saldo disponível da geração restaurada');
    assert.ok(await noOverflow());
    flow.status = 'aprovado';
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
      let actual = await waitForSnapshot(send, origin, result);
      const welcome = await send('Runtime.evaluate', {
        expression: `(() => {
          const dialog = document.querySelector('.nexo-guide[open]');
          const button = [...(dialog?.querySelectorAll('button') ?? [])].find(item => item.textContent === 'Pular');
          if (!button) return false;
          button.focus();
          return document.activeElement === button;
        })()`,
        returnByValue: true,
      });
      assert.equal(welcome.exceptionDetails, undefined);
      if (welcome.result.value) {
        await dispatchPilotKey(send, 'Enter', 'Enter', 13);
        const closed = await send('Runtime.evaluate', {
          expression: "Boolean(!document.querySelector('.nexo-guide[open]'))", returnByValue: true,
        });
        assert.equal(closed.result.value, true, 'O passo Pular deve fechar as boas-vindas');
        actual = await waitForSnapshot(send, origin, result);
      }

      assert.equal(actual.heading, 'Carteira pessoal');
      assert.equal(actual.development, 'Ambiente de desenvolvimento');
      assert.equal(actual.width, width);
      assert.equal(actual.height, 850);
      assert.ok(actual.scrollWidth <= width, 'Overflow horizontal');
      assert.equal(actual.positions, 6);
      assert.deepEqual(actual.active, ['Início']);
      assert.equal(actual.disabled, backupPresent ? 0 : 1);
      assert.ok(actual.budgetEnabled, 'Orçamento deve estar habilitado');
      assert.equal(actual.balance, 'R$ 0,00');
      assertWalletStorage(actual.storageAccesses, storageVersion);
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
      if (seriesPresent) await checkSeries(send, other, width, screenshot, result);
      if (backupPresent) await checkBackup(send, width, screenshot, result);
      assertWalletStorage((await send('Runtime.evaluate', {expression: 'window.__nexoWalletStorage', returnByValue: true})).result.value, storageVersion);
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
