import {useEffect, useRef, useState, type FormEvent, type ReactNode} from 'react';
import {formatBrazilianDate, parseBrazilianDate} from '../../../shared/dates/civil-date.ts';
import {formatBRL, parseBRLCents} from '../../../shared/money/money.ts';
import {expenseCategories, entryStatus, type ExpenseCategory, type projectWallet} from '../domain/wallet.ts';
import {occurrenceId, type SeriesOperation, type SeriesCreate} from '../domain/series.ts';

type Projection = ReturnType<typeof projectWallet>;
type Draft<T = SeriesOperation> = T extends SeriesOperation ? Omit<T, 'id'> : never;
type Submit = (draft: Draft) => void;
const date = formatBrazilianDate;
const integer = new Intl.NumberFormat('pt-BR');
const describeMoney = (amount: bigint) => `R$ ${integer.format(amount / 100n)},${String(amount % 100n).padStart(2, '0')}`;
const seriesType = {installments: 'Parcelamento', monthly: 'Recorrência mensal', yearly: 'Recorrência anual'};
const actionLabel: Record<SeriesOperation['kind'], string> = {
  'series-create': 'Criação da série', 'series-edit': 'Edição individual', 'series-cancel': 'Cancelamento individual',
  'series-edit-future': 'Edição coletiva', 'series-cancel-future': 'Cancelamento coletivo', 'series-end': 'Encerramento da recorrência',
};
const amountText = (amount: number) => formatBRL(amount).replace('R$ ', '').replaceAll('.', '');

function Form({locked, children, onReview}: {locked: boolean; children: ReactNode; onReview: (data: FormData) => void}) {
  const [error, setError] = useState('');
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (locked) return;
    try {
      onReview(new FormData(event.currentTarget));
      setError('');
    } catch (error) {
      setError(error instanceof Error ? error.message : 'Não foi possível revisar a série.');
    }
  }
  return <form onSubmit={submit}>
    <fieldset className="wallet-form" disabled={locked}>{children}</fieldset>
    {error && <p className="wallet-error" role="alert">{error}</p>}
  </form>;
}

export function SeriesCreateForm({today, locked, submit}: {today: string; locked: boolean; submit: Submit}) {
  const [mode, setMode] = useState<SeriesCreate['mode']>('installments');
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => { heading.current?.focus(); }, []);
  return <section className="wallet-card" aria-labelledby="new-series-title">
    <h2 id="new-series-title" tabIndex={-1} ref={heading}>Nova série de despesas</h2>
    <Form locked={locked} onReview={data => {
      const end = String(data.get('end') ?? '');
      const common = {kind: 'series-create' as const, ruleVersion: 1 as const, seriesId: crypto.randomUUID(),
        description: String(data.get('description')), category: data.get('category') as ExpenseCategory,
        amount: parseBRLCents(String(data.get('amount'))), firstDueDate: parseBrazilianDate(String(data.get('start')))};
      submit(mode === 'installments' ? {...common, mode, count: Number(data.get('count'))}
        : {...common, mode, endDate: end ? parseBrazilianDate(end) : undefined});
    }}>
      <label>Tipo de série<select value={mode} onChange={e => setMode(e.target.value as SeriesCreate['mode'])}>
        <option value="installments">Parcelamento</option><option value="monthly">Recorrência mensal</option>
        <option value="yearly">Recorrência anual</option>
      </select></label>
      <label>Descrição<input name="description" required /></label>
      <label>Pilar<select name="category">{expenseCategories.map(category => <option key={category}>{category}</option>)}</select></label>
      <label>{mode === 'installments' ? 'Valor total em reais' : 'Valor por ocorrência em reais'}
        <input name="amount" inputMode="decimal" required />
      </label>
      <label>Primeiro vencimento<input name="start" inputMode="numeric" defaultValue={date(today)} required /></label>
      {mode === 'installments'
        ? <label key="count">Quantidade de parcelas<input name="count" type="number" min="1" max="120" step="1" defaultValue="1" required /></label>
        : <label key="end">Término nominal, se houver<input name="end" inputMode="numeric" placeholder="DD/MM/AAAA" /></label>}
      <button className="wallet-primary" type="submit">Revisar série</button>
    </Form>
  </section>;
}

export function SeriesList({wallet, today, locked, submit, selectEntry}: {
  wallet: Projection; today: Parameters<typeof entryStatus>[1]; locked: boolean; submit: Submit; selectEntry: (id: string) => void;
}) {
  const [seriesId, selectSeries] = useState('');
  const [start, setStart] = useState(1);
  const [target, setTarget] = useState('');
  const [action, setAction] = useState<'edit' | 'cancel' | 'edit-future' | 'cancel-future' | 'end'>();
  const series = wallet.series.find(item => item.seriesId === seriesId);
  if (!wallet.series.length) return null;
  const page = series ? wallet.seriesPage(seriesId, start, 25) : [];
  const selection = wallet.findEntry(target);
  const history = wallet.seriesHistory(seriesId);
  const closing = [...history].reverse().find(event => event.operation.kind === 'series-end')?.operation;
  return <section className="wallet-card" aria-label="Séries de despesas">
    <h3>Séries de despesas</h3>
    <label>Consultar série<select id="series-picker" value={seriesId} onChange={e => {
      selectSeries(e.target.value); setStart(1); setTarget(''); setAction(undefined);
    }}>
      <option value="">Selecione</option>
      {wallet.series.map(s => <option key={s.seriesId} value={s.seriesId}>{s.description}</option>)}
    </select></label>
    {series && <>
      <SeriesIdentity series={series} />
      {closing?.kind === 'series-end' && <p>Recorrência encerrada a partir da ocorrência {closing.ordinal}
        {' para vencimentos posteriores a '}{date(closing.reviewedOn)}. O histórico e as ocorrências preservadas continuam disponíveis.</p>}
      <SeriesTotals totals={wallet.seriesSummary(seriesId)} />
      <details>
        <summary>Histórico da série</summary>
        <ol className="wallet-audit" aria-label="Histórico da série">{history.map(({operation, previous, current, impact}) =>
          <li key={operation.id}>
            <strong>{actionLabel[operation.kind]}{'ordinal' in operation && ` · Ocorrência ${operation.ordinal}`}</strong>
            <span>Operação {operation.id}</span>
            {operation.kind === 'series-create' && <p>Vencimento inicial em {date(operation.firstDueDate)} · {formatBRL(operation.amount)}
              {operation.mode !== 'installments' && ' por ocorrência'}</p>}
            {previous && <TermsChange previous={previous} current={current} />}
            {impact && 'reviewedOn' in operation && <RangeChanges operation={operation} impact={impact} />}
          </li>)}</ol>
      </details>
      {page.length === 0 && <p>Nenhuma ocorrência neste intervalo.</p>}
      <ul className="wallet-list" aria-label="Ocorrências da série">{page.slice(0,24).map(e =>
        <li key={e.operation.id}><button onClick={() => {
          selectEntry(e.operation.id); setTarget(e.operation.id); setAction(undefined);
        }}>
          <strong>{e.series?.total ? `Parcela ${e.series.ordinal} de ${e.series.total}` : `Ocorrência ${e.series?.ordinal}`}</strong>
          <span>{formatBRL(e.operation.amount)}</span>
          <small>{entryStatus(e, today)} · Vence em {date(e.operation.dueDate)}</small>
        </button></li>)}</ul>
      {start > 1 && <button onClick={() => setStart(1)}>Voltar ao início da série</button>}
      {page.length > 24 && <button onClick={() => setStart(page[24].series!.ordinal)}>Próximas ocorrências</button>}
      {selection?.series?.id === seriesId && <div className="wallet-actions">
        {!selection.cancelled && !selection.hasSettlement && <>
          <button disabled={locked} onClick={() => setAction('edit')}>Editar somente esta</button>
          <button disabled={locked} onClick={() => setAction('cancel')}>Cancelar somente esta</button>
        </>}
        <button disabled={locked} onClick={() => setAction('edit-future')}>Editar futuras pendentes</button>
        <button disabled={locked} onClick={() => setAction('cancel-future')}>Cancelar futuras pendentes</button>
        {series.mode !== 'installments' && <button disabled={locked} onClick={() => setAction('end')}>Encerrar recorrência</button>}
      </div>}
      {selection?.series?.id === seriesId && action && <Form key={action + target} locked={locked} onReview={data => {
        const {ordinal} = selection.series!;
        const common = {seriesId, ordinal};
        const givenAmount = String(data.get('amount') ?? '');
        const givenDescription = String(data.get('description') ?? '').trim();
        switch (action) {
          case 'edit': return submit({...common, kind: 'series-edit', description: givenDescription,
            amount: parseBRLCents(givenAmount), dueDate: parseBrazilianDate(String(data.get('dueDate')))});
          case 'cancel': return submit({...common, kind: 'series-cancel'});
          case 'edit-future': return submit({...common, kind: 'series-edit-future', reviewedOn: today,
            changes: {...(givenDescription ? {description: givenDescription} : {}),
              ...(givenAmount ? {amount: parseBRLCents(givenAmount)} : {})}});
          case 'cancel-future': return submit({...common, kind: 'series-cancel-future', reviewedOn: today});
          case 'end': return submit({...common, kind: 'series-end', reviewedOn: today,
            exceptions: wallet.endExceptions(seriesId, ordinal, today)});
        }
      }}>
        <p>Ocorrência selecionada: {selection.series.ordinal}. Ações em grupo usam esse ordinal como início e vencimentos posteriores a {date(today)}.</p>
        {(action === 'edit' || action === 'edit-future') && <>
          <label>Nova descrição<input name="description" required={action === 'edit'}
            defaultValue={action === 'edit' ? selection.operation.description : ''} /></label>
          <label>Novo valor<input name="amount" inputMode="decimal" required={action === 'edit'}
            defaultValue={action === 'edit' ? amountText(selection.operation.amount) : ''} /></label>
        </>}
        {action === 'edit' && <label>Novo vencimento<input name="dueDate" required defaultValue={date(selection.operation.dueDate)} /></label>}
        <button type="submit">Revisar alteração da série</button>
      </Form>}
    </>}
  </section>;
}

function SeriesIdentity({series}: {series: SeriesCreate}) {
  return <>
    <p>{series.description} · {series.category} · {seriesType[series.mode]}</p>
    <p>Primeiro vencimento em {date(series.firstDueDate)}
      {series.mode === 'installments' ? ` · ${series.count} parcela(s) mensais` :
        series.endDate ? ` · Término nominal em ${date(series.endDate)}` : ' · Sem término nominal'}</p>
    <p>ID da série: {series.seriesId}</p>
  </>;
}

function SeriesTotals({totals}: {totals: ReturnType<Projection['seriesSummary']>}) {
  if (!totals) return null;
  const value = (amount: bigint | undefined) => amount === undefined ? 'Sem total definido' : describeMoney(amount);
  return <dl className="wallet-summary">
    <div><dt>Total original</dt><dd>{value(totals.original)}</dd></div>
    <div><dt>Total vigente</dt><dd>{value(totals.current)}</dd></div>
    <div><dt>Total nominal baixado</dt><dd>{value(totals.paid)}</dd></div>
    <div><dt>Total pendente</dt><dd>{value(totals.pending)}</dd></div>
  </dl>;
}

type EntryTerms = NonNullable<ReturnType<Projection['findEntry']>>['operation'];
function TermsChange({previous, current}: {previous: EntryTerms; current?: EntryTerms}) {
  const terms = (entry: EntryTerms) => `${entry.description} · ${date(entry.dueDate)} · ${formatBRL(entry.amount)}`;
  return <p>Anterior: {terms(previous)}<br />{current ? `Vigente após confirmar: ${terms(current)}` : 'Após a operação: cancelada'}</p>;
}

type Range = Extract<SeriesOperation, {reviewedOn: string}>;
function RangeChanges({operation, impact}: {operation: Range; impact: ReturnType<Projection['seriesImpact']>}) {
  return <>
    <p>Escopo coletivo a partir do ordinal {operation.ordinal}. A regra usa vencimentos nominais posteriores a {date(operation.reviewedOn)}.</p>
    {operation.kind === 'series-end' && <p>O encerramento retira as ocorrências futuras abrangidas e cancela as exceções listadas.
      {' '}Baixas, reversões e outros registros protegidos permanecem no histórico.</p>}
    <ul className="wallet-audit" aria-label="Ocorrências abrangidas">{impact.ranges.map(r =>
      <li key={r.first}>Ocorrência {r.first}{r.openEnd ? ' em diante' : r.last > r.first && ` a ${r.last}`}
        {' · '}{date(r.dueDate)}{r.openEnd ? ' em diante, sem término definido' : r.last > r.first && ` a ${date(r.lastDueDate)}`}
        {' · '}{r.description} · {formatBRL(r.previous)}
        {' → '}{r.amount === undefined ? 'sem compromisso futuro' : `${r.nextDescription} · ${formatBRL(r.amount)}`}</li>)}
      {impact.exceptions.map(e => <li key={e.operation.id}>Exceção {e.series?.ordinal} · {e.operation.description}
        {' · '}{date(e.operation.dueDate)} · {formatBRL(e.operation.amount)} · cancelada pelo encerramento</li>)}
    </ul>
  </>;
}

export function SeriesReview({operation, before, after, impact}: {
  operation: SeriesOperation; before: Projection; after: Projection; impact?: ReturnType<Projection['seriesImpact']>;
}) {
  const {seriesId} = operation;
  const [position, setPosition] = useState(1);
  const series = after.series.find(item => item.seriesId === seriesId);
  const target = 'ordinal' in operation ? occurrenceId(seriesId, operation.ordinal) : undefined;
  const previous = target && before.findEntry(target);
  const current = target && after.findEntry(target);
  const page = operation.kind === 'series-create' ? after.seriesPage(seriesId, position, 25) : [];
  const range = 'reviewedOn' in operation ? operation : undefined;
  const preserved = range ? before.seriesPreserved(range) : [];
  return <>
    <p>{actionLabel[operation.kind]}</p>
    {series && <SeriesIdentity series={series} />}
    {operation.kind === 'series-create' && <p>A confirmação registra compromissos pendentes.
      {operation.mode !== 'installments' && !operation.endDate && ' A prévia mostra datas de exemplo da recorrência por prazo indeterminado.'}</p>}
    {page.length > 0 && <>
      <ul className="wallet-audit" aria-label="Prévia de ocorrências">{page.slice(0,24).map(e =>
        <li key={e.operation.id}>Ocorrência {e.series?.ordinal} · {date(e.operation.dueDate)} · {formatBRL(e.operation.amount)}</li>)}</ul>
      {position > 1 && <button onClick={() => setPosition(1)}>Primeiras ocorrências</button>}
      {page.length > 24 && <button onClick={() => setPosition(page[24].series!.ordinal)}>Ver próximas na prévia</button>}
    </>}
    {previous && !range && <>
      <p>Escopo individual · Ocorrência {previous.series?.ordinal}</p>
      <TermsChange previous={previous.operation} current={current && !current.cancelled ? current.operation : undefined} />
    </>}
    {range && impact && <>
      <RangeChanges operation={range} impact={impact} />
      <h3>Ocorrências preservadas</h3>
      <p>A regra coletiva preserva ordinais anteriores ao corte, vencimentos nominais até {date(range.reviewedOn)}
        {' '}e ocorrências já canceladas, omitidas por encerramento anterior ou protegidas por baixa.</p>
      {preserved.length > 0 && <ul className="wallet-audit" aria-label="Exceções e registros preservados">{preserved.map(row =>
        <li key={row.ordinal}>Ocorrência {row.ordinal} · {row.reason} · {date(row.operation.dueDate)} · {formatBRL(row.operation.amount)}</li>)}</ul>}
    </>}
    {operation.kind !== 'series-create' && <>
      <h3>Totais antes</h3>
      <SeriesTotals totals={before.seriesSummary(seriesId)} />
    </>}
    <h3>Totais após confirmar</h3>
    <SeriesTotals totals={after.seriesSummary(seriesId)} />
  </>;
}
