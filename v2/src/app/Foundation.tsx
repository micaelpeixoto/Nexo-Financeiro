import {Fragment, useCallback, useEffect, useMemo, useRef, useState} from 'react';
import {LayoutDashboard, Menu, PieChart, Plus, Receipt, Target} from 'lucide-react';
import {openIndexedDbWallets} from '../modules/financeiro/infrastructure/indexeddb-wallets';
import {WalletPanel, type WalletScreen} from '../modules/financeiro/presentation/WalletPanel';

import {openIndexedDbBudgets} from '../modules/financeiro/infrastructure/indexeddb-budgets';
import {BudgetPanel, todayLocal} from '../modules/financeiro/presentation/BudgetPanel';

import {ReservePanel} from '../modules/financeiro/presentation/ReservePanel';

import {BackupPanel, backupChannel} from '../modules/financeiro/presentation/BackupPanel';
import {openIndexedDbBackup} from '../modules/financeiro/infrastructure/indexeddb-backup';

type Screen = WalletScreen | 'orcamento' | 'metas' | 'backup';
const owner = {userId: 'carteira-ficticia-v2'};
const navigation: {label: string; icon: typeof Plus; screen?: Screen; add?: boolean; description?: string}[] = [
  {label: 'Início', icon: LayoutDashboard, screen: 'inicio'},
  {label: 'Extrato', icon: Receipt, screen: 'extrato'},
  {label: 'Adicionar lançamento', icon: Plus, add: true, screen: 'novo'},
  {label: 'Orçamento', icon: PieChart, screen: 'orcamento'},
  {label: 'Metas', icon: Target, screen: 'metas', description: 'Reserva e Metas'},
  {label: 'Mais', icon: Menu, screen: 'backup'},
];

export function Foundation() {
  const [screen, setScreen] = useState<Screen>('inicio');
  const [reserveEntry, setReserveEntry] = useState<string>();
  const walletScreen = screen !== 'metas' && screen !== 'orcamento' && screen !== 'backup';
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
    main.current?.querySelector<HTMLElement>('[data-current-screen] h2[tabindex="-1"]')?.focus();
  }, [screen]);

  return <>
    <header className="shell-header">
      <div className="shell-width flex items-center gap-3">
        <span className="brand-mark" aria-hidden="true">N</span>
        <span className="text-sm font-extrabold">Nexo Financeiro</span>
      </div>
    </header>

    <main id="inicio" ref={main} className="shell-width wallet">
      <p className="environment-label">Ambiente de desenvolvimento</p>
      <h1 id="foundation-title" className="text-3xl font-extrabold tracking-tight">{screen === 'orcamento' ? 'Orçamento' : screen === 'metas' ? 'Reserva e Metas' : screen === 'backup' ? 'Backup e restauração' : 'Carteira pessoal'}</h1>
      {generation === undefined && screen !== 'backup' &&
        <p role="status">Aguardando uma leitura válida da base local. Consulte Mais para opções de backup.</p>}
      {generation !== undefined && <Fragment key={generation}>
        <div className="wallet-screens" hidden={!walletScreen} data-current-screen={walletScreen ? '' : undefined}>
          <WalletPanel screen={walletScreen ? screen : 'inicio'} active={walletScreen} context={context} openStore={openIndexedDbWallets} onNavigate={navigate}
            onMetas={entryId => { setReserveEntry(entryId); navigate('metas'); }} />
        </div>
        {screen === 'metas' && <div data-current-screen>
          <ReservePanel key={reserveEntry ?? 'metas'} context={context} entryId={reserveEntry} onWallet={() => navigate('extrato')}
            openStore={openIndexedDbWallets} getToday={todayLocal} />
        </div>}
        {screen === 'orcamento' && <div data-current-screen>
          <BudgetPanel context={context} getToday={todayLocal} openStore={openIndexedDbBudgets} openWallets={openIndexedDbWallets} />
        </div>}
      </Fragment>}
      {screen === 'backup' && <div data-current-screen><BackupPanel context={owner} generation={generation} onRestored={restored} /></div>}
    </main>

    <footer className="shell-footer">
      <nav aria-label="Navegação principal" className="shell-width grid grid-cols-6">
        {navigation.map(({label, icon: Icon, screen: destination, add, description}) => (
          <button key={label} type="button" disabled={!destination}
            onClick={() => { if (destination) { setReserveEntry(undefined); navigate(destination); } }}
            aria-current={destination === screen ? 'page' : undefined}
            className={`nav-item${add ? ' nav-add' : ''}${destination === screen ? ' nav-current' : ''}`}
            aria-label={destination ? label : (description ?? label) + ' — indisponível'}>
            <Icon size={add ? 25 : 21} aria-hidden="true" />
            {!add && <span>{label}</span>}
          </button>
        ))}
      </nav>
    </footer>
  </>;
}
