import {financialBackupFixture, multiYearBackupFixture} from '/v2/src/modules/financeiro/application/backup-fixture.ts';
import {encodeBackup} from '/v2/src/modules/financeiro/application/backup.ts';
import {checkedReportCsv, projectReport} from '/v2/src/modules/financeiro/application/reports.ts';
import {projectWallet} from '/v2/src/modules/financeiro/domain/wallet.ts';
import {openIndexedDbBackup} from '/v2/src/modules/financeiro/infrastructure/indexeddb-backup.ts';
import {openIndexedDbWallets} from '/v2/src/modules/financeiro/infrastructure/indexeddb-wallets.ts';
import {readReportSnapshot} from '/v2/src/modules/financeiro/infrastructure/indexeddb-reports.ts';

const owner = {userId:'ficticio-relatorios'};
const period = {from:'2028-01-01', through:'2028-12-31'};
const date = period.through;
let observed;
let rows;

function check(value, message) { if (!value) throw new Error(message); }

async function restore(context, fixture) {
  const store = await openIndexedDbBackup(context);
  try {
    const review = await store.preview(await encodeBackup(context.userId, fixture));
    return (await store.restore(review)).generation;
  } finally { store.close(); }
}

export const reportCases = {
  async reportsReadBeforeChange() {
    const generation = await restore(owner, financialBackupFixture(owner.userId));
    observed = await readReportSnapshot({...owner,generation});
    rows = projectReport(projectWallet(observed.wallet.operations), period, date).rows;
    check((await checkedReportCsv(rows, observed, date, () => readReportSnapshot({...owner,generation}), () => date))
      .includes('Salário fictício'), 'Exportação válida não corresponde à consulta');
    return {generation, mutation: observed.mutation};
  },
  async reportsChangeOtherTab() {
    const store = await openIndexedDbWallets();
    const backup = await openIndexedDbBackup(owner);
    try {
      const generation = await backup.readGeneration();
      const state = await readReportSnapshot({...owner,generation});
      await store.dispatch({...owner,generation}, {id:'nova-pendencia',kind:'entry',category:'Lazer',description:'Nova pendência',
        amount:120,dueDate:date}, state.wallet.revision,date);
      return {generation, previousMutation:state.mutation};
    } finally { store.close(); backup.close(); }
  },
  async reportsRejectStaleExport() {
    check(observed && rows, 'A leitura original precisa ser da mesma aba');
    const context = {...owner,generation:observed.generation};
    let rejected = false;
    try { await checkedReportCsv(rows, observed, date, () => readReportSnapshot(context), () => date); }
    catch (error) { rejected = /Os dados mudaram/.test(error.message); }
    check(rejected, 'A exportação antiga foi aceita');
    const fresh = await readReportSnapshot(context);
    const freshRows = projectReport(projectWallet(fresh.wallet.operations), period, date).rows;
    const csv = await checkedReportCsv(freshRows, fresh, date, () => readReportSnapshot(context), () => date);
    check(csv.includes('Nova pendência') && fresh.mutation > observed.mutation, 'A consulta não capturou a mudança');
    const after = await readReportSnapshot(context);
    check(after.mutation === fresh.mutation, 'Exportação alterou o estado financeiro');
    return {staleRejected:true, freshExported:true, previous:observed.mutation, current:fresh.mutation};
  },
  async reportsExportLongHistory() {
    const longOwner = {userId:'ficticio-relatorios-dez-anos'};
    const generation = await restore(longOwner, multiYearBackupFixture(longOwner.userId));
    const context = {...longOwner,generation};
    const snapshot = await readReportSnapshot(context);
    const report = projectReport(projectWallet(snapshot.wallet.operations), period, date);
    const csv = await checkedReportCsv(report.rows, snapshot, date, () => readReportSnapshot(context), () => date);
    check(snapshot.wallet.operations.length > 24_000, 'Histórico reduzido');
    check(csv.split('\r\n').length === report.rows.length + 1 && csv.includes('baixa-mensal-1199')
      && !csv.includes('baixa-mensal-1200'), 'Truncamento ou registro fora da faixa');
    check(report.rows.reduce((total,row) => total+row.effect,0n) === report.totals.result, 'Total divergente');
    return {operations:snapshot.wallet.operations.length, rows:report.rows.length, result:String(report.totals.result)};
  },
};
