import {useLayoutEffect, useRef, useState} from 'react';
import {
  ArrowRight,
  BookOpen,
  Check,
  ChevronLeft,
  ChevronRight,
  Compass,
  FlaskConical,
  X,
} from 'lucide-react';
import {chapters} from './chapters';
import './guide.css';

export type GuideMode = 'welcome' | 'tutorial' | 'manual';

type Props = {mode: GuideMode; onMode: (mode: GuideMode) => void; onClose: () => void; onDemo: () => void};

export function Guide({mode, onMode, onClose, onDemo}: Props) {
  const dialog = useRef<HTMLDialogElement>(null);
  const title = useRef<HTMLHeadingElement>(null);
  const chapterTitle = useRef<HTMLHeadingElement>(null);
  const [step, setStep] = useState(0);
  const last = step === chapters.length - 1;
  const progressPercent = Math.round(((step + 1) / chapters.length) * 100);

  useLayoutEffect(() => {
    const element = dialog.current;
    const opener = document.activeElement;
    element?.showModal();
    return () => {
      element?.close();
      if (opener instanceof HTMLElement && opener.isConnected) opener.focus();
    };
  }, []);
  useLayoutEffect(() => { title.current?.focus(); }, [mode]);
  useLayoutEffect(() => {
    if (mode === 'tutorial') chapterTitle.current?.focus();
  }, [mode, step]);

  return (
    <dialog
      ref={dialog}
      className="nexo-guide"
      data-guide-mode={mode}
      aria-labelledby="guide-title"
      onCancel={event => { event.preventDefault(); onClose(); }}
    >
      <header className="guide-header">
        <div className="guide-brand-slot">
          <span className="guide-header-icon" aria-hidden="true">
            {mode === 'welcome' ? <Compass size={20} strokeWidth={2.2} /> : <BookOpen size={19} strokeWidth={2.2} />}
          </span>
          <h2 ref={title} id="guide-title" tabIndex={-1}>
            {mode === 'welcome' ? 'Boas-vindas ao Nexo' : mode === 'tutorial' ? 'Tutorial do Nexo' : 'Manual ilustrado'}
          </h2>
        </div>
        {mode !== 'welcome' && (
          <button type="button" className="guide-close-btn" onClick={onClose}>
            <X size={16} aria-hidden="true" />
            <span>Fechar</span>
          </button>
        )}
      </header>

      {mode === 'welcome' && (
        <div className="guide-welcome">
          <p className="guide-welcome-copy">
            Veja por onde começar e como consultar sua carteira, organizar despesas e guardar dinheiro.
          </p>
          <div className="guide-actions guide-welcome-actions">
            <button type="button" className="guide-primary" onClick={() => onMode('tutorial')}>
              <span>Começar tutorial</span>
              <ArrowRight size={17} aria-hidden="true" />
            </button>
            <button type="button" className="guide-secondary" onClick={() => onMode('manual')}>
              <BookOpen size={17} aria-hidden="true" />
              <span>Abrir manual ilustrado</span>
            </button>
            <button type="button" className="guide-secondary" onClick={onDemo}>
              <FlaskConical size={17} aria-hidden="true" />
              <span>Explorar demonstração</span>
            </button>
            <button type="button" className="guide-ghost" onClick={onClose}>
              Pular
            </button>
          </div>
        </div>
      )}

      {mode === 'tutorial' && (
        <div className="guide-tutorial">
          <div className="guide-progress">
            <div className="guide-progress-row">
              <label htmlFor="guide-step">Passo {step + 1} de {chapters.length}</label>
              <span className="guide-progress-pct" aria-hidden="true">{progressPercent}%</span>
            </div>
            <progress id="guide-step" className="guide-progress-native" value={step + 1} max={chapters.length} />
            <div className="guide-segments" role="group" aria-label="Etapas do tutorial">
              {chapters.map((chapter, index) => {
                const state = index === step ? 'active' : index < step ? 'done' : 'upcoming';
                return (
                  <button
                    key={chapter.id}
                    type="button"
                    className="guide-segment"
                    data-state={state}
                    aria-current={index === step ? 'step' : undefined}
                    aria-label={`Ir para passo ${index + 1}: ${chapter.title}`}
                    onClick={() => setStep(index)}
                  >
                    <span className="guide-segment-bar" aria-hidden="true" />
                  </button>
                );
              })}
            </div>
          </div>

          <Chapter index={step} stepNumber={step + 1} titleRef={chapterTitle} />

          <footer className="guide-actions guide-pagination">
            <button
              type="button"
              className="guide-secondary"
              disabled={step === 0}
              onClick={() => setStep(step - 1)}
            >
              <ChevronLeft size={16} aria-hidden="true" />
              <span>Anterior</span>
            </button>
            <button
              type="button"
              className="guide-primary"
              onClick={last ? onClose : () => setStep(step + 1)}
            >
              <span>{last ? 'Concluir tutorial' : 'Próximo'}</span>
              {last ? <Check size={16} aria-hidden="true" /> : <ChevronRight size={16} aria-hidden="true" />}
            </button>
          </footer>

          <button type="button" className="guide-secondary guide-full-btn" onClick={() => onMode('manual')}>
            <BookOpen size={16} aria-hidden="true" />
            <span>Abrir manual ilustrado</span>
          </button>
        </div>
      )}

      {mode === 'manual' && (
        <div className="guide-manual">
          <nav className="guide-toc" aria-label="Índice do manual">
            <p className="guide-toc-meta" aria-hidden="true">
              {chapters.length} capítulos disponíveis offline
            </p>
            <ol className="guide-index">
              {chapters.map((chapter, index) => {
                const Icon = chapter.icon;
                return (
                  <li key={chapter.id}>
                    <a
                      href={'#guia-' + chapter.id}
                      className="guide-index-card"
                      onClick={event => {
                        event.preventDefault();
                        const target = document.getElementById('guia-' + chapter.id);
                        target?.focus();
                        target?.scrollIntoView?.({block: 'start'});
                      }}
                    >
                      <span className="guide-index-icon" aria-hidden="true">
                        <Icon size={17} />
                      </span>
                      <span className="guide-index-body">
                        <span className="guide-index-num" aria-hidden="true">
                          {String(index + 1).padStart(2, '0')}
                        </span>
                        <span className="guide-index-title">{chapter.title}</span>
                      </span>
                      <ChevronRight size={16} className="guide-index-chevron" aria-hidden="true" />
                    </a>
                  </li>
                );
              })}
            </ol>
          </nav>

          <div className="guide-manual-chapters">
            {chapters.map((chapter, index) => (
              <Chapter key={chapter.id} index={index} stepNumber={index + 1} illustrated />
            ))}
          </div>

          <button type="button" className="guide-secondary guide-full-btn guide-manual-close" onClick={onClose}>
            Fechar manual
          </button>
        </div>
      )}
    </dialog>
  );
}

function Chapter({index, stepNumber, illustrated = false, titleRef}: {
  index: number; stepNumber: number; illustrated?: boolean; titleRef?: React.Ref<HTMLHeadingElement>;
}) {
  const chapter = chapters[index];
  const Icon = chapter.icon;
  const headingId = 'guia-' + chapter.id;

  return (
    <section className={`guide-chapter${illustrated ? ' guide-chapter-manual' : ' guide-chapter-tutorial'}`} aria-labelledby={headingId}>
      <div className="guide-chapter-head">
        <span className="guide-chapter-icon" aria-hidden="true">
          <Icon size={20} strokeWidth={2.1} />
        </span>
        <div className="guide-chapter-heading-group">
          <span className="guide-chapter-kicker" aria-hidden="true">
            Capítulo {String(stepNumber).padStart(2, '0')}
          </span>
          <h3 id={headingId} ref={titleRef} tabIndex={-1}>
            {chapter.title}
          </h3>
        </div>
      </div>

      <p className="guide-chapter-intro">{chapter.intro}</p>

      <ol className="guide-steps">
        {chapter.steps.map(step => (
          <li key={step}>{step}</li>
        ))}
      </ol>

      {illustrated && 'image' in chapter && (
        <figure className="guide-figure">
          <div className="guide-figure-frame">
            <img src={chapter.image} alt={chapter.alt} loading="lazy" />
          </div>
          <figcaption>Exemplo da V2 com dados fictícios.</figcaption>
        </figure>
      )}
    </section>
  );
}
