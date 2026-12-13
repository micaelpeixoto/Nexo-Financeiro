import {HomePlanning, MonthBalance} from './HomePlanning';
import {MomentPanel, useReportData} from './ReportsPanel';
import {projectBudget, resolveBudget} from '../domain/budget';
import {CategoryIcon} from '../../../../../src/components/CategoryIcon';
import {OriginalCloseButton, OriginalDetailDialog, RecordIdentifiers} from '../../../app/LegacyPresentation';
import {CalendarDays, CheckCircle2, ChevronRight, Clock, Filter, Plus, RefreshCw, Search} from 'lucide-react';
import {SeriesCreateForm, SeriesDetails, SeriesReview} from './SeriesPanel.tsx';
import {formatAggregateBRL, ledgerView, reserveLedger} from './wallet-views.ts';
import {useEffect, useLayoutEffect, useRef, useState, type FormEvent, type MouseEventHandler, type ReactNode} from 'react';
import {formatBRL, parseBRLCents, subtractCents} from '../../../shared/money/money.ts';
import {civilDate, formatBrazilianDate, monthlyDueDate, parseBrazilianDate} from '../../../shared/dates/civil-date.ts';
import {
  runWalletConfirmation, matchWalletAttempt, walletOperationVersion, validateWalletAttempt, validateWalletConfirmation, validateWalletRecovery, walletAttemptStatus,
  type WalletAttempt, type WalletRecord, type WalletStore,
} from '../application/wallet-store.ts';
import {
  entryStatus, isIncome, isReserveOperation, isSeriesOperation, expenseCategories, incomeCategories, projectWallet, settlementTiming,
  type WalletCategory, type WalletEntry, type WalletMovement, type WalletOperation,
} from '../domain/wallet.ts';

export type WalletScreen = 'inicio' | 'extrato' | 'novo' | 'saldo-inicial';

const categoryAppearance = {
  Salário: ['Wallet', '#34d399'], Extra: ['TrendingUp', '#34d399'], Despesas: ['Home', '#f87171'],
  Lazer: ['Smile', '#a78bfa'], 'Reserva e Metas': ['ShieldCheck', '#34d399'],
} as const;

function EntryIcon({category}: {category: WalletCategory}) {
  const [name, color] = categoryAppearance[category];
  return <span className="entry-icon" aria-hidden="true"><CategoryIcon name={name} color={color} size={18} /></span>;
}

const allEntries = {search: '', category: '', status: ''};

type Draft<T extends WalletOperation = WalletOperation> = T extends WalletOperation ? Omit<T, 'id'> : never;
const operationLabels: Record<WalletOperation['kind'], string> = {
  'goal-create': 'Criar meta', 'goal-edit': 'Editar meta', 'goal-close': 'Encerrar meta',
  'goal-pay': 'Pagamento com meta', 'reserve-transfer': 'Movimentação de reserva',
  'series-create': 'Criar série', 'series-edit': 'Editar ocorrência', 'series-cancel': 'Cancelar ocorrência',
  'series-edit-future': 'Editar futuras pendentes', 'series-cancel-future': 'Cancelar futuras pendentes',
  'series-end': 'Encerrar recorrência',
  opening: 'Saldo inicial', entry: 'Novo lançamento', settle: 'Baixa', cancel: 'Cancelamento', undo: 'Desfazer baixa', reverse: 'Reversão',
};

function todayLocal() {
  const now = new Date();
  return civilDate([String(now.getFullYear()).padStart(4, '0'), String(now.getMonth() + 1).padStart(2, '0'),
    String(now.getDate()).padStart(2, '0')].join('-'));
}

const brDate = formatBrazilianDate;
const message = (error: unknown) => error instanceof Error ? error.message : 'A operação não pôde ser concluída.';
const reasonTitle = (reason: 'reembolso' | 'estorno') => reason === 'estorno' ? 'Estorno' : 'Reembolso';

function entryStatusBadge(entry: WalletEntry, today: ReturnType<typeof todayLocal>) {
  if (entry.cancelled) {
    return {label: 'Cancelado', tone: 'status-cancelled'};
  }
  if (entry.settlement) {
    const timing = settlementTiming(entry.operation, entry.settlement.operation.effectiveDate);
    const late = timing.toLocaleLowerCase('pt-BR').includes('atraso');
    return {label: timing, tone: late ? 'status-warning' : 'status-ok'};
  }
  if (entry.operation.dueDate < today) {
    return {label: 'Atrasado', tone: 'status-overdue'};
  }
  return {label: entryStatus(entry, today), tone: 'status-pending'};
}

function DateField({label, initial}: {label: string; initial: string}) {
  return <label>{label}<input name="date" defaultValue={brDate(initial)} required placeholder="DD/MM/AAAA"
    inputMode="numeric" autoComplete="off" /></label>;
}

function WalletForm({submit, locked, children}: {
  submit: (data: FormData) => void; locked: boolean; children: ReactNode;
}) {
  const [error, setError] = useState('');
  function submitForm(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (locked) return;
    setError('');
    try { submit(new FormData(e.currentTarget)); }
    catch (error) { setError(message(error)); }
  }
  return <form onSubmit={submitForm}>
    <fieldset disabled={locked} className="wallet-form">{children}</fieldset>
    {error && <p role="alert" className="wallet-error">{error}</p>}
  </form>;
}

function OpeningForm({opening, today, locked, submit}: {
  opening: ReturnType<typeof projectWallet>['opening']; today: string; locked: boolean;
  submit: (draft: Draft) => void;
}) {
  return <WalletForm locked={locked} submit={data => submit({
    kind: 'opening', amount: parseBRLCents(String(data.get('amount'))),
    referenceDate: parseBrazilianDate(String(data.get('date'))), confirmed: data.get('confirm') === 'on',
  })}>
    <p className="text-xs text-slate-400">Informe o saldo existente no início da data de referência. As movimentações realizadas nesse mesmo dia também entram na apuração.</p>
    <label>Saldo inicial em reais<input name="amount" required inputMode="decimal" placeholder="0,00"
      defaultValue={opening ? formatBRL(opening.amount).replace('R$ ', '').replaceAll('.', '') : ''} /></label>
    <DateField label="Data de referência" initial={opening?.referenceDate ?? today} />
    {opening && <label className="wallet-checkbox"><input name="confirm" type="checkbox" required />
      Confirmo a alteração do saldo inicial</label>}
    <button className="wallet-carmim" type="submit">Salvar saldo inicial</button>
  </WalletForm>;
}

function EntryForm({today, locked, submit}: {
  today: string; locked: boolean; submit: (draft: Draft) => void;
}) {
  const [kind, setKind] = useState<'despesa' | 'receita'>('despesa');
  const categories = kind === 'despesa' ? expenseCategories : incomeCategories;
  return <section className="w-full bg-slate-900 rounded-3xl p-4 shadow-2xl border border-pearl-border original-form" aria-labelledby="new-title">
    <h2 className="flex items-center justify-between pb-3 mb-3 border-b border-slate-800 text-base font-bold text-slate-100" id="new-title" tabIndex={-1}>Novo lançamento</h2>
    <WalletForm locked={locked} submit={data => submit({
      kind: 'entry', category: data.get('category') as WalletCategory, description: String(data.get('description')),
      amount: parseBRLCents(String(data.get('amount'))), dueDate: parseBrazilianDate(String(data.get('date'))),
    })}>
      <div className="grid grid-cols-2 p-1 rounded-2xl bg-slate-800/80 original-segment" role="group" aria-label="Tipo de lançamento">
        <button type="button" aria-pressed={kind === 'despesa'} onClick={() => setKind('despesa')}>Despesa</button>
        <button type="button" aria-pressed={kind === 'receita'} onClick={() => setKind('receita')}>Receita</button>
      </div>
      <label>Descrição<input name="description" required /></label>
      <label>Categoria<select key={kind} name="category" required defaultValue="">
        <option value="" disabled>Selecione</option>
        {categories.map(category => <option key={category}>{category}</option>)}
      </select></label>
      <label>Valor em reais<input name="amount" inputMode="decimal" placeholder="0,00" required /></label>
      <DateField label="Vencimento" initial={today} />
      <button className="wallet-primary" type="submit">Salvar lançamento</button>
    </WalletForm>
  </section>;
}

function MovementRow({label, description, amount, tone, dialog, expanded, onClick}: {
  label: string; description: string; amount?: string; tone?: string; dialog?: boolean;
  expanded?: boolean; onClick: MouseEventHandler<HTMLButtonElement>;
}) {
  return <button type="button" className="movement-row text-left" aria-haspopup={dialog ? 'dialog' : undefined}
    aria-expanded={expanded} onClick={onClick}>
    <span className="min-w-0">
      <strong className="block text-xs font-semibold text-slate-100">{label}</strong>
      <small className="block text-[11px] text-slate-400 mt-0.5">{description}</small>
    </span>
    {amount !== undefined && <span className={`text-xs font-bold tabular-nums text-right ${tone ?? ''}`}>{amount}</span>}
    <ChevronRight size={14} className="movement-chevron" aria-hidden="true" />
  </button>;
}

function MovementDetails({title, description, date, amount, origin, destination, children, onClose}: {
  title: string; description?: string; date: string; amount?: string; origin?: string;
  destination?: string; children: ReactNode; onClose: () => void;
}) {
  return <OriginalDetailDialog label="Detalhes da movimentação" onClose={onClose}>
    <div className="flex items-center justify-between gap-2 mb-4">
      <h3 className="min-w-0" data-detail-title tabIndex={-1}>{title}</h3>
      <OriginalCloseButton onClose={onClose} />
    </div>
    {description && <p className="text-sm mb-3">{description}</p>}
    <dl className="wallet-summary detail-metadata">
      <div><dt>Data efetiva</dt><dd>{brDate(date)}</dd></div>
      {amount !== undefined && <div><dt>Valor</dt><dd>{amount}</dd></div>}
      {origin && <div><dt>Origem</dt><dd>{origin}</dd></div>}
      {destination && <div><dt>Destino</dt><dd>{destination}</dd></div>}
    </dl>
    <RecordIdentifiers>{children}</RecordIdentifiers>
  </OriginalDetailDialog>;
}

function MovementIdentifiers({movement, history}: {movement: WalletMovement; history: readonly WalletOperation[]}) {
  const {operation, entry, goalId} = movement;
  const undo = movement.undone && history.find(o => o.kind === 'undo' && o.settlementId === operation.id);
  return <>
    <p>Operação {operation.id}</p>
    <p>Lançamento {entry.id}</p>
    {operation.kind === 'reverse' && <p>Registro vinculado {operation.settlementId}</p>}
    {goalId && <p>Meta {goalId}</p>}
    {undo && <p>Desfazimento {undo.id}</p>}
  </>;
}

function movementLabel(movement: WalletMovement) {
  return movement.operation.kind === 'reverse' ? reasonTitle(movement.operation.reason) :
    movement.undone ? 'Movimentação desfeita' : isIncome(movement.entry.category) ? 'Recebimento' : 'Pagamento';
}

function movementValue(movement: WalletMovement) {
  return movement.undone ? 'Sem efeito' : formatBRL(movement.effect);
}

function EntryDetails({entry, history, today, locked, submit, onMetas, onClose, modal, onSeries, seriesType, occurrenceFocusRequest, movement}: {
  movement?: WalletMovement;
  onSeries: () => void; seriesType?: 'Parcelamento' | 'Recorrência'; occurrenceFocusRequest: number;
  onClose: () => void; modal: boolean; onMetas: (entryId?: string) => void; entry: WalletEntry; history: readonly WalletOperation[]; today: ReturnType<typeof todayLocal>;
  locked: boolean; submit: (draft: Draft) => void;
}) {
  const {operation, settlement} = entry;
  const [action, setAction] = useState<'settle' | 'reverse' | 'cancel' | 'undo'>();
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => { if (!modal && entry.series) heading.current?.focus(); }, [modal, entry.series?.id, operation.id, occurrenceFocusRequest]);
  function submitDetail(draft: Draft) {
    submit(draft);
    if (modal) onClose();
  }
  function openMetas() {
    onClose();
    onMetas(operation.id);
  }
  const linksEntry = (o: WalletOperation) => ('entryId' in o && o.entryId === operation.id) ||
    (o.kind === 'goal-pay' && 'entry' in o && o.entry.id === operation.id);
  const settlements = history.filter(o => (o.kind === 'settle' || o.kind === 'goal-pay') && linksEntry(o)).map(o => o.id);
  const actions = history.filter(o => linksEntry(o) ||
    ('settlementId' in o && settlements.includes(o.settlementId)));
  const positive = isIncome(operation.category);
  const settlementName = positive ? 'recebimento' : 'pagamento';
  const content = <>
    <div className="flex items-center justify-between mb-4">
      <div className="flex items-center space-x-2.5 min-w-0">
        <EntryIcon category={operation.category} />
        <div>
          <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">{positive ? 'Receita' : 'Despesa'}</span>
          <p className="text-sm font-bold text-slate-100">{operation.category}</p>
        </div>
      </div>
      <OriginalCloseButton onClose={onClose} />
    </div>
    <div className="text-center py-4 bg-slate-800/40 rounded-2xl border border-slate-800 mb-4">
      <h3 className="text-sm font-semibold text-slate-300 px-4 mb-1" tabIndex={-1} ref={heading} data-detail-title>{operation.description}</h3>
      <div className={`text-2xl font-extrabold tabular-nums ${positive ? 'money-positive' : 'money-negative'}`}>
        {positive ? '+' : '−'}{formatBRL(operation.amount)}
      </div>
      <div className="mt-2 inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold">
        {settlement ? <CheckCircle2 size={12} className="money-positive" aria-hidden="true" /> : <Clock size={12} className="wallet-warning" aria-hidden="true" />}
        <span>{settlement ? settlementTiming(operation, settlement.operation.effectiveDate) : entryStatus(entry, today)}{entry.series &&
          (entry.series.total ? ` · Parcela ${entry.series.ordinal} de ${entry.series.total}` : ` · Ocorrência ${entry.series.ordinal}`)}</span>
      </div>
    </div>
    <dl className="wallet-summary detail-metadata">
      <div><dt>Vencimento</dt><dd>{brDate(operation.dueDate)}</dd></div>
      {entry.series && <div><dt>Vencimento nominal</dt><dd>{brDate(entry.series.nominalDate)}</dd></div>}
      {settlement && <>
        <div><dt>Data efetiva</dt><dd>{brDate(settlement.operation.effectiveDate)}</dd></div>
        <div><dt>Prazo</dt><dd>{settlementTiming(operation, settlement.operation.effectiveDate)}</dd></div>
      </>}
    </dl>
    {entry.series && seriesType && <div className="wallet-actions">
      <button type="button" data-see-series onClick={onSeries}>Ver {seriesType.toLocaleLowerCase('pt-BR')}</button>
    </div>}
    <RecordIdentifiers>
      {!movement && <p>Lançamento {operation.id}</p>}
      {entry.series && <p>{seriesType} · {entry.series.id}</p>}
      {movement && <>
        <p>{movementLabel(movement)} · {movementValue(movement)} · {brDate(movement.operation.effectiveDate)}</p>
        <MovementIdentifiers movement={movement} history={history} />
      </>}
    </RecordIdentifiers>
    <ul className="wallet-audit" aria-label="Histórico do lançamento">{actions.map(o => {
      const label = o.kind === 'settle' ? `${settlementTiming(operation, o.effectiveDate)} · ${brDate(o.effectiveDate)}` :
        o.kind === 'reverse' ? `${reasonTitle(o.reason)} · ${formatBRL(o.amount)} · ${brDate(o.effectiveDate)}` :
        o.kind === 'goal-pay' ? `Pagamento com meta · ${formatBRL(o.amount)} · ${brDate(o.effectiveDate)}` : o.kind === 'undo' ? 'Movimentação desfeita' : 'Lançamento cancelado';
      return <li key={o.id}>{label}
        <RecordIdentifiers>Operação {o.id}{'settlementId' in o && ` · Registro vinculado ${o.settlementId}`}
          {o.kind === 'goal-pay' && ` · Meta ${o.goalId}`}</RecordIdentifiers>
      </li>;
    })}</ul>
    {!entry.cancelled && <div className="wallet-actions">
      {settlement ? <>
        {!settlement.goalId && !settlement.reversed && <button disabled={locked} onClick={() => setAction('undo')}>Desfazer {settlementName}</button>}
        {settlement.reversed < operation.amount && <button disabled={locked} onClick={() => settlement.goalId ? openMetas() : setAction('reverse')}>Estornar ou reembolsar</button>}
      </> : <>
        <button className="wallet-carmim" disabled={locked} onClick={() => setAction('settle')}>Registrar {settlementName}</button>
        {!isIncome(operation.category) && <button disabled={locked} onClick={openMetas}>Pagar com meta</button>}
        {!entry.series && <button disabled={locked} onClick={() => setAction('cancel')}>Cancelar pendência</button>}
      </>}
    </div>}
    {action === 'settle' && !settlement && !entry.cancelled &&
      <WalletForm locked={locked} submit={data => submitDetail({kind: 'settle', entryId: operation.id, effectiveDate: parseBrazilianDate(String(data.get('date')))})}>
        <DateField label="Data efetiva da baixa" initial={today} />
        <button className="wallet-carmim" type="submit">Confirmar {settlementName}</button>
      </WalletForm>}
    {action === 'reverse' && settlement && settlement.reversed < operation.amount &&
      <WalletForm locked={locked} submit={data => submitDetail({
        kind: 'reverse', settlementId: settlement.operation.id, reason: data.get('reason') === 'reembolso' ? 'reembolso' : 'estorno',
        amount: parseBRLCents(String(data.get('amount'))), effectiveDate: parseBrazilianDate(String(data.get('date'))),
      })}>
        <p>Disponível para reversão: {formatBRL(subtractCents(operation.amount, settlement.reversed))}</p>
        <label>Tipo<select name="reason"><option value="estorno">Estorno</option><option value="reembolso">Reembolso</option></select></label>
        <label>Valor em reais<input name="amount" inputMode="decimal" required /></label>
        <DateField label="Data efetiva da reversão" initial={today} />
        <button className="wallet-carmim" type="submit">Confirmar reversão</button>
      </WalletForm>}
    {action === 'undo' && settlement && !settlement.reversed &&
      <WalletForm locked={locked} submit={() => submitDetail({kind: 'undo', settlementId: settlement.operation.id})}>
        <p>O lançamento voltará a ficar pendente. O registro original permanecerá no histórico.</p>
        <button type="submit">Confirmar desfazer {settlementName}</button>
      </WalletForm>}
    {action === 'cancel' && !settlement && !entry.cancelled &&
      <WalletForm locked={locked} submit={() => submitDetail({kind: 'cancel', entryId: operation.id})}>
        <p>O registro será preservado como cancelado.</p>
        <button type="submit">Confirmar cancelamento</button>
      </WalletForm>}
    {action && <button disabled={locked} onClick={() => setAction(undefined)}>Fechar ação</button>}
  </>;
  return modal
    ? <OriginalDetailDialog onClose={onClose}>{content}</OriginalDetailDialog>
    : <section className="wallet-card" aria-label="Detalhes do lançamento">{content}</section>;
}

export function WalletPanel({screen, openStore, onNavigate, context, onMetas, onMoment, month, onMonthChange, active: screenActive}: {
  context: import('../application/read-sample.ts').UserContext;
  onMoment: import("react").ComponentProps<typeof MomentPanel>['onNavigate'];
  month: string; onMonthChange: (month: string) => void;
  active: boolean; onMetas: (entryId?: string) => void; screen: WalletScreen; openStore: () => Promise<WalletStore>; onNavigate: (screen: WalletScreen) => void;
}) {
  const [record, setRecord] = useState<WalletRecord>();
  const [filters, setFilters] = useState(allEntries);
  const [showFilters, setShowFilters] = useState(false);
  const [selected, select] = useState<string>();
  const [occurrenceFocusRequest, requestOccurrenceFocus] = useState(0);
  const [seriesId, showSeries] = useState<string>();
  const [selectedMovement, selectMovement] = useState<string>();
  const movementOpener = useRef<HTMLButtonElement>(null);

  useLayoutEffect(() => {
    selectMovement(undefined);
    movementOpener.current = null;
  }, [screen, screenActive, month]);
  const [openingOpen, setOpeningOpen] = useState(false);
  const [generation, setGeneration] = useState(0);
  const [loaded, setLoaded] = useState(false);
  const [busy, setBusy] = useState(false);
  const [details, setDetails] = useState<ReturnType<typeof validateWalletRecovery>['details']>();
  const [creatingSeries, setCreatingSeries] = useState(false);
  const [reviewId, setReviewId] = useState<string>();
  const opener = useRef<HTMLElement | null>(null);
  const restoreFocus = useRef(false);
  const attemptTitle = useRef<HTMLHeadingElement>(null);
  const feedbackRef = useRef<HTMLParagraphElement>(null);
  const detailSubmission = useRef(false);
  const [attempt, setAttempt] = useState<WalletAttempt>();
  useEffect(() => {
    if (screenActive && loaded && !busy && attempt) attemptTitle.current?.focus();
  }, [screenActive, loaded, busy, attempt]);
  useEffect(() => {
    if (!loaded || busy || attempt || !restoreFocus.current) return;
    restoreFocus.current = false;
    const origin = opener.current;
    if (origin?.isConnected && !origin.matches(':disabled') && origin.getClientRects().length) origin.focus();
    else document.querySelector<HTMLElement>('[data-see-series], #ledger-title, #new-title')?.focus();
  }, [loaded, busy, attempt]);
  const [feedback, setFeedback] = useState<{text: string; error?: boolean; pending?: boolean}>();
  useEffect(() => {
    if (!screenActive || !feedback || !detailSubmission.current) return;
    feedbackRef.current?.focus();
    if (!feedback.pending) detailSubmission.current = false;
  }, [feedback, screenActive]);
  const store = useRef<{connection: WalletStore} | undefined>(undefined);
  const view = useRef<object>({});
  const verified = useRef<WalletRecord | undefined>(undefined);
  const knownAttempt = useRef<WalletAttempt | undefined>(undefined);
  const running = useRef(false);
  const today = todayLocal();

  function applySnapshot(snapshot: ReturnType<typeof validateWalletRecovery>) {
    knownAttempt.current = snapshot.attempt;
    verified.current = snapshot.record;
    setRecord(snapshot.record);
    setDetails(snapshot.details);
    setAttempt(snapshot.attempt);
    setReviewId(id => id === snapshot.attempt?.operation.id ? id : undefined);
    setLoaded(true);
  }

  useLayoutEffect(() => {
    view.current = {};
    restoreFocus.current = false;
  }, [screen, screenActive]);

  useLayoutEffect(() => {
    running.current = false;
    restoreFocus.current = false;
    setBusy(false);
    setFeedback(previous => previous?.pending ? undefined : previous);
    setLoaded(false);
    if (!screenActive) return;
    let active = true;
    let connection: WalletStore | undefined;
    async function load() {
      try {
        connection = await openStore();
        if (!active) { connection.close(); return; }
        const snapshot = validateWalletRecovery(await connection.recover(context), context.userId, verified.current);
        if (!active) return;
        store.current = {connection};
        const previous = knownAttempt.current;
        if (previous && isSeriesOperation(previous.operation) && previous.operation.id !== snapshot.attempt?.operation.id) {
          const confirmed = walletAttemptStatus(snapshot.record, previous) === 'confirmed';
          setFeedback({text: confirmed ? 'A série já foi confirmada em outra aba.' : 'A tentativa anterior não está mais pendente.'});
        }
        applySnapshot(snapshot);
      } catch (error) {
        connection?.close();
        if (active) setFeedback({text: message(error), error: true});
      }
    }
    void load();
    return () => { active = false; store.current = undefined; connection?.close(); };
  }, [context, openStore, generation, screenActive]);

  function reconnect() {
    setLoaded(false);
    setGeneration(i => i + 1);
  }

  async function prepareSeries(request: WalletAttempt) {
    const session = store.current;
    if (!loaded || !session || running.current) return;
    const {connection} = session;
    running.current = true;
    setBusy(true);
    setFeedback(undefined);
    try {
      await connection.prepare(context, request, todayLocal);
      if (store.current !== session) return;
      const snapshot = validateWalletRecovery(await connection.recover(context), context.userId, verified.current);
      if (store.current !== session) return;
      if (snapshot.attempt?.operation.id === request.operation.id) {
        matchWalletAttempt(snapshot.attempt, request);
        setReviewId(request.operation.id);
      } else {
        const confirmed = walletAttemptStatus(snapshot.record, request) === 'confirmed';
        setFeedback({text: confirmed ? 'A série já foi confirmada em outra aba.' :
          'A tentativa não está mais disponível. Consulte a carteira antes de revisar novamente.', error: !confirmed});
        restoreFocus.current = true;
      }
      applySnapshot(snapshot);
    } catch (error) {
      if (store.current !== session) return;
      setFeedback({text: message(error), error: true});
      reconnect();
    } finally {
      if (store.current === session) {
        running.current = false;
        setBusy(false);
      }
    }
  }

  function dispatch(request: WalletAttempt, prepare: boolean) {
    const session = store.current;
    if (!loaded || !session || running.current) return;
    const initialView = view.current;
    running.current = true;
    setBusy(true);
    setFeedback({text: 'Gravando…', pending: true});
    void runWalletConfirmation(session.connection, context, request, prepare, todayLocal,
      {current: () => store.current === session, sameView: () => view.current === initialView}, {
        prepared() {
          knownAttempt.current = request;
          setAttempt(request);
        },
        confirmed(response, sameView) {
          const confirmed = validateWalletConfirmation(response.record, request, verified.current);
          verified.current = confirmed;
          setRecord(confirmed);
          setFeedback({text: response.alreadyConfirmed ? 'A operação já estava confirmada. O histórico foi preservado.' : 'Alteração confirmada.'});
          if (!sameView) return;
          if (request.operation.kind === 'entry') {
            onMonthChange(request.operation.dueDate.slice(0, 7));
            select(request.operation.id);
            onNavigate('extrato');
          }
          if (request.operation.kind === 'series-create') {
            onMonthChange(request.operation.firstDueDate.slice(0, 7));
            setCreatingSeries(false);
            onNavigate('extrato');
          }
          if (request.operation.kind === 'opening') setOpeningOpen(false);
        },
        dismissed(sameView) {
          knownAttempt.current = undefined;
          setAttempt(undefined);
          setDetails(undefined);
          setReviewId(undefined);
          restoreFocus.current = sameView && isSeriesOperation(request.operation);
        },
        failed(error) {
          setFeedback({text: message(error), error: true});
          reconnect();
        },
        finished() {
          running.current = false;
          setBusy(false);
        },
      });
  }

  async function dismiss(request: WalletAttempt) {
    const session = store.current;
    if (!loaded || !session || running.current) return;
    const {connection} = session;
    running.current = true;
    setBusy(true);
    try {
      const outcome = await connection.dismiss(context, request);
      if (store.current !== session) return;
      const snapshot = validateWalletRecovery(await connection.recover(context), context.userId, verified.current);
      if (store.current !== session) return;
      const confirmed = outcome === 'confirmed' || walletAttemptStatus(snapshot.record, request) === 'confirmed';
      restoreFocus.current = isSeriesOperation(request.operation);
      applySnapshot(snapshot);
      setFeedback({text: confirmed ? 'A operação já estava confirmada. A movimentação permanece no histórico.' : 'Tentativa descartada.'});
    } catch (error) {
      if (store.current !== session) return;
      setFeedback({text: message(error), error: true});
      reconnect();
    } finally {
      if (store.current === session) {
        running.current = false;
        setBusy(false);
      }
    }
  }

  function submit(draft: Draft, fromModal = false) {
    if (!loaded || running.current || attempt) return;
    const operation = {...draft, id: crypto.randomUUID()} as WalletOperation;
    const request = validateWalletAttempt({
      ownerId: context.userId, schemaVersion: walletOperationVersion(operation), operation,
      expectedRevision: record?.revision ?? 0, submittedOn: todayLocal(),
    }, context.userId);
    if (isSeriesOperation(operation)) {
      validateWalletRecovery({record, attempt: request}, context.userId);
      opener.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
      void prepareSeries(request);
      return;
    }
    detailSubmission.current = fromModal;
    void dispatch(request, true);
  }

  const projected = projectWallet(loaded ? record?.operations ?? [] : []);
  const detail = selected ? projected.findEntry(selected) : undefined;
  const filterActive = Object.values(filters).some(Boolean);
  const monthlyFilters = {...filters, month};
  const ledger = ledgerView(screen === 'extrato' ? projected : {entries: [], movements: []}, monthlyFilters, today);
  const focusedSeries = projected.series.find(item => item.seriesId === seriesId);
  const entrySeries = detail?.series && projected.series.find(item => item.seriesId === detail.series?.id);
  const closedWithoutEntries = screen === 'extrato' && loaded && !filterActive ? projected.series.filter(item =>
    projected.seriesPage(item.seriesId, 1, 1).length === 0 &&
    projected.seriesHistory(item.seriesId).some(({operation}) => operation.kind === 'series-end' &&
      (operation.reviewedOn.startsWith(month) || item.firstDueDate.startsWith(month)))) : [];
  const {entries, movements} = ledger;
  const reserveRows = screen === 'extrato' ? reserveLedger(projected, monthlyFilters) : [];
  const goalNames = new Map(projected.goals.map(goal => [goal.id, goal.name]));
  const activeMovement = movements.find(m => m.operation.id === selectedMovement);
  const activeOccurrence = activeMovement && projected.findEntry(activeMovement.entry.id)?.series;
  const activeReserveRow = reserveRows.find(row => row.id === selectedMovement);

  function closeEntry() {
    select(undefined);
    showSeries(undefined);
    selectMovement(undefined);
    if (movementOpener.current?.isConnected) movementOpener.current.focus();
    movementOpener.current = null;
  }

  const transfersOnly = filters.status === 'transferencias';
  const home = useReportData(context, screen === 'inicio' && screenActive && loaded);
  const homeHistory = home.snapshot?.wallet?.operations;
  const homeWallet = home.snapshot ? projectWallet(homeHistory ?? []) : undefined;
  let homeBudget: ReturnType<typeof projectBudget> | undefined;
  let budgetError = Boolean(home.error || home.snapshot?.budgetInvalid);
  try {
    const plan = resolveBudget(home.snapshot?.budget?.changes ?? [], month)?.plan;
    if (homeWallet && plan) homeBudget = projectBudget(homeHistory ?? [], month, home.today, plan);
  } catch { budgetError = true; }
  const currentMonth = month === home.today.slice(0, 7);
  const upcoming = homeWallet && currentMonth
    ? homeWallet.commitments(home.today, monthlyDueDate(home.today, 1), {limit: 3}) : [];
  const recovery = loaded && attempt ? walletAttemptStatus(record, attempt) : undefined;
  let recoveryDateError: string | undefined;
  if (recovery === 'pending' && details?.series && 'reviewedOn' in details.series.operation) {
    try { details.series.before.seriesReview(details.series.operation, today); }
    catch (error) { recoveryDateError = message(error); }
  }
  const initialSeriesReview = recovery === 'pending' && Boolean(details?.series) && attempt?.operation.id === reviewId;
  const locked = !loaded || busy || Boolean(attempt);

  return <>
    {screen === 'extrato' && <h2 id="ledger-title" className="visible-screen-title" tabIndex={-1}>Extrato</h2>}
    {feedback && <p ref={feedbackRef} tabIndex={-1} className={feedback.error ? 'wallet-error operation-feedback' : 'wallet-feedback operation-feedback'}
      role={feedback.error ? 'alert' : 'status'}>{feedback.text}</p>}
    {recovery && attempt && isReserveOperation(attempt.operation) && !busy &&
      <section className="wallet-card"><p role="status">Há uma tentativa da tela Reserva e Metas.</p>
        <button type="button" onClick={() => onMetas()}>Revisar em Metas</button></section>}
    {recovery && attempt && !isReserveOperation(attempt.operation) && details && !busy && <section className="wallet-card" aria-labelledby={initialSeriesReview ? 'series-review-title' : 'wallet-attempt-title'}>
      <h2 id={initialSeriesReview ? 'series-review-title' : 'wallet-attempt-title'} ref={attemptTitle} tabIndex={-1}>
        {initialSeriesReview ? 'Revisão da série' : 'Recuperação de operação'}
      </h2>
      <p>{attempt.operation.kind === 'reverse' ? reasonTitle(attempt.operation.reason) : operationLabels[attempt.operation.kind]} · Tentativa de {brDate(attempt.submittedOn)}</p>
      {details.series && <SeriesReview {...details.series} />}
      <dl className="wallet-summary recovery-summary">
        {details.entry && <>
          <div><dt>Lançamento</dt><dd>{details.entry.description}</dd></div>
          <div><dt>ID do lançamento</dt><dd>{details.entry.id}</dd></div>
          <div><dt>Categoria</dt><dd>{details.entry.category} · {isIncome(details.entry.category) ? 'Recebimento' : 'Despesa'}</dd></div>
          <div><dt>Valor original</dt><dd>{formatBRL(details.entry.amount)}</dd></div>
          <div><dt>Vencimento</dt><dd>{brDate(details.entry.dueDate)}</dd></div>
        </>}
        <div><dt>ID da operação</dt><dd>{attempt.operation.id}</dd></div>
        {details.settlement && <>
          <div><dt>Registro vinculado</dt><dd>{details.settlement.id}</dd></div>
          <div><dt>Data da baixa</dt><dd>{brDate(details.settlement.effectiveDate)}</dd></div>
        </>}
        {(attempt.operation.kind === 'opening' || attempt.operation.kind === 'reverse') &&
          <div><dt>Valor da operação</dt><dd>{formatBRL(attempt.operation.amount)}</dd></div>}
        {'effectiveDate' in attempt.operation && <div><dt>Data efetiva</dt><dd>{brDate(attempt.operation.effectiveDate)}</dd></div>}
        {'referenceDate' in attempt.operation && <div><dt>Referência</dt><dd>{brDate(attempt.operation.referenceDate)}</dd></div>}
      </dl>
      <p>{recovery === 'confirmed' ? 'A operação já consta no histórico.' :
        recovery === 'conflict' ? 'A carteira mudou. Revise o histórico antes de descartar a tentativa.' :
          'A operação aguarda confirmação.'}</p>
      {recoveryDateError && <p className="wallet-error" role="alert">{recoveryDateError}</p>}
      <div className="wallet-actions">
        {recovery === 'pending' && <button className="wallet-carmim" disabled={busy || Boolean(recoveryDateError)} onClick={() => void dispatch(attempt, false)}>{initialSeriesReview ? 'Confirmar série' : 'Confirmar mesma operação'}</button>}
        <button disabled={busy} onClick={() => void dismiss(attempt)}>
          {recovery === 'confirmed' ? 'Concluir recuperação' :
            initialSeriesReview ? 'Descartar tentativa e voltar à edição' : 'Descartar tentativa'}
        </button>
      </div>
    </section>}
    {!loaded && <>
      <p role="status">{feedback?.error ? 'Carteira indisponível.' : 'Carregando carteira…'}</p>
      {feedback?.error && <button onClick={reconnect}>Reconectar armazenamento</button>}
    </>}
    {screen === 'inicio' && <>
      <MonthBalance wallet={homeWallet} month={month} today={home.today} />

      {/* Ações principais com uso equilibrado do Carmim */}
      <div className="wallet-actions home-actions">
        <button type="button" onClick={() => onNavigate('extrato')}>Ver extrato</button>
        <button type="button" className="wallet-carmim inline-flex items-center justify-center gap-1.5" disabled={locked} onClick={() => onNavigate('novo')}>
          <Plus size={16} strokeWidth={2.5} aria-hidden="true" />
          <span>Novo lançamento</span>
        </button>
      </div>

      <HomePlanning ready={Boolean(homeWallet)} metrics={homeBudget} error={budgetError} />

      {homeWallet && currentMonth && <MomentPanel wallet={homeWallet} today={home.today} budget={homeBudget}
        budgetUnavailable={budgetError} onNavigate={onMoment} />}

      {homeWallet && currentMonth && <section className="wallet-card" aria-labelledby="upcoming-title">
        <div className="flex items-center justify-between gap-2">
          <h2 id="upcoming-title" className="flex items-center gap-2">
            <CalendarDays size={18} className="text-brand-400" aria-hidden="true" />
            <span>Próximos vencimentos</span>
          </h2>
          {upcoming.length > 0 && (
            <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-amber-950/70 text-amber-300 border border-amber-700/40 tabular-nums">
              {upcoming.length}
            </span>
          )}
        </div>
        <p className="wallet-feedback text-xs">Despesas pendentes até {brDate(monthlyDueDate(home.today, 1))}.</p>
        {upcoming.length ? <ul className="wallet-list upcoming-list">{upcoming.map(({operation}) =>
          <li key={operation.id}>
            <button type="button" className="ledger-row" onClick={() => { onMonthChange(operation.dueDate.slice(0, 7)); select(operation.id); showSeries(undefined); onNavigate('extrato'); }}>
              <EntryIcon category={operation.category} />
              <span className="min-w-0">
                <strong className="text-xs font-bold text-slate-100 block truncate">{operation.description}</strong>
                <small className="text-[11px] text-slate-400 block">{brDate(operation.dueDate)} · {operation.category}</small>
              </span>
              <strong className="money-negative text-xs font-bold tabular-nums">{formatBRL(operation.amount)}</strong>
            </button>
          </li>)}</ul>
          : <p className="wallet-feedback text-xs">Nenhuma despesa pendente no período.</p>}
      </section>}
    </>}
    {screen === 'saldo-inicial' && loaded &&
      <section className="wallet-card opening-card" aria-labelledby="opening-title">
        <div className="flex items-center justify-between gap-2">
          <div className="min-w-0">
            <h2 id="opening-title" tabIndex={-1}>Saldo inicial</h2>
            {projected.opening
              ? <p className="text-xs font-semibold text-slate-100 tabular-nums mt-0.5">{formatBRL(projected.opening.amount)} em {brDate(projected.opening.referenceDate)}</p>
              : <p className="text-xs text-slate-400 mt-0.5">Ainda não configurado</p>}
          </div>
          <button type="button" className="compact-action shrink-0" disabled={locked} onClick={() => setOpeningOpen(!openingOpen)} aria-expanded={openingOpen}>
            {openingOpen ? 'Fechar' : projected.opening ? 'Alterar saldo inicial' : 'Configurar saldo inicial'}
          </button>
        </div>
        <p className="wallet-feedback">É quanto você tinha na carteira no começo da data de referência.
          Serve como ponto de partida para o saldo livre e não conta como receita.</p>
        {projected.movements.some(m => projected.opening && m.operation.effectiveDate < projected.opening.referenceDate) &&
          <p className="text-[11px] text-amber-300">Há registros anteriores à data de referência. Eles permanecem no extrato, fora da apuração.</p>}
        {openingOpen && <OpeningForm opening={projected.opening} today={today} locked={locked} submit={submit} />}
      </section>}
    {screen === 'novo' && <>
      <button type="button" className="series-switch-btn" disabled={locked} onClick={() => setCreatingSeries(value => !value)}>
        {creatingSeries ? 'Voltar ao lançamento simples' : 'Criar parcelamento ou recorrência'}
      </button>
      {creatingSeries ? <SeriesCreateForm today={today} locked={locked} submit={submit} />
        : <EntryForm today={today} locked={locked} submit={submit} />}
    </>}
    {screen === 'extrato' && <section className="ledger-screen" aria-labelledby="ledger-title">
      {loaded && <>
        {/* Busca, filtros expansíveis sob demanda e resumo numérico do período */}
        <section className="bg-slate-900 rounded-3xl p-4 border border-pearl-border shadow-lg space-y-3" aria-label="Filtros do extrato">
          <div className="flex items-center gap-2">
            <label className="relative flex-1 min-w-0">
              <span className="sr-only">Buscar no extrato</span>
              <Search size={16} aria-hidden="true" className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
              <input type="search" value={filters.search} onChange={e => setFilters({...filters, search: e.target.value})}
                placeholder="Buscar por descrição…" className="original-search w-full pl-9 pr-2 py-2.5 rounded-2xl bg-slate-950/90 border border-slate-800 text-xs text-slate-100 placeholder-slate-400" />
            </label>
            <button type="button" aria-expanded={showFilters} aria-controls="ledger-refinements" onClick={() => setShowFilters(!showFilters)}
              className="original-filter px-3 py-2.5 rounded-2xl border flex items-center gap-1.5 text-xs font-bold shrink-0">
              <Filter size={13} aria-hidden="true" /><span>Filtros</span>
            </button>
          </div>

          {showFilters && <fieldset id="ledger-refinements" className="wallet-form ledger-filters">
            <legend className="sr-only">Filtrar lançamentos e movimentações</legend>
            <label>Mês<input type="month" value={month} onChange={e => { if (e.target.validity.valid && /^\d{4}-\d{2}$/.test(e.target.value)) onMonthChange(e.target.value); }} /></label>
            <label>Categoria<select disabled={transfersOnly} value={filters.category} onChange={e => setFilters({...filters, category: e.target.value})}>
              <option value="">Todas</option>{[...incomeCategories, ...expenseCategories].map(category => <option key={category}>{category}</option>)}
            </select></label>
            <label>Situação<select value={filters.status} onChange={e => setFilters({...filters, status: e.target.value, category: e.target.value === 'transferencias' ? '' : filters.category})}>
              <option value="">Todas</option><option value="pendente">Pendente</option><option value="atrasado">Atrasado</option>
              <option value="realizado">Realizado</option><option value="cancelado">Cancelado</option><option value="desfeito">Movimentação desfeita</option>
              <option value="transferencias">Transferências internas</option>
            </select></label>
            {filterActive && <button type="button" className="ledger-clear-btn" onClick={() => setFilters(allEntries)}>Limpar filtros</button>}
            <p className="wallet-feedback">Lançamentos aparecem pelo vencimento. Pagamentos, recebimentos e transferências aparecem pela data em que ocorreram.</p>
          </fieldset>}

          {transfersOnly ? <p className="wallet-feedback">Transferências internas não entram nas receitas, despesas ou no balanço.</p> :
          <div className="grid grid-cols-3 gap-2 pt-3 border-t border-slate-800/90 tabular-nums ledger-totals" role="group" aria-label="Totais filtrados do extrato">
            <div>
              <span className="text-[11px] text-slate-400 block">Entradas efetivas</span>
              <strong className="text-xs font-extrabold money-positive block mt-0.5">{formatAggregateBRL(ledger.income)}</strong>
              <small className="text-slate-400">A receber: {formatAggregateBRL(ledger.pendingIncome)}</small>
            </div>
            <div>
              <span className="text-[11px] text-slate-400 block">Saídas efetivas</span>
              <strong className="text-xs font-extrabold money-negative block mt-0.5">{formatAggregateBRL(ledger.expense)}</strong>
              <small className="text-slate-400">A pagar: {formatAggregateBRL(ledger.pendingExpense)}</small>
            </div>
            <div>
              <span className="text-[11px] text-slate-400 block">Balanço efetivo</span>
              <strong className={`text-xs font-extrabold block mt-0.5 ${ledger.net >= 0n ? 'money-positive' : 'money-negative'}`}>
                {formatAggregateBRL(ledger.net)}
              </strong>
            </div>
          </div>}
        </section>

        <div className="flex items-center justify-between gap-2 px-1">
          <h3 className="text-xs font-bold uppercase tracking-wider text-slate-400">
            {transfersOnly ? 'Transferências internas' : `Lançamentos (${entries.length})`}
          </h3>
          <button type="button" className="compact-action inline-flex items-center gap-1.5" disabled={busy} onClick={reconnect}>
            <RefreshCw size={12} aria-hidden="true" />
            <span>Consultar carteira</span>
          </button>
        </div>
      </>}

      {loaded && !transfersOnly && !entries.length && <p className="wallet-card wallet-feedback text-xs">{filterActive ? 'Nenhum lançamento para estes filtros.' : 'Nenhum lançamento registrado.'}</p>}
      {!!entries.length && <ul className="wallet-list" aria-label="Lançamentos">{entries.map(entry => {
        const badge = entryStatusBadge(entry, today);
        return <li key={entry.operation.id}>
          <button type="button" data-entry-series={entry.series?.id} className="ledger-row p-3 text-left" aria-expanded={selected === entry.operation.id}
            onClick={() => { selectMovement(undefined); movementOpener.current = null; showSeries(undefined); select(selected === entry.operation.id ? undefined : entry.operation.id); }}>
            <EntryIcon category={entry.operation.category} />
            <span className="min-w-0">
              <strong className="text-xs font-bold text-slate-100 block truncate">{entry.operation.description}</strong>
              <span className="block text-[11px] text-slate-400 mt-0.5 truncate">{entry.operation.category} · Vence em {brDate(entry.operation.dueDate)}</span>
            </span>
            <span className="ledger-amount-col text-right">
              <span className={`block text-xs font-bold tabular-nums ${entry.cancelled ? 'text-slate-400 line-through' : isIncome(entry.operation.category) ? 'money-positive' : 'money-negative'}`}>
                {formatBRL(entry.operation.amount)}
              </span>
              <small className={`ledger-status-badge ${badge.tone}`}>
                {badge.label}
              </small>
            </span>
          </button>
        </li>;
      })}</ul>}
      {closedWithoutEntries.length > 0 && <section className="wallet-card" aria-label="Recorrências encerradas">
        <h3>Recorrências encerradas</h3>
        {closedWithoutEntries.map(item => <button key={item.seriesId} type="button" onClick={() => { select(undefined); showSeries(item.seriesId); }}>
          Ver recorrência · {item.description}
        </button>)}
      </section>}
      {!transfersOnly && detail && <EntryDetails onClose={closeEntry}
        movement={activeOccurrence && activeMovement?.entry.id === selected ? activeMovement : undefined}
        onSeries={() => showSeries(entrySeries?.seriesId)} seriesType={entrySeries ? entrySeries.mode === 'installments' ? 'Parcelamento' : 'Recorrência' : undefined} onMetas={onMetas} key={[detail.operation.id, detail.cancelled, detail.settlement?.operation.id, detail.settlement?.reversed].join(':')}
        entry={detail} history={record?.operations ?? []} today={today} locked={locked} occurrenceFocusRequest={occurrenceFocusRequest}
        modal={!detail.series && !busy && !attempt && !feedback?.error}
        submit={draft => submit(draft, !detail.series && !feedback?.error)} />}
      {!transfersOnly && focusedSeries && <SeriesDetails key={focusedSeries.seriesId} wallet={projected} today={today}
        series={focusedSeries} entryId={selected} locked={locked} submit={submit} selectEntry={id => {
          selectMovement(undefined);
          select(id);
          requestOccurrenceFocus(request => request + 1);
        }}
        onClose={() => { showSeries(undefined); document.querySelector<HTMLElement>('[data-see-series], #ledger-title')?.focus(); }} />}
      {!!movements.length && <section className="wallet-card" aria-labelledby="movements-title">
        <div className="flex items-center justify-between gap-2">
          <h3 id="movements-title" className="text-xs font-bold uppercase tracking-wider text-slate-400">Movimentações realizadas</h3>
          <span className="text-[11px] text-slate-400 tabular-nums">{movements.length}</span>
        </div>
        <ul className="wallet-audit">{movements.map(m => {
          const goal = m.goalId && goalNames.get(m.goalId);
          const linkedOccurrence = projected.findEntry(m.entry.id)?.series;
          const seriesLabel = linkedOccurrence && (linkedOccurrence.total ? 'Parcelamento' : 'Recorrência');
          const description = [brDate(m.operation.effectiveDate), seriesLabel, goal && `Meta: ${goal}`,
            projected.opening && m.operation.effectiveDate < projected.opening.referenceDate && 'Fora da apuração']
            .filter(Boolean).join(' · ');
          return <li key={m.operation.id}>
            <MovementRow label={`${movementLabel(m)} · ${m.entry.description}`} description={description}
              amount={movementValue(m)} dialog={!linkedOccurrence}
              expanded={linkedOccurrence ? selected === m.entry.id && selectedMovement === m.operation.id : undefined}
              tone={m.undone || m.effect === 0 ? 'text-slate-400' : m.effect > 0 ? 'money-positive' : 'money-negative'}
              onClick={event => {
                selectMovement(m.operation.id);
                if (!linkedOccurrence) return;
                movementOpener.current = event.currentTarget;
                showSeries(undefined);
                select(m.entry.id);
                requestOccurrenceFocus(request => request + 1);
              }} />
          </li>;
        })}</ul>
      </section>}
      {loaded && (reserveRows.length > 0 || transfersOnly) && <section className="wallet-card" aria-labelledby="transfer-history-title">
        <h3 id="transfer-history-title">{transfersOnly ? 'Histórico filtrado' : 'Movimentações da reserva e das metas'}</h3>
        {reserveRows.length === 0 && <p className="wallet-feedback">Nenhuma transferência interna para estes filtros.</p>}
        <ul className="wallet-audit">{reserveRows.map(row => <li key={row.id}>
          <MovementRow label={row.label} description={[brDate(row.date), row.goal,
            row.internal && [row.origin, row.destination].filter(Boolean).join(' → ')].filter(Boolean).join(' · ')}
            amount={row.amount === undefined ? undefined : formatBRL(row.amount)}
            dialog onClick={() => selectMovement(row.id)} />
        </li>)}</ul>
      </section>}
      {activeMovement && !activeOccurrence && <MovementDetails title={movementLabel(activeMovement)}
        description={activeMovement.entry.description} date={activeMovement.operation.effectiveDate}
        amount={movementValue(activeMovement)} onClose={() => selectMovement(undefined)}>
        <MovementIdentifiers movement={activeMovement} history={record?.operations ?? []} />
      </MovementDetails>}
      {activeReserveRow && <MovementDetails title={activeReserveRow.label} description={activeReserveRow.goal}
        date={activeReserveRow.date} amount={activeReserveRow.amount === undefined ? undefined : formatBRL(activeReserveRow.amount)}
        origin={activeReserveRow.origin} destination={activeReserveRow.destination} onClose={() => selectMovement(undefined)}>
        <p>Operação {activeReserveRow.id}</p>
        {activeReserveRow.goalId && <p>Meta {activeReserveRow.goalId}</p>}
      </MovementDetails>}
    </section>}
  </>;
}
