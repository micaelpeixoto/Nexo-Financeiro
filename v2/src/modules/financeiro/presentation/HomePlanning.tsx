import {useEffect, useState} from 'react';
import {FinancialHelp} from '../../../app/LegacyPresentation';
import {formatBRL} from '../../../shared/money/money.ts';
import {readBudgetRecord, type BudgetRecord, type BudgetStore} from '../application/budget-store.ts';
import type {UserContext} from '../application/read-sample.ts';
import {projectBudget, resolveBudget} from '../domain/budget.ts';
import {Wallet} from 'lucide-react';
import {monthlyWallet} from './monthly-wallet.ts';
import {formatAggregateBRL} from './wallet-views.ts';
import type {projectWallet, WalletOperation} from '../domain/wallet.ts';

const emptyHistory: readonly WalletOperation[] = [];
const money = (amount?: number) => amount === undefined ? 'Indisponível' : formatBRL(amount);

export function HomePlanning({month, today, context, openBudget, ready, history = emptyHistory}: {
  month: string; today: string; context: UserContext; openBudget: () => Promise<BudgetStore>;
  ready: boolean; history?: readonly WalletOperation[];
}) {
  const [budget, setBudget] = useState<{month: string; record?: BudgetRecord; error?: boolean}>();

  useEffect(() => {
    if (!ready) return;
    let active = true;
    async function load() {
      try {
        const store = await openBudget();
        try {
          if (!active) return;
          const record = readBudgetRecord(context, await store.find(context));
          if (active) setBudget({month, record});
        } finally { store.close(); }
      } catch {
        if (active) setBudget({month, error: true});
      }
    }
    void load();
    return () => { active = false; };
  }, [context, month, openBudget, ready]);

  const result = budget?.month === month ? budget : undefined;
  let metrics: ReturnType<typeof projectBudget> | undefined;
  let projectionError = false;
  try {
    if (ready) {
      const plan = result?.record && resolveBudget(result.record.changes, month)?.plan;
      metrics = projectBudget(history, month, today, plan);
    }
  } catch {
    projectionError = true;
  }

  return <section className="wallet-card home-planning" aria-labelledby="home-planning-title" data-testid="home-planning">
    <div className="flex items-center justify-between gap-2">
      <h2 id="home-planning-title">Limites diários</h2>
      <FinancialHelp title="Limites diários">Dividimos o valor que ainda cabe no orçamento pelos dias restantes
        do período. Dias úteis vão de segunda a sexta. Por exemplo, se restam R$ 100,00 e cinco dias úteis,
        o limite é de R$ 20,00 por dia útil. Esses limites são orientativos.</FinancialHelp>
    </div>
    {!ready ? <p role="status">Indicadores aguardam uma leitura válida da carteira.</p>
      : projectionError ? <p role="alert" className="wallet-error">Não foi possível calcular os indicadores deste mês.</p> : <>
      {!result && <p role="status">Consultando orçamento…</p>}
      {result?.error && <p role="alert" className="wallet-error">Não foi possível consultar o orçamento.</p>}
      {result?.record && <dl className="wallet-summary">
        <div><dt>Por dia útil</dt><dd>{money(metrics?.total.businessLimit)}</dd></div>
        <div><dt>Por dia corrido</dt><dd>{money(metrics?.total.calendarLimit)}</dd></div>
      </dl>}
    </>}
  </section>;
}

export function MonthBalance({wallet, month, today}: {wallet?: ReturnType<typeof projectWallet>; month: string; today: string}) {
  const report = wallet && monthlyWallet(wallet, month, today);
  const future = month > today.slice(0, 7);
  const past = month < today.slice(0, 7);
  const available = report && !report.beforeReference ? report : undefined;
  const total = available && (future
    ? available.forecast + available.confirmed.reserve + available.confirmed.goals : available.confirmed.total);
  const amount = (value?: bigint) => value === undefined ? '—' : formatAggregateBRL(value);

  return <section className="balance-card bg-slate-900 text-white rounded-3xl p-5 border border-pearl-border shadow-xl relative overflow-hidden" aria-labelledby="balance-title">
    <div className="flex items-center justify-between mb-2">
      <div className="flex items-center gap-1">
        <h2 id="balance-title" tabIndex={-1} className="text-[11px] uppercase font-bold text-slate-400 tracking-wider">
          {future ? 'Saldo livre previsto' : past ? 'Saldo livre no fim do mês' : 'Saldo livre'}
        </h2>
        <FinancialHelp title="Saldo livre">É o dinheiro disponível na carteira depois das movimentações realizadas.
          O dinheiro guardado na reserva e nas metas fica separado. Nos meses futuros a previsão parte do saldo
          disponível hoje e considera tudo o que ainda está a receber e pagar até o fim do mês.</FinancialHelp>
      </div>
      <div className="w-9 h-9 rounded-2xl bg-pearl-soft border border-pearl-border flex items-center justify-center text-pearl-text">
        <Wallet size={18} aria-hidden="true" />
      </div>
    </div>
    <p data-testid="wallet-balance" className="text-3xl font-extrabold tracking-tight tabular-nums break-words">
      {amount(future ? available?.forecast : available?.confirmed.free)}
    </p>
    {report?.beforeReference && <p className="text-xs text-slate-400">Este mês é anterior à referência do saldo inicial.</p>}
    {future && <p className="text-xs text-slate-400">Previsão se todos os recebimentos e pagamentos pendentes ocorrerem.</p>}
    <dl className="grid grid-cols-2 gap-3 mt-3 text-xs tabular-nums">
      <div className="p-2.5 rounded-2xl bg-slate-800/60 border border-slate-800">
        <dt className="text-[10px] text-slate-400">{future ? 'Receitas previstas' : 'Receitas recebidas'}</dt>
        <dd className="text-sm font-bold money-positive break-words">{amount(future ? report?.receivable : available?.received)}</dd>
      </div>
      <div className="p-2.5 rounded-2xl bg-slate-800/60 border border-slate-800">
        <dt className="text-[10px] text-slate-400">{future ? 'Despesas previstas' : 'Despesas pagas'}</dt>
        <dd className="text-sm font-bold money-negative break-words">{amount(future ? report?.payable : available?.paid)}</dd>
      </div>
    </dl>
    <div className="flex items-center justify-between gap-2 mt-3 border-t border-pearl-border">
      <div className="flex items-center gap-1">{future ? 'Saldo total previsto' : 'Saldo total'}
        <FinancialHelp title="Saldo total">Soma o saldo livre, a reserva geral e o dinheiro guardado nas metas.
          Com R$ 700,00 livres e R$ 300,00 guardados, seu saldo total é R$ 1.000,00.</FinancialHelp>
      </div>
      <strong className="tabular-nums break-words" data-testid="home-total">{amount(total)}</strong>
    </div>
    {report && <details className="balance-details">
      <summary>Detalhes do saldo</summary>
      <dl className="wallet-summary" data-testid="home-balance-details">
        {available && <>
          <div><dt>{future ? 'Saldo livre previsto no início do mês' : 'Saldo livre no início do período'}</dt>
            <dd>{amount(future ? available.estimatedOpening : available.opening)}</dd></div>
          {future && <div><dt>Saldo livre disponível hoje</dt><dd>{amount(available.confirmed.free)}</dd></div>}
          <div><dt>{future ? 'Reserva geral de hoje' : 'Reserva geral'}</dt><dd>{amount(available.confirmed.reserve)}</dd></div>
          <div><dt>{future ? 'Guardado em metas hoje' : 'Guardado em metas'}</dt><dd>{amount(available.confirmed.goals)}</dd></div>
          {!future && <div><dt>Estornos e reembolsos</dt><dd>{amount(available.adjustments)}</dd></div>}
        </>}
        {!future && <>
          <div><dt>Ainda a receber · vencimento no mês</dt><dd>{amount(report.receivable)}</dd></div>
          <div><dt>Ainda a pagar · vencimento no mês</dt><dd>{amount(report.payable)}</dd></div>
        </>}
      </dl>
    </details>}
  </section>;
}
