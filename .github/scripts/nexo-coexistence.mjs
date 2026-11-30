import assert from 'node:assert/strict';
import {spawn, execFileSync} from 'node:child_process';
import {createServer} from 'node:net';
import {open, mkdir, mkdtemp, readFile, readdir, readlink, realpath, rm, stat, writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import {randomUUID} from 'node:crypto';
import {setTimeout as delay} from 'node:timers/promises';

const hosts = {legacy: 'http://127.0.0.1:3000', v2: 'http://127.0.0.1:3001'};
const message = error => error instanceof Error ? error.message : String(error);

class ProtocolError extends Error {}
class NavigationDeadline extends Error {}

function navigationTransition(error) {
  return error instanceof ProtocolError && [
    'Cannot find context with specified id',
    'Cannot find default execution context',
    'Execution context was destroyed.',
  ].includes(error.message);
}

async function eventually(label, check, limit = 30_000, signal, retry = () => false) {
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

function start(executable, args, options) {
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

async function stop(state, planned = false) {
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
  const group = state.child.pid;
  if (!group) return;
  function signal(name) {
    try { process.kill(-group, name); return true; }
    catch (error) { if (error.code !== 'ESRCH') throw error; return false; }
  }
  const sent = signal('SIGTERM');

  state.termination = sent ? 'SIGTERM' : 'já encerrado';
  try {
    await eventually('encerramento SIGTERM', () => state.closeObserved && !signal(0), 2_000);
  } catch {
    state.termination = 'SIGKILL';
    signal('SIGKILL');
    await eventually('encerramento SIGKILL', () => state.closeObserved && !signal(0), 2_000);
    throw new Error(`Processo ${group} exigiu SIGKILL`);
  }
  if (planned && (!sent || (state.exit.signal !== 'SIGTERM' && state.exit.code !== 0))) {
    throw new Error(`Desligamento planejado sem confirmação de SIGTERM: ${JSON.stringify(state.exit)}`);
  }
}

// Vite --force regenerates the generated cache. Also require a successfully
// loaded optimized resource matching both its metadata and the serving origin.
async function cacheEvidence(path, startedAt, resources, origin) {
  const effectivePath = await realpath(path);
  const directory = await stat(effectivePath);
  assert.ok(directory.isDirectory(), 'Cache Vite não é um diretório');
  const metadataPath = join(effectivePath, 'deps', '_metadata.json');
  const metadata = await stat(metadataPath);
  assert.ok(metadata.mtimeMs >= startedAt, `Metadados preexistentes: ${path}`);
  const {optimized, browserHash} = JSON.parse(await readFile(metadataPath, 'utf8'));
  assert.ok(browserHash, `Cache sem hash do otimizador: ${path}`);
  const resourcesByFile = new Map(Object.values(optimized).map(entry => [entry.file, entry.browserHash ?? browserHash]));
  const roots = ['/' + path + '/deps/', '/@fs' + effectivePath + '/deps/'];
  if (path === 'v2/.vite-cache') roots.push('/.vite-cache/deps/');
  const resource = resources.map(name => new URL(name)).find(url => {
    const pathname = decodeURIComponent(url.pathname);
    const prefix = roots.find(root => pathname.startsWith(root));
    const hash = prefix && resourcesByFile.get(pathname.slice(prefix.length));
    return url.origin === origin && hash && url.searchParams.get('v') === hash;
  });
  assert.ok(resource, `Nenhuma dependência otimizada observada em ${origin} para ${path}`);
  const file = decodeURIComponent(resource.pathname.split('/').at(-1));
  assert.ok((await stat(join(effectivePath, 'deps', file))).isFile());
  return {path: effectivePath, device: directory.dev, inode: directory.ino,
    metadataMtimeMs: metadata.mtimeMs, resource: resource.href};
}

function connect(chrome, shutdown) {
  const [input, output] = chrome.child.stdio.slice(3);
  const pending = new Map();
  const errors = new Map();
  let buffer = '', id = 0, failure;

  function fail(error) {
    failure ??= error;
    shutdown.abort(failure);
    for (const complete of pending.values()) complete(failure);
  }
  input.on('error', fail);
  output.on('error', fail);
  output.on('end', () => {
    if (!shutdown.signal.aborted) fail(new Error('Pipe CDP encerrado'));
  });
  chrome.closed.then(() => {
    if (!shutdown.signal.aborted) fail(chrome.error ?? new Error('Chrome encerrou inesperadamente'));
  });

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
  return {send, errors};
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

async function run(browser, evidence, temp) {
  const shutdown = new AbortController();
  const interrupted = name => shutdown.abort(new Error(`Interrompido por ${name}`));
  const onInt = () => interrupted('SIGINT');
  const onTerm = () => interrupted('SIGTERM');
  process.on('SIGINT', onInt);
  process.on('SIGTERM', onTerm);
  const processes = new Set();
  const report = {origins: hosts, checks: {}, cleanupErrors: [], status: 'reprovado'};
  const servers = {};
  const started = [];
  let profile;
  let stage = 'infraestrutura';
  let primary;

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

  try {
    await mkdir(evidence, {recursive: true});
    report.tools = {
      node: process.version,
      browser: execFileSync(browser, ['--version'], {encoding: 'utf8', timeout: 5_000}).trim(),
    };
    // Check both ports before starting either server.
    await requireFreePort(3000);
    await requireFreePort(3001);
    await launch('legacy');
    await launch('v2');

    profile = await mkdtemp(join(temp, 'nexo-coexistence-'));
    const log = await open(join(evidence, 'chrome.log'), 'w');
    let chrome;
    try {
      chrome = start(browser, ['--headless', '--remote-debugging-pipe', '--no-first-run',
        '--no-default-browser-check', '--disable-background-networking',
        `--user-data-dir=${profile}`, 'about:blank'],
      {stdio: ['ignore', log.fd, log.fd, 'pipe', 'pipe']});
      track(chrome, 'chrome');
    } finally {
      await log.close();
    }
    const {send, errors} = connect(chrome, shutdown);
    await send('Browser.getVersion');

    async function page(role) {
      const {targetId} = await send('Target.createTarget', {url: 'about:blank'});
      const {sessionId} = await send('Target.attachToTarget', {targetId, flatten: true});
      const errorsHere = [];
      errors.set(sessionId, errorsHere);
      const call = (method, params, deadline) => send(method, params, sessionId, deadline);
      await call('Inspector.enable');
      await call('Runtime.enable');
      await call('Page.enable');
      await call('Network.enable');
      await call('Network.setCacheDisabled', {cacheDisabled: true});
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
            return ready && frame.id;
          }, deadline - performance.now(), shutdown.signal, navigationTransition);
        },
        async resources() {
          return evaluate("performance.getEntriesByType('resource').filter(entry => entry.responseStatus === 200).map(entry => entry.name)");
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
    let v2Frame = await v2.navigate();
    await legacy.healthy();
    await v2.healthy();
    const caches = await Promise.all([
      cacheEvidence('node_modules/.vite', servers.legacy.startedAt, await legacy.resources(), hosts.legacy),
      cacheEvidence('v2/.vite-cache', servers.v2.startedAt, await v2.resources(), hosts.v2),
    ]);
    assert.ok(caches[0].device !== caches[1].device || caches[0].inode !== caches[1].inode, 'Caches Vite compartilhados');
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
    report.checks.coexistence = {mounted: ['legacy', 'v2'], caches, http: await confirmBoth()};

    stage = 'armazenamento';
    const key = 'nexo-coexistence-' + randomUUID();
    const expected = value => ({local: value, indexed: value});
    assert.deepEqual(await legacy.data(legacyFrame, key, 'ficticio-legado'), expected('ficticio-legado'));
    assert.deepEqual(await v2.data(v2Frame, key), expected(null), 'V2 recebeu marcador do legado');
    assert.deepEqual(await v2.data(v2Frame, key, 'ficticio-v2'), expected('ficticio-v2'));
    assert.deepEqual(await legacy.data(legacyFrame, key), expected('ficticio-legado'));
    await legacy.healthy();
    await v2.healthy();
    legacyFrame = await legacy.navigate(true);
    v2Frame = await v2.navigate(true);
    assert.deepEqual(await legacy.data(legacyFrame, key), expected('ficticio-legado'));
    assert.deepEqual(await v2.data(v2Frame, key), expected('ficticio-v2'));
    await legacy.healthy();
    await v2.healthy();
    report.checks.storage = {localStorage: 'isolado', indexedDB: 'isolado', afterReload: true, v2AppAccesses: []};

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
      if (stopped === 'legacy') await launch('legacy', false);
    }
    checkAbort();
    report.status = 'aprovado';
  } catch (error) {
    primary = error;
    report.failure = {stage, message: message(error), cause: error?.cause && message(error.cause)};
  } finally {
    shutdown.abort(new Error('Finalização'));
    for (const state of [...processes].reverse()) {
      try { await stop(state); } catch (error) { report.cleanupErrors.push(message(error)); }
    }
    report.processes = started.map(({label, child, exit, termination, closeObserved}) =>
      ({label, pid: child.pid, exit, termination, closeObserved: Boolean(closeObserved)}));
    if (profile) {
      try {
        await rm(profile, {recursive: true, force: true, maxRetries: 2});
        report.profileRemoved = true;
      }
      catch (error) { report.cleanupErrors.push(message(error)); }
    }
    process.off('SIGINT', onInt);
    process.off('SIGTERM', onTerm);
    if (report.cleanupErrors.length) report.status = 'reprovado';
    report.cleanup = report.cleanupErrors.length ? 'falhou' : 'concluída';
    console.log(JSON.stringify(report, null, 2));
    try { await writeFile(join(evidence, 'coexistencia.json'), JSON.stringify(report, null, 2) + '\n'); }
    catch (error) { if (!primary) throw error; console.error('Falha ao gravar relatório:', message(error)); }
  }
  if (primary) throw primary;
  assert.deepEqual(report.cleanupErrors, [], 'Falhas na limpeza');
}

if (import.meta.main) {
  const [browser, evidence, temp] = process.argv.slice(2);
  assert.ok(browser && evidence && temp, 'Uso: node nexo-coexistence.mjs <Chrome> <evidências> <temporário>');
  await run(browser, evidence, temp);
}
