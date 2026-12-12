import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {randomUUID} from 'node:crypto';
import {access, mkdir, mkdtemp, open, readFile, rm} from 'node:fs/promises';
import {createServer} from 'node:http';
import {stripTypeScriptTypes} from 'node:module';
import {join} from 'node:path';
import {
  closeChrome, connect, eventually, navigationTransition, start, stop, withReport,
} from './nexo-coexistence.mjs';

const [, , browser, evidence, temp] = process.argv;
assert.ok(browser && evidence && temp, 'Uso: node nexo-persistence.mjs <Chrome> <evidências> <temporário>');

const finance = 'v2/src/modules/financeiro';
const sources = [
  '.github/scripts/nexo-persistence-fixture.mjs',
  `${finance}/infrastructure/indexeddb-installment-previews.ts`,
  `${finance}/infrastructure/nexo-database.ts`,
  `${finance}/infrastructure/indexeddb-budgets.ts`,
  `${finance}/application/budget-store.ts`,
  `${finance}/domain/budget.ts`,
  `${finance}/infrastructure/indexeddb-wallets.ts`,
  `${finance}/application/wallet-store.ts`,
  `${finance}/domain/wallet.ts`,
  `${finance}/application/persistent-installment-preview.ts`,
  `${finance}/application/installment-preview.ts`,
  'v2/src/shared/money/money.ts',
  'v2/src/shared/dates/civil-date.ts',
];
const fixture = '/' + sources[0];
const reserveSource = `${finance}/domain/reserve.ts`;
const reservePresent = await access(reserveSource).then(() => true, () => false);
const priorRevision = 'e66794b6a8c08338e8750770918f6462128c8b34';
if (reservePresent) sources.push(reserveSource);
const seriesSource = `${finance}/domain/series.ts`;
const seriesPresent = await access(seriesSource).then(() => true, () => false);
const v5Revision = '87dd66c9c8364e815d7229176c1f10c1c1bfd220';
if (seriesPresent) sources.push(seriesSource);
const backupSources = [
  '.github/scripts/nexo-backup-fixture.mjs',
  `${finance}/application/backup.ts`,
  `${finance}/application/backup-fixture.ts`,
  `${finance}/infrastructure/indexeddb-backup.ts`,
];
const backupPresent = await access(backupSources[1]).then(() => true, () => false);
const v6Revision = '53d36d0175e4b534ddc6c8c8539899523e311475';
const historicSources = sources.filter(path => path.endsWith('.ts'));
if (backupPresent) sources.push(...backupSources);
const reportsSource = `${finance}/application/reports.ts`;
const reportsPresent = await access(reportsSource).then(() => true, () => false);
if (reportsPresent) sources.push(reportsSource, `${finance}/infrastructure/indexeddb-reports.ts`, '.github/scripts/nexo-reports-fixture.mjs');
const shutdown = new AbortController();
const onInt = () => shutdown.abort(new Error('Interrompido por SIGINT'));
const onTerm = () => shutdown.abort(new Error('Interrompido por SIGTERM'));
const servers = [];
const browsers = [];
const report = {status: 'reprovado', stages: {limpeza: {}}, cleanupErrors: [], browserDiagnostics: [], processes: []};
let profile;
let stage = 'preparação';

async function server(resources) {
  const listener = createServer((request, response) => {
    const path = request.url;
    if (path === '/') {
      response.writeHead(200, {'Content-Type': 'text/html; charset=utf-8'});
      response.end(`<!doctype html><meta charset="utf-8"><link rel="icon" href="data:,"><script type="module" src="${fixture}"></script>`);
    } else if (resources.has(path)) {
      response.writeHead(200, {'Content-Type': 'text/javascript; charset=utf-8'});
      response.end(resources.get(path));
    } else {
      response.writeHead(404).end();
    }
  });
  servers.push(listener);
  await new Promise((resolve, reject) => {
    listener.once('error', reject);
    listener.listen(0, '127.0.0.1', resolve);
  });
  return `http://127.0.0.1:${listener.address().port}`;
}

async function launch() {
  shutdown.signal.throwIfAborted();
  const log = await open(join(evidence, 'chrome.log'), 'a');
  let chrome;
  try {
    chrome = start(browser, [
      '--headless', '--remote-debugging-pipe', '--no-first-run', '--no-default-browser-check',
      '--disable-background-networking', `--user-data-dir=${profile}`, 'about:blank',
    ], {stdio: ['ignore', log.fd, log.fd, 'pipe', 'pipe']});
    browsers.push(chrome);
  } finally { await log.close(); }
  const cdp = connect(chrome, shutdown);
  chrome.requestClose = cdp.requestClose;
  const version = await cdp.send('Browser.getVersion', {}, undefined, performance.now() + 20_000);
  await cdp.send('Target.getTargets');
  report.browser = version.product;
  return {chrome, send: cdp.send};
}

async function page(send, origin) {
  const {targetId} = await send('Target.createTarget', {url: 'about:blank'});
  const {sessionId} = await send('Target.attachToTarget', {targetId, flatten: true});
  const call = (method, parameters, deadline) => send(method, parameters, sessionId, deadline);
  async function evaluate(expression, deadline) {
    const result = await call('Runtime.evaluate', {
      expression, awaitPromise: true, returnByValue: true, timeout: 12_000,
    }, deadline);
    if (result.exceptionDetails) {
      throw new Error(result.exceptionDetails.exception?.description ?? result.exceptionDetails.text);
    }
    return result.result.value;
  }
  await call('Page.enable');
  const {errorText} = await call('Page.navigate', {url: origin});
  assert.equal(errorText, undefined);
  await eventually('fixture carregada na origem esperada', deadline =>
    evaluate(`location.origin === ${JSON.stringify(origin)} && typeof globalThis.nexoPersistenceTest === 'function'`, deadline),
  12_000, shutdown.signal, navigationTransition);
  return (name, args) => evaluate(`globalThis.nexoPersistenceTest(${JSON.stringify(name)}, ${JSON.stringify(args)})`);
}

async function verify(name, run, operation = name) {
  stage = name;
  const result = await run(operation);
  assert.equal(result.status, 'aprovado', result.error);
  report.stages[name] = result;
}

async function closeBrowser(chrome) {
  await closeChrome(chrome, chrome.requestClose, report.browserDiagnostics, 5_000);
  assert.equal(chrome.termination, 'Browser.close', 'Necessário confirmar encerramento normal do Chrome');
  assert.deepEqual(chrome.exit, {code: 0, signal: null});
}

await mkdir(evidence, {recursive: true});
process.on('SIGINT', onInt);
process.on('SIGTERM', onTerm);
await withReport(report, join(evidence, 'persistencia.json'), () => stage, async () => {
  report.tools = {node: process.version, chrome: execFileSync(browser, ['--version'], {encoding: 'utf8', timeout: 5000}).trim()};
  const resources = new Map(await Promise.all(sources.map(async path => {
    const input = await readFile(path, 'utf8');
    return ['/' + path, path.endsWith('.ts') ? stripTypeScriptTypes(input) : input];
  })));
  if (reservePresent) {
    for (const path of historicSources.filter(path => path !== reserveSource && path !== seriesSource)) {
      const previous = execFileSync('git', ['show', `${priorRevision}:${path}`], {encoding: 'utf8'});
      resources.set('/cliente-v4/' + path, stripTypeScriptTypes(previous));
    }
  }
  if (seriesPresent) {
    for (const path of historicSources.filter(path => path !== seriesSource)) {
      const previous = execFileSync('git', ['show', `${v5Revision}:${path}`], {encoding: 'utf8'});
      resources.set('/cliente-v5/' + path, stripTypeScriptTypes(previous));
    }
  }
  if (backupPresent) {
    for (const path of historicSources) {
      const previous = execFileSync('git', ['show', `${v6Revision}:${path}`], {encoding: 'utf8'});
      resources.set('/cliente-v6/' + path, stripTypeScriptTypes(previous));
    }
  }
  const legacyOrigin = await server(resources);
  const v2Origin = await server(resources);
  assert.notEqual(legacyOrigin, v2Origin);
  report.origins = {legacyFixture: legacyOrigin, v2Fixture: v2Origin};
  profile = await mkdtemp(join(temp, 'nexo-persistence-'));
  stage = 'primeiro navegador';
  const first = await launch();
  const legacy = await page(first.send, legacyOrigin);
  await verify('legacySeed', legacy);
  const a = await page(first.send, v2Origin);
  const b = await page(first.send, v2Origin);
  await verify('conexão A', a, 'connect');
  await verify('conexão B', b, 'connect');
  for (const name of ['missing', 'createRead', 'update', 'creationConflict']) await verify(name, a);

  stage = 'concorrência';
  const channelName = randomUUID();
  const results = await Promise.all([a('race', {role: 'a', channelName}), b('race', {role: 'b', channelName})]);
  for (const result of results) assert.equal(result.status, 'aprovado', result.error);
  report.stages[stage] = {status: 'aprovado', results};
  for (const name of ['isolation', 'ownerMismatch', 'invalidRecords', 'revisionLimit', 'transactionalAbort',
    'confirmOnlyOnComplete']) await verify(name, a);

  for (const name of ['migrateWalletSchema', 'migrateWalletFromV2', 'invalidWalletMigration', 'connectWallet', 'seedWallet']) await verify(name, a);
  await verify('conexão carteira B', b, 'connectWallet');
  stage = 'concorrência entre abas da carteira';
  const walletChannel = randomUUID();
  const walletRace = await Promise.all([a('race', {role: 'a', channelName: walletChannel, wallet: true}),
    b('race', {role: 'b', channelName: walletChannel, wallet: true})]);
  for (const result of walletRace) assert.equal(result.status, 'aprovado', result.error);
  report.stages[stage] = {status: 'aprovado', results: walletRace};
  await verify('stageCrossTabAttempt', a);
  await verify('confirmCrossTabAttempt', b);
  await verify('dismissCrossTabAttempt', a);
  await verify('walletAbort', a);
  await verify('migrateBudgetFromV3', a);
  await verify('prepareBudgetAttempt', a);
  await verify('confirmBudgetFromOtherTab', b);
  await verify('repeatBudgetAndAbort', a);
  if (reservePresent) {
    await verify('independentReserveContexts', a);
    await verify('prepareV4Client', a);
    await verify('upgradeReserveFromV4', b);
    await verify('rejectV4StaleWrite', a);
    await verify('abortAndBlockReserveUpgrade', b);
    await verify('prepareReservePurchase', a);
    await verify('confirmReservePurchaseFromOtherTab', b);
    await verify('prepareReserveRecovery', a);
  }
  if (seriesPresent) {
    await verify('prepareV5Client', a);
    await verify('upgradeSeriesFromV5', b);
    await verify('rejectV5StaleWrite', a);
    await verify('abortAndBlockSeriesUpgrade', b);
    await verify('prepareSeriesAttempt', a);
    await verify('confirmSeriesFromOtherTab', b);
    await verify('abortSeriesPayment', a);
    await verify('prepareSeriesRecovery', a);
  }
  if (backupPresent) {
    for (const [name, tab] of [
      ['backupSeedV6', a], ['backupUpgradeV7', b], ['backupRejectV6', a],
      ['backupBlockedAndAbortedUpgrade', b], ['backupReview', a], ['backupConcurrentChange', b],
      ['backupRejectStaleReview', a], ['backupAtomicRestore', b], ['backupRejectOldGeneration', a],
      ['backupLargeHistory', b], ['backupInvalidPreventive', b],
    ]) await verify(name, tab);
  }
  if (reportsPresent) {
    await verify('reportsReadBeforeChange', a);
    await verify('reportsChangeOtherTab', b);
    await verify('reportsRejectStaleExport', a);
    await verify('reportsExportLongHistory', b);
  }
  await verify('prepareWalletRecovery', a);
  await verify('fechamento carteira A', a, 'closeWallet');
  await verify('fechamento carteira B', b, 'closeWallet');

  await verify('encerramento da conexão A', a, 'close');
  await verify('encerramento da conexão B', b, 'close');
  stage = 'encerramento antes da reabertura';
  await closeBrowser(first.chrome);
  report.stages[stage] = {status: 'aprovado'};

  stage = 'segundo navegador';
  const second = await launch();
  assert.notEqual(second.chrome.child.pid, first.chrome.child.pid);
  const reopened = await page(second.send, v2Origin);
  await verify('nova conexão', reopened, 'connect');
  await verify('recoverBudgetAfterRestart', reopened);
  if (reservePresent) await verify('recoverReserveAfterRestart', reopened);
  if (seriesPresent) await verify('recoverSeriesAfterRestart', reopened);
  if (backupPresent) await verify('recoverBackupAfterRestart', reopened);
  for (const name of ['connectWallet', 'walletReopened', 'recoverWalletAttempt', 'walletRecoveryConflict', 'closeWallet']) {
    await verify(name, reopened);
  }
  for (const name of ['reopened', 'unavailable', 'quota', 'blockedAndVersionChange']) await verify(name, reopened);
  stage = 'preservação do legado';
  await verify('legacyPreserved', await page(second.send, legacyOrigin));
  stage = 'encerramento final';
  await closeBrowser(second.chrome);
  report.stages[stage] = {status: 'aprovado'};
}, async () => {
  try {
    for (const chrome of [...browsers].reverse()) {
      if (chrome.termination !== 'Browser.close') {
        try {
          if (!chrome.closeObserved && chrome.requestClose) await closeChrome(chrome, chrome.requestClose, report.browserDiagnostics);
          else await stop(chrome);
        } catch (error) { report.cleanupErrors.push(error.message); }
      }
    }
    report.processes = browsers.map(chrome => ({
      pid: chrome.child.pid, exit: chrome.exit, termination: chrome.termination,
      closeObserved: Boolean(chrome.closeObserved),
    }));
    for (const listener of servers) {
      if (listener.listening) {
        listener.closeAllConnections();
        await new Promise(resolve => listener.close(resolve));
      }
    }
    if (profile) {
      if (report.cleanupErrors.length) {
        report.profileRemoved = false;
      } else {
        await rm(profile, {recursive: true, force: true, maxRetries: 2});
        report.profileRemoved = true;
      }
    }
    report.stages.limpeza = {processesTracked: browsers.length, profileCreated: Boolean(profile),
      profileRemoved: report.profileRemoved ?? false};
  } finally {
    process.off('SIGINT', onInt);
    process.off('SIGTERM', onTerm);
  }
});
