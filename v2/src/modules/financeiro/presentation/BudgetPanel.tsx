import type {WalletOperation} from "../domain/wallet.ts";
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
import {budgetMonth, budgetScope, parseBudgetValue, pillars, projectBudget, resolveBudget, type BudgetPlan} from '../domain/budget.ts';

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

function BudgetFigures({title, row}: {title: string; row: ReturnType<typeof projectBudget>['total']}) {
  return <section className="wallet-card budget-figures" aria-label={title}>
    <h3>{title}</h3>
    {row.remaining !== undefined && row.remaining < 0 && <p className="wallet-error">Orçamento excedido.</p>}
    <dl className="wallet-summary">
      <div><dt>Planejado</dt><dd>{row.planned === undefined ? 'Sem configuração' : money(row.planned)}</dd></div>
      <div><dt>Realizado</dt><dd>{money(row.realized)}</dd></div>
      <div><dt>Comprometido</dt><dd>{money(row.committed)}</dd></div>
      <div><dt>Restante</dt><dd className={row.remaining !== undefined && row.remaining < 0 ? 'wallet-error' : undefined}>{money(row.remaining)}</dd></div>
      <div><dt>Limite por dia útil</dt><dd>{money(row.businessLimit)}</dd></div>
      <div><dt>Limite por dia corrido</dt><dd>{money(row.calendarLimit)}</dd></div>
    </dl>
  </section>;
}

function BudgetForm({record, month, today, active, onReview}: {
  record: BudgetRecord; month: string; today: string; active?: BudgetPlan;
  onReview: (input: Omit<BudgetOperation, 'id' | 'expectedRevision' | 'submittedOn'>) => void;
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
    <h3 id="budget-config-title">Configurar orçamento</h3>
    <label>Modo<select value={mode} onChange={event => setMode(event.target.value as BudgetPlan['mode'])}>
      <option value="fixed">Fixo</option><option value="percent">Percentual</option>
    </select></label>
    <fieldset className="wallet-form" key={mode}>
      <legend>{mode === 'fixed' ? 'Valores em reais' : 'Percentuais (total de 100%)'}</legend>
      {pillars.map(pillar => <label key={pillar}>{pillar}
        <input name={pillar} inputMode="decimal" required placeholder="0,00"
          defaultValue={active?.mode === mode ? decimal(active.values[pillar]) : ''} />
      </label>)}
    </fieldset>
    <label>Aplicar<select value={scope} onChange={event => setScope(event.target.value as BudgetOperation['scope'])}>
      <option value="month">Somente este mês</option><option value="following">A partir deste mês</option>
    </select></label>
    <p aria-live="polite">{scopeText(record, month, scope)}</p>
    {historical && <>
      <label>Justificativa da correção<input name="reason" required /></label>
      <label className="wallet-checkbox"><input name="confirmed" type="checkbox" required />Confirmo a alteração histórica no alcance informado.</label>
    </>}
    {error && <p role="alert" className="wallet-error">{error}</p>}
    <button>Revisar configuração</button>
  </form>;
}

type BudgetView = Awaited<ReturnType<typeof readBudgetView>>;
type BudgetAction = (view: BudgetView, store: BudgetStore, active: () => boolean, reread: () => Promise<BudgetView>) => Promise<void>;

export function BudgetPanel({context, getToday, openStore, openWallets}: {
  context: UserContext; getToday: () => string; openStore: () => Promise<BudgetStore>; openWallets: () => Promise<WalletStore>;
}) {
  const [today, setToday] = useState(getToday);
  const [month, setMonth] = useState(today.slice(0, 7));
  const [overduePage, setOverduePage] = useState<{month: string; history: readonly WalletOperation[];
    after: {date: string; id: string}}>();
  const [selection, setSelection] = useState(monthLabel(today.slice(0, 7)));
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
          if (nextWarning !== proposalWarning) throw new Error('Os recebimentos mudaram. Revise o alerta antes de confirmar.');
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

  function selectMonth(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const match = /^(\d{2})\/(\d{4})$/.exec(selection);
    try {
      if (!match) throw new TypeError('Informe o mês no formato MM/AAAA.');
      setMonth(budgetMonth(match[2] + '-' + match[1]));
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
    } catch (error) { setFeedback({text: errorText(error), error: true}); }
  }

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

  let proposalWarning = false;
  try { if (pending && history) proposalWarning = projectBudget(history, pending.month, today, pending.plan).exceedsRevenue; }
  catch (error) { projectionError ??= errorText(error); }

  return <div className="budget-panel">
    <h2 tabIndex={-1}>Orçamento e planejamento</h2>
    <form className="wallet-card wallet-form" onSubmit={selectMonth}>
      <label>Mês do orçamento<input value={selection} onChange={event => setSelection(event.target.value)}
        required placeholder="MM/AAAA" inputMode="text" maxLength={7} /></label>
      <button disabled={busy}>Consultar mês</button>
    </form>
    {feedback && <p role={feedback.error ? 'alert' : 'status'} className={feedback.error ? 'wallet-error' : 'wallet-feedback'}>{feedback.text}</p>}
    {busy && <p role="status">Carregando orçamento…</p>}
    {pending && record && <section className="wallet-card">
      <h3 ref={reviewTitle} tabIndex={-1}>{persisted ? 'Recuperar configuração pendente' : 'Revisar configuração de orçamento'}</h3>
      <p>{scopeText(record, pending.month, pending.scope)} Modo {modeName(pending.plan.mode).toLowerCase()}.</p>
      <ul>{pillars.map(pillar => <li key={pillar}>{pillar} · {formatValue(pending.plan, pillar)}</li>)}</ul>
      {pending.correction && <p>Justificativa · {pending.correction}</p>}
      {proposalWarning && <p className="wallet-error">O teto fixo supera os recebimentos líquidos desse mês. Você pode confirmar.</p>}
      {needsCorrection && <p role="alert" className="wallet-error">O mês tornou-se histórico. Descarte esta tentativa e revise uma nova correção com justificativa.</p>}
      <div className="wallet-actions">
        <button disabled={busy || needsCorrection || Boolean(projectionError)} onClick={() => execute('save')}>Confirmar configuração</button>
        <button disabled={busy} onClick={() => persisted ? void execute('discard') : propose(undefined)}>{persisted ? 'Descartar tentativa' : 'Voltar'}</button>
      </div>
    </section>}
    {projectionError && <p role="alert" className="wallet-error">Indicadores indisponíveis. {projectionError}</p>}
    {metrics && record && <>
      <section className="wallet-card" aria-label="Período e base de cálculo">
        <h3>{monthLabel(month)} · {setting ? modeName(setting.plan.mode) : 'Sem orçamento configurado'}</h3>
        {setting && <p>Configuração de {monthLabel(setting.month)} · revisão {setting.expectedRevision + 1}.</p>}
        <p>Recebimentos líquidos usados como base · {money(metrics.revenue)}</p>
        <p>{metrics.days.business} dias úteis e {metrics.days.calendar} dias corridos restantes. Os limites são orientativos. O saldo livre está na Carteira.</p>
        {metrics.exceedsRevenue && <p className="wallet-error">O teto fixo supera os recebimentos líquidos do mês.</p>}
      </section>
      <BudgetFigures title="Total" row={metrics.total} />
      <div className="budget-pillars">{pillars.map(pillar => <BudgetFigures key={pillar} title={pillar} row={metrics.pillars[pillar]} />)}</div>
      {([
        ['Atrasadas no mês consultado', metrics.lateInMonth, 'Incluídas no comprometido deste mês.'],
        ['Pendências de meses anteriores', metrics.overdue, 'Comprometimento registrado no mês de vencimento.'],
      ] as const).map(([title, entries, hint]) => entries.length > 0 && <section className="wallet-card" key={title}>
        <h3>{title}</h3><p>{hint}</p>
        <ul className="budget-overdue">{entries.map(entry => <li key={entry.id}>
          {entry.description} · {entry.category} · {formatBrazilianDate(entry.dueDate)} · {money(entry.amount)}
        </li>)}</ul>
        {entries === metrics!.overdue && history && metrics!.nextOverdue && <button onClick={() =>
          setOverduePage({month, history, after: metrics!.nextOverdue!})}>Mais pendências anteriores</button>}
        {entries === metrics!.overdue && overduePage?.month === month && overduePage.history === history &&
          <button onClick={() => setOverduePage(undefined)}>Primeiras pendências</button>}
      </section>)}
    </>}
    {record && !pending && !projectionError && <BudgetForm key={month + ':' + record.revision} record={record} month={month} today={today}
      active={setting?.plan} onReview={review} />}
  </div>;
}

export function todayLocal() {
  const date = new Date();
  return civilDate([String(date.getFullYear()).padStart(4, '0'), String(date.getMonth() + 1).padStart(2, '0'),
    String(date.getDate()).padStart(2, '0')].join('-'));
}
