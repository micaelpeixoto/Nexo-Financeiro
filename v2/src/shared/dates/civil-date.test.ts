import assert from 'node:assert/strict';
import {execFile} from 'node:child_process';
import {mkdtemp, readFile, rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {test} from 'node:test';
import {promisify} from 'node:util';
import {
  civilDate, parseBrazilianDate, formatBrazilianDate, compareCivilDates,
  daysInMonth, isLeapYear, monthlyDueDate,
} from './civil-date.ts';

test('aceita e exibe datas estritas no padrão brasileiro', () => {
  assert.equal(parseBrazilianDate('31/12/2026'), '2026-12-31');
  assert.equal(formatBrazilianDate('2026-12-31'), '31/12/2026');
  assert.equal(civilDate('0001-01-01'), '0001-01-01');
  assert.equal(civilDate('9999-12-31'), '9999-12-31');
  assert.equal(parseBrazilianDate('29/02/2000'), '2000-02-29');
});

test('rejeita dias, meses, anos e formatos inexistentes ou não canônicos', () => {
  for (const input of ['29/02/2027', '31/04/2027', '29/02/2100', '00/01/2027', '01/13/2027', '01/01/0000']) {
    assert.throws(() => parseBrazilianDate(input), RangeError);
  }
  for (const input of ['1/01/2027', '01/1/2027', '2027-01-01', '01/01/10000', '01/01/2027\n', '']) {
    assert.throws(() => parseBrazilianDate(input), TypeError);
  }
  for (const input of ['2027-1-01', '2027-01-01T00:00:00Z', '2027-01-01\n']) {
    assert.throws(() => civilDate(input), TypeError);
  }
  assert.throws(() => formatBrazilianDate('2027-04-31'), RangeError);
});

test('calendário gregoriano trata anos seculares e dias de cada mês', () => {
  assert.equal(isLeapYear(2000), true);
  assert.equal(isLeapYear(2100), false);
  assert.equal(isLeapYear(2028), true);
  assert.deepEqual(Array.from({length: 12}, (_, index) => daysInMonth(2027, index + 1)),
    [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31]);
  assert.equal(daysInMonth(2028, 2), 29);
  assert.throws(() => daysInMonth(2027, 0), RangeError);
  assert.throws(() => daysInMonth(2027, 1.5), RangeError);
  assert.throws(() => isLeapYear(10000), RangeError);
});

test('compara datas civis validadas em ordem cronológica', () => {
  assert.equal(compareCivilDates('2026-12-31', '2027-01-01'), -1);
  assert.equal(compareCivilDates('2027-01-01', '2026-12-31'), 1);
  assert.equal(compareCivilDates('0001-01-01', '0001-01-01'), 0);
  assert.throws(() => compareCivilDates('2027-01-01', '2027-02-29'), RangeError);
});

test('cada vencimento parte do dia original nas viradas de mês e ano', () => {
  const series = (original: string) => [0, 1, 2].map(offset => monthlyDueDate(original, offset));
  assert.deepEqual(series('2027-01-31'), ['2027-01-31', '2027-02-28', '2027-03-31']);
  assert.deepEqual(series('2028-01-31'), ['2028-01-31', '2028-02-29', '2028-03-31']);
  assert.deepEqual(series('2026-12-31'), ['2026-12-31', '2027-01-31', '2027-02-28']);
  assert.equal(monthlyDueDate('2028-03-31', -1), '2028-02-29');
  assert.equal(monthlyDueDate('0099-12-31', 1), '0100-01-31');
});

test('rejeita deslocamentos fracionários, não finitos ou fora da faixa civil', () => {
  for (const offset of [0.5, NaN, Infinity, Number.MAX_SAFE_INTEGER]) {
    assert.throws(() => monthlyDueDate('2027-01-01', offset), RangeError);
  }
  assert.throws(() => monthlyDueDate('0001-01-01', -1), RangeError);
  assert.throws(() => monthlyDueDate('9999-12-31', 1), RangeError);
});

test('datas e vencimentos são idênticos em dois fusos distintos', async t => {
  const folder = await mkdtemp(join(tmpdir(), 'nexo-civil-date-'));
  t.after(() => rm(folder, {recursive: true, force: true}));
  const moduleUrl = new URL('./civil-date.ts', import.meta.url).href;
  const script = `
    import {writeFileSync} from 'node:fs';
    import {parseBrazilianDate, formatBrazilianDate, monthlyDueDate} from ${JSON.stringify(moduleUrl)};
    const original = parseBrazilianDate('31/01/2028');
    const rollover = parseBrazilianDate('31/12/2026');
    writeFileSync(process.argv[1], JSON.stringify({
      timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
      dates: [monthlyDueDate(original, 1), monthlyDueDate(original, 2),
        monthlyDueDate(rollover, 1)].map(formatBrazilianDate),
    }));
  `;
  const run = promisify(execFile);
  const results = [];
  for (const TZ of ['America/Sao_Paulo', 'Pacific/Auckland']) {
    const output = join(folder, `zone-${results.length}.json`);
    await run(process.execPath, ['--input-type=module', '-e', script, output], {
      env: {...process.env, TZ}, timeout: 5000,
    });
    const result = JSON.parse(await readFile(output, 'utf8'));
    assert.equal(result.timezone, TZ);
    results.push(result.dates);
  }
  assert.deepEqual(results[0], ['29/02/2028', '31/03/2028', '31/01/2027']);
  assert.deepEqual(results[1], results[0]);
});
