import {LayoutDashboard, Menu, PieChart, Plus, Receipt, Target} from 'lucide-react';

const navigation = [
  {label: 'Início', icon: LayoutDashboard, current: true},
  {label: 'Extrato', icon: Receipt},
  {label: 'Adicionar lançamento', icon: Plus, add: true},
  {label: 'Orçamento', icon: PieChart},
  {label: 'Metas', icon: Target, description: 'Reserva e Metas'},
  {label: 'Mais', icon: Menu},
];

export function Foundation() {
  return (
    <>
      <header className="shell-header">
        <div className="shell-width flex items-center gap-3">
          <span className="brand-mark" aria-hidden="true">N</span>
          <span className="text-sm font-extrabold">Nexo Financeiro</span>
        </div>
      </header>

      <main id="inicio" className="shell-width foundation">
        <section className="foundation-card" aria-labelledby="foundation-title">
          <p className="environment-label">Ambiente de desenvolvimento</p>
          <h1 id="foundation-title" className="text-3xl font-extrabold tracking-tight">
            Fundação do Nexo V2
          </h1>
          <p className="foundation-description">
            As áreas financeiras estão indisponíveis nesta etapa.
          </p>
        </section>
      </main>

      <footer className="shell-footer">
        <nav aria-label="Navegação principal" className="shell-width grid grid-cols-6">
          {navigation.map(({label, icon: Icon, current, add, description}) => {
            if (current) {
              return (
                <a key={label} href="#inicio" className="nav-item nav-current" aria-current="page">
                  <Icon size={21} aria-hidden="true" />
                  <span>{label}</span>
                </a>
              );
            }

            return (
              <button
                key={label}
                type="button"
                disabled
                className={add ? 'nav-item nav-add' : 'nav-item'}
                aria-label={(description ?? label) + ' — indisponível'}
              >
                <Icon size={add ? 25 : 21} aria-hidden="true" />
                {!add && <span>{label}</span>}
              </button>
            );
          })}
        </nav>
      </footer>
    </>
  );
}
