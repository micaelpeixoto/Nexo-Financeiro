import logo from '../../../public/assets/nexo-icon.png';
import {useId, useLayoutEffect, useRef, useState, type ReactNode} from 'react';
import {Calendar, ChevronLeft, ChevronRight, CircleHelp, ShieldCheck, X} from 'lucide-react';

const monthFormatter = new Intl.DateTimeFormat('pt-BR', {month: 'long', year: 'numeric', timeZone: 'UTC'});

function sentenceCase(text: string) {
  return text ? text.charAt(0).toLocaleUpperCase('pt-BR') + text.slice(1) : text;
}

export function periodLabel(month: string) {
  const date = new Date(month + '-01T00:00:00Z');
  return Number.isNaN(date.valueOf()) ? month : sentenceCase(monthFormatter.format(date));
}

export function shiftPeriod(month: string, offset: -1 | 1) {
  const date = new Date(month + '-01T00:00:00Z');
  date.setUTCMonth(date.getUTCMonth() + offset);
  const year = date.getUTCFullYear();
  if (!(year >= 1 && year <= 9999)) return undefined;
  return date.toISOString().slice(0, 7);
}

// Composition follows the compact previous / period / next bar of the original Header.
export function PeriodBar({month, onChange, disabled, children}: {
  month: string;
  onChange: (month: string) => void;
  disabled?: boolean;
  children?: React.ReactNode;
}) {
  const id = useId();
  const before = shiftPeriod(month, -1);
  const after = shiftPeriod(month, 1);
  const label = children ?? periodLabel(month);
  return <div className="period-bar flex items-center justify-between bg-slate-900 rounded-2xl p-1.5 shadow-xs border border-pearl-border"
    role="group" aria-labelledby={id}>
    <button type="button" className="original-icon-button" aria-label="Mês anterior"
      disabled={disabled || !before} onClick={() => before && onChange(before)}>
      <ChevronLeft size={18} aria-hidden="true" />
    </button>
    <div id={id} className="flex items-center space-x-2 text-center min-w-0 px-2">
      <Calendar size={15} className="shrink-0 text-pearl-text" aria-hidden="true" />
      <span className="font-semibold text-sm text-white truncate">{label}</span>
    </div>
    <button type="button" className="original-icon-button" aria-label="Próximo mês"
      disabled={disabled || !after} onClick={() => after && onChange(after)}>
      <ChevronRight size={18} aria-hidden="true" />
    </button>
  </div>;
}

// The brand row is the JSX of Header.tsx with the V2 storage label and asset URL.
export function OriginalHeader({children}: {children?: ReactNode}) {
  return <header className="sticky top-0 z-30 bg-[var(--app-bg)] pt-safe border-b border-slate-800/90">
    <div className="max-w-md mx-auto px-4 py-2.5">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center space-x-2 min-w-0">
          <img src={logo} alt="" className="w-7 h-7 rounded-lg object-cover border border-pearl-border shadow-xs shrink-0" />
          <span className="font-extrabold text-base tracking-tight text-white truncate">
            Nexo <span className="text-brand-400">Financeiro</span>
          </span>
        </div>
        <div className="inline-flex items-center space-x-1 px-2.5 py-0.5 rounded-full bg-emerald-950/70 text-emerald-300 text-[10px] font-semibold border border-emerald-700/40 shrink-0">
          <ShieldCheck size={11} aria-hidden="true" /><span>Local</span>
        </div>
      </div>
      {children && <div className="header-period">{children}</div>}
    </div>
  </header>;
}

// TransactionDetailModal.tsx supplies the centered, rounded card and its header layout.
export function OriginalDetailDialog({onClose, children, label = "Detalhes do lançamento"}: {onClose: () => void; children: ReactNode; label?: string}) {
  const dialog = useRef<HTMLDialogElement>(null);
  useLayoutEffect(() => {
    const element = dialog.current;
    if (!element) return;
    element.showModal();
    return () => { if (element.open) element.close(); };
  }, []);
  useLayoutEffect(() => { dialog.current?.querySelector<HTMLElement>('[data-detail-title]')?.focus(); }, [label]);
  return <dialog ref={dialog} className="original-detail bg-slate-900 rounded-3xl p-5 shadow-2xl border border-pearl-border"
    aria-label={label} onCancel={event => { event.preventDefault(); onClose(); }}>
    {children}
  </dialog>;
}

export function OriginalCloseButton({onClose, label = "Fechar detalhes"}: {onClose: () => void; label?: string}) {
  return <button type="button" className="original-icon-button" aria-label={label} onClick={onClose}>
    <X size={18} aria-hidden="true" />
  </button>;
}

export function FinancialHelp({title, children}: {title: string; children: ReactNode}) {
  const [open, setOpen] = useState(false);
  const close = () => setOpen(false);
  return <>
    <button type="button" className="original-icon-button financial-help" aria-label={`Ajuda: ${title}`}
      aria-haspopup="dialog" onClick={() => setOpen(true)}><CircleHelp size={16} aria-hidden="true" /></button>
    {open && <OriginalDetailDialog label={title} onClose={close}>
      <div className="flex items-center justify-between gap-2">
        <h3 data-detail-title tabIndex={-1}>{title}</h3>
        <OriginalCloseButton label="Fechar ajuda" onClose={close} />
      </div>
      <div className="financial-help-copy">{children}</div>
    </OriginalDetailDialog>}
  </>;
}

export function RecordIdentifiers({children}: {children: ReactNode}) {
  return <details className="record-identifiers">
    <summary>Identificadores do registro</summary>
    <div className="break-all text-xs text-slate-400">{children}</div>
  </details>;
}
