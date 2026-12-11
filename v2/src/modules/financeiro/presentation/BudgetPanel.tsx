import {savingsGoal} from './savings-goal.ts';
import {formatAggregateBRL} from './wallet-views.ts';
import {FinancialHelp, periodLabel} from '../../../app/LegacyPresentation';
import {ChartPie, House, RefreshCw, SlidersHorizontal, Smile, Target} from 'lucide-react';
import {projectWallet, type WalletOperation} from '../domain/wallet.ts';
import {reserveIndicator} from '../domain/reserve.ts';
import {useCallback, useEffect, useRef, useState, type FormEvent} from 'react';
import {civilDate, formatBrazilianDate} from '../../../shared/dates/civil-date.ts';
import {formatBRL} from '../../../shared/money/money.ts';
import {
  budgetNeedsHistoricalCorrection, budgetOperationState, confirmBudget, discardBudget, prepareBudget, readBudgetView,
  validateBudgetOperation, verifyBudgetHistory, verifyBudgetResponse,
  type BudgetOperation, type BudgetRecord, type BudgetStore,
} from '../application/budget-store.ts';
import type {UserContext} from '../application/read-sample.ts';
import type {WalletStore} from '../application/wallet-store.ts';
import {budgetScope, parseBudgetValue, pillars, projectBudget, resolveBudget, type BudgetPlan} from '../domain/budget.ts';

const percentage = new Intl.NumberFormat('pt-BR', {style: 'percent', maximumFractionDigits: 2});
const monthLabel = (month: string) => month.slice(5) + '/' + month.slice(0, 4);
const money = (amount?: number) => amount === undefined ? 'Indisponível' : formatBRL(amount);
const modeName = (mode: BudgetPlan['mode']) => mode === 'fixed' ? 'Fixo' : 'Percentual';
const formatValue = (plan: BudgetPlan, pillar: typeof pillars[number]) => plan.mode === 'fixed'
  ? formatBRL(plan.values[pillar]) : decimal(plan.values[pillar]) + '%';
const decimal = (value: number) => String(Math.floor(value / 100)) + ',' + String(value % 100).padStart(2, '0');
const errorText = (error: unknown) => error instanceof Error ? error.message : 'Falha no orçamento.';

function scopeText(record: BudgetRecord, month: string, scope: BudgetOperation['scope']) {
  const {next, exceptions} = budgetScope(record.changes, month, scope);
  if (scope === 'month') return 'Somente ' + monthLabel(month) + '.';
  const end = next ? ' até antes de ' + monthLabel(next) : ' e meses seguintes';
  const preserved = exceptions.length ? ' Os meses específicos ' + exceptions.map(monthLabel).join(', ') + ' serão preservados.' : '';
  return 'A partir de ' + monthLabel(month) + end + '.' + preserved;
}

type BudgetRow = ReturnType<typeof projectBudget>['total'];

function SavingsFigures({row, saved}: {row: BudgetRow; saved?: ReturnType<typeof reserveIndicator>}) {
  const goal = savingsGoal(row.planned, saved?.net);
  return <section className="bg-slate-900 p-4 rounded-3xl border border-pearl-border shadow-xs space-y-3 budget-figures"
    data-pillar="reserve" aria-label="Reserva e Metas">
    <div className="flex items-center justify-between gap-2">
      <div className="flex items-center gap-3 min-w-0">
        <span className="entry-icon"><Target size={18} aria-hidden="true" /></span>
        <h3 className="text-xs font-bold text-slate-100">Reserva e Metas</h3>
      </div>
      <FinancialHelp title="Valor guardado no mês">
        A meta mensal é o valor planejado para Reserva e Metas. O valor guardado soma o dinheiro que saiu do saldo livre
        para a reserva ou as metas e subtrai o que voltou ao saldo livre. Transferências entre reserva e metas não entram
        nessa conta. O cumprimento compara o valor guardado com a meta. O percentual da renda compara esse mesmo valor
        com as receitas líquidas recebidas no mês. Se você retirou mais do que guardou, o valor líquido fica negativo.
      </FinancialHelp>
    </div>
    <dl className="wallet-summary tabular-nums">
      <div><dt>Valor guardado no mês</dt><dd data-testid="budget-reserve-month" className="font-bold">
        {money(saved?.net)}{saved?.percentage !== undefined && (' · ' + percentage.format(saved.percentage / 100) + ' das receitas líquidas')}
      </dd></div>
      <div><dt>Meta mensal de economia</dt><dd>{row.planned === undefined ? 'Não configurada' : money(row.planned)}</dd></div>
    </dl>
    {saved && saved.percentage === undefined && <p className="text-xs text-slate-400">Percentual da renda indisponível sem receitas líquidas positivas.</p>}
    {goal.status === 'measurable' ? <>
      <p className="font-bold">{percentage.format(goal.ratio)} da meta</p>
      <progress aria-label="Cumprimento da meta mensal de economia" aria-valuetext={percentage.format(goal.ratio)}
        max={row.planned} value={goal.progress} />
      <p className="text-xs text-slate-300">{goal.difference < 0n ? 'Falta guardar ' + formatAggregateBRL(-goal.difference) :
        goal.difference > 0n ? 'Acima da meta em ' + formatAggregateBRL(goal.difference) : 'Meta atingida.'}</p>
    </> : goal.status === 'zero'
      ? <p className="text-xs text-slate-300">Meta zerada. O percentual de cumprimento fica indisponível.</p>
      : goal.status === 'unconfigured'
        ? <p className="text-xs text-slate-300">Configure o orçamento para acompanhar a meta mensal.</p>
        : <p className="text-xs text-slate-300">Cumprimento da meta indisponível.</p>}
    <div className="border-t border-pearl-border pt-3 space-y-2" aria-label="Despesas do pilar">
      <h4 className="text-xs font-bold text-slate-300">Despesas do pilar</h4>
      <dl className="budget-metrics-grid tabular-nums">
        <div><dt>Pagas</dt><dd>{money(row.realized)}</dd></div>
        <div><dt>A pagar</dt><dd>{money(row.committed)}</dd></div>
        <div><dt>Restante do orçamento</dt><dd>{money(row.remaining)}</dd></div>
      </dl>
      {row.remaining !== undefined && row.remaining < 0 && <p className="wallet-warning text-xs font-semibold">Orçamento de despesas excedido.</p>}
    </div>
  </section>;
}

function BudgetFigures({title, row}: {title: string; row: BudgetRow}) {
  const Icon = title === 'Despesas' ? House : title === 'Lazer' ? Smile : ChartPie;
  const tone = title === 'Despesas' ? 'expense' : title === 'Lazer' ? 'leisure' : 'total';
  const usage = row.planned === undefined || row.remaining === undefined ? undefined : row.planned - row.remaining;
  const exceeded = row.remaining !== undefined && row.remaining < 0;
  return <section className="bg-slate-900 p-4 rounded-3xl border border-pearl-border shadow-xs space-y-3 budget-figures" data-pillar={tone} aria-label={title}>
    <div className="flex items-center justify-between gap-2">
      <div className="flex items-center space-x-3 min-w-0">
        {tone !== 'total' && <span className="entry-icon"><Icon size={18} aria-hidden="true" /></span>}
        <div className="min-w-0">
          <h3 className="text-xs font-bold text-slate-100">{tone === 'total' ? 'Consumo geral' : title}</h3>
          {tone !== 'total' && <p className="text-[11px] text-slate-400 tabular-nums truncate">
            {money(row.realized)} realizados{row.committed > 0 && <span className="wallet-warning"> · {money(row.committed)} a pagar</span>}
          </p>}
        </div>
      </div>
      <span className={`shrink-0 text-[10px] font-bold px-2.5 py-0.5 rounded-full border ${exceeded ? 'bg-red-950/70 text-red-300 border-red-700/40' : row.planned === undefined ? 'bg-slate-800 text-slate-300 border-slate-700' : 'bg-emerald-950/70 text-emerald-300 border-emerald-700/40'}`}>
        {exceeded ? 'Acima do teto' : row.planned === undefined ? 'Sem configuração' : 'Dentro do teto'}
      </span>
    </div>
    {usage !== undefined && tone === 'total' && <p className="flex items-baseline flex-wrap gap-x-2 gap-y-0.5">
      <strong className="text-2xl font-extrabold text-white tabular-nums">{money(usage)}</strong>
      <small className="text-xs text-slate-400 tabular-nums">de {money(row.planned)}{row.committed > 0 && <span className="wallet-warning"> · {money(row.committed)} a pagar</span>}</small>
    </p>}
    {row.planned !== undefined && row.planned > 0 && usage !== undefined &&
      <progress className={exceeded ? 'budget-exceeded' : undefined} aria-label={`Uso do teto · ${title}`}
        max={row.planned} value={Math.min(row.planned, Math.max(0, usage))} />}
    {row.remaining !== undefined && row.remaining < 0 && <p className="wallet-warning text-xs font-semibold">Orçamento excedido.</p>}
    <dl className="budget-metrics-grid tabular-nums">
      {tone !== 'total' && <div><dt>Teto</dt><dd>{money(row.planned)}</dd></div>}
      {tone === 'total' && <div><dt>Realizado</dt><dd className={row.realized > 0 ? "money-negative" : undefined}>{money(row.realized)}</dd></div>}
      <div><dt>Restante</dt><dd className={row.remaining !== undefined && row.remaining < 0 ? 'wallet-error' : undefined}>{money(row.remaining)}</dd></div>
      <div><dt>Comprometido</dt><dd className={row.committed > 0 ? "wallet-warning" : undefined}>{money(row.committed)}</dd></div>
    </dl>
  </section>;
}

function BudgetForm({record, month, today, active, onReview, onClose}: {
  record: BudgetRecord; month: string; today: string; active?: BudgetPlan;
  onReview: (input: Omit<BudgetOperation, 'id' | 'expectedRevision' | 'submittedOn'>) => void;
  onClose: () => void;
}) {
  const [mode, setMode] = useState<BudgetPlan['mode']>(active?.mode ?? 'fixed');
  const [scope, setScope] = useState<BudgetOperation['scope']>('month');
  const [error, setError] = useState('');
  const historical = month < today.slice(0, 7);
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    try {
      const correction = historical && data.get('confirmed') === 'on' ? String(data.get('reason')).trim() : undefined;
      const values = {
        Despesas: parseBudgetValue(String(data.get('Despesas')), mode),
        Lazer: parseBudgetValue(String(data.get('Lazer')), mode),
        'Reserva e Metas': parseBudgetValue(String(data.get('Reserva e Metas')), mode),
      };
      onReview({month, scope, plan: {mode, values}, correction});
      setError('');
    } catch (cause) { setError(errorText(cause)); }
  }
  return <form onSubmit={submit} className="wallet-card wallet-form" aria-labelledby="budget-config-title">
    <div className="flex items-center justify-between gap-2">
      <h3 id="budget-config-title">Configurar orçamento · {monthLabel(month)}</h3>
      <button type="button" className="compact-action" onClick={onClose}>Fechar</button>
    </div>
    <label>Modo<select value={mode} onChange={event => setMode(event.target.value as BudgetPlan['mode'])}>
      <option value="fixed">Fixo</option><option value="percent">Percentual</option>
    </select></label>
    <fieldset className="wallet-form" key={mode}>
      <legend className="text-xs text-slate-300 font-semibold">{mode === 'fixed' ? 'Valores em reais' : 'Percentuais (total de 100%)'}</legend>
      {pillars.map(pillar => <label key={pillar}>{pillar}
        <input name={pillar} inputMode="decimal" required placeholder="0,00"
          defaultValue={active?.mode === mode ? decimal(active.values[pillar]) : ''} />
      </label>)}
    </fieldset>
    <label>Aplicar<select value={scope} onChange={event => setScope(event.target.value as BudgetOperation['scope'])}>
      <option value="month">Somente este mês</option><option value="following">A partir deste mês</option>
    </select></label>
    <p className="text-xs text-slate-400" aria-live="polite">{scopeText(record, month, scope)}</p>
    {historical && <>
      <label>Justificativa da correção<input name="reason" required /></label>
      <label className="wallet-checkbox"><input name="confirmed" type="checkbox" required />Confirmo a alteração histórica no alcance informado.</label>
    </>}
    {error && <p role="alert" className="wallet-error">{error}</p>}
    <button className="wallet-carmim" type="submit">Revisar configuração</button>
  </form>;
}

type BudgetView = Awaited<ReturnType<typeof readBudgetView>>;
type BudgetAction = (view: BudgetView, store: BudgetStore, active: () => boolean, reread: () => Promise<BudgetView>) => Promise<void>;

export function BudgetPanel({context, month, getToday, openStore, openWallets}: {
  context: UserContext; month: string; getToday: () => string; openStore: () => Promise<BudgetStore>; openWallets: () => Promise<WalletStore>;
}) {
  const [today, setToday] = useState(getToday);
  const lastMonth = useRef(month);
  const [configOpen, setConfigOpen] = useState(false);
  const [overduePage, setOverduePage] = useState<{month: string; history: readonly WalletOperation[];
    after: {date: string; id: string}}>();
  const [view, setView] = useState<BudgetView>();
  const [proposal, propose] = useState<BudgetOperation>();
  const [feedback, setFeedback] = useState<{text: string; error?: boolean}>();
  const [busy, setBusy] = useState(true);
  const generation = useRef(0);
  const inFlight = useRef(false);
  const verified = useRef<BudgetRecord | undefined>(undefined);
  const reviewTitle = useRef<HTMLHeadingElement>(null);

  const refresh = useCallback(async (action?: BudgetAction) => {
    if (inFlight.current) return;
    inFlight.current = true;
    const id = ++generation.current;
    const active = () => generation.current === id;
    setBusy(true);
    setView(undefined);
    setFeedback(undefined);
    let budget: BudgetStore | undefined;
    let wallet: WalletStore | undefined;
    try {
      budget = await openStore();
      if (!active()) return;
      wallet = await openWallets();
      if (!active()) return;
      const budgetStore = budget;
      const walletStore = wallet;
      async function read() {
        const current = await readBudgetView(context, budgetStore, walletStore);
        if (active()) {
          if (verified.current) verifyBudgetHistory(current.record, verified.current);
          verified.current = current.record;
        }
        return current;
      }
      let current = await read();
      if (!active()) return;
      if (action) {
        try { await action(current, budget, active, read); }
        catch (error) {
          if (active()) setFeedback({text: errorText(error), error: true});
        }
        if (!active()) return;
        current = await read();
      }
      if (active()) {
        setToday(getToday());
        setView(current);
      }
    } catch (error) {
      if (active()) setFeedback({text: errorText(error) + ' Consulte o mês para tentar novamente.', error: true});
    } finally {
      budget?.close();
      wallet?.close();
      if (active()) {
        inFlight.current = false;
        setBusy(false);
      }
    }
  }, [context, getToday, openStore, openWallets]);

  useEffect(() => {
    void refresh();
    return () => { generation.current++; inFlight.current = false; };
  }, [refresh]);

  const record = view?.record;
  const history = view?.history;
  const pending = record ? record.pending ?? proposal : undefined;
  const persisted = record?.pending !== undefined;
  const needsCorrection = Boolean(pending && budgetNeedsHistoricalCorrection(pending, today));
  useEffect(() => { if (pending) reviewTitle.current?.focus(); }, [pending?.id]);

  function execute(action: 'save' | 'discard') {
    if (!pending || !record) return;
    const request = pending;
    void refresh(async (fresh, connection, active, reread) => {
      function acknowledged(current: BudgetRecord) {
        if (budgetOperationState(current, request) !== 'confirmed') return false;
        propose(undefined);
        setFeedback({text: 'A configuração já consta no histórico.'});
        return true;
      }
      let stored = fresh.record;
      try {
        if (acknowledged(stored)) return;
        if (action === 'save') {
          if (budgetNeedsHistoricalCorrection(request, getToday())) {
            throw new Error('O mês tornou-se histórico. Descarte esta tentativa e revise uma nova correção com justificativa.');
          }
          const nextWarning = projectBudget(fresh.history, request.month, getToday(), request.plan).exceedsRevenue;
          if (nextWarning !== proposalWarning) throw new Error('As receitas recebidas mudaram. Revise o alerta antes de confirmar.');
          if (stored.revision !== request.expectedRevision) throw new Error('O orçamento mudou em outra aba. Revise a configuração.');
          if (budgetOperationState(stored, request) === 'missing') {
            if (persisted) throw new Error('A tentativa foi descartada em outra aba.');
            const expected = prepareBudget(stored, request);
            stored = verifyBudgetResponse(context, await connection.prepare(context, request), stored, expected);
          }
          if (!active()) return;
        }
        const expected = action === 'save' ? confirmBudget(stored, request, getToday()) : discardBudget(stored, request);
        const result = action === 'save' ? await connection.confirm(context, request, getToday) : await connection.discard(context, request);
        verifyBudgetResponse(context, result, stored, expected);
        if (!active()) return;
        propose(undefined);
        setConfigOpen(false);
        setFeedback({text: action === 'save' ? 'Configuração confirmada.' : 'Tentativa descartada.'});
      } catch (error) {
        if (!active()) return;
        const recovered = (await reread()).record;
        if (!active()) return;
        verifyBudgetHistory(recovered, stored);
        try {
          if (acknowledged(recovered)) return;
        } catch (conflict) {
          propose(undefined);
          throw conflict;
        }
        if (recovered.pending || persisted || recovered.revision !== request.expectedRevision) propose(undefined);
        throw error;
      }
    });
  }

  const consult = useCallback(() => {
    void refresh(proposal ? async ({record: fresh}) => {
      try {
        if (budgetOperationState(fresh, proposal) === 'confirmed') {
          propose(undefined);
          setFeedback({text: 'A configuração já consta no histórico.'});
        } else if (fresh.pending || fresh.revision !== proposal.expectedRevision) {
          propose(undefined);
        }
      } catch (error) {
        propose(undefined);
        throw error;
      }
    } : undefined);
  }, [proposal, refresh]);

  useEffect(() => {
    if (lastMonth.current === month) return;
    lastMonth.current = month;
    setConfigOpen(false);
    consult();
  }, [month, consult]);

  function review(input: Omit<BudgetOperation, 'id' | 'expectedRevision' | 'submittedOn'>) {
    void refresh(async ({record: fresh, history}) => {
      if (fresh.pending) throw new Error('Há uma tentativa gravada em outra aba. Revise a recuperação.');
      if (fresh.revision !== record?.revision) throw new Error('O orçamento mudou em outra aba. Revise o alcance da configuração.');
      const date = getToday();
      const request = validateBudgetOperation({...input, submittedOn: date, id: crypto.randomUUID(), expectedRevision: fresh.revision});
      projectBudget(history, request.month, date, request.plan);
      propose(request);
    });
  }

  const setting = record && resolveBudget(record.changes, month);
  let metrics: ReturnType<typeof projectBudget> | undefined;
  let projectionError: string | undefined;
  try { if (history) metrics = projectBudget(history, month, today, setting?.plan,
    overduePage?.month === month && overduePage.history === history ? overduePage.after : undefined); }
  catch (error) { projectionError = errorText(error); }

  let saved: ReturnType<typeof reserveIndicator> | undefined;
  try { if (history && metrics) saved = reserveIndicator(projectWallet(history).reserveEvents, month, metrics.revenue); }
  catch { /* Reserve totals can exceed the currency limit independently of the budget. */ }

  let proposalWarning = false;
  try { if (pending && history) proposalWarning = projectBudget(history, pending.month, today, pending.plan).exceedsRevenue; }
  catch (error) { projectionError ??= errorText(error); }

  return <div className="budget-panel">
    <div className="flex items-center gap-2">
      <h2 className="visible-screen-title" tabIndex={-1}>Orçamento</h2>
      <FinancialHelp title="Orçamento">É quanto você planeja usar em Despesas, Lazer e Reserva e Metas no mês.
        O valor que sobra considera o que já foi realizado e o que ainda está a pagar. O orçamento é um plano,
        separado do dinheiro disponível no saldo livre.</FinancialHelp>
    </div>

    {record && !pending && !projectionError && (
      <div className="flex items-center justify-between gap-2">
        <button
          type="button"
          className="wallet-carmim flex-1 inline-flex items-center justify-center gap-1.5"
          disabled={busy}
          aria-expanded={configOpen}
          onClick={() => setConfigOpen(open => !open)}
        >
          <SlidersHorizontal size={15} aria-hidden="true" />
          <span>{configOpen ? 'Ocultar configuração' : 'Configurar orçamento'}</span>
        </button>
        <button
          type="button"
          className="compact-action inline-flex items-center gap-1.5 shrink-0"
          disabled={busy}
          aria-label="Consultar mês"
          onClick={consult}
        >
          <RefreshCw size={13} aria-hidden="true" />
          <span>Atualizar</span>
        </button>
      </div>
    )}

    {feedback && <p role={feedback.error ? 'alert' : 'status'} className={feedback.error ? 'wallet-error operation-feedback' : 'wallet-feedback operation-feedback'}>{feedback.text}</p>}
    {busy && <p role="status" className="wallet-feedback">Carregando orçamento…</p>}

    {pending && record && <section className="wallet-card">
      <h3 ref={reviewTitle} tabIndex={-1}>{persisted ? 'Recuperar configuração pendente' : 'Revisar configuração de orçamento'}</h3>
      <p>{scopeText(record, pending.month, pending.scope)} Modo {modeName(pending.plan.mode).toLowerCase()}.</p>
      <ul className="space-y-1 text-xs text-slate-200">{pillars.map(pillar => <li key={pillar}>{pillar} · <strong>{formatValue(pending.plan, pillar)}</strong></li>)}</ul>
      {pending.correction && <p className="text-xs text-slate-300">Justificativa · {pending.correction}</p>}
      {proposalWarning && <p className="wallet-warning text-xs">O teto fixo supera as receitas líquidas desse mês. Você pode confirmar.</p>}
      {needsCorrection && <p role="alert" className="wallet-error">O mês tornou-se histórico. Descarte esta tentativa e revise uma nova correção com justificativa.</p>}
      <div className="wallet-actions">
        <button className="wallet-carmim" disabled={busy || needsCorrection || Boolean(projectionError)} onClick={() => execute('save')}>Confirmar configuração</button>
        <button disabled={busy} onClick={() => persisted ? void execute('discard') : propose(undefined)}>{persisted ? 'Descartar tentativa' : 'Voltar'}</button>
      </div>
    </section>}

    {configOpen && record && !pending && !projectionError && (
      <BudgetForm key={month + ':' + record.revision} record={record} month={month} today={today}
        active={setting?.plan} onReview={review} onClose={() => setConfigOpen(false)} />
    )}

    {projectionError && <p role="alert" className="wallet-error">Indicadores indisponíveis. {projectionError}</p>}
    {metrics && record && <>
      <section className="bg-slate-900 p-4 rounded-3xl border border-pearl-border budget-mode grid gap-2.5" aria-label="Período e base de cálculo">
        <span className="entry-icon"><ChartPie size={18} aria-hidden="true" /></span>
        <div><h3>{setting ? modeName(setting.plan.mode) : 'Sem orçamento configurado'}</h3>
        <p>Receitas líquidas do mês · {money(metrics.revenue)}</p></div>
        <details><summary>Base e vigência</summary>
          {setting && <p>Configuração de {periodLabel(setting.month)} · revisão {setting.expectedRevision + 1}.</p>}
          <p>{metrics.days.business} dias úteis e {metrics.days.calendar} dias corridos restantes. Os limites são orientativos. O saldo livre está na Carteira.</p>
        </details>
        {metrics.exceedsRevenue && <p className="wallet-warning">O teto fixo supera as receitas líquidas do mês.</p>}
      </section>
      <BudgetFigures title="Total" row={metrics.total} />
      <div className="budget-pillars">{pillars.map(pillar => pillar === 'Reserva e Metas'
        ? <SavingsFigures key={pillar} row={metrics.pillars[pillar]} saved={saved} />
        : <BudgetFigures key={pillar} title={pillar} row={metrics.pillars[pillar]} />)}</div>
      {([
        ['Atrasadas no mês consultado', metrics.lateInMonth, 'Incluídas no comprometido deste mês.'],
        ['Pendências de meses anteriores', metrics.overdue, 'Comprometimento registrado no mês de vencimento.'],
      ] as const).map(([title, entries, hint]) => entries.length > 0 && <section className="wallet-card" key={title}>
        <h3>{title}</h3><p className="text-xs text-slate-400">{hint}</p>
        <ul className="budget-overdue wallet-audit">{entries.map(entry => <li key={entry.id}>
          {entry.description} · {entry.category} · {formatBrazilianDate(entry.dueDate)} · {money(entry.amount)}
        </li>)}</ul>
        {entries === metrics!.overdue && history && metrics!.nextOverdue && <button onClick={() =>
          setOverduePage({month, history, after: metrics!.nextOverdue!})}>Mais pendências anteriores</button>}
        {entries === metrics!.overdue && overduePage?.month === month && overduePage.history === history &&
          <button onClick={() => setOverduePage(undefined)}>Primeiras pendências</button>}
      </section>)}
    </>}
  </div>;
}

export function todayLocal() {
  const date = new Date();
  return civilDate([String(date.getFullYear()).padStart(4, '0'), String(date.getMonth() + 1).padStart(2, '0'),
    String(date.getDate()).padStart(2, '0')].join('-'));
}
