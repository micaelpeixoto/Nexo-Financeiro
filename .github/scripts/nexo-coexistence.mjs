import assert from 'node:assert/strict';
import {spawn, execFileSync} from 'node:child_process';
import {createServer} from 'node:net';
import {open, mkdir, mkdtemp, readFile, readdir, readlink, realpath, rm, stat, writeFile} from 'node:fs/promises';
import {isAbsolute, join, relative, resolve, sep} from 'node:path';
import {randomUUID} from 'node:crypto';
import {setTimeout as delay} from 'node:timers/promises';

const hosts = {legacy: 'http://127.0.0.1:3000', v2: 'http://127.0.0.1:3001'};
const message = error => error instanceof Error ? error.message : String(error);

class ProtocolError extends Error {}
class NavigationDeadline extends Error {}

export function navigationTransition(error) {
  return error instanceof ProtocolError && [
    'Cannot find context with specified id',
    'Cannot find default execution context',
    'Execution context was destroyed.',
  ].includes(error.message);
}

export async function eventually(label, check, limit = 30_000, signal, retry = () => false) {
  const deadline = performance.now() + limit;
  let cause;
  while (performance.now() < deadline) {
    signal?.throwIfAborted();
    try {
      const result = await check(deadline);
      if (result && performance.now() < deadline) return result;
    } catch (error) {
      if (error instanceof NavigationDeadline) {
        cause ??= error;
        break;
      }
      if (!retry(error)) throw error;
      cause = error;
    }
    const remaining = deadline - performance.now();
    if (remaining > 0) await delay(Math.min(100, remaining), undefined, {signal});
  }
  throw new Error(`Timeout: ${label}`, {cause});
}

async function requireFreePort(port) {
  const listener = createServer();
  await new Promise((resolve, reject) => {
    listener.once('error', reject);
    listener.listen(port, '127.0.0.1', () => listener.close(resolve));
  });
}

// Linux CI: prove the HTTP listener belongs to the Vite process we spawned.
async function ownsListener(pid, port) {
  const local = `0100007F:${port.toString(16).toUpperCase().padStart(4, '0')}`;
  const entries = (await readFile('/proc/net/tcp', 'utf8')).trim().split('\n')
    .map(line => line.trim().split(/\s+/));
  const inode = entries.find(row => row[1] === local && row[3] === '0A')?.[9];
  if (!inode) return false;
  for (const fd of await readdir(`/proc/${pid}/fd`)) {
    const socket = await readlink(`/proc/${pid}/fd/${fd}`).catch(error => {
      if (error.code !== 'ENOENT') throw error;
    });
    if (socket === `socket:[${inode}]`) return true;
  }
  return false;
}

export function start(executable, args, options) {
  const child = spawn(executable, args, {...options, detached: true});
  const state = {child};
  child.once('exit', (code, signal) => { state.exit = {code, signal}; });
  state.closed = new Promise(resolve => child.once('close', (code, signal) => {
    state.exit ??= {code, signal};
    state.closeObserved = true;
    resolve(true);
  }));
  child.on('error', error => { state.error = error; });
  return state;
}

function requireRunning(state, label) {
  if (state.error) throw state.error;
  if (!state.child.pid || state.exit || state.child.exitCode !== null || state.child.signalCode !== null || state.termination) {
    throw new Error(`Processo ${label} encerrou antes do desligamento planejado: ${JSON.stringify(state.exit ?? null)}`);
  }
}

async function confirmServer(role, state, timeout = 1_500) {
  const url = new URL(hosts[role]);
  requireRunning(state, role);
  if (!await ownsListener(state.child.pid, Number(url.port))) return false;
  const response = await fetch(url, {signal: AbortSignal.timeout(timeout), redirect: 'error'});
  await response.body?.cancel();
  assert.ok(response.ok, `HTTP ${response.status} em ${role}`);
  requireRunning(state, role);
  return await ownsListener(state.child.pid, Number(url.port)) && {status: response.status, pid: state.child.pid};
}

async function confirmOffline(role) {
  await requireFreePort(Number(new URL(hosts[role]).port));
  await assert.rejects(fetch(hosts[role], {signal: AbortSignal.timeout(1_500), redirect: 'error'}),
    error => error.cause?.code === 'ECONNREFUSED', `Origem ${role} não confirmou recusa de conexão`);
}

function activeProcess(stat, session) {
  const [status, , , owner] = stat.slice(stat.lastIndexOf(')') + 2).split(' ');
  return Number(owner) === session && !['Z', 'X', 'x'].includes(status);
}

async function processStat(pid) {
  return readFile(`/proc/${pid}/stat`, 'utf8').catch(error => {
    if (error.code !== 'ENOENT' && error.code !== 'ESRCH') throw error;
    return '';
  });
}

async function sessionMembers(session) {
  const pids = (await readdir('/proc')).filter(name => /^\d+$/.test(name)).map(Number);
  const stats = await Promise.all(pids.map(pid => processStat(pid)));
  return pids.filter((_, index) => activeProcess(stats[index], session));
}

async function signalSession(session, signal) {
  const sent = [];
  for (const pid of await sessionMembers(session)) {
    // Each child starts a private session. Verify membership again before signalling.
    if (!activeProcess(await processStat(pid), session)) continue;
    try { process.kill(pid, signal); sent.push(pid); }
    catch (error) { if (error.code !== 'ESRCH') throw error; }
  }
  return sent;
}

export async function stop(state, planned = false) {
  if (planned) {
    requireRunning(state, state.label);
    const procStat = await readFile(`/proc/${state.child.pid}/stat`, 'utf8');
    const processStatus = procStat.slice(procStat.lastIndexOf(')') + 2).split(' ')[0];
    requireRunning(state, state.label);
    assert.ok(!['Z', 'X', 'x'].includes(processStatus), `Processo ${state.label} já encerrou`);
  }
  if (state.stopTask) return state.stopTask;
  state.stopTask = stopGroup(state, planned);
  return state.stopTask;
}

async function stopGroup(state, planned) {
  const session = state.child.pid;
  if (!session) return;
  const ended = async () => state.closeObserved && !(await sessionMembers(session)).length;
  const sent = await signalSession(session, 'SIGTERM');
  state.termination = sent.length ? 'SIGTERM' : 'já encerrado';
  try {
    await eventually('encerramento SIGTERM', ended, 2_000);
  } catch (error) {
    state.termination = 'SIGKILL';
    await signalSession(session, 'SIGKILL');
    await eventually('encerramento SIGKILL', ended, 2_000);
    throw new Error(`Processo ${session} exigiu SIGKILL`, {cause: error});
  }
  // Vite can handle SIGTERM and exit itself with the shell-equivalent status 143.
  if (planned && (!sent.includes(session) || (state.exit.signal !== 'SIGTERM' && ![0, 143].includes(state.exit.code)))) {
    throw new Error(`Desligamento planejado sem confirmação de SIGTERM: ${JSON.stringify(state.exit)}`);
  }
}

export function closeChrome(state, requestClose, diagnostics, graceMs = 2_000) {
  state.chromeCloseTask ??= closeChromeOnce(state, requestClose, diagnostics, graceMs);
  return state.chromeCloseTask;
}

async function closeChromeOnce(state, requestClose, diagnostics, graceMs) {
  const session = state.child.pid;
  if (!session) return stop(state);
  const ended = async () => state.closeObserved && !(await sessionMembers(session)).length;
  if (state.closeObserved || state.exit) {
    const error = new Error('Chrome encerrou antes do fechamento planejado');
    diagnostics.push({stage: 'limpeza Chrome', message: error.message});
    await stop(state);
    throw error;
  }
  const deadline = performance.now() + graceMs;
  try {
    await requestClose(deadline);
    await eventually('encerramento Browser.close', ended, deadline - performance.now());
    state.termination = 'Browser.close';
    return;
  } catch (error) {
    diagnostics.push({stage: 'Browser.close', message: message(error)});
  }
  await stop(state);
}

// Vite 8.3.7 resolves persisted file entries relative to deps, and writes
// a global browserHash. Accept an explicit per-entry hash when present.
export async function cacheEvidence(path, startedAt, resources, origin, root, details) {
  const effectivePath = await realpath(path);
  const directory = await stat(effectivePath);
  assert.ok(directory.isDirectory(), 'Cache Vite não é um diretório');
  const deps = join(effectivePath, 'deps');
  const metadataPath = join(deps, '_metadata.json');
  const metadata = await stat(metadataPath);
  Object.assign(details, {origin, expectedPath: resolve(path), effectivePath,
    device: directory.dev, inode: directory.ino, metadataMtimeMs: metadata.mtimeMs, startedAt,
    candidates: []});
  assert.ok(metadata.mtimeMs >= startedAt, `Metadados preexistentes: ${path}`);
  const {optimized, browserHash} = JSON.parse(await readFile(metadataPath, 'utf8'));
  details.browserHash = browserHash;
  assert.ok(browserHash && optimized && typeof optimized === 'object', `Metadados inválidos: ${path}`);
  const files = new Map();
  for (const entry of Object.values(optimized)) {
    assert.equal(typeof entry.file, 'string', 'Caminho de dependência inválido');
    const file = resolve(deps, entry.file);
    const within = relative(deps, file);
    assert.ok(within && within !== '..' && !within.startsWith('..' + sep) && !isAbsolute(within),
      'Dependência fora do diretório do cache');
    files.set(file, entry.browserHash ?? browserHash);
  }
  details.optimizedCount = files.size;
  details.optimizedSample = [...files].slice(0, 8).map(([file, hash]) => ({file, hash}));

  for (const {url: name, status, loaded, browserCache, serviceWorker, redirected, immutable} of resources) {
    const url = new URL(name);
    const pathname = decodeURIComponent(url.pathname);
    // Vite uses root-relative URLs or /@fs/ for files outside the Vite root.
    const file = pathname.startsWith('/@fs/')
      ? resolve('/', pathname.slice('/@fs/'.length))
      : resolve(root, '.' + pathname);
    const expectedHash = files.get(file);
    const hash = url.searchParams.get('v');
    const reason = url.origin !== origin ? 'origem divergente' : !expectedHash ? 'arquivo fora dos metadados'
      : status !== 200 || !loaded ? 'carregamento incompleto ou HTTP diferente de 200'
        : browserCache || serviceWorker ? 'resposta de cache do navegador ou service worker'
          : redirected ? 'resposta redirecionada'
            : !/^[a-f0-9]{8}$/i.test(hash ?? '') ? 'versão Vite ausente ou inválida' : null;
    const candidate = {origin: url.origin, path: pathname, file, status, loaded, hash, expectedHash, browserCache, serviceWorker, redirected, immutable, reason};
    if (details.candidates.length < 20) details.candidates.push(candidate);
    if (reason) continue;
    const realFile = await realpath(file);
    const within = relative(deps, realFile);
    assert.ok(within && within !== '..' && !within.startsWith('..' + sep) && !isAbsolute(within),
      'Arquivo real fora do cache');
    assert.ok((await stat(realFile)).isFile());
    return {device: directory.dev, inode: directory.ino, resource: candidate};
  }
  throw new Error(`Nenhuma dependência otimizada observada em ${origin} para ${path}`);
}

export function assertDistinctCaches(legacy, v2) {
  assert.ok(legacy.device !== v2.device || legacy.inode !== v2.inode, 'Caches Vite compartilhados');
}

// Attach rejection handlers immediately and drain both operations before cleanup.
export async function verifyCaches(operations, secondaryErrors) {
  let primary;
  const results = await Promise.allSettled(operations.map(async operation => {
    try { return await operation(); } catch (error) {
      if (!primary) primary = error;
      else secondaryErrors.push({stage: 'caches', message: message(error)});
      throw error;
    }
  }));
  if (primary) throw primary;
  return results.map(result => result.value);
}

export function observeResource(requests, method, event, origin) {
  if (method === 'Network.requestWillBeSent') {
    const url = new URL(event.request.url);
    const redirected = Boolean(event.redirectResponse || requests.get(event.requestId)?.redirected);
    requests.delete(event.requestId);
    if (url.origin !== origin || !url.pathname.includes('/deps/') || requests.size >= 256) return;
    // Keep only the path and Vite version parameter, without headers or other query values.
    const hash = url.searchParams.get('v');
    url.search = '';
    if (hash !== null) url.searchParams.set('v', hash);
    requests.set(event.requestId, {url: url.href, loaderId: event.loaderId, frameId: event.frameId, loaded: false, ...(redirected ? {redirected} : {})});
  } else {
    const record = requests.get(event.requestId);
    if (!record) return;
    if (method === 'Network.requestServedFromCache') record.browserCache = true;
    if (method === 'Network.responseReceived') {
      const {response} = event;
      record.status = response.status;
      if (response.fromDiskCache || response.fromPrefetchCache) record.browserCache = true;
      if (response.fromServiceWorker) record.serviceWorker = true;
      if (response.url) {
        const actual = new URL(response.url), requested = new URL(record.url);
        if (actual.origin !== requested.origin || actual.pathname !== requested.pathname) record.redirected = true;
      }
      const cacheControl = Object.entries(response.headers ?? {})
        .find(([name]) => name.toLowerCase() === 'cache-control')?.[1];
      if (typeof cacheControl === 'string') record.immutable = /(?:^|,)\s*immutable(?:,|$)/i.test(cacheControl);
    }
    if (method === 'Network.loadingFinished') record.loaded = true;
    if (method === 'Network.loadingFailed') record.loaded = false;
  }
}

export function connect(chrome, shutdown) {
  const [input, output] = chrome.child.stdio.slice(3);
  const pending = new Map();
  const errors = new Map();
  const network = new Map();
  let buffer = '', id = 0, failure, disconnected, closing = false, closeRequest;

  function fail(error) {
    failure ??= error;
    shutdown.abort(failure);
    for (const complete of pending.values()) complete(failure);
  }
  function disconnect(error) {
    disconnected ??= error;
    if (closing) {
      // Browser.close may close the pipe before returning its response.
      closeRequest?.(null, {disconnected: true});
    } else {
      fail(error);
    }
  }
  input.on('error', disconnect);
  output.on('error', disconnect);
  output.on('end', () => disconnect(new Error('Pipe CDP encerrado')));
  chrome.closed.then(() => disconnect(chrome.error ?? new Error('Chrome encerrou inesperadamente')));

  output.setEncoding('utf8').on('data', chunk => {
    buffer += chunk;
    let boundary;
    while ((boundary = buffer.indexOf('\0')) !== -1) {
      const raw = buffer.slice(0, boundary);
      buffer = buffer.slice(boundary + 1);
      let event;
      try { event = JSON.parse(raw); } catch (error) { fail(error); return; }
      if (event.id !== undefined) {
        pending.get(event.id)?.(event.error && new ProtocolError(event.error.message), event.result);
      } else if (event.method.startsWith('Network.')) {
        const page = network.get(event.sessionId);
        if (page) observeResource(page.requests, event.method, event.params, page.origin);
      } else if (event.method === 'Runtime.exceptionThrown') {
        errors.get(event.sessionId)?.push(event.params.exceptionDetails.text);
      } else if (event.method === 'Runtime.consoleAPICalled' && event.params.type === 'error') {
        errors.get(event.sessionId)?.push(event.params.args.map(arg => arg.description ?? arg.value ?? arg.type).join(' '));
      } else if (event.method === 'Inspector.targetCrashed') {
        fail(new Error('Aba do Chrome encerrou inesperadamente'));
      }
    }
  });
  shutdown.signal.addEventListener('abort', () => {
    for (const complete of pending.values()) complete(shutdown.signal.reason);
  }, {once: true});

  function send(method, params = {}, sessionId, deadline = Infinity) {
    if (closing) throw new Error('CDP em encerramento');
    shutdown.signal.throwIfAborted();
    const remaining = deadline - performance.now();
    if (remaining <= 0) return Promise.reject(new NavigationDeadline(`Prazo CDP esgotado: ${method}`));
    const request = ++id;
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        if (remaining <= 12_000) {
          pending.get(request)?.(new NavigationDeadline(`Prazo CDP esgotado: ${method}`));
        } else {
          fail(new Error(`Timeout CDP: ${method}`));
        }
      }, Math.min(12_000, remaining));
      pending.set(request, (error, result) => {
        clearTimeout(timer);
        pending.delete(request);
        if (error) reject(error);
        else resolve(result);
      });
      input.write(JSON.stringify({id: request, method, params, sessionId}) + '\0');
    });
  }
  function requestClose(deadline) {
    closing = true;
    if (disconnected || input.destroyed || output.destroyed || !input.writable) {
      return Promise.reject(disconnected ?? new Error('Comunicação CDP indisponível'));
    }
    const request = ++id;
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => complete(new Error('Prazo de Browser.close esgotado')),
        Math.max(0, deadline - performance.now()));
      function complete(error, result) {
        clearTimeout(timer);
        pending.delete(request);
        closeRequest = undefined;
        if (error) reject(error);
        else resolve(result);
      }
      closeRequest = complete;
      pending.set(request, complete);
      input.write(JSON.stringify({id: request, method: 'Browser.close'}) + '\0', error => {
        if (error) complete(error);
      });
    });
  }
  return {send, errors, network, requestClose};
}

// The app executes in the default world; test writes execute in a CDP isolated world.
function instrument() {
  const accesses = [];
  Object.defineProperty(window, '__nexoCoexistenceAccesses', {value: accesses});
  for (const name of ['localStorage', 'sessionStorage', 'indexedDB', 'caches']) {
    let owner = window;
    while (owner && !Object.hasOwn(owner, name)) owner = Object.getPrototypeOf(owner);
    const descriptor = owner && Object.getOwnPropertyDescriptor(owner, name);
    if (!descriptor?.get || (owner === window && !descriptor.configurable)) throw new Error('API sem instrumentação: ' + name);
    Object.defineProperty(window, name, {...descriptor, get() {
      accesses.push(name);
      return descriptor.get.call(this);
    }});
  }
}

async function data({key, value}) {
  const db = await new Promise((resolve, reject) => {
    const request = indexedDB.open(key, 1);
    request.onupgradeneeded = () => request.result.createObjectStore('markers');
    request.onerror = () => reject(request.error);
    request.onblocked = () => reject(new Error('Abertura de IndexedDB bloqueada'));
    request.onsuccess = () => resolve(request.result);
  });
  try {
    const record = await new Promise((resolve, reject) => {
      const tx = db.transaction('markers', value === undefined ? 'readonly' : 'readwrite');
      const store = tx.objectStore('markers');
      if (value !== undefined) store.put(value, 'marker');
      const request = store.get('marker');
      tx.oncomplete = () => resolve(request.result ?? null);
      tx.onerror = tx.onabort = () => reject(tx.error ?? new Error('Transação IndexedDB interrompida'));
    });
    if (value !== undefined) localStorage.setItem(key, value);
    return {local: localStorage.getItem(key), indexed: record};
  } finally {
    db.close();
  }
}

export async function withReport(report, reportPath, currentStage, exercise, cleanup) {
  let primary;
  try {
    await exercise();
    report.status = 'aprovado';
  } catch (error) {
    primary = error;
    const stage = currentStage();
    report.failure = {stage, message: message(error), cause: error?.cause && message(error.cause)};
    report.stages[stage] = {...report.stages[stage], status: 'reprovado'};
  } finally {
    try {
      await cleanup();
    } catch (error) {
      report.cleanupErrors.push(message(error));
    }
    if (report.cleanupErrors.length) report.status = 'reprovado';
    report.stages.limpeza = {...report.stages.limpeza, status: report.cleanupErrors.length ? 'reprovado'
      : (report.stages.limpeza.processesTracked || report.stages.limpeza.profileCreated) ? 'aprovado' : 'não alcançado'};
    console.log(JSON.stringify(report, null, 2));
    try { await writeFile(reportPath, JSON.stringify(report, null, 2) + '\n'); }
    catch (error) { if (!primary) throw error; console.error('Falha ao gravar relatório:', message(error)); }
  }
  if (primary) throw primary;
  assert.deepEqual(report.cleanupErrors, [], 'Falhas na limpeza');
}

async function run(browser, evidence, temp) {
  const shutdown = new AbortController();
  const interrupted = name => shutdown.abort(new Error(`Interrompido por ${name}`));
  const onInt = () => interrupted('SIGINT');
  const onTerm = () => interrupted('SIGTERM');
  process.on('SIGINT', onInt);
  process.on('SIGTERM', onTerm);
  const processes = new Set();
  const report = {origins: hosts, checks: {}, cleanupErrors: [], secondaryErrors: [], status: 'reprovado',
    stages: Object.fromEntries(['servidores', 'chrome', 'montagem', 'coexistência', 'caches',
      'armazenamento', 'independência operacional', 'limpeza'].map(name => [name, {status: 'não alcançado'}])),
    cleanupLimitation: 'SIGKILL externo não é interceptável'};
  const servers = {};
  const started = [];
  let profile, chrome, requestChromeClose;
  let stage = 'servidores';
  const reportPath = join(evidence, 'coexistencia.json');
  async function checkpoint(name, status, details = {}) {
    report.stages[name] = {status, ...details};
    await writeFile(reportPath, JSON.stringify(report, null, 2) + '\n');
  }

  function checkAbort() { shutdown.signal.throwIfAborted(); }
  function track(state, label) {
    state.label = label;
    processes.add(state);
    started.push(state);
  }

  async function launch(role, force = true) {
    checkAbort();
    const url = new URL(hosts[role]);
    const port = Number(url.port);
    await requireFreePort(port);
    const args = role === 'legacy'
      ? ['--host', url.hostname, '--port', url.port, '--strictPort']
      : ['--config', 'vite.v2.config.ts'];
    if (force) args.push('--force');
    const log = await open(join(evidence, `vite-${role}.log`), 'a');
    let state;
    try {
      const startedAt = Date.now();
      state = start('./node_modules/.bin/vite', args, {stdio: ['ignore', log.fd, log.fd]});
      state.startedAt = startedAt;
      track(state, role);
    } finally {
      await log.close();
    }
    await eventually(`Vite ${role} na porta ${port}`, deadline =>
      confirmServer(role, state, Math.max(1, Math.min(1_500, Math.floor(deadline - performance.now())))),
    30_000, shutdown.signal);
    servers[role] = state;
  }

  await mkdir(evidence, {recursive: true});
  await withReport(report, reportPath, () => stage, async () => {
    report.tools = {
      node: process.version,
      browser: execFileSync(browser, ['--version'], {encoding: 'utf8', timeout: 5_000}).trim(),
    };
    // Check both ports before starting either server.
    await requireFreePort(3000);
    await requireFreePort(3001);
    await launch('legacy');
    await checkpoint(stage, 'parcialmente validado', {legacy: {pid: servers.legacy.child.pid}});
    await launch('v2');
    await checkpoint(stage, 'aprovado', {legacy: {pid: servers.legacy.child.pid}, v2: {pid: servers.v2.child.pid}});
    stage = 'chrome';

    profile = await mkdtemp(join(temp, 'nexo-coexistence-'));
    const log = await open(join(evidence, 'chrome.log'), 'w');
    try {
      chrome = start(browser, ['--headless', '--remote-debugging-pipe', '--no-first-run',
        '--no-default-browser-check', '--disable-background-networking',
        `--user-data-dir=${profile}`, 'about:blank'],
      {stdio: ['ignore', log.fd, log.fd, 'pipe', 'pipe']});
      track(chrome, 'chrome');
    } finally {
      await log.close();
    }
    const {send, errors, network, requestClose} = connect(chrome, shutdown);
    requestChromeClose = requestClose;
    const {product, protocolVersion} = await send('Browser.getVersion');
    await checkpoint(stage, 'aprovado', {product, protocolVersion, pid: chrome.child.pid, sharedDisposableProfile: true});

    async function page(role) {
      const {targetId} = await send('Target.createTarget', {url: 'about:blank'});
      const {sessionId} = await send('Target.attachToTarget', {targetId, flatten: true});
      const errorsHere = [];
      errors.set(sessionId, errorsHere);
      const requests = new Map();
      network.set(sessionId, {requests, origin: hosts[role]});
      const call = (method, params, deadline) => send(method, params, sessionId, deadline);
      await call('Inspector.enable');
      await call('Runtime.enable');
      await call('Page.enable');
      await call('Network.enable');
      await call('Network.setCacheDisabled', {cacheDisabled: true});
      await call('Network.setBypassServiceWorker', {bypass: true});
      if (role === 'v2') {
        await call('Page.addScriptToEvaluateOnNewDocument', {source: `(${instrument})()`});
      }
      async function evaluate(expression, contextId, deadline) {
        const result = await call('Runtime.evaluate', {expression, contextId, awaitPromise: true, returnByValue: true, timeout: 8_000}, deadline);
        if (result.exceptionDetails) {
          throw new Error(result.exceptionDetails.exception?.description ?? result.exceptionDetails.text);
        }
        return result.result.value;
      }
      return {
        async navigate(reload = false) {
          requests.clear();
          const deadline = performance.now() + 20_000;
          const marker = role === 'legacy'
            ? '#root button[data-testid="tutorial-next-btn"]' : '#root #foundation-title';
          let url, isNewDocument;
          if (reload) {
            const {frameTree: {frame}} = await call('Page.getFrameTree', {}, deadline);
            url = frame.url;
            await call('Page.reload', {ignoreCache: true}, deadline);
            isNewDocument = next => next.loaderId !== frame.loaderId;
          } else {
            url = hosts[role] + '/?nexo-coexistence=' + randomUUID();
            const {errorText, loaderId} = await call('Page.navigate', {url}, deadline);
            assert.equal(errorText, undefined, `Navegar em ${role}`);
            assert.ok(loaderId, `Navegação sem novo documento em ${role}`);
            isNewDocument = next => next.loaderId === loaderId;
          }
          return eventually(`montagem React de ${role}`, async deadline => {
            const {frameTree: {frame}} = await call('Page.getFrameTree', {}, deadline);
            if (frame.url !== url || !isNewDocument(frame)) return false;
            const ready = await evaluate(`location.href === ${JSON.stringify(url)} && Boolean(document.querySelector(${JSON.stringify(marker)}))`, undefined, deadline);
            return ready && frame;
          }, deadline - performance.now(), shutdown.signal, navigationTransition);
        },
        resources(frame) {
          return [...requests.values()].filter(entry => entry.loaderId === frame.loaderId && entry.frameId === frame.id);
        },
        async data(frameId, key, value) {
          const {executionContextId} = await call('Page.createIsolatedWorld', {frameId, worldName: 'nexo-coexistence'});
          return evaluate(`(${data})(${JSON.stringify({key, value})})`, executionContextId);
        },
        async healthy() {
          assert.deepEqual(errorsHere, [], `Exceções JavaScript em ${role}`);
          if (role === 'v2') {
            assert.deepEqual(await evaluate('window.__nexoCoexistenceAccesses'), [], 'Acessos de armazenamento pela V2');
          }
        },
      };
    }

    stage = 'montagem';
    const legacy = await page('legacy');
    const v2 = await page('v2');
    let legacyFrame = await legacy.navigate();
    await legacy.healthy();
    await checkpoint(stage, 'parcialmente validado', {legacy: hosts.legacy});
    let v2Frame = await v2.navigate();
    await v2.healthy();
    await checkpoint(stage, 'aprovado', {legacy: hosts.legacy, v2: hosts.v2});
    async function confirmBoth() {
      const roles = ['legacy', 'v2'];
      const probes = await Promise.all(roles.map(role => confirmServer(role, servers[role])));
      await Promise.all(roles.map(async role => {
        const state = servers[role];
        requireRunning(state, role);
        assert.ok(await ownsListener(state.child.pid, Number(new URL(hosts[role]).port)), `Socket perdido: ${role}`);
      }));
      for (const role of roles) requireRunning(servers[role], role);
      assert.ok(probes.every(Boolean), 'Os dois servidores devem responder simultaneamente');
      return Object.fromEntries(roles.map((role, index) => [role, probes[index]]));
    }
    stage = 'coexistência';
    await checkpoint(stage, 'aprovado', {http: await confirmBoth()});
    stage = 'caches';
    const diagnostics = {legacy: {}, v2: {}};
    report.stages.caches = {status: 'não alcançado', diagnostics};
    const caches = await verifyCaches([
      () => cacheEvidence('node_modules/.vite', servers.legacy.startedAt, legacy.resources(legacyFrame),
        hosts.legacy, process.cwd(), diagnostics.legacy),
      () => cacheEvidence('v2/.vite-cache', servers.v2.startedAt, v2.resources(v2Frame),
        hosts.v2, resolve('v2'), diagnostics.v2),
    ], report.secondaryErrors);
    assertDistinctCaches(...caches);
    await checkpoint(stage, 'aprovado', {diagnostics, caches});

    stage = 'armazenamento';
    const key = 'nexo-coexistence-' + randomUUID();
    const expected = value => ({local: value, indexed: value});
    assert.deepEqual(await legacy.data(legacyFrame.id, key, 'ficticio-legado'), expected('ficticio-legado'));
    assert.deepEqual(await v2.data(v2Frame.id, key), expected(null), 'V2 recebeu marcador do legado');
    assert.deepEqual(await v2.data(v2Frame.id, key, 'ficticio-v2'), expected('ficticio-v2'));
    assert.deepEqual(await legacy.data(legacyFrame.id, key), expected('ficticio-legado'));
    await legacy.healthy();
    await v2.healthy();
    legacyFrame = await legacy.navigate(true);
    v2Frame = await v2.navigate(true);
    assert.deepEqual(await legacy.data(legacyFrame.id, key), expected('ficticio-legado'));
    assert.deepEqual(await v2.data(v2Frame.id, key), expected('ficticio-v2'));
    await legacy.healthy();
    await v2.healthy();
    await checkpoint(stage, 'aprovado', {localStorage: 'isolado', indexedDB: 'isolado', afterReload: true, v2AppAccesses: []});

    stage = 'independência operacional';
    for (const [stopped, running, active] of [['legacy', 'v2', v2], ['v2', 'legacy', legacy]]) {
      const before = await confirmBoth();
      await stop(servers[stopped], true);
      processes.delete(servers[stopped]);
      await confirmOffline(stopped);
      await active.navigate();
      await active.healthy();
      const survivor = await confirmServer(running, servers[running]);
      assert.ok(survivor, `Servidor sobrevivente indisponível: ${running}`);
      report.checks[`${running}WithoutOtherServer`] = {before, stopped, survivor, offline: true, newDocument: true};
      await checkpoint(stage, stopped === 'legacy' ? 'parcialmente validado' : 'aprovado', {directions: report.checks});
      if (stopped === 'legacy') await launch('legacy', false);
    }
    checkAbort();
  }, async () => {
    shutdown.abort(new Error('Finalização'));
    for (const state of [...processes].reverse()) {
      try {
        if (state === chrome && requestChromeClose) await closeChrome(state, requestChromeClose, report.secondaryErrors);
        else await stop(state);
      } catch (error) { report.cleanupErrors.push(message(error)); }
    }
    report.processes = started.map(({label, child, exit, termination, closeObserved}) =>
      ({label, pid: child.pid, exit, termination, closeObserved: Boolean(closeObserved)}));
    if (profile) {
      try {
        assert.ok(!chrome?.child.pid || (chrome.closeObserved && !(await sessionMembers(chrome.child.pid)).length),
          'Perfil preservado: processos Chrome ativos ou saída não confirmada');
        await rm(profile, {recursive: true, force: true, maxRetries: 2});
        report.profileRemoved = true;
      }
      catch (error) { report.cleanupErrors.push(message(error)); }
    }
    process.off('SIGINT', onInt);
    process.off('SIGTERM', onTerm);
    report.stages.limpeza = {processesTracked: started.length, profileCreated: Boolean(profile),
      profileRemoved: report.profileRemoved ?? false};
  });
}

if (import.meta.main) {
  const [browser, evidence, temp] = process.argv.slice(2);
  assert.ok(browser && evidence && temp, 'Uso: node nexo-coexistence.mjs <Chrome> <evidências> <temporário>');
  await run(browser, evidence, temp);
}
