import assert from 'node:assert/strict';
import {test} from 'node:test';
import {projectBudget} from '../domain/budget.ts';
import {reserveIndicator} from '../domain/reserve.ts';
import {projectWallet, type WalletOperation} from '../domain/wallet.ts';
import {MAX_CENTS} from '../../../shared/money/money.ts';
import {monthlyWallet} from '../presentation/monthly-wallet.ts';
import {ledgerView} from '../presentation/wallet-views.ts';
import {momentInsights} from './moment-insights.ts';
import {projectReport, reportCsv, reportGraph, reportPeriod, savedPercentage, type ReportRow} from './reports.ts';

function entry(id: string, amount: number, dueDate: string, category: 'Salário' | 'Extra' | 'Despesas' | 'Lazer' = 'Despesas') {
  return {id, kind: 'entry' as const, description: id, dueDate, category, amount};
}
const settle = (entryId: string, effectiveDate: string) => ({kind: 'settle' as const, id: 'baixa-' + entryId, entryId, effectiveDate});
const fixed = {mode: 'fixed' as const, values: {Despesas: 0, Lazer: 0, 'Reserva e Metas': 0}};
const today = '2028-03-03';
const periods = {from: '2028-02-10', through: '2028-03-05'};
const history: WalletOperation[] = [
  {kind: 'opening', id: 'saldo', amount: 30000, referenceDate: '2028-02-01', confirmed: true},
  entry('Salário fictício', 100000, '2028-01-28', 'Salário'), settle('Salário fictício', '2028-02-12'),
  entry('Despesa fictícia', 34000, '2028-02-15'), settle('Despesa fictícia', '2028-02-15'),
  {kind: 'goal-create', id: 'meta', goalId: 'm1', name: 'Meta fictícia', target: 8000, effectiveDate: '2028-02-20'},
  {kind: 'reserve-transfer', id: 'reserva', transfer: 'save', amount: 8000, effectiveDate: '2028-02-20'},
  {kind: 'reserve-transfer', id: 'aporte', transfer: 'contribute', goalId: 'm1', amount: 12000, effectiveDate: '2028-02-20'},
  {kind: 'reserve-transfer', id: 'realocacao', transfer: 'allocate', goalId: 'm1', amount: 2000, effectiveDate: '2028-02-21'},
  {kind: 'goal-pay', id: 'gasto', goalId: 'm1', effectiveDate: '2028-02-21', amount: 6000,
    entry: entry('Lazer fictício', 6000, '2028-02-21', 'Lazer')},
  {kind: 'reserve-transfer', id: 'resgate', transfer: 'withdraw', amount: 3000, effectiveDate: '2028-02-27'},
  {kind: 'reverse', id: 'reembolso', settlementId: 'baixa-Despesa fictícia', reason: 'reembolso', amount: 4000, effectiveDate: '2028-03-02'},
  {kind: 'reverse', id: 'estorno', settlementId: 'baixa-Salário fictício', reason: 'estorno', amount: 5000, effectiveDate: today},
  {kind: 'series-create', id: 'serie', seriesId: 's1', mode: 'installments', ruleVersion: 1,
    description: 'Série fictícia', category: 'Despesas', amount: 27000, count: 3, firstDueDate: '2028-03-04'},
  entry('A receber', 12000, '2028-03-05', 'Extra'),
];
const wallet = projectWallet(history);

test('AC29-02/07/08: concilia a fixture com a carteira, pilares, meses, reserva e orçamento', () => {
  const report = projectReport(wallet, periods, today);
  assert.deepEqual(report.totals, {income: 95000n, expense: 36000n, result: 59000n});
  assert.equal(report.saved, 17000n);
  assert.equal(savedPercentage(report.saved, report.totals.income), '17,89%');
  const [feb, mar] = [...report.months.values()];
  assert.deepEqual([feb.income, feb.expense, feb.result], [100000n, 40000n, 60000n]);
  assert.deepEqual([mar.income, mar.expense, mar.result], [-5000n, -4000n, -1000n]);
  assert.deepEqual([...report.categories.values()], [95000n, 0n, 30000n, 6000n, 0n]);
  assert.deepEqual(monthlyWallet(wallet, '2028-03', today).confirmed, {free: 78000n, total: 89000n, reserve: 3000n, goals: 8000n});
  assert.equal(reserveIndicator(wallet.reserveEvents, '2028-02', 100000).net, 17000);
  assert.equal(projectBudget(history, '2028-03', today, fixed).revenue, 0);
  assert.equal(projectBudget(history, '2028-03', today, fixed).total.realized, -4000);
  assert.equal(projectBudget(history, '2028-03', today, fixed).total.committed, 9000);
  assert.equal(ledgerView(wallet, {month:'2028-03', status:'', category:'', search:''}, today).net, mar.result);
  assert.deepEqual(report.rows.filter(row => row.section === 'Pendente').map(row => row.amount), [12000n, 9000n]);
  assert.equal(report.rows.find(row => row.id === 'reembolso')?.link, 'baixa-Despesa fictícia');
  assert.equal(report.rows.reduce((sum, row) => sum + row.effect, 0n), 59000n);
});

test('AC29-03/04: presets civis, faixa parcial, cobertura e meses vazios', () => {
  assert.deepEqual(reportPeriod('previous', today), {from:'2028-02-01', through:'2028-02-29'});
  assert.deepEqual(reportPeriod('previous', '2028-01-09'), {from:'2027-12-01', through:'2027-12-31'});
  assert.deepEqual(reportPeriod('current', today), {from:'2028-03-01', through:'2028-03-31'});
  assert.deepEqual(reportPeriod('year', today), {from:'2028-01-01', through:'2028-12-31'});
  for (const period of [{from:'2027-02-29',through:'2027-03-01'}, {from:'2028-03-02',through:'2028-03-01'},
    {from:'2027-03-01',through:'2028-03-01'}]) assert.throws(() => reportPeriod('custom', today, period));
  const day = projectReport(wallet, {from: '2028-02-15', through: '2028-02-15'}, today);
  assert.equal(day.totals.result, -34000n);
  assert.equal(day.months.get('2028-02')?.income, 0n);
  const report = projectReport(wallet, reportPeriod('year', today), today);
  assert.equal(report.months.size, 12);
  assert.equal(report.months.get('2028-01')?.available, false);
  assert.equal(report.months.get('2028-04')?.available, false);
  assert.equal(projectReport(projectWallet([]), periods, today).months.get('2028-02')?.available, true);
});

test('AC29-05/06: materialização de série, baixa desfeita, nova baixa e cancelamento não duplicam', () => {
  const seriesId = 'series/s1/1';
  const operations: WalletOperation[] = [...history, settle(seriesId, today), {kind:'undo',id:'undo',settlementId:'baixa-'+seriesId},
    {...settle(seriesId,today),id:'nova-baixa'}, entry('cancelar', 5, today), {kind:'cancel',id:'cancelado',entryId:'cancelar'}];
  const report = projectReport(projectWallet(operations), periods, today);
  assert.equal(report.rows.filter(row => row.link === seriesId).length, 1);
  assert.equal(report.rows.filter(row => row.id === seriesId || row.id === 'cancelar').length, 0);
  assert.equal(report.totals.expense, 45000n);
});

test('AC29-07/14/15: percentuais e barras preservam sinais, zero e escala comum', () => {
  assert.equal(savedPercentage(17000n, 0n), undefined);
  assert.equal(savedPercentage(2n, -1n), undefined);
  assert.equal(savedPercentage(69500n, 45000n), '154,44%');
  assert.equal(savedPercentage(-17000n, 100000n), '−17,00%');
  assert.deepEqual(reportGraph(-4000n, 100000n), {negative:true, percent:4});
  assert.deepEqual(reportGraph(0n, 100000n), {negative:false, percent:0});
  assert.deepEqual(reportGraph(100000n, 100000n), {negative:false, percent:100});
  const operations: WalletOperation[] = [entry('paga', MAX_CENTS, '2028-01-01'), settle('paga','2028-01-01'),
    entry('extra', MAX_CENTS, today, 'Extra'), settle('extra',today),
    {kind:'reverse',id:'reembolso grande',settlementId:'baixa-paga',amount:MAX_CENTS,effectiveDate:today,reason:'reembolso'}];
  const report = projectReport(projectWallet(operations), periods, today);
  assert.equal(report.totals.expense, -BigInt(MAX_CENTS));
  assert.equal(report.totals.result, BigInt(MAX_CENTS) * 2n);
});

function parseCsv(text: string) {
  let fields: string[] = [], field = '', quoted = false;
  const rows: string[][] = [];
  for (let i = 1; i < text.length; i++) {
    const ch = text[i];
    if (ch === '"') {
      if (quoted && text[i + 1] === '"') { field += ch; i++; }
      else quoted = !quoted;
    } else if (!quoted && ch === ';') { fields.push(field); field = ''; }
    else if (!quoted && ch === '\r' && text[i + 1] === '\n') { rows.push([...fields, field]); fields = []; field = ''; i++; }
    else field += ch;
  }
  rows.push([...fields, field]);
  return rows;
}

test('AC29-09/10: CSV conserva ordem, recorte, datas e centavos e neutraliza texto interpretável', () => {
  const report = projectReport(wallet, periods, today);
  const extra: ReportRow = {...report.rows[0], id:'@ficção', description:' \t=1+1;"ficção"\ntexto'};
  const many = [...report.rows, ...Array.from({length:30}, (_, i) => ({...extra, id:extra.id + i}))];
  const csv = reportCsv(many);
  assert.equal(csv.charCodeAt(0), 0xfeff);
  const rows = parseCsv(csv);
  assert.equal(rows.length, many.length + 1);
  assert.equal(rows.at(-1)?.[6], "'"+extra.description);
  assert.equal(rows.at(-1)?.[10], "'@ficção29");
  assert.deepEqual(rows.slice(1, report.rows.length + 1).map(row => row[10]), report.rows.map(row => row.id));
  assert.equal(parseCsv(reportCsv(report.rows)).slice(1).reduce((sum,row) => sum + BigInt(row[9].replace(',','')), 0n), 59000n);
  const pending = report.rows.filter(row => row.section==='Pendente');
  assert.ok(parseCsv(reportCsv(pending)).slice(1).every(row => row[0]==='Pendente' && row[2]==='' && row[9]==='0,00'));
});

test('AC29-11/12: dívida anterior à referência é elegível e a priorização agrega avisos', () => {
  const extended = projectWallet([...history, entry('dívida antiga', 18500, '2028-01-20')]);
  const budget = projectBudget(history, '2028-03', today, fixed);
  const cards = momentInsights(extended, today, budget, {free:-123n,hasPayable:true});
  assert.deepEqual(cards.map(card => card.kind), ['overdue','budget','goal']);
  assert.deepEqual([cards[0].date,cards[0].amount,cards[0].forecast], ['2028-01-20',18500n,-123n]);
  assert.equal(cards[2].subject, 'Meta fictícia');
  assert.equal(extended.goals[0].status,'active');
  assert.deepEqual(momentInsights(wallet,today,budget,{free:-1n,hasPayable:true}).map(card=>card.kind), ['forecast','budget','soon']);
  assert.deepEqual(momentInsights(projectWallet([]),today,undefined,{free:-1n,hasPayable:false}), []);
  const borders = projectWallet([entry('hoje',100,today),entry('limite',200,'2028-03-06'),entry('fora',400,'2028-03-07')]);
  assert.deepEqual(momentInsights(borders,today).map(card=>[card.kind,card.count,card.amount]), [['soon',2,300n]]);
  assert.equal(momentInsights(projectWallet([]),today,undefined,{free:-1n,hasPayable:true})[0].kind,'forecast');
});

test('REL15: bloqueia exportação após mudança de titular, geração, mutação ou dia', async () => {
  const {checkedReportCsv} = await import('./reports.ts');
  const rows = projectReport(wallet, periods, today).rows;
  const version = {ownerId:'ficticio',generation:7,mutation:51};
  for (const changed of [{...version,ownerId:'outro'}, {...version,generation:8}, {...version,mutation:52}]) {
    await assert.rejects(checkedReportCsv(rows,version,today,async()=>changed,()=>today), /dados mudaram/);
  }
  await assert.rejects(checkedReportCsv(rows,version,today,async()=>version,()=> '2028-03-04'), /dados mudaram/);
  assert.equal(await checkedReportCsv(rows,version,today,async()=>version,()=>today),reportCsv(rows));
});

test('REL15: exporta recorte de doze meses sobre dez anos sem perder linhas ou centavos', async () => {
  const {multiYearBackupFixture} = await import('./backup-fixture.ts');
  const record = multiYearBackupFixture('relatorio-ficticio').wallet!;
  assert.equal(record.operations.length, 24_013);
  const report = projectReport(projectWallet(record.operations), {from:'2028-01-01',through:'2028-12-31'}, '2028-12-31');
  const exported = parseCsv(reportCsv(report.rows)).slice(1);
  const expenses = exported.filter(row => row[10].startsWith('baixa-mensal-'));
  assert.equal(expenses.length, 1_200);
  assert.equal(new Set(expenses.map(row => row[10])).size, 1_200);
  assert.ok(expenses.some(row => row[10] === 'baixa-mensal-1199'));
  assert.equal(exported.reduce((total,row) => total + BigInt(row[9].replace(',','')), 0n),report.totals.result);
});
