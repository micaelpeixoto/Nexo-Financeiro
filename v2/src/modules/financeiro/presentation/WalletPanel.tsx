import {SeriesCreateForm, SeriesList, SeriesReview} from './SeriesPanel.tsx';
import {useEffect, useLayoutEffect, useRef, useState, type FormEvent, type ReactNode} from 'react';
import {formatBRL, parseBRLCents, subtractCents} from '../../../shared/money/money.ts';
import {civilDate, formatBrazilianDate, parseBrazilianDate} from '../../../shared/dates/civil-date.ts';
import {
  runWalletConfirmation, matchWalletAttempt, walletOperationVersion, validateWalletAttempt, validateWalletConfirmation, validateWalletRecovery, walletAttemptStatus,
  type WalletAttempt, type WalletRecord, type WalletStore,
} from '../application/wallet-store.ts';
import {
  entryStatus, isIncome, isReserveOperation, isSeriesOperation, expenseCategories, incomeCategories, projectWallet, settlementTiming,
  type WalletCategory, type WalletEntry, type WalletOperation,
} from '../domain/wallet.ts';

export type WalletScreen = 'inicio' | 'extrato' | 'novo';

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
    <p>Informe o saldo existente no início da data de referência. As movimentações realizadas nesse mesmo dia também entram na apuração.</p>
    <label>Saldo inicial em reais<input name="amount" required inputMode="decimal" placeholder="0,00"
      defaultValue={opening ? formatBRL(opening.amount).replace('R$ ', '').replaceAll('.', '') : ''} /></label>
    <DateField label="Data de referência" initial={opening?.referenceDate ?? today} />
    {opening && <label className="wallet-checkbox"><input name="confirm" type="checkbox" required />
      Confirmo a alteração do saldo inicial</label>}
    <button className="wallet-primary" type="submit">Salvar saldo inicial</button>
  </WalletForm>;
}

function EntryForm({today, locked, submit}: {
  today: string; locked: boolean; submit: (draft: Draft) => void;
}) {
  return <section className="wallet-card" aria-labelledby="new-title">
    <h2 id="new-title" tabIndex={-1}>Novo lançamento</h2>
    <WalletForm locked={locked} submit={data => submit({
      kind: 'entry', category: data.get('category') as WalletCategory, description: String(data.get('description')),
      amount: parseBRLCents(String(data.get('amount'))), dueDate: parseBrazilianDate(String(data.get('date'))),
    })}>
      <label>Descrição<input name="description" required /></label>
      <label>Categoria<select name="category" required defaultValue="">
        <option value="" disabled>Selecione</option>
        <optgroup label="Recebimentos">{incomeCategories.map(c => <option key={c}>{c}</option>)}</optgroup>
        <optgroup label="Pilares">{expenseCategories.map(c => <option key={c}>{c}</option>)}</optgroup>
      </select></label>
      <label>Valor em reais<input name="amount" inputMode="decimal" placeholder="0,00" required /></label>
      <DateField label="Vencimento" initial={today} />
      <button className="wallet-primary" type="submit">Salvar lançamento</button>
    </WalletForm>
  </section>;
}

function EntryDetails({entry, history, today, locked, submit, onMetas}: {
  onMetas: (entryId?: string) => void; entry: WalletEntry; history: readonly WalletOperation[]; today: ReturnType<typeof todayLocal>;
  locked: boolean; submit: (draft: Draft) => void;
}) {
  const {operation, settlement} = entry;
  const [action, setAction] = useState<'settle' | 'reverse' | 'cancel' | 'undo'>();
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => { heading.current?.focus(); }, [operation.id]);
  const linksEntry = (o: WalletOperation) => ('entryId' in o && o.entryId === operation.id) ||
    (o.kind === 'goal-pay' && 'entry' in o && o.entry.id === operation.id);
  const settlements = history.filter(o => (o.kind === 'settle' || o.kind === 'goal-pay') && linksEntry(o)).map(o => o.id);
  const actions = history.filter(o => linksEntry(o) ||
    ('settlementId' in o && settlements.includes(o.settlementId)));
  return <section className="wallet-card" aria-label="Detalhes do lançamento">
    <h3 tabIndex={-1} ref={heading}>{operation.description}</h3>
    <p>{operation.category} · {entryStatus(entry, today)}{entry.series &&
      (entry.series.total ? ` · Parcela ${entry.series.ordinal} de ${entry.series.total}` : ` · Ocorrência ${entry.series.ordinal}`)}</p>
    <dl className="wallet-summary">
      <div><dt>Valor</dt><dd>{formatBRL(operation.amount)}</dd></div>
      <div><dt>Vencimento</dt><dd>{brDate(operation.dueDate)}</dd></div>
      {entry.series && <>
        <div><dt>ID da série</dt><dd>{entry.series.id}</dd></div>
        <div><dt>Vencimento nominal</dt><dd>{brDate(entry.series.nominalDate)}</dd></div>
        <div><dt>ID da ocorrência</dt><dd>{entry.operation.id}</dd></div>
      </>}
      {settlement && <>
        <div><dt>Data efetiva</dt><dd>{brDate(settlement.operation.effectiveDate)}</dd></div>
        <div><dt>Prazo</dt><dd>{settlementTiming(operation, settlement.operation.effectiveDate)}</dd></div>
      </>}
    </dl>
    <ul className="wallet-audit" aria-label="Histórico do lançamento">{actions.map(o => {
      const label = o.kind === 'settle' ? `${settlementTiming(operation, o.effectiveDate)} · ${brDate(o.effectiveDate)}` :
        o.kind === 'reverse' ? `${o.reason} · ${formatBRL(o.amount)} · ${brDate(o.effectiveDate)}` :
        o.kind === 'goal-pay' ? `Baixa financiada por meta · ${formatBRL(o.amount)} · ${brDate(o.effectiveDate)}` : o.kind === 'undo' ? 'Baixa desfeita' : 'Lançamento cancelado';
      return <li key={o.id}>{label}
        {entry.series && <span>Operação {o.id}{'settlementId' in o && ` · Baixa vinculada ${o.settlementId}`}
          {o.kind === 'goal-pay' && ` · Meta ${o.goalId}`}</span>}
      </li>;
    })}</ul>
    {!entry.cancelled && <div className="wallet-actions">
      {settlement ? <>
        {!settlement.goalId && !settlement.reversed && <button disabled={locked} onClick={() => setAction('undo')}>Desfazer baixa</button>}
        {settlement.reversed < operation.amount && <button disabled={locked} onClick={() => settlement.goalId ? onMetas(operation.id) : setAction('reverse')}>Estornar ou reembolsar</button>}
      </> : <>
        <button disabled={locked} onClick={() => setAction('settle')}>Dar baixa</button>
        {!isIncome(operation.category) && <button disabled={locked} onClick={() => onMetas(operation.id)}>Pagar com meta</button>}
        {!entry.series && <button disabled={locked} onClick={() => setAction('cancel')}>Cancelar pendência</button>}
      </>}
    </div>}
    {action === 'settle' && !settlement && !entry.cancelled &&
      <WalletForm locked={locked} submit={data => submit({kind: 'settle', entryId: operation.id, effectiveDate: parseBrazilianDate(String(data.get('date')))})}>
        <DateField label="Data efetiva da baixa" initial={today} />
        <button className="wallet-primary" type="submit">Confirmar baixa integral</button>
      </WalletForm>}
    {action === 'reverse' && settlement && settlement.reversed < operation.amount &&
      <WalletForm locked={locked} submit={data => submit({
        kind: 'reverse', settlementId: settlement.operation.id, reason: data.get('reason') === 'reembolso' ? 'reembolso' : 'estorno',
        amount: parseBRLCents(String(data.get('amount'))), effectiveDate: parseBrazilianDate(String(data.get('date'))),
      })}>
        <p>Disponível para reversão: {formatBRL(subtractCents(operation.amount, settlement.reversed))}</p>
        <label>Tipo<select name="reason"><option value="estorno">Estorno</option><option value="reembolso">Reembolso</option></select></label>
        <label>Valor em reais<input name="amount" inputMode="decimal" required /></label>
        <DateField label="Data efetiva da reversão" initial={today} />
        <button className="wallet-primary" type="submit">Confirmar reversão</button>
      </WalletForm>}
    {action === 'undo' && settlement && !settlement.reversed &&
      <WalletForm locked={locked} submit={() => submit({kind: 'undo', settlementId: settlement.operation.id})}>
        <p>O lançamento voltará a ficar pendente. A baixa permanecerá no histórico.</p>
        <button type="submit">Confirmar desfazer baixa</button>
      </WalletForm>}
    {action === 'cancel' && !settlement && !entry.cancelled &&
      <WalletForm locked={locked} submit={() => submit({kind: 'cancel', entryId: operation.id})}>
        <p>O registro será preservado como cancelado.</p>
        <button type="submit">Confirmar cancelamento</button>
      </WalletForm>}
    {action && <button disabled={locked} onClick={() => setAction(undefined)}>Fechar ação</button>}
  </section>;
}

export function WalletPanel({screen, openStore, onNavigate, context, onMetas, active: screenActive}: {
  context: import('../application/read-sample.ts').UserContext;
  active: boolean; onMetas: (entryId?: string) => void; screen: WalletScreen; openStore: () => Promise<WalletStore>; onNavigate: (screen: WalletScreen) => void;
}) {
  const [record, setRecord] = useState<WalletRecord>();
  const [selected, select] = useState<string>();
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
  const [attempt, setAttempt] = useState<WalletAttempt>();
  useEffect(() => {
    if (loaded && !busy && attempt && isSeriesOperation(attempt.operation)) attemptTitle.current?.focus();
  }, [loaded, busy, attempt]);
  useEffect(() => {
    if (!loaded || busy || attempt || !restoreFocus.current) return;
    restoreFocus.current = false;
    const origin = opener.current;
    if (origin?.isConnected && !origin.matches(':disabled') && origin.getClientRects().length) origin.focus();
    else document.querySelector<HTMLElement>('#series-picker, #ledger-title, #new-title')?.focus();
  }, [loaded, busy, attempt]);
  const [feedback, setFeedback] = useState<{text: string; error?: boolean; pending?: boolean}>();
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
            select(request.operation.id);
            onNavigate('extrato');
          }
          if (request.operation.kind === 'series-create') {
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

  function submit(draft: Draft) {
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
    void dispatch(request, true);
  }

  const projected = projectWallet(loaded ? record?.operations ?? [] : []);
  const detail = selected ? projected.findEntry(selected) : undefined;
  const recovery = loaded && attempt ? walletAttemptStatus(record, attempt) : undefined;
  let recoveryDateError: string | undefined;
  if (recovery === 'pending' && details?.series && 'reviewedOn' in details.series.operation) {
    try { details.series.before.seriesReview(details.series.operation, today); }
    catch (error) { recoveryDateError = message(error); }
  }
  const initialSeriesReview = recovery === 'pending' && Boolean(details?.series) && attempt?.operation.id === reviewId;
  const locked = !loaded || busy || Boolean(attempt);

  return <>
    {feedback && <p className={feedback.error ? 'wallet-error' : 'wallet-feedback'}
      role={feedback.error ? 'alert' : 'status'}>{feedback.text}</p>}
    {recovery && attempt && isReserveOperation(attempt.operation) && !busy &&
      <section className="wallet-card"><p role="status">Há uma tentativa da tela Reserva e Metas.</p>
        <button type="button" onClick={() => onMetas()}>Revisar em Metas</button></section>}
    {recovery && attempt && !isReserveOperation(attempt.operation) && details && !busy && <section className="wallet-card" aria-labelledby={initialSeriesReview ? 'series-review-title' : 'wallet-attempt-title'}>
      <h2 id={initialSeriesReview ? 'series-review-title' : 'wallet-attempt-title'} ref={attemptTitle} tabIndex={-1}>
        {initialSeriesReview ? 'Revisão da série' : 'Recuperação de operação'}
      </h2>
      <p>{attempt.operation.kind === 'reverse' ? (attempt.operation.reason === 'estorno' ? 'Estorno' : 'Reembolso') : operationLabels[attempt.operation.kind]} · Tentativa de {brDate(attempt.submittedOn)}</p>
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
          <div><dt>Baixa vinculada</dt><dd>{details.settlement.id}</dd></div>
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
        {recovery === 'pending' && <button disabled={busy || Boolean(recoveryDateError)} onClick={() => void dispatch(attempt, false)}>{initialSeriesReview ? 'Confirmar série' : 'Confirmar mesma operação'}</button>}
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
      <section className="wallet-card" aria-labelledby="balance-title">
        <h2 id="balance-title" tabIndex={-1}>Saldo livre</h2>
        <p className="wallet-balance" data-testid="wallet-balance">{loaded ? formatBRL(projected.balance) : '—'}</p>
        <dl className="wallet-summary">
          <div><dt>Recebimentos</dt><dd>{loaded ? formatBRL(projected.income) : '—'}</dd></div>
          <div><dt>Saídas baixadas</dt><dd>{loaded ? formatBRL(projected.expenses) : '—'}</dd></div>
          <div><dt>Ajustes por reversões</dt><dd>{loaded ? formatBRL(projected.adjustments) : '—'}</dd></div>
        </dl>
        {projected.opening && <p>Saldo inicial: {formatBRL(projected.opening.amount)} em {brDate(projected.opening.referenceDate)}</p>}
        {projected.movements.some(m => projected.opening && m.operation.effectiveDate < projected.opening.referenceDate) &&
          <p>Há registros anteriores à data de referência. Eles permanecem no extrato, fora da apuração.</p>}
        <button disabled={locked} onClick={() => setOpeningOpen(!openingOpen)} aria-expanded={openingOpen}>
          {projected.opening ? 'Alterar saldo inicial' : 'Configurar saldo inicial'}
        </button>
        {openingOpen && <OpeningForm opening={projected.opening} today={today} locked={locked} submit={submit} />}
      </section>
    </>}
    {screen === 'novo' && <>
      <button type="button" disabled={locked} onClick={() => setCreatingSeries(value => !value)}>
        {creatingSeries ? 'Voltar ao lançamento simples' : 'Criar parcelamento ou recorrência'}
      </button>
      {creatingSeries ? <SeriesCreateForm today={today} locked={locked} submit={submit} />
        : <EntryForm today={today} locked={locked} submit={submit} />}
    </>}
    {screen === 'extrato' && <section className="wallet-card" aria-labelledby="ledger-title">
      <h2 id="ledger-title" tabIndex={-1}>Extrato</h2>
      {loaded && <button disabled={busy} onClick={reconnect}>Consultar carteira</button>}
      {loaded && <SeriesList wallet={projected} today={today} locked={locked} submit={submit} selectEntry={select} />}
      {loaded && !projected.entries.length && !projected.series.length && <p>Nenhum lançamento registrado.</p>}
      {!!projected.entries.length && <ul className="wallet-list" aria-label="Lançamentos">{[...projected.entries].reverse().map(entry =>
        <li key={entry.operation.id}>
          <button aria-expanded={selected === entry.operation.id} onClick={() => select(selected === entry.operation.id ? undefined : entry.operation.id)}>
            <strong>{entry.operation.description}</strong><span>{formatBRL(entry.operation.amount)}</span>
            <small>{entry.settlement ? settlementTiming(entry.operation, entry.settlement.operation.effectiveDate) : entryStatus(entry, today)}
              {' · Vence em '}{brDate(entry.operation.dueDate)}</small>
          </button>
        </li>)}</ul>}
      {detail && <EntryDetails onMetas={onMetas} key={[detail.operation.id, detail.cancelled, detail.settlement?.operation.id, detail.settlement?.reversed].join(':')}
        entry={detail} history={record?.operations ?? []} today={today} locked={locked} submit={submit} />}
      {!!projected.movements.length && <>
        <h3>Movimentações por data efetiva</h3>
        <ul className="wallet-audit">{[...projected.movements].sort((a,b) => b.operation.effectiveDate.localeCompare(a.operation.effectiveDate)).map(m =>
          <li key={m.operation.id}>
            <strong>{m.operation.kind === 'reverse' ? m.operation.reason : m.undone ? 'Baixa desfeita' : 'Baixa'} · {m.entry.description}</strong>
            <span>{brDate(m.operation.effectiveDate)} · {m.goalId && 'Meta · '}{m.undone ? 'Sem efeito no saldo' : formatBRL(m.effect)}
              {projected.opening && m.operation.effectiveDate < projected.opening.referenceDate && ' · Fora da apuração'}</span>
          </li>)}</ul>
      </>}
    </section>}
  </>;
}
