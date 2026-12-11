import {FinancialHelp, OriginalCloseButton, OriginalDetailDialog} from '../../../app/LegacyPresentation';
import {ChevronRight, CircleDollarSign, Goal as GoalIcon, Plus, RefreshCw} from 'lucide-react';
import {useEffect, useLayoutEffect, useRef, useState, type FormEvent} from 'react';
import {formatBRL, parseBRLCents, subtractCents} from '../../../shared/money/money.ts';
import {formatBrazilianDate, parseBrazilianDate} from '../../../shared/dates/civil-date.ts';
import type {Goal} from '../domain/reserve.ts';
import {reserveTransferLabels} from './wallet-views.ts';
import {expenseCategories, isIncome, isReserveOperation, projectWallet, requiresCurrentDate,
  type WalletOperation} from '../domain/wallet.ts';
import {applyWalletOperation, validateWalletAttempt, validateWalletConfirmation, validateWalletRecovery,
  walletAttemptStatus, type WalletAttempt, type WalletStore} from '../application/wallet-store.ts';
import type {UserContext} from '../application/read-sample.ts';

type View = ReturnType<typeof validateWalletRecovery>;
type Projection = ReturnType<typeof projectWallet>;
const moneyInput = (amount: number) => formatBRL(amount).replace('R$ ', '').replaceAll('.', '');
const formTitles = {
  ...reserveTransferLabels, create: 'Nova meta', edit: 'Editar meta',
  complete: 'Concluir meta', cancel: 'Cancelar meta', purchase: 'Pagar com a meta',
  linked: 'Operação do lançamento', details: 'Detalhes da meta',
} as const;
type Mode = keyof typeof formTitles;

const statusLabels = {active: 'Ativa', completed: 'Concluída', cancelled: 'Cancelada'};
const sources = {free: 'Saldo livre', reserve: 'Reserva geral', goal: 'Meta vinculada',
  expense: 'Pagamento do lançamento', reversal: 'Reversão da baixa'};
const percent = new Intl.NumberFormat('pt-BR', {maximumFractionDigits: 2});
const errorText = (error: unknown) => error instanceof Error ? error.message : 'Armazenamento indisponível.';

function operationLabel(operation: WalletOperation) {
  switch (operation.kind) {
    case 'reserve-transfer': return reserveTransferLabels[operation.transfer];
    case 'goal-create': return 'Criar meta';
    case 'goal-edit': return 'Editar meta';
    case 'goal-close': return operation.status === 'completed' ? 'Concluir meta' : 'Cancelar meta';
    case 'goal-pay': return 'Pagar com meta';
    case 'reverse': return operation.reason === 'estorno' ? 'Estorno' : 'Reembolso';
    default: return 'Operação da carteira';
  }
}

function Balances({wallet}: {wallet: Projection}) {
  return <dl className="wallet-summary reserve-balances">
    <div><dt>Saldo livre</dt><dd>{formatBRL(wallet.balance)}</dd></div>
    <div className="reserve-feature"><dt><CircleDollarSign size={16} aria-hidden="true" /> Reserva geral</dt><dd>{formatBRL(wallet.reserve)}</dd></div>
    <div><dt>Guardado em metas</dt><dd>{formatBRL(wallet.savedInGoals)}</dd></div>
    <div><dt>Saldo total</dt><dd>{formatBRL(wallet.patrimony)}</dd></div>
  </dl>;
}

function GoalFields({goal}: {goal?: Goal}) {
  return <>
    <label>Nome da meta<input name="name" required defaultValue={goal?.name} /></label>
    <label>Alvo em reais<input name="target" required inputMode="decimal" defaultValue={goal && moneyInput(goal.target)} /></label>
    <label>Prazo opcional<input name="dueDate" type="date" defaultValue={goal?.dueDate} /></label>
  </>;
}

export function ReservePanel({context, entryId, openStore, getToday, onWallet}: {
  context: UserContext; entryId?: string; openStore: () => Promise<WalletStore>; getToday: () => string; onWallet: () => void;
}) {
  const [snapshot, setSnapshot] = useState<View>();
  const [reviewId, setReviewId] = useState<string>();
  const [mode, setMode] = useState<Mode>(entryId ? 'linked' : 'save');
  const [formOpen, setFormOpen] = useState(Boolean(entryId));
  const [cycles, setCycles] = useState(0);
  const [feedback, setFeedback] = useState<{text: string; error?: boolean}>();
  const [validationError, setValidationError] = useState('');
  const [busy, setBusy] = useState(false);
  const current = useRef<WalletStore | undefined>(undefined);
  const known = useRef<View['record']>(undefined);
  const running = useRef(false);
  const lastAttempt = useRef<WalletAttempt | undefined>(undefined);
  const [notice, setNotice] = useState('');
  const reviewHeading = useRef<HTMLHeadingElement>(null);
  const operationOpener = useRef<HTMLElement | null>(null);
  const validationRef = useRef<HTMLParagraphElement>(null);
  const formError = useRef<HTMLParagraphElement>(null);
  const restoreFocus = useRef(false);
  const heading = useRef<HTMLHeadingElement>(null);
  const today = getToday();
  const attempt = snapshot?.attempt;
  const reserveAttempt = attempt && isReserveOperation(attempt.operation) ? attempt : undefined;

  useEffect(() => {
    let active = true;
    let connection: WalletStore | undefined;
    async function load() {
      try {
        connection = await openStore();
        if (!active) return;
        const view = validateWalletRecovery(await connection.recover(context), context.userId, known.current);
        if (!active) return;
        current.current = connection;
        known.current = view.record;
        const observed = lastAttempt.current;
        const next = view.attempt;
        if (observed && observed.operation.id !== next?.operation.id) {
          const state = walletAttemptStatus(view.record, observed);
          const found = view.record?.operations.some(operation => operation.id === observed.operation.id);
          setNotice(state === 'confirmed' ? 'A tentativa anterior foi confirmada. A movimentação consta no histórico.' :
            found ? 'Há uma divergência entre a tentativa anterior e o histórico.' :
              'A tentativa anterior não está mais pendente. Nenhuma movimentação dessa tentativa consta no histórico.');
        }
        if (next) setFormOpen(false);
        lastAttempt.current = next;
        setSnapshot(view);
      } catch (error) {
        if (active) {
          setSnapshot(undefined);
          setNotice('');
          setFeedback({text: errorText(error), error: true});
        }
      } finally {
        if (!active || connection !== current.current) connection?.close();
      }
    }
    void load();
    return () => { active = false; current.current = undefined; connection?.close(); };
  }, [context, cycles, openStore]);

  const state = snapshot && reserveAttempt && walletAttemptStatus(snapshot.record, reserveAttempt);
  const attemptId = reserveAttempt?.operation.id;
  useLayoutEffect(() => {
    if (attemptId) reviewHeading.current?.focus();
    else if (snapshot && restoreFocus.current) {
      restoreFocus.current = false;
      const opener = operationOpener.current;
      if (opener?.isConnected && !opener.matches(':disabled')) opener.focus();
      else heading.current?.focus();
    }
  }, [attemptId, state, Boolean(snapshot)]);
  useEffect(() => { if (feedback?.error) formError.current?.focus(); }, [feedback]);
  useEffect(() => { if (validationError) validationRef.current?.focus(); }, [validationError]);

  function refresh() {
    setSnapshot(undefined);
    setCycles(n => n + 1);
  }

  function consult() {
    if (running.current) return;
    setFeedback(undefined);
    setNotice('');
    refresh();
  }

  async function act(action: 'prepare' | 'confirm' | 'dismiss', request: WalletAttempt) {
    const connection = current.current;
    if (!connection || running.current) return;
    running.current = true;
    setBusy(true);
    setFeedback(undefined);
    try {
      if (action === 'prepare') {
        await connection.prepare(context, request, getToday);
        setReviewId(request.operation.id);
      } else if (action === 'confirm') {
        const response = await connection.confirm(context, request, getToday);
        known.current = validateWalletConfirmation(response.record, request, known.current);
        await connection.dismiss(context, request);
        setFeedback({text: response.alreadyConfirmed ? 'A operação já estava confirmada.' : 'Operação confirmada.'});
        restoreFocus.current = true;
        setReviewId(undefined);
        lastAttempt.current = undefined;
        setFormOpen(false);
      } else {
        const outcome = await connection.dismiss(context, request);
        setFeedback({text: outcome === 'confirmed' ? 'A movimentação já confirmada permanece no histórico.' : 'Tentativa descartada.'});
        restoreFocus.current = true;
        setReviewId(undefined);
        lastAttempt.current = undefined;
      }
    } catch (error) {
      setFeedback({text: errorText(error), error: true});
    } finally {
      refresh();
      running.current = false;
      setBusy(false);
    }
  }

  const history = snapshot?.record?.operations ?? [];
  const wallet = snapshot && projectWallet(history);
  const linked = entryId ? wallet?.findEntry(entryId) : undefined;
  const linkedGoal = wallet?.goals.find(goal => goal.id === linked?.settlement?.goalId);
  const linkedRefund = Boolean(linkedGoal && linked?.settlement);
  const active = wallet?.goals.filter(goal => goal.status === 'active') ?? [];
  const locked = busy || !wallet || Boolean(attempt);
  const expired = reserveAttempt && requiresCurrentDate(reserveAttempt.operation) &&
    'effectiveDate' in reserveAttempt.operation && reserveAttempt.operation.effectiveDate !== today;

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (locked || !snapshot || mode === 'details') return;
    const data = new FormData(event.currentTarget);
    const get = (field: string) => String(data.get(field) ?? '');
    const uuid = () => crypto.randomUUID();
    const id = uuid();
    const effectiveDate = getToday();
    const goalId = get('goalId');
    try {
      let input: unknown;
      if (mode === 'create' || mode === 'edit') {
        input = {id, kind: mode === 'create' ? 'goal-create' : 'goal-edit', effectiveDate,
          goalId: mode === 'create' ? uuid() : goalId, name: get('name'), target: parseBRLCents(get('target')),
          dueDate: get('dueDate') || undefined};
      } else if (mode === 'complete' || mode === 'cancel') {
        input = {id, kind: 'goal-close', effectiveDate, goalId, status: mode === 'complete' ? 'completed' : 'cancelled',
          destination: get('destination') || undefined};
      } else if (mode === 'purchase') {
        const amount = parseBRLCents(get('amount'));
        input = {id, kind: 'goal-pay', effectiveDate, goalId, amount,
          entry: {id: uuid(), kind: 'entry', category: get('category'), description: get('description'), amount, dueDate: effectiveDate}};
      } else if (mode === 'linked' && linked) {
        if (linkedRefund && linked.settlement) {
          input = {id, kind: 'reverse', effectiveDate: parseBrazilianDate(get('refundDate')),
            settlementId: linked.settlement.operation.id, reason: get('reason'), amount: parseBRLCents(get('amount')),
            goalDestination: linkedGoal?.status === 'active' ? 'goal' : get('destination')};
        } else {
          input = {id, kind: 'goal-pay', effectiveDate, goalId, entryId: linked.operation.id, amount: linked.operation.amount};
        }
      } else if (mode !== 'linked') {
        input = {id, kind: 'reserve-transfer', transfer: mode, effectiveDate,
          goalId: goalId || undefined, amount: parseBRLCents(get('amount'))};
      }
      const request = validateWalletAttempt({ownerId: context.userId, schemaVersion: 2, operation: input,
        expectedRevision: snapshot.record?.revision ?? 0, submittedOn: effectiveDate}, context.userId);
      applyWalletOperation(context, snapshot.record, request.operation, request.expectedRevision, effectiveDate);
      setFormOpen(false);
      void act('prepare', request);
    } catch (error) { setValidationError(errorText(error)); }
  }

  const [selectedGoal, selectGoal] = useState('');
  const goal = active.find(item => item.id === selectedGoal);
  const requiresGoal = ['edit', 'complete', 'cancel', 'purchase', 'contribute', 'allocate', 'return-to-reserve'].includes(mode) ||
    (mode === 'linked' && !linkedRefund);
  const selected = wallet?.goals.find(item => item.id === selectedGoal);
  const closing = mode === 'complete' || mode === 'cancel';
  const linkedUnavailable = mode === 'linked' && (!linked || linked.cancelled || isIncome(linked.operation.category) ||
    (linked.settlement && (!linkedRefund || linked.settlement.reversed >= linked.operation.amount)));
  const details = snapshot?.details;
  const modalTitle = mode === 'details' ? selected?.name ?? formTitles.details :
    mode === 'linked' ? linkedRefund ? 'Estornar ou reembolsar baixa' : 'Quitar lançamento com meta' : formTitles[mode];

  function openOperation(nextMode: Mode, goalId = '') {
    if (!formOpen && document.activeElement instanceof HTMLElement) operationOpener.current = document.activeElement;
    setMode(nextMode);
    selectGoal(goalId);
    setValidationError('');
    setFormOpen(true);
  }

  return <div className="reserve-panel">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <h2 className="visible-screen-title" tabIndex={-1} ref={heading}>Reserva e Metas</h2>
      <button type="button" className="compact-action inline-flex items-center gap-1.5" disabled={busy} onClick={consult}>
        <RefreshCw size={12} aria-hidden="true" />
        <span>Consultar dados atuais</span>
      </button>
    </div>
    <section className="wallet-card" aria-labelledby="reserve-general-title">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <CircleDollarSign size={18} aria-hidden="true" />
          <h3 id="reserve-general-title">Reserva geral</h3>
        </div>
        <FinancialHelp title="Reserva geral">É o dinheiro que você separou do saldo livre, sem vincular a uma meta.
          Guardar ou retirar dinheiro muda onde ele está, mas mantém o saldo total.</FinancialHelp>
      </div>
      {wallet ? <p className="text-xl font-bold tabular-nums" data-testid="reserve-total">{formatBRL(wallet.reserve)}</p>
        : <p role="status">{feedback?.error ? 'Dados indisponíveis.' : 'Carregando saldos…'}</p>}
      <div className="wallet-actions">
        <button type="button" disabled={locked} onClick={() => openOperation('save')}>Guardar</button>
        <button type="button" disabled={locked} onClick={() => openOperation('withdraw')}>Retirar</button>
      </div>
    </section>

    {feedback && <p className={feedback.error ? 'wallet-error operation-feedback' : 'wallet-feedback operation-feedback'} role={feedback.error ? 'alert' : 'status'}
      ref={formError} tabIndex={-1}>{feedback.text}</p>}
    {notice && <p className="wallet-feedback operation-feedback" role="status">{notice}</p>}

    {attempt && !reserveAttempt && <section className="wallet-card">
      <p role="status">Há uma tentativa da Carteira. Revise a operação em sua tela de origem.</p>
      <button onClick={onWallet}>Revisar na Carteira</button>
    </section>}

    {reserveAttempt && details && <section className="wallet-card" aria-label="Revisão da operação de reserva">
      <h2 ref={reviewHeading} tabIndex={-1}>{reviewId === attemptId ? 'Revisar operação' : 'Recuperar operação'}</h2>
      <p>{operationLabel(reserveAttempt.operation)} · {formatBrazilianDate(reserveAttempt.submittedOn)}</p>
      <p className="text-xs text-slate-400">ID da operação <code>{reserveAttempt.operation.id}</code></p>
      {details.goal && <p>Meta {details.goal.name} · {formatBRL(details.goal.balance)} após a operação</p>}
      {(reserveAttempt.operation.kind === 'goal-create' || reserveAttempt.operation.kind === 'goal-edit') &&
        <p>Alvo {formatBRL(reserveAttempt.operation.target)}
          {reserveAttempt.operation.dueDate && ` · Prazo ${formatBrazilianDate(reserveAttempt.operation.dueDate)}`}</p>}
      {details.movement && <dl className="wallet-summary">
        <div><dt>Origem</dt><dd>{sources[details.movement.origin]}</dd></div>
        <div><dt>Destino</dt><dd>{details.movement.destination ? sources[details.movement.destination] : 'Sem transferência'}</dd></div>
        <div><dt>{reserveAttempt.operation.kind === 'goal-close' ? 'Saldo residual' : 'Valor movimentado'}</dt>
          <dd>{formatBRL(details.movement.amount)}</dd></div>
      </dl>}
      {details.entry && <p>Lançamento {details.entry.description} · {details.entry.category} · {formatBRL(details.entry.amount)} · <code>{details.entry.id}</code></p>}
      {details.settlement && <p>Baixa original de {formatBrazilianDate(details.settlement.effectiveDate)} · <code>{details.settlement.id}</code></p>}
      {'effectiveDate' in reserveAttempt.operation && <p>Data efetiva {formatBrazilianDate(reserveAttempt.operation.effectiveDate)}</p>}
      <p role="status">{state === 'confirmed' ? 'A operação já consta no histórico.' : state === 'conflict'
        ? 'A carteira mudou. Consulte os dados atuais antes de formular outra operação.'
        : expired ? 'A data mudou. Descarte a tentativa e revise uma nova operação.'
        : 'Aguardando confirmação explícita.'}</p>
      {details.after && (state === 'confirmed' || (state === 'pending' && !expired)) &&
        <><h3>{state === 'confirmed' ? 'Saldos na confirmação' : 'Saldos após a operação'}</h3><Balances wallet={details.after} /></>}
      <div className="wallet-actions">
        {state === 'pending' && !expired && <button className="wallet-carmim" disabled={busy}
          onClick={() => void act('confirm', reserveAttempt)}>Confirmar operação</button>}
        <button disabled={busy} onClick={() => void act('dismiss', reserveAttempt)}>
          {state === 'confirmed' ? 'Concluir recuperação' : 'Descartar tentativa'}
        </button>
      </div>
    </section>}

    {wallet && entryId && !formOpen && !attempt && !linkedUnavailable &&
      <button type="button" onClick={() => openOperation('linked')}>Continuar operação do lançamento</button>}

    {wallet && formOpen && !attempt && (
      <OriginalDetailDialog onClose={() => setFormOpen(false)} label={modalTitle}>
        <div className="flex items-center justify-between gap-2">
          <h2 data-detail-title tabIndex={-1}>{modalTitle}</h2>
          <OriginalCloseButton onClose={() => setFormOpen(false)} />
        </div>
        {mode === 'details' && selected ? <>
          <dl className="wallet-summary">
            <div><dt>Situação</dt><dd>{statusLabels[selected.status]}</dd></div>
            <div><dt>Saldo da meta</dt><dd>{formatBRL(selected.balance)}</dd></div>
            <div><dt>Alvo</dt><dd>{formatBRL(selected.target)}</dd></div>
            {selected.dueDate && <div><dt>Prazo</dt><dd>{formatBrazilianDate(selected.dueDate)}</dd></div>}
          </dl>
          {selected.status === 'active' && <div className="goal-modal-actions">
            {(['contribute', 'allocate', 'return-to-reserve', 'purchase', 'edit', 'complete', 'cancel'] as const).map(action =>
              <button type="button" key={action}
                disabled={locked || ((action === 'purchase' || action === 'return-to-reserve') && selected.balance === 0) ||
                  (action === 'allocate' && wallet.reserve === 0) || (action === 'contribute' && wallet.balance <= 0)}
                onClick={() => openOperation(action, selected.id)}>{formTitles[action]}</button>)}
          </div>}
        </> : <form key={mode} data-mode={mode} onSubmit={submit}>
          {selected && <p>Meta: <strong>{selected.name}</strong></p>}
          <fieldset disabled={locked} className="wallet-form">
            {mode === 'linked' && !linkedRefund &&
              <label>Meta<select name="goalId" required value={selectedGoal} onChange={e => selectGoal(e.target.value)}>
                <option value="">Selecione uma meta ativa</option>
                {active.map(item => <option key={item.id} value={item.id}>{item.name} · {formatBRL(item.balance)}</option>)}
              </select></label>}
            {requiresGoal && mode !== 'linked' && <input type="hidden" name="goalId" value={selectedGoal} />}
            {mode === 'linked' && linked && <p>{linked.operation.description} · {formatBRL(linked.operation.amount)}</p>}
            {linkedUnavailable && <p role="alert">Lançamento indisponível para esta operação.</p>}
            {mode === 'create' && <GoalFields />}
            {mode === 'edit' && goal && <GoalFields key={goal.id} goal={goal} />}
            {closing && goal && <p>Saldo restante: {formatBRL(goal.balance)}.</p>}
            {((closing && Boolean(goal?.balance)) || (mode === 'linked' && linkedRefund && linkedGoal?.status !== 'active')) &&
              <label>Destino do valor<select name="destination" required defaultValue="">
                <option value="">Escolha o destino</option><option value="reserve">Reserva geral</option><option value="free">Saldo livre</option>
              </select></label>}
            {mode === 'purchase' && <>
              <label>Descrição<input name="description" required /></label>
              <label>Pilar<select name="category">{expenseCategories.map(category => <option key={category}>{category}</option>)}</select></label>
            </>}
            {mode === 'linked' && linkedRefund && linked?.settlement && <>
              <p>Disponível para reversão {formatBRL(subtractCents(linked.operation.amount, linked.settlement.reversed))}</p>
              <label>Motivo<select name="reason"><option value="reembolso">Reembolso</option><option value="estorno">Estorno</option></select></label>
              <label>Data da reversão<input name="refundDate" required defaultValue={formatBrazilianDate(today)} inputMode="numeric" /></label>
            </>}
            {(['purchase', 'save', 'withdraw', 'contribute', 'allocate', 'return-to-reserve'].includes(mode) ||
              (mode === 'linked' && linkedRefund)) && <label>Valor em reais<input name="amount" required inputMode="decimal" /></label>}
            {validationError && <p ref={validationRef} tabIndex={-1} className="wallet-error" role="alert">{validationError}</p>}
            <div className="wallet-actions">
              {selected && mode !== 'linked' && <button type="button" onClick={() => openOperation('details', selected.id)}>Voltar à meta</button>}
              <button className="wallet-carmim" type="submit" disabled={Boolean(linkedUnavailable) || (requiresGoal && !goal)}>
                Revisar operação
              </button>
            </div>
          </fieldset>
        </form>}
      </OriginalDetailDialog>
    )}

    {wallet && <section className="goals-heading">
      <div className="flex items-center justify-between gap-2 px-1">
        <div className="flex items-center gap-1">
          <h3>Metas ({wallet.goals.length})</h3>
          <FinancialHelp title="Metas">Uma meta separa dinheiro para um objetivo. O progresso compara quanto
            você guardou com o valor do objetivo. Você pode guardar dinheiro do saldo livre, transferir da
            reserva ou pagar uma despesa com o saldo da meta.</FinancialHelp>
        </div>
        <button type="button" data-testid="reserve-new-goal" className="wallet-carmim inline-flex items-center gap-1.5" disabled={locked}
          onClick={() => openOperation('create')}><Plus size={15} aria-hidden="true" /> Nova meta</button>
      </div>
      {!wallet.goals.length && <div className="wallet-card"><p className="wallet-feedback">Nenhuma meta cadastrada.</p></div>}
      <ul className="reserve-goals reserve-goals-clickable">{wallet.goals.map(item => <li className="bg-slate-900 rounded-3xl border border-pearl-border shadow-xs" key={item.id}>
        <button type="button" className="goal-card-button space-y-3" aria-haspopup="dialog"
          aria-label={`Detalhes da meta ${item.name}`} onClick={() => openOperation('details', item.id)}>
          <span className="flex items-center justify-between gap-2">
            <span className="flex items-center space-x-2.5 min-w-0">
              <span className="w-10 h-10 rounded-2xl flex items-center justify-center bg-emerald-950/80 money-positive shrink-0"><GoalIcon size={18} aria-hidden="true" /></span>
              <span className="min-w-0">
                <strong className="text-xs font-bold text-slate-100 block break-words">{item.name}</strong>
                {item.dueDate && <small className="text-[11px] text-slate-400">Prazo · {formatBrazilianDate(item.dueDate)}</small>}
              </span>
            </span>
            <span className="shrink-0 flex items-center gap-1 text-[10px] font-bold text-slate-300">
              {statusLabels[item.status]} <ChevronRight size={14} aria-hidden="true" />
            </span>
          </span>
          <span className="flex flex-wrap items-center justify-between gap-2 bg-slate-800/60 p-3 rounded-2xl text-xs tabular-nums">
            <span><strong className="text-white">{formatBRL(item.balance)}</strong> de {formatBRL(item.target)}</span>
            <strong className="money-positive">{percent.format(item.balance / item.target * 100)}%</strong>
          </span>
          <progress aria-label={`Progresso de ${item.name}`} max={item.target} value={Math.min(item.balance, item.target)} />
        </button>
      </li>)}</ul>
    </section>}
  </div>;
}
