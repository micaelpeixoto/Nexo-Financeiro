import {OriginalHeader, PeriodBar} from './LegacyPresentation';
import {OriginalNavigation, type TabType} from './OriginalNavigation';
import {ArrowLeft} from 'lucide-react';
import {Fragment, useCallback, useEffect, useMemo, useRef, useState} from 'react';
import {openIndexedDbWallets} from '../modules/financeiro/infrastructure/indexeddb-wallets';
import {WalletPanel, type WalletScreen} from '../modules/financeiro/presentation/WalletPanel';

import {openIndexedDbBudgets} from '../modules/financeiro/infrastructure/indexeddb-budgets';
import {BudgetPanel, todayLocal} from '../modules/financeiro/presentation/BudgetPanel';

import {ReportsPanel} from '../modules/financeiro/presentation/ReportsPanel';
import {ReservePanel} from '../modules/financeiro/presentation/ReservePanel';

import {BackupPanel, backupChannel} from '../modules/financeiro/presentation/BackupPanel';
import {openIndexedDbBackup} from '../modules/financeiro/infrastructure/indexeddb-backup';

import {CalendarPanel, DemoPanel, HelpPanel, MoreMenu, moreTitle, type MoreScreen} from './MorePanel';
import {Guide, type GuideMode} from './guide/Guide';
import {markWelcomeSeen, shouldShowWelcome} from './guide/welcomePreference';

type Screen = WalletScreen | 'orcamento' | 'metas' | 'mais' | MoreScreen;
const titles: Record<Screen, string> = {
  inicio: 'Carteira pessoal', extrato: 'Extrato', novo: 'Novo lançamento', orcamento: 'Orçamento',
  metas: 'Reserva e Metas', mais: 'Mais', backup: moreTitle('backup'), calendario: moreTitle('calendario'),
  relatorios: moreTitle('relatorios'),
  'saldo-inicial': moreTitle('saldo-inicial'), ajuda: moreTitle('ajuda'), demonstracao: moreTitle('demonstracao'),
};
const owner = {userId: 'carteira-ficticia-v2'};
const tabScreens: Record<TabType, Screen> = {
  dashboard: 'inicio', transactions: 'extrato', budgets: 'orcamento', goals: 'metas', menu: 'mais',
};

export function Foundation() {
  const [month, setMonth] = useState(() => todayLocal().slice(0, 7));
  const [guide, setGuide] = useState<GuideMode | undefined>(() =>
    shouldShowWelcome(() => window.localStorage) ? 'welcome' : undefined);
  const [screen, setScreen] = useState<Screen>('inicio');
  const [reserveEntry, setReserveEntry] = useState<string>();
  const walletScreen = screen === 'inicio' || screen === 'extrato' || screen === 'novo' || screen === 'saldo-inicial';
  const requiresStorage = walletScreen || screen === 'orcamento' || screen === 'metas' || screen === 'calendario' || screen === 'relatorios';
  const moreSubscreen = screen === 'backup' || screen === 'saldo-inicial' || screen === 'calendario' || screen === 'ajuda' || screen === 'demonstracao' || screen === 'relatorios';
  const moreArea = screen === 'mais' || moreSubscreen;
  const [generation, setGeneration] = useState<number>();
  const channel = useRef<BroadcastChannel | undefined>(undefined);
  const refresh = useRef<() => void>(() => {});
  const context = useMemo(() => ({...owner, generation}), [generation]);
  useEffect(() => {
    let active = true;
    let reading = false;
    let connection: Awaited<ReturnType<typeof openIndexedDbBackup>> | undefined;
    async function read() {
      if (reading || !active) return;
      reading = true;
      try {
        connection ??= await openIndexedDbBackup(owner);
        if (!active) { connection.close(); return; }
        const value = await connection.readGeneration();
        if (active) setGeneration(value);
      } catch {
        connection?.close();
        connection = undefined;
        if (active) setGeneration(undefined);
      } finally { reading = false; }
    }
    function check() { void read(); }
    refresh.current = check;
    if (typeof BroadcastChannel !== 'undefined') {
      channel.current = new BroadcastChannel(backupChannel);
      channel.current.onmessage = check;
    }
    window.addEventListener('focus', check);
    document.addEventListener('visibilitychange', check);
    const timer = setInterval(check, 1500);
    check();
    return () => {
      active = false;
      connection?.close();
      channel.current?.close();
      channel.current = undefined;
      clearInterval(timer);
      window.removeEventListener('focus', check);
      document.removeEventListener('visibilitychange', check);
    };
  }, []);
  useEffect(() => { setReserveEntry(undefined); }, [generation]);
  const restored = useCallback(() => {
    refresh.current();
    channel.current?.postMessage('restored');
  }, []);
  const main = useRef<HTMLElement>(null);
  const shouldFocus = useRef(false);
  function navigate(destination: Screen) {
    if (destination === screen) return;
    shouldFocus.current = true;
    setScreen(destination);
  }
  useEffect(() => {
    if (!shouldFocus.current) return;
    shouldFocus.current = false;
    const title = main.current?.querySelector<HTMLElement>('[data-current-screen] h2[tabindex="-1"]:not([hidden])')
      ?? main.current?.querySelector<HTMLElement>('h1');
    title?.focus();
  }, [screen]);

  function closeGuide() {
    markWelcomeSeen(() => window.localStorage);
    setGuide(undefined);
  }

  return <>
    <OriginalHeader>
      {(screen === 'inicio' || screen === 'extrato' || screen === 'orcamento' || screen === 'calendario') &&
        <PeriodBar month={month} onChange={setMonth} />}
    </OriginalHeader>

    <main id="inicio" ref={main} className="max-w-md mx-auto w-full wallet original-main" data-screen={screen}>
      <p className="environment-label sr-only">Ambiente de desenvolvimento</p>
      <h1 id="foundation-title" tabIndex={-1} className="screen-title">{titles[screen]}</h1>
      {moreSubscreen && (
        <div className="subscreen-bar flex items-center justify-between gap-2 px-1">
          <button
            type="button"
            onClick={() => navigate('mais')}
            className="subscreen-back inline-flex items-center gap-1.5 text-xs font-bold text-slate-200 hover:text-white"
          >
            <ArrowLeft size={14} aria-hidden="true" />
            <span>Voltar ao menu Mais</span>
          </button>
          <span className="text-[11px] font-semibold text-slate-400">{titles[screen]}</span>
        </div>
      )}
      {generation === undefined && requiresStorage &&
        <p className="wallet-card wallet-feedback" role="status">Aguardando uma leitura válida da base local. Consulte Mais para opções de backup.</p>}
      {generation !== undefined && <Fragment key={generation}>
        <div className="wallet-screens" hidden={!walletScreen} data-current-screen={walletScreen ? '' : undefined}>
          <WalletPanel screen={walletScreen ? screen : 'inicio'} active={walletScreen} month={month} onMonthChange={setMonth} context={context} openStore={openIndexedDbWallets} onNavigate={navigate}
            onMetas={entryId => { setReserveEntry(entryId); navigate('metas'); }}
            onMoment={(destination, date) => {
              if (date) setMonth(date.slice(0, 7));
              if (destination === 'metas') setReserveEntry(undefined);
              navigate(destination);
            }} />
        </div>
        {screen === 'metas' && <div data-current-screen>
          <ReservePanel key={reserveEntry ?? 'metas'} context={context} entryId={reserveEntry} onWallet={() => navigate('extrato')}
            openStore={openIndexedDbWallets} getToday={todayLocal} />
        </div>}
        {screen === 'orcamento' && <div data-current-screen>
          <BudgetPanel month={month} context={context} getToday={todayLocal} openStore={openIndexedDbBudgets} openWallets={openIndexedDbWallets} />
        </div>}
      </Fragment>}
      {screen === 'mais' && <div data-current-screen><MoreMenu navigate={navigate} /></div>}
      {screen === 'ajuda' && <div data-current-screen><HelpPanel onGuide={setGuide} /></div>}
      {screen === 'demonstracao' && <div data-current-screen><DemoPanel /></div>}
      {screen === 'calendario' && generation !== undefined && <div data-current-screen key={generation}><CalendarPanel month={month} onMonthChange={setMonth} context={context} /></div>}
      {screen === 'relatorios' && generation !== undefined && <div data-current-screen key={generation}>
        <ReportsPanel context={context} />
      </div>}
      {screen === 'backup' && <div data-current-screen><BackupPanel context={owner} generation={generation} onRestored={restored} /></div>}
    </main>

    {guide && <Guide mode={guide} onMode={setGuide} onClose={closeGuide} onDemo={() => {
      closeGuide();
      navigate('demonstracao');
    }} />}

    <OriginalNavigation
      activeTab={screen === 'novo' ? 'new' : moreArea ? 'menu' : screen === 'metas' ? 'goals'
        : screen === 'orcamento' ? 'budgets' : screen === 'extrato' ? 'transactions' : 'dashboard'}
      onSelectTab={tab => { setReserveEntry(undefined); navigate(tabScreens[tab]); }}
      onOpenNewTransaction={() => { setReserveEntry(undefined); navigate('novo'); }}
    />
  </>;
}
