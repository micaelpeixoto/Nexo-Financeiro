// JSX adapted from src/components/Navigation.tsx. The V2 passes screen selection and actions.
import {
  LayoutDashboard,
  Receipt,
  Plus,
  PieChart,
  Target,
  Menu
} from 'lucide-react';

export type TabType = 'dashboard' | 'transactions' | 'budgets' | 'goals' | 'menu';

interface OriginalNavigationProps {
  activeTab: TabType | 'new';
  onSelectTab: (tab: TabType) => void;
  onOpenNewTransaction: () => void;
}

export function OriginalNavigation({
  activeTab,
  onSelectTab,
  onOpenNewTransaction
}: OriginalNavigationProps) {
  return (
    <footer className="fixed bottom-0 left-0 right-0 z-40 bg-slate-900 border-t border-pearl-border pb-safe shadow-lg">
      <nav aria-label="Navegação principal" className="max-w-md mx-auto px-2 h-16 grid grid-cols-6 items-center relative">
        <button
          type="button"
          onClick={() => onSelectTab('dashboard')}
          className={`flex flex-col items-center justify-center h-full pt-1.5 pb-1 transition-colors relative w-full ${
            activeTab === 'dashboard'
              ? 'text-pearl-text font-semibold'
              : 'text-slate-400 hover:text-slate-200'
          }`}
          aria-label="Início" aria-current={activeTab === 'dashboard' ? 'page' : undefined}
        >
          {activeTab === 'dashboard' && (
            <span className="absolute top-1.5 w-5 h-0.5 rounded-full bg-brand-500" />
          )}
          <LayoutDashboard size={21} aria-hidden="true" strokeWidth={activeTab === 'dashboard' ? 2.4 : 2} />
        </button>

        <button
          type="button"
          onClick={() => onSelectTab('transactions')}
          className={`flex flex-col items-center justify-center h-full pt-1.5 pb-1 transition-colors relative w-full ${
            activeTab === 'transactions'
              ? 'text-pearl-text font-semibold'
              : 'text-slate-400 hover:text-slate-200'
          }`}
          aria-label="Extrato" aria-current={activeTab === 'transactions' ? 'page' : undefined}
        >
          {activeTab === 'transactions' && (
            <span className="absolute top-1.5 w-5 h-0.5 rounded-full bg-brand-500" />
          )}
          <Receipt size={21} aria-hidden="true" strokeWidth={activeTab === 'transactions' ? 2.4 : 2} />
        </button>

        {/* Botão + em Branco Nítido com anel Carmim contido dentro da barra */}
        <div className="flex items-center justify-center h-full">
          <button
            type="button"
            onClick={onOpenNewTransaction}
            className={`w-12 h-12 rounded-full bg-fab-bg hover:opacity-95 active:scale-95 text-fab-ink flex items-center justify-center shadow-md transition-transform focus:outline-none focus:ring-4 focus:ring-brand-500/35 ${
              activeTab === 'new'
                ? 'ring-2 ring-brand-500'
                : 'ring-2 ring-fab-ring'
            }`}
            aria-label="Adicionar lançamento" aria-current={activeTab === 'new' ? 'page' : undefined}
          >
            <Plus size={25} strokeWidth={2.6} aria-hidden="true" />
          </button>
        </div>

        <button
          type="button"
          onClick={() => onSelectTab('budgets')}
          className={`flex flex-col items-center justify-center h-full pt-1.5 pb-1 transition-colors relative w-full ${
            activeTab === 'budgets'
              ? 'text-pearl-text font-semibold'
              : 'text-slate-400 hover:text-slate-200'
          }`}
          aria-label="Orçamento" aria-current={activeTab === 'budgets' ? 'page' : undefined}
        >
          {activeTab === 'budgets' && (
            <span className="absolute top-1.5 w-5 h-0.5 rounded-full bg-brand-500" />
          )}
          <PieChart size={21} aria-hidden="true" strokeWidth={activeTab === 'budgets' ? 2.4 : 2} />
        </button>

        <button
          type="button"
          onClick={() => onSelectTab('goals')}
          className={`flex flex-col items-center justify-center h-full pt-1.5 pb-1 transition-colors relative w-full ${
            activeTab === 'goals'
              ? 'text-pearl-text font-semibold'
              : 'text-slate-400 hover:text-slate-200'
          }`}
          aria-label="Metas" aria-current={activeTab === 'goals' ? 'page' : undefined}
        >
          {activeTab === 'goals' && (
            <span className="absolute top-1.5 w-5 h-0.5 rounded-full bg-brand-500" />
          )}
          <Target size={21} aria-hidden="true" strokeWidth={activeTab === 'goals' ? 2.4 : 2} />
        </button>

        <button
          type="button"
          onClick={() => onSelectTab('menu')}
          className={`flex flex-col items-center justify-center h-full pt-1.5 pb-1 transition-colors relative w-full ${
            activeTab === 'menu'
              ? 'text-pearl-text font-semibold'
              : 'text-slate-400 hover:text-slate-200'
          }`}
          aria-label="Mais" aria-current={activeTab === 'menu' ? 'page' : undefined}
        >
          {activeTab === 'menu' && (
            <span className="absolute top-1.5 w-5 h-0.5 rounded-full bg-brand-500" />
          )}
          <Menu size={21} aria-hidden="true" strokeWidth={activeTab === 'menu' ? 2.4 : 2} />
        </button>
      </nav>
    </footer>
  );
}
