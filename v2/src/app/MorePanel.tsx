import type {GuideMode} from './guide/Guide';
import {useEffect, useMemo, useState} from 'react';
import {BarChart3, CalendarDays, ChevronRight, CircleDollarSign, CircleHelp, DatabaseBackup, FlaskConical, RefreshCw, ShieldCheck} from 'lucide-react';
import {calendarMonth} from '../modules/financeiro/presentation/wallet-views';
import {daysInMonth} from '../shared/dates/civil-date';
import {todayLocal} from '../modules/financeiro/presentation/BudgetPanel';
import {openIndexedDbWallets} from '../modules/financeiro/infrastructure/indexeddb-wallets';
import {validateWalletRecord, type WalletRecord} from '../modules/financeiro/application/wallet-store';
import type {UserContext} from '../modules/financeiro/application/read-sample';
import {projectWallet} from '../modules/financeiro/domain/wallet';
import {civilDate, formatBrazilianDate} from '../shared/dates/civil-date';
import {formatBRL} from '../shared/money/money';

const shortcuts = [
  {page: 'backup', icon: DatabaseBackup, label: 'Backup e restauração', detail: 'Exportar ou recuperar uma cópia'},
  {page: 'calendario', icon: CalendarDays, label: 'Calendário', detail: 'Consultar vencimentos e movimentações'},
  {page: 'saldo-inicial', icon: CircleDollarSign, label: 'Saldo inicial', detail: 'Definir ou corrigir o ponto de partida da carteira'},
  {page: 'relatorios', icon: BarChart3, label: 'Relatórios', detail: 'Consultar resultados, evolução e demonstrativo'},
  {page: 'ajuda', icon: CircleHelp, label: 'Ajuda e tutorial', detail: 'Rever boas-vindas, tutorial e manual'},
  {page: 'demonstracao', icon: FlaskConical, label: 'Demonstração', detail: 'Explorar um exemplo com dados fictícios'},
] as const;
export type MoreScreen = typeof shortcuts[number]['page'];
export const moreTitle = (page: MoreScreen) => shortcuts.find(item => item.page === page)!.label;

export function MoreMenu({navigate}: {navigate: (screen: MoreScreen) => void}) {
  return <section className="more-screen" aria-labelledby="more-title">
    <h2 id="more-title" className="screen-title" tabIndex={-1}>Ferramentas e suporte</h2>
    {([{title: 'Ferramentas', items: shortcuts.slice(0, 4)}, {title: 'Suporte', items: shortcuts.slice(4)}]).map(group =>
      <div key={group.title} className="more-group">
        <h3 className="text-xs font-bold uppercase tracking-wider text-slate-400 mb-1 px-1">{group.title}</h3>
        <ul className="more-list">{group.items.map(({page, icon: Icon, label, detail}) =>
          <li key={page}><button type="button" className="more-link original-more p-3.5 rounded-2xl bg-slate-900 border border-pearl-border shadow-xs text-left"
            onClick={() => navigate(page)}>
            <span className="more-icon bg-brand-950/80 border border-brand-700/30 text-brand-400"><Icon size={18} aria-hidden="true" /></span>
            <span className="min-w-0">
              <strong className="text-xs font-bold text-slate-100 block">{label}</strong>
              <small className="text-[11px] text-slate-400 block mt-0.5">{detail}</small>
            </span>
            <ChevronRight size={16} className="text-slate-400 shrink-0" aria-hidden="true" />
          </button></li>)}</ul>
      </div>)}
    <div className="bg-slate-900 rounded-3xl p-4 border border-slate-800/90 flex items-center gap-3 mt-1">
      <span className="w-9 h-9 rounded-xl bg-emerald-950/70 border border-emerald-700/40 text-emerald-300 flex items-center justify-center shrink-0">
        <ShieldCheck size={18} aria-hidden="true" />
      </span>
      <div className="min-w-0">
        <p className="text-xs font-bold text-slate-100">Nexo Financeiro V2 · Armazenamento Local</p>
        <p className="text-[11px] text-slate-400">Seus lançamentos, metas e backups ficam salvos apenas neste dispositivo.</p>
      </div>
    </div>
  </section>;
}

export function CalendarPanel({context, month, onMonthChange}: {context: UserContext; month: string; onMonthChange: (month: string) => void}) {
  const today = todayLocal();
  const [date, setDate] = useState<string>(today);
  const [retry, setRetry] = useState(0);
  const [result, setResult] = useState<{context: UserContext; record?: WalletRecord; failed?: boolean}>();
  useEffect(() => {
    let active = true;
    let connection: Awaited<ReturnType<typeof openIndexedDbWallets>> | undefined;
    void (async () => {
      try {
        connection = await openIndexedDbWallets();
        if (!active) return;
        const record = await connection.find(context);
        if (active) setResult({context, record});
      } catch {
        if (active) setResult({context, failed: true});
      } finally {
        connection?.close();
      }
    })();
    return () => { active = false; connection?.close(); };
  }, [context, retry]);
  const current = result?.context === context ? result : undefined;
  const projection = useMemo(() => current && !current.failed ? projectWallet(current.record?.operations ?? []) : undefined, [current]);
  const selected = civilDate(date.startsWith(month) ? date : month + '-01');
  const firstWeekday = new Date(month + '-01T00:00:00Z').getUTCDay();
  const dayCount = daysInMonth(Number(month.slice(0, 4)), Number(month.slice(5)));
  const weekdays = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'];

  const days = useMemo(() => projection ? calendarMonth(projection, month) : undefined, [projection, month]);
  const selectedDay = days?.get(selected);
  const due = selectedDay?.due ?? [];
  const movements = selectedDay?.movements ?? [];

  return <section className="wallet-card" aria-labelledby="calendar-title">
    <div className="flex items-center justify-between gap-2">
      <h2 id="calendar-title" tabIndex={-1} className="flex items-center gap-2">
        <CalendarDays size={18} className="text-brand-400" aria-hidden="true" />
        <span>Consulta por dia</span>
      </h2>
      <div className="flex items-center gap-1.5">
        <button type="button" className="compact-action" onClick={() => { onMonthChange(today.slice(0, 7)); setDate(today); }}>Hoje</button>
        <button type="button" className="compact-action" aria-label="Atualizar calendário"
          onClick={() => { setResult(undefined); setRetry(n => n + 1); }}>
          <RefreshCw size={13} aria-hidden="true" />
          <span>Atualizar</span>
        </button>
      </div>
    </div>

    <div className="flex items-center justify-end gap-3 text-[10px] text-slate-400 px-1">
      <span className="flex items-center gap-1"><span className="w-1.5 h-1.5 rounded-full bg-emerald-400" />Entrada efetiva</span>
      <span className="flex items-center gap-1"><span className="w-1.5 h-1.5 rounded-full bg-amber-400" />Pendente</span>
      <span className="flex items-center gap-1"><span className="w-1.5 h-1.5 rounded-full bg-red-400" />Saída efetiva</span>
    </div>

    <div className="calendar-grid" role="group" aria-label="Dias do mês">
      {weekdays.map(day => <span key={day} aria-hidden="true">{day}</span>)}
      {Array.from({length: firstWeekday}, (_, index) => <span key={`blank-${index}`} aria-hidden="true" />)}
      {Array.from({length: dayCount}, (_, index) => {
        const day = month + '-' + String(index + 1).padStart(2, '0');
        const markers = days?.get(day);
        const pending = Boolean(markers?.due.length);
        const description = [markers?.income && 'Entrada efetiva', pending && 'Vencimento pendente', markers?.expense && 'Saída efetiva'].filter(Boolean).join(', ');
        const isToday = day === today;
        return <button type="button" key={day} aria-label={formatBrazilianDate(day)} aria-description={description || undefined} aria-pressed={day === selected}
          className={isToday && day !== selected ? 'calendar-today' : undefined}
          onClick={() => setDate(day)}>
          <span>{index + 1}</span>
          {markers && (markers.income || pending || markers.expense) && (
            <span className="calendar-dots" aria-hidden="true">
              {markers.income && <i className="dot-income" />}
              {pending && <i className="dot-pending" />}
              {markers.expense && <i className="dot-expense" />}
            </span>
          )}
        </button>;
      })}
    </div>

    {!current && <p role="status" className="wallet-feedback">Consultando a carteira…</p>}
    {current?.failed && <p role="alert" className="wallet-error">Não foi possível ler a carteira. Atualize o calendário para tentar novamente.</p>}
    {projection && <div className="space-y-3 pt-1">
      <div className="flex items-center justify-between border-t border-pearl-border pt-3">
        <p className="calendar-selected text-xs uppercase tracking-wider">{formatBrazilianDate(selected)}</p>
        <span className="text-[11px] text-slate-400">{due.length + movements.length} {due.length + movements.length === 1 ? 'registro' : 'registros'}</span>
      </div>

      <div className="p-3 rounded-2xl bg-slate-800/50 border border-slate-800 space-y-2">
        <h3 className="text-xs font-bold text-slate-200 flex items-center gap-1.5">
          <span className="status-dot wallet-warning" aria-hidden="true" /> Vencimentos pendentes
        </h3>
        {due.length ? <ul className="wallet-audit">{due.map(({operation}) => <li key={operation.id}>
          <strong>{operation.description}</strong><span>{operation.category} · <b className="wallet-warning tabular-nums">{formatBRL(operation.amount)}</b></span>
        </li>)}</ul> : <p className="text-xs text-slate-400">Nenhum vencimento pendente neste dia.</p>}
      </div>

      <div className="p-3 rounded-2xl bg-slate-800/50 border border-slate-800 space-y-2">
        <h3 className="text-xs font-bold text-slate-200 flex items-center gap-1.5">
          <span className="status-dot money-positive" aria-hidden="true" /> Movimentações efetivas
        </h3>
        {movements.length ? <ul className="wallet-audit">{movements.map(({operation, entry, effect}) => {
          const reasonLabel = operation.kind === 'reverse'
            ? (operation.reason === 'estorno' ? 'Estorno' : 'Reembolso')
            : 'Baixa';
          return <li key={operation.id}>
            <strong>{entry.description}</strong>
            <span>{reasonLabel} · <b className={`tabular-nums ${effect > 0 ? 'money-positive' : effect < 0 ? 'money-negative' : ''}`}>{formatBRL(effect)}</b></span>
          </li>;
        })}</ul> : <p className="text-xs text-slate-400">Nenhuma movimentação efetiva neste dia.</p>}
      </div>
    </div>}
  </section>;
}

export function HelpPanel({onGuide}: {onGuide: (mode: GuideMode) => void}) {
  return <section className="wallet-card help-list" aria-labelledby="help-title">
    <h2 id="help-title" tabIndex={-1}>Como usar o Nexo</h2>
    <div className="wallet-actions">
      <button type="button" onClick={() => onGuide('welcome')}>Rever boas-vindas</button>
      <button type="button" onClick={() => onGuide('tutorial')}>Abrir tutorial</button>
      <button type="button" onClick={() => onGuide('manual')}>Abrir manual ilustrado</button>
    </div>
    <details><summary>O que é saldo livre?</summary><p>É o valor disponível na carteira. O saldo total também inclui a reserva geral e os valores guardados em metas.</p></details>
    <details><summary>Quando um lançamento entra no saldo?</summary><p>Consulte o Extrato e registre o pagamento ou recebimento com a data efetiva. O calendário separa vencimentos pendentes de movimentações efetivas.</p></details>
    <details><summary>Onde acompanho meu planejamento?</summary><p>O orçamento mostra planejado, realizado e comprometido nos três pilares. No Início ficam os saldos e os limites diários. O cartão Reserva e Metas do Orçamento mostra o valor guardado no mês. Na aba Metas você acompanha a reserva geral e cada objetivo.</p></details>
    <details><summary>Como guardar uma cópia?</summary><p>Abra Mais e escolha Backup e restauração. Guarde o JSON em local privado. O arquivo é legível e a restauração exige confirmação.</p></details>
  </section>;
}

const demoContext = {userId: 'demonstracao-ficticia-02-8'};
const demo: WalletRecord = {
  ownerId: demoContext.userId, schemaVersion: 2, revision: 4, operations: [
    {kind: 'opening', id: 'demo-saldo', amount: 180000, referenceDate: '2026-11-01', confirmed: false},
    {kind: 'entry', id: 'demo-mercado', description: 'Mercado', category: 'Despesas', amount: 24000, dueDate: '2026-11-10'},
    {kind: 'settle', id: 'demo-baixa', entryId: 'demo-mercado', effectiveDate: '2026-11-10'},
    {kind: 'reserve-transfer', id: 'demo-reserva', transfer: 'save', amount: 25000, effectiveDate: '2026-11-12'},
  ],
};

export function DemoPanel() {
  const wallet = projectWallet(validateWalletRecord(demo, demoContext.userId).operations);
  return <section className="wallet-card" aria-labelledby="demo-title">
    <h2 id="demo-title" tabIndex={-1}>Carteira de exemplo</h2>
    <p className="wallet-feedback text-xs">Dados fictícios, em modo de consulta.</p>
    <dl className="wallet-summary bg-slate-800/50 p-3 rounded-2xl border border-slate-800">
      <div><dt>Saldo livre</dt><dd className="font-bold text-white">{formatBRL(wallet.balance)}</dd></div>
      <div><dt>Reserva geral</dt><dd className="font-bold money-positive">{formatBRL(wallet.reserve)}</dd></div>
      <div><dt>Saldo total</dt><dd className="font-bold text-white">{formatBRL(wallet.patrimony)}</dd></div>
    </dl>
    <ul className="wallet-audit">{wallet.movements.map(({entry, operation, effect}) =>
      <li key={operation.id}><strong>{entry.description}</strong>
        <span>{formatBrazilianDate(operation.effectiveDate)} · <b className={`tabular-nums ${effect > 0 ? 'money-positive' : effect < 0 ? 'money-negative' : ''}`}>{formatBRL(effect)}</b></span></li>)}</ul>
  </section>;
}
