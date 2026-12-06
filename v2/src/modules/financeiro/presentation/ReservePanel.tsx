import {useEffect, useRef, useState, type FormEvent} from 'react';
import {formatBRL, parseBRLCents, subtractCents} from '../../../shared/money/money.ts';
import {formatBrazilianDate, parseBrazilianDate} from '../../../shared/dates/civil-date.ts';
import {projectBudget} from '../domain/budget.ts';
import {reserveIndicator, reserveLabels, type Goal} from '../domain/reserve.ts';
import {expenseCategories, isIncome, isReserveOperation, projectWallet, requiresCurrentDate,
  type WalletOperation} from '../domain/wallet.ts';
import {applyWalletOperation, validateWalletAttempt, validateWalletConfirmation, validateWalletRecovery,
  walletAttemptStatus, type WalletAttempt, type WalletStore} from '../application/wallet-store.ts';
import type {UserContext} from '../application/read-sample.ts';

type View = ReturnType<typeof validateWalletRecovery>;
type Projection = ReturnType<typeof projectWallet>;
const moneyInput = (amount: number) => formatBRL(amount).replace('R$ ', '').replaceAll('.', '');
const statusLabels = {active: 'Ativa', completed: 'Concluída', cancelled: 'Cancelada'};
const sources = {free: 'Saldo livre', reserve: 'Reserva geral', goal: 'Meta vinculada',
  expense: 'Pagamento do lançamento', reversal: 'Reversão da baixa'};
const percent = new Intl.NumberFormat('pt-BR', {maximumFractionDigits: 2});
const errorText = (error: unknown) => error instanceof Error ? error.message : 'Armazenamento indisponível.';

function operationLabel(operation: WalletOperation) {
  switch (operation.kind) {
    case 'reserve-transfer': return reserveLabels[operation.transfer];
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
    <div><dt>Reserva geral</dt><dd>{formatBRL(wallet.reserve)}</dd></div>
    <div><dt>Guardado em metas</dt><dd>{formatBRL(wallet.savedInGoals)}</dd></div>
    <div><dt>Patrimônio total</dt><dd>{formatBRL(wallet.patrimony)}</dd></div>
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
  const [mode, setMode] = useState(entryId ? 'linked' : 'save');
  const [month, setMonth] = useState(() => getToday().slice(0, 7));
  const [cycles, setCycles] = useState(0);
  const [feedback, setFeedback] = useState<{text: string; error?: boolean}>();
  const [busy, setBusy] = useState(false);
  const current = useRef<WalletStore | undefined>(undefined);
  const known = useRef<View['record']>(undefined);
  const running = useRef(false);
  const lastAttempt = useRef<WalletAttempt | undefined>(undefined);
  const [notice, setNotice] = useState('');
  const reviewHeading = useRef<HTMLHeadingElement>(null);
  const reviewTrigger = useRef<HTMLButtonElement>(null);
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
  useEffect(() => {
    if (attemptId) reviewHeading.current?.focus();
    else if (snapshot && restoreFocus.current) {
      restoreFocus.current = false;
      (reviewTrigger.current ?? heading.current)?.focus();
    }
  }, [attemptId, state, Boolean(snapshot)]);
  useEffect(() => { if (feedback?.error) formError.current?.focus(); }, [feedback]);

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
  const linked = wallet?.entries.find(item => item.operation.id === entryId);
  const linkedGoal = wallet?.goals.find(goal => goal.id === linked?.settlement?.goalId);
  const linkedRefund = Boolean(linkedGoal && linked?.settlement);
  const active = wallet?.goals.filter(goal => goal.status === 'active') ?? [];
  const locked = busy || !wallet || Boolean(attempt);
  const expired = reserveAttempt && requiresCurrentDate(reserveAttempt.operation) &&
    'effectiveDate' in reserveAttempt.operation && reserveAttempt.operation.effectiveDate !== today;

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (locked || !snapshot) return;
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
      } else if (mode === 'close') {
        input = {id, kind: 'goal-close', effectiveDate, goalId, status: get('status'), destination: get('destination') || undefined};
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
      void act('prepare', request);
    } catch (error) { setFeedback({text: errorText(error), error: true}); }
  }

  const [selectedGoal, selectGoal] = useState('');
  const goal = active.find(item => item.id === selectedGoal);
  const requiresGoal = ['edit', 'close', 'purchase', 'contribute', 'allocate', 'return-to-reserve'].includes(mode) ||
    (mode === 'linked' && !linkedRefund);
  const linkedUnavailable = mode === 'linked' && (!linked || linked.cancelled || isIncome(linked.operation.category) ||
    (linked.settlement && (!linkedRefund || linked.settlement.reversed >= linked.operation.amount)));
  let indicator: ReturnType<typeof reserveIndicator> | undefined;
  let indicatorError: string | undefined;
  try {
    if (wallet && month) indicator = reserveIndicator(wallet.reserveEvents, month, projectBudget(history, month, today).revenue);
  } catch (error) { indicatorError = errorText(error); }
  const details = snapshot?.details;
  return <div className="reserve-panel">
    <section className="wallet-card">
      <h2 tabIndex={-1} ref={heading}>Resumo patrimonial</h2>
      {wallet ? <Balances wallet={wallet} /> : <p role="status">{feedback?.error ? 'Dados indisponíveis.' : 'Carregando saldos…'}</p>}

    </section>
    {feedback && <p className={feedback.error ? 'wallet-error' : 'wallet-feedback'} role={feedback.error ? 'alert' : 'status'}
      ref={formError} tabIndex={-1}>{feedback.text}</p>}
    {notice && <p className="wallet-feedback" role="status">{notice}</p>}
    {attempt && !reserveAttempt && <section className="wallet-card">
      <p role="status">Há uma tentativa da Carteira. Revise a operação em sua tela de origem.</p>
      <button onClick={onWallet}>Revisar na Carteira</button>
    </section>}
    {reserveAttempt && details && <section className="wallet-card" aria-label="Revisão da operação de reserva">
      <h2 ref={reviewHeading} tabIndex={-1}>{reviewId === attemptId ? 'Revisar operação' : 'Recuperar operação'}</h2>
      <p>{operationLabel(reserveAttempt.operation)} · {formatBrazilianDate(reserveAttempt.submittedOn)}</p>
      <p>ID da operação <code>{reserveAttempt.operation.id}</code></p>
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
        {state === 'pending' && !expired && <button className="wallet-primary" disabled={busy}
          onClick={() => void act('confirm', reserveAttempt)}>Confirmar operação</button>}
        <button disabled={busy} onClick={() => void act('dismiss', reserveAttempt)}>
          {state === 'confirmed' ? 'Concluir recuperação' : 'Descartar tentativa'}
        </button>
      </div>
    </section>}
    <section className="wallet-card">
      <h2>Reserva líquida mensal</h2>
      <label>Mês de consulta<input type="month" value={month} disabled={busy} onChange={e => {
        setMonth(e.target.value);
        consult();
      }} /></label>
      <div className="wallet-actions"><button type="button" disabled={busy} onClick={consult}>Consultar dados atuais</button></div>
      {indicatorError && <p className="wallet-error" role="alert">{indicatorError}</p>}
      {wallet && <dl className="wallet-summary">
          <div><dt>Valor líquido</dt><dd>{indicator ? formatBRL(indicator.net) : '—'}</dd></div>
          <div><dt>Percentual efetivamente guardado</dt><dd>{indicator?.percentage === undefined
            ? 'Indisponível' : `${percent.format(indicator.percentage)}%`}</dd></div>
      </dl>}
    </section>
    {wallet && <>
      <section className="wallet-card">
        <h2>Movimentar ou configurar</h2>
        <form onSubmit={submit}>
          <fieldset disabled={locked} className="wallet-form">
            <label>Operação<select value={mode} onChange={e => { setMode(e.target.value); selectGoal(''); }}>
              {entryId && <option value="linked">{linkedRefund ? 'Estornar ou reembolsar baixa' : 'Quitar lançamento com meta'}</option>}
              {Object.entries(reserveLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
              <option value="create">Criar meta</option><option value="edit">Editar meta</option>
              <option value="close">Concluir ou cancelar meta</option><option value="purchase">Pagar compra com meta</option>
            </select></label>
            {requiresGoal && <label>Meta<select name="goalId" required value={selectedGoal} onChange={e => selectGoal(e.target.value)}>
              <option value="">Selecione uma meta ativa</option>
              {active.map(item => <option key={item.id} value={item.id}>{item.name} · {formatBRL(item.balance)}</option>)}
            </select></label>}
            {mode === 'linked' && linked && <p>{linked.operation.description} · {formatBRL(linked.operation.amount)}</p>}
            {linkedUnavailable && <p role="alert">Lançamento indisponível para esta operação.</p>}
            {mode === 'create' && <GoalFields />}
            {mode === 'edit' && goal && <GoalFields key={goal.id} goal={goal} />}
            {mode === 'close' && <label>Encerrar como<select name="status"><option value="completed">Concluída</option>
              <option value="cancelled">Cancelada</option></select></label>}
            {((mode === 'close' && Boolean(goal?.balance)) || (mode === 'linked' && linkedRefund && linkedGoal?.status !== 'active')) &&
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
            <button type="submit" ref={reviewTrigger} disabled={Boolean(linkedUnavailable) || (requiresGoal && !goal)}>
              Revisar operação
            </button>
          </fieldset>
        </form>
      </section>
      <section className="wallet-card">
        <h2>Metas</h2>
        {!wallet.goals.length && <p>Nenhuma meta cadastrada.</p>}
        <ul className="reserve-goals">{wallet.goals.map(item => <li key={item.id}>
          <h3>{item.name}</h3><p>{statusLabels[item.status]}{item.dueDate && ` · ${formatBrazilianDate(item.dueDate)}`}</p>
          <p>{formatBRL(item.balance)} de {formatBRL(item.target)} · {percent.format(item.balance / item.target * 100)}%</p>
          <progress aria-label={`Progresso de ${item.name}`} max={item.target} value={Math.min(item.balance, item.target)} />
        </li>)}</ul>
      </section>
      <section className="wallet-card">
        <h2>Histórico de reserva</h2>
        {!wallet.reserveEvents.length && <p>Nenhuma movimentação de reserva registrada.</p>}
        <ul className="wallet-audit">{[...wallet.reserveEvents].reverse().map(({operation, amount}) => <li key={operation.id}>
          {formatBrazilianDate(operation.effectiveDate)} · {operationLabel(operation)}
          {'goalId' in operation && operation.goalId && ` · ${wallet.goals.find(goal => goal.id === operation.goalId)?.name}`}
          {amount !== undefined && ` · ${formatBRL(amount)}`}
          {operation.kind === 'goal-close' && operation.destination && ` · ${sources[operation.destination]}`}
        </li>)}</ul>
      </section>
    </>}
  </div>;
}
