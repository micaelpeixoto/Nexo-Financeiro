import {useEffect, useMemo, useRef, useState} from 'react';
import {
  AlertTriangle,
  ArrowRight,
  BarChart3,
  CalendarDays,
  Clock,
  Download,
  Home,
  PieChart,
  Receipt,
  RefreshCw,
  ShieldCheck,
  Smile,
  Sparkles,
  Target,
  TrendingDown,
  TrendingUp,
} from 'lucide-react';
import {FinancialHelp} from '../../../app/LegacyPresentation';
import {formatBrazilianDate, parseBrazilianDate} from '../../../shared/dates/civil-date';
import {momentInsights} from '../application/moment-insights';
import type {UserContext} from '../application/read-sample';
import {checkedReportCsv, projectReport, reportGraph, reportPeriod, savedPercentage,
  type ReportPeriod, type ReportPreset, type ReportSection, type WalletProjection} from '../application/reports';
import type {projectBudget} from '../domain/budget';
import {expenseCategories, projectWallet, type WalletCategory} from '../domain/wallet';
import {readReportSnapshot, type ReportSnapshot} from '../infrastructure/indexeddb-reports';
import {todayLocal} from './BudgetPanel';
import {monthlyWallet} from './monthly-wallet';
import {formatAggregateBRL as money} from './wallet-views';
import './reports.css';

const br = formatBrazilianDate;
const presets: Array<[ReportPreset, string]> = [
  ['current', 'Mês atual'], ['previous', 'Mês passado'], ['year', 'Ano'], ['custom', 'Personalizado'],
];
const views = ['Resumo Financeiro', 'Evolução Financeira', 'Demonstrativo Financeiro'] as const;
const sections: ReportSection[] = ['Realizado', 'Pendente', 'Transferência'];
const pageSize = 24;
type Report = ReturnType<typeof projectReport>;

const pillarMeta: Record<typeof expenseCategories[number], {icon: typeof Home; tone: string}> = {
  Despesas: {icon: Home, tone: 'pillar-expense'},
  Lazer: {icon: Smile, tone: 'pillar-leisure'},
  'Reserva e Metas': {icon: ShieldCheck, tone: 'pillar-reserve'},
};

const statementStatusTone = (status: string, section: ReportSection) => {
  if (section === 'Transferência') return 'report-status-transfer';
  if (status === 'Efetivado') return 'report-status-ok';
  if (status === 'Atrasado') return 'report-status-overdue';
  return 'report-status-pending';
};

const signedTone = (value: bigint, positive = 'money-positive') =>
  value < 0n ? 'money-negative' : value > 0n ? positive : '';

const statementAmountTone = (section: ReportSection, kind: string, effect: bigint, category?: WalletCategory) => {
  if (section === 'Transferência') return 'report-amount-neutral';
  if (section === 'Pendente') {
    return category === 'Salário' || category === 'Extra' || kind === 'Recebimento'
      ? 'money-positive'
      : 'money-negative';
  }
  if (effect > 0n) return 'money-positive';
  if (effect < 0n) return 'money-negative';
  return 'report-amount-neutral';
};

export function useReportData(context: UserContext, enabled = true) {
  const [result, setResult] = useState<{context: UserContext; snapshot?: ReportSnapshot; error?: boolean}>();
  const [retry, setRetry] = useState(0);
  const [today, setToday] = useState(todayLocal);
  useEffect(() => {
    if (!enabled) { setResult(undefined); return; }
    let active = true;
    let latest = 0;
    const refresh = () => {
      const request = ++latest;
      setToday(todayLocal());
      void readReportSnapshot(context).then(
        snapshot => { if (active && request === latest) setResult({context, snapshot}); },
        () => { if (active && request === latest) setResult({context, error: true}); },
      );
    };
    const visible = () => { if (document.visibilityState === 'visible') refresh(); };
    const checkDay = () => { if (todayLocal() !== today) refresh(); };
    refresh();
    const timer = window.setInterval(checkDay, 30_000);
    window.addEventListener('focus', refresh);
    document.addEventListener('visibilitychange', visible);
    return () => {
      active = false;
      window.clearInterval(timer);
      window.removeEventListener('focus', refresh);
      document.removeEventListener('visibilitychange', visible);
    };
  }, [context, enabled, retry, today]);
  return {today, snapshot: enabled && result?.context === context ? result?.snapshot : undefined,
    error: enabled && result?.context === context && result.error, refresh: () => { setResult(undefined); setRetry(n => n + 1); }};
}

function Summary({report}: {report: Report}) {
  const savingsPct = savedPercentage(report.saved, report.totals.income);
  const savingsBarPct = report.covered && report.totals.income > 0n && report.saved > 0n
    ? Math.min(100, Math.round(Number((report.saved * 1000n) / report.totals.income) / 10))
    : 0;
  const pillarValues = expenseCategories.map(pillar => {
    const amount = report.covered ? report.categories.get(pillar)! : 0n;
    return {pillar, amount, positive: amount > 0n ? amount : 0n};
  });
  const totalPositiveExpenses = pillarValues.reduce((sum, item) => sum + item.positive, 0n);

  return <>
    <section className="wallet-card report-summary-card" aria-labelledby="reports-summary">
      <div className="report-card-head">
        <div className="report-card-title">
          <span className="report-head-icon report-head-icon-carmim" aria-hidden="true">
            <BarChart3 size={16} />
          </span>
          <h3 id="reports-summary">Resultado do período</h3>
        </div>
        <FinancialHelp title="Resultado do período">Diferença entre receitas e despesas efetivas da faixa. O dinheiro disponível
          também depende da posição inicial e das movimentações entre saldo livre, reserva e metas.</FinancialHelp>
      </div>
      <dl className="wallet-summary report-numbers report-result-dl">
        <div className="report-result-hero">
          <dt>Resultado</dt>
          <dd className={report.covered ? signedTone(report.totals.result) : ''}>
            {report.covered ? money(report.totals.result) : '—'}
          </dd>
        </div>
        <div className="report-kpi-box">
          <dt><TrendingUp size={13} className="money-positive" aria-hidden="true" /> Receitas líquidas</dt>
          <dd className={report.covered ? signedTone(report.totals.income) : ''}>{report.covered ? money(report.totals.income) : '—'}</dd>
        </div>
        <div className="report-kpi-box">
          <dt><TrendingDown size={13} className="money-negative" aria-hidden="true" /> Despesas líquidas</dt>
          <dd className={report.covered ? signedTone(report.totals.expense, 'money-negative') : ''}>{report.covered ? money(report.totals.expense) : '—'}</dd>
        </div>
      </dl>
    </section>

    <section className="wallet-card report-savings-card" aria-labelledby="reports-savings">
      <div className="report-card-head">
        <div className="report-card-title">
          <span className="report-head-icon report-head-icon-positive" aria-hidden="true">
            <ShieldCheck size={16} />
          </span>
          <h3 id="reports-savings">Reserva efetiva</h3>
        </div>
        <FinancialHelp title="Percentual efetivamente guardado">Aportes do saldo livre menos devoluções, divididos pelas
          receitas líquidas da faixa. Por exemplo, R$ 50,00 guardados de R$ 200,00 correspondem a 25%.</FinancialHelp>
      </div>
      <dl className="wallet-summary report-numbers report-kpi-grid">
        <div className="report-kpi-box">
          <dt>Valor guardado</dt>
          <dd className={report.covered ? signedTone(report.saved) : ''}>
            {report.covered ? money(report.saved) : '—'}
          </dd>
        </div>
        <div className="report-kpi-box">
          <dt>Percentual efetivamente guardado</dt>
          <dd className={savingsPct ? signedTone(report.saved) : 'wallet-feedback'}>
            {savingsPct ?? 'Indisponível'}
          </dd>
        </div>
      </dl>
      {savingsBarPct > 0 && (
        <div className="report-meter" aria-hidden="true">
          <span className="report-meter-fill report-meter-positive" style={{width: `${savingsBarPct}%`}} />
        </div>
      )}
    </section>

    <section className="wallet-card report-pillars-card" aria-labelledby="reports-pillars">
      <div className="report-card-head">
        <div className="report-card-title">
          <span className="report-head-icon report-head-icon-neutral" aria-hidden="true">
            <PieChart size={16} />
          </span>
          <h3 id="reports-pillars">Despesas líquidas por pilar</h3>
        </div>
      </div>
      <dl className="wallet-summary report-numbers report-pillars-list">
        {pillarValues.map(({pillar, amount, positive}) => {
          const {icon: Icon, tone} = pillarMeta[pillar];
          const share = report.covered && totalPositiveExpenses > 0n && positive > 0n
            ? Number(positive) / Number(totalPositiveExpenses) * 100
            : 0;
          return (
            <div key={pillar} className={`report-pillar-row ${tone}`}>
              <div className="report-pillar-top">
                <dt>
                  <span className="report-pillar-icon" aria-hidden="true"><Icon size={15} /></span>
                  <span>{pillar}</span>
                </dt>
                <dd className={report.covered && amount < 0n ? 'money-negative' : ''}>
                  {report.covered ? money(amount) : '—'}
                </dd>
              </div>
              <div className="report-meter" aria-hidden="true">
                {share > 0 && <span className="report-meter-fill" style={{width: `${share}%`}} />}
              </div>
            </div>
          );
        })}
      </dl>
    </section>
  </>;
}

function Evolution({report}: {report: Report}) {
  const absolute = (value: bigint) => value < 0n ? -value : value;
  let scale = 0n;
  for (const {income, expense} of report.months.values()) {
    if (absolute(income) > scale) scale = absolute(income);
    if (absolute(expense) > scale) scale = absolute(expense);
  }
  return <section className="wallet-card report-evolution" aria-labelledby="reports-evolution">
    <div className="report-card-head">
      <div className="report-card-title">
        <span className="report-head-icon report-head-icon-carmim" aria-hidden="true">
          <BarChart3 size={16} />
        </span>
        <h3 id="reports-evolution">Evolução por mês</h3>
      </div>
    </div>
    <p className="report-subtitle">Receitas e despesas líquidas. Valores negativos aparecem à esquerda do zero.</p>
    <p className="report-legend" aria-hidden="true">
      <span><i className="report-inflow" /> Receitas</span>
      <span><i className="report-outflow" /> Despesas</span>
    </p>
    <div className="report-chart-box" aria-hidden="true">
      <div className="report-chart-axis">
        <span>Mês</span>
        <div className="report-axis-marks">
          <span>−</span>
          <span>0</span>
          <span>+</span>
        </div>
      </div>
      <div className="report-chart">
        {[...report.months].map(([month, item]) => <div className="report-chart-month" key={month}>
          <span className="report-month-label">{month.slice(5)}/{month.slice(0, 4)}</span>
          {item.available ? <div className="report-chart-tracks">
            {[item.income, item.expense].map((value, index) => {
              const {negative, percent} = reportGraph(value, scale);
              return <div className="report-track" key={index}>
                {value !== 0n && <span className={`${index ? 'report-outflow' : 'report-inflow'} ${negative ? 'report-bar-left' : 'report-bar-right'}`}
                  style={{width: `${percent / 2}%`, [negative ? 'right' : 'left']: '50%'}} />}
              </div>;
            })}
          </div> : <div className="report-track-empty">Sem cobertura</div>}
        </div>)}
      </div>
    </div>
    <div className="report-table-wrap report-evolution-table-wrap">
      <table className="report-table report-evolution-table">
        <caption>Valores da evolução mensal</caption>
        <thead><tr><th scope="col">Mês</th><th scope="col">Receitas</th><th scope="col">Despesas</th></tr></thead>
        <tbody>{[...report.months].map(([month, item]) =>
          <tr key={month} className={item.available ? undefined : 'report-row-unavailable'}>
            <th scope="row">{month.slice(5)}/{month.slice(0, 4)}</th>
            <td className={item.available ? signedTone(item.income) : 'wallet-feedback'}>
              {item.available ? money(item.income) : '—'}
            </td>
            <td className={item.available ? signedTone(item.expense, 'money-negative') : 'wallet-feedback'}>
              {item.available ? money(item.expense) : '—'}
            </td>
          </tr>)}</tbody>
      </table>
    </div>
    <p className="wallet-feedback report-footnote">— indica mês sem cobertura de realizado na faixa.</p>
  </section>;
}

function Statement({rows, section, setSection, download, exporting}: {
  rows: Report['rows']; section: ReportSection | ''; setSection: (section: ReportSection | '') => void;
  download: () => void; exporting: boolean;
}) {
  const [limit, setLimit] = useState(pageSize);
  const totalEffect = rows.reduce((total, row) => total + row.effect, 0n);

  return <section className="wallet-card report-statement-card" aria-labelledby="reports-statement">
    <div className="report-card-head">
      <div className="report-card-title">
        <span className="report-head-icon report-head-icon-carmim" aria-hidden="true">
          <Receipt size={16} />
        </span>
        <h3 id="reports-statement">Lançamentos do período</h3>
      </div>
    </div>
    <div className="wallet-actions report-controls">
      <label>Mostrar
        <select disabled={exporting} value={section} onChange={event => { setLimit(pageSize); setSection(event.target.value as ReportSection | ''); }}>
          <option value="">Todas as seções</option>
          {sections.map(item => <option key={item}>{item}</option>)}
        </select>
      </label>
      <button type="button" className="wallet-carmim report-export-btn" disabled={!rows.length || exporting} onClick={download}>
        <Download size={15} aria-hidden="true" /> Baixar CSV
      </button>
    </div>
    {!rows.length && <p role="status" className="report-empty-state">Nenhum registro nesta faixa e seção.</p>}
    {rows.length > 0 && <>
      <p className="wallet-feedback report-effect-banner">
        Efeito no resultado dos registros filtrados:{' '}
        <strong className={signedTone(totalEffect)}>{money(totalEffect)}</strong>.
      </p>
      {sections.map(item => {
        const list = rows.slice(0, limit).filter(row => row.section === item);
        return list.length ? <div key={item} className="report-table-wrap report-statement-wrap">
          <table className="report-table report-statement">
            <caption>{item}</caption>
            <thead><tr><th scope="col">Registro</th><th scope="col">Valor</th></tr></thead>
            <tbody>{list.map(row => <tr key={row.id}>
              <th scope="row">
                <strong>{row.description}</strong>
                <span className="report-row-meta">
                  <span>{[row.kind, row.category].filter(Boolean).join(' · ')}</span>
                  <span className={`report-status-badge ${statementStatusTone(row.status, row.section)}`}>{row.status}</span>
                </span>
                {row.effective && <span className="report-row-date">Data efetiva: {br(row.effective)}</span>}
                {row.due && <span className="report-row-date">Vencimento: {br(row.due)}</span>}
                <details className="report-row-identifiers"><summary>Identificadores</summary><span>{row.id}{row.link && <> · Vínculo: {row.link}</>}</span></details>
              </th>
              <td>
                <strong className={statementAmountTone(row.section, row.kind, row.effect, row.category)}>{money(row.amount)}</strong>
                {row.section === 'Realizado' && <small className={signedTone(row.effect)}>Efeito: {money(row.effect)}</small>}
              </td>
            </tr>)}</tbody>
          </table>
        </div> : null;
      })}
      {limit < rows.length && <button type="button" className="report-load-more" onClick={() => setLimit(n => n + pageSize)}>Mostrar mais registros</button>}
    </>}
  </section>;
}

export function ReportsPanel({context}: {context: UserContext}) {
  const {today, snapshot, error, refresh} = useReportData(context);
  const [preset, setPreset] = useState<ReportPreset>('current');
  const [custom, setCustom] = useState<ReportPeriod>();
  const [view, setView] = useState<typeof views[number]>(views[0]);
  const [section, setSection] = useState<ReportSection | ''>('');
  const [rangeError, setRangeError] = useState('');
  const [exportError, setExportError] = useState('');
  const [exporting, setExporting] = useState(false);
  const exportToken = useRef(0);
  useEffect(() => () => { exportToken.current++; }, []);
  const period = preset === 'custom' ? custom : reportPeriod(preset, today);
  const report = useMemo(() => period && snapshot ? projectReport(projectWallet(snapshot.wallet?.operations ?? []), period, today)
    : undefined, [period?.from, period?.through, snapshot, today]);
  const rows = report?.rows.filter(row => !section || row.section === section) ?? [];

  async function download() {
    if (!snapshot || !report || !rows.length || exporting) return;
    const token = ++exportToken.current;
    setExporting(true);
    setExportError('');
    try {
      const csv = await checkedReportCsv(rows, snapshot, today, () => readReportSnapshot(context), todayLocal);
      if (token !== exportToken.current) return;
      const url = URL.createObjectURL(new Blob([csv], {type: 'text/csv;charset=utf-8'}));
      const link = document.createElement('a');
      link.href = url;
      const suffix = section === 'Transferência' ? 'transferencias' : section.toLowerCase() || 'todos';
      link.download = `nexo-${report.from}-${report.through}-${suffix}.csv`;
      document.body.append(link);
      link.click();
      link.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 1_000);
    } catch {
      if (token !== exportToken.current) return;
      setExportError('A consulta precisa ser atualizada antes de exportar.');
      refresh();
    } finally {
      if (token === exportToken.current) setExporting(false);
    }
  }

  return <div className="reports">
    <section className="wallet-card report-filters-card" aria-labelledby="reports-title">
      <div className="report-card-head">
        <div className="report-card-title">
          <span className="report-head-icon report-head-icon-carmim" aria-hidden="true">
            <BarChart3 size={16} />
          </span>
          <h2 id="reports-title" tabIndex={-1}>Filtros do relatório</h2>
        </div>
        <button type="button" className="compact-action report-refresh-btn" onClick={refresh} disabled={exporting}>
          <RefreshCw size={13} aria-hidden="true" />
          <span>Atualizar consulta</span>
        </button>
      </div>
      <fieldset disabled={exporting} className="report-fieldset">
        <legend>Período do relatório</legend>
        <div className="report-presets">
          {presets.map(([key, label]) => <button type="button" aria-pressed={preset === key} key={key}
            onClick={() => { setPreset(key); setRangeError(''); setExportError(''); }}>{label}</button>)}
        </div>
        {preset === 'custom' && <form className="wallet-form report-custom-form" onSubmit={event => {
          event.preventDefault();
          const fields = new FormData(event.currentTarget);
          try {
            setCustom(reportPeriod('custom', today, {from: parseBrazilianDate(String(fields.get('from')).trim()),
              through: parseBrazilianDate(String(fields.get('through')).trim())}));
            setRangeError('');
            setExportError('');
          } catch (cause) { setRangeError(cause instanceof Error ? cause.message : 'Informe um intervalo válido.'); }
        }}>
          <div className="report-custom-grid">
            <label>Data inicial<input name="from" placeholder="DD/MM/AAAA" required maxLength={10} defaultValue={br(custom?.from ?? today)} /></label>
            <label>Data final<input name="through" placeholder="DD/MM/AAAA" required maxLength={10} defaultValue={br(custom?.through ?? today)} /></label>
          </div>
          <button type="submit" className="wallet-carmim">Aplicar período</button>
        </form>}
      </fieldset>
      {rangeError && <p role="alert" className="wallet-error">{rangeError}</p>}
      {period && <p aria-live="polite" className="report-period-applied">
        <CalendarDays size={14} aria-hidden="true" />
        <span>Período aplicado: {br(period.from)} a {br(period.through)}.</span>
      </p>}
      {error && <p className="wallet-error" role="alert">Não foi possível consultar os registros.</p>}
      {!error && !snapshot && <p role="status" className="wallet-feedback">Consultando os registros…</p>}
    </section>
    {exportError && <p role="alert" className="wallet-error">{exportError}</p>}
    {report && <>
      {report.covered ? <p className="wallet-feedback report-coverage-note">Realizado de {br(report.coveredFrom)} até {br(report.until)}.</p>
        : <p className="wallet-feedback report-coverage-note">Sem cobertura de realizado neste período. Pendências seguem a data de vencimento.</p>}
      <fieldset disabled={exporting} className="wallet-card report-fieldset report-views-card">
        <legend>Visão do relatório</legend>
        <div className="report-views">{views.map(label => <button type="button" key={label} aria-label={label} aria-pressed={view === label}
          onClick={() => setView(label)}>{label.split(' ').map(word => <span key={word}>{word}</span>)}</button>)}</div>
      </fieldset>
      {view === views[0] && <Summary report={report} />}
      {view === views[1] && <Evolution report={report} />}
      {view === views[2] && <Statement key={report.from + report.through} rows={rows} section={section}
        setSection={setSection} download={() => void download()} exporting={exporting} />}
    </>}
  </div>;
}

export function MomentPanel({wallet, today, budget, budgetUnavailable, onNavigate}: {
  wallet: WalletProjection; today: string; budget?: ReturnType<typeof projectBudget>; budgetUnavailable: boolean;
  onNavigate: (destination: 'extrato' | 'orcamento' | 'metas', date?: string) => void;
}) {
  const monthView = monthlyWallet(wallet, today.slice(0, 7), today);
  const insights = momentInsights(wallet, today, budget, monthView.beforeReference ? undefined : {
    free: monthView.forecast,
    hasPayable: monthView.payable > 0n || wallet.commitments('0001-01-01', today, {limit: 1}).length > 0,
  });
  if (!insights.length && !budgetUnavailable) return null;

  return <section className="wallet-card reports moment-panel" aria-labelledby="moment-title">
    <div className="report-card-head">
      <div className="report-card-title">
        <span className="report-head-icon report-head-icon-carmim" aria-hidden="true">
          <Sparkles size={16} />
        </span>
        <div>
          <h2 id="moment-title">Inteligência do Momento</h2>
          <p className="wallet-feedback moment-subtitle">Com base nos registros de {br(today)}.</p>
        </div>
      </div>
    </div>
    {budgetUnavailable && <p className="wallet-feedback moment-budget-warning">Avisos de orçamento indisponíveis.</p>}
    <ul className="moment-list">{insights.map(insight => {
      const [title, description] = (() => {
        switch (insight.kind) {
          case 'overdue': return ['Contas em atraso', `${insight.count} · ${money(insight.amount)}. Vencimento mais antigo: ${br(insight.date!)}.`];
          case 'forecast': return ['Saldo livre previsto negativo', `O mês pode fechar em ${money(insight.amount)}.`];
          case 'budget': return [`${insight.subject} acima do orçamento`, `Excesso de ${money(insight.amount)}. Realizado: ${money(insight.realized!)}. Comprometido: ${money(insight.committed!)}.`];
          case 'soon': return ['Vencimentos nos próximos dias', `${insight.count} · ${money(insight.amount)}. Primeiro vencimento: ${br(insight.date!)}.`];
          case 'goal': return ['Meta atingiu o valor-alvo', `${insight.subject} · ${money(insight.amount)}. A meta segue ativa até você concluí-la.`];
        }
      })();
      const Icon = insight.kind === 'overdue' ? AlertTriangle
        : insight.kind === 'forecast' ? TrendingDown
        : insight.kind === 'budget' ? PieChart
        : insight.kind === 'soon' ? Clock
        : Target;
      const ctaClass = insight.kind === 'overdue' || insight.kind === 'forecast'
        ? 'wallet-carmim'
        : insight.kind === 'goal'
        ? 'moment-cta-positive'
        : 'moment-cta-warning';

      return <li key={insight.kind} className={`moment-card moment-card-${insight.kind}`}>
        <div className="moment-card-header">
          <span className="moment-card-icon" aria-hidden="true"><Icon size={16} /></span>
          <h3>{title}</h3>
        </div>
        <p className="moment-card-desc">{description}</p>
        {insight.forecast !== undefined && (
          <p className="moment-forecast-note">
            <span>Saldo livre previsto no fim do mês: <strong className={insight.forecast < 0n ? 'money-negative' : ''}>{money(insight.forecast)}</strong>.</span>
          </p>
        )}
        {(insight.kind === 'forecast' || insight.forecast !== undefined) && (
          <p className="moment-forecast-hint">Se os pagamentos e recebimentos previstos ocorrerem.</p>
        )}
        <button type="button" className={ctaClass} onClick={() => onNavigate(insight.destination, insight.date)}>
          <span>{insight.destination === 'extrato' ? 'Ver Extrato' : insight.destination === 'orcamento' ? 'Ver Orçamento' : 'Ver Reserva e Metas'}</span>
          <ArrowRight size={14} aria-hidden="true" />
        </button>
      </li>;
    })}</ul>
  </section>;
}
