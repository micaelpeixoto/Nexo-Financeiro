import {useEffect, useRef, useState} from 'react';
import {checkBackupSize, summarizeBackup, type BackupData} from '../application/backup.ts';
import type {UserContext} from '../application/read-sample.ts';
import {openIndexedDbBackup, type RestorePreview} from '../infrastructure/indexeddb-backup.ts';
import {formatBRL} from '../../../shared/money/money.ts';

type Store = Awaited<ReturnType<typeof openIndexedDbBackup>>;
export const backupChannel = 'nexo-backup-generation';

function download(data: string, name: string) {
  const url = URL.createObjectURL(new Blob([data], {type: 'application/json'}));
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function Figures({data}: {data: BackupData}) {
  const info = summarizeBackup(data);
  return <dl className="wallet-summary">
    <div><dt>Operações da carteira</dt><dd>{info.operations}{data.wallet === null && ' · sem registro'}</dd></div>
    <div><dt>Saldo livre</dt><dd>{formatBRL(info.free)}</dd></div>
    <div><dt>Reserva geral</dt><dd>{formatBRL(info.reserve)}</dd></div>
    <div><dt>Saldo total</dt><dd>{formatBRL(info.patrimony)}</dd></div>
    <div><dt>Configurações de orçamento</dt><dd>{info.budgets}{data.budget === null && ' · sem registro'}</dd></div>
    <div><dt>Séries</dt><dd>{info.series}</dd></div>
    <div><dt>Prévia experimental</dt><dd>{info.preview ? 'Presente' : 'Sem registro'}</dd></div>
    {info.goals.map(goal => <div key={goal.id}><dt>Meta {goal.name}</dt><dd>{formatBRL(goal.balance)}</dd></div>)}
  </dl>;
}

export function BackupPanel({context, generation, onRestored}: {
  context: UserContext; generation: number | undefined; onRestored: () => void;
}) {
  const store = useRef<Store | undefined>(undefined);
  const running = useRef(false);
  const heading = useRef<HTMLHeadingElement>(null);
  const picker = useRef<HTMLInputElement>(null);
  const [state, setState] = useState<Awaited<ReturnType<Store['inspect']>>>();
  const [previous, setPrevious] = useState<string>();
  const [previousError, setPreviousError] = useState('');
  const [candidate, setReview] = useState<RestorePreview>();
  const review = candidate?.generation === generation ? candidate : undefined;
  const [ready, setReady] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  useEffect(() => {
    let active = true;
    let connection: Store | undefined;
    heading.current?.focus();
    void (async () => {
      try {
        connection = await openIndexedDbBackup(context);
        if (!active) { connection.close(); return; }
        store.current = connection;
        await refresh(connection);
      } catch (cause) {
        if (active) setError(cause instanceof Error ? cause.message : 'Falha ao ler os backups.');
      } finally {
        if (active) setReady(true);
      }
    })();
    return () => { active = false; store.current = undefined; connection?.close(); };
  }, [context]);

  useEffect(() => { if (review) heading.current?.focus(); }, [review]);

  async function perform(action: (connection: Store) => Promise<void>) {
    const connection = store.current;
    if (!connection || running.current) return;
    running.current = true;
    setBusy(true);
    setError('');
    setNotice('');
    try { await action(connection); }
    catch (cause) {
      if (store.current === connection) setError(cause instanceof Error ? cause.message : 'Não foi possível concluir.');
    } finally {
      if (store.current === connection) {
        running.current = false;
        setBusy(false);
      }
    }
  }

  async function refresh(connection: Store) {
    const [current, saved] = await Promise.allSettled([connection.inspect(), connection.preventive()]);
    if (store.current !== connection) return;
    setPrevious(saved.status === 'fulfilled' ? saved.value?.createdAt : undefined);
    setPreviousError(saved.status === 'rejected' ?
      (saved.reason instanceof Error ? saved.reason.message : 'Falha ao consultar a cópia preventiva.') : '');
    setState(current.status === 'fulfilled' ? current.value : undefined);
    if (current.status === 'rejected') throw current.reason;
  }

  useEffect(() => {
    if (candidate && candidate.generation !== generation) {
      setReview(undefined);
      if (generation !== undefined) setError('A base mudou em outra aba. Consulte os dados e faça uma nova revisão.');
    }
  }, [candidate, generation]);

  const locked = !ready || busy;
  const canRestore = state && state.generation === generation && !state.unresolved && !previousError;
  return <section className="wallet-card" aria-labelledby="backup-title">
    <h2 id="backup-title" tabIndex={-1} ref={heading}>{review ? 'Revisar substituição' : 'Backup e restauração'}</h2>
    <p>O JSON contém dados financeiros legíveis. Armazene-o em local privado. O SHA-256 verifica a integridade do arquivo e o arquivo não é criptografado nem autenticado.</p>
    <p>O backup inclui lançamentos com pagamento ou recebimento pendente. Tentativas não confirmadas da carteira e do orçamento ficam fora do arquivo.</p>
    {!ready && <p role="status">Consultando armazenamento…</p>}
    {busy && <p role="status">Processando…</p>}
    {error && <p role="alert" className="wallet-error">{error}</p>}
    {notice && <p role="status">{notice}</p>}
    {state?.unresolved && <p>Resolva as tentativas financeiras pendentes antes de restaurar.</p>}
    {state?.receipt && <p>Última substituição registrada na geração {state.generation}.</p>}
    {review ? <>
      <p>Backup de {new Date(review.file.exportedAt).toLocaleString('pt-BR')} · versão {review.file.version}
        {review.preventive && ' · cópia preventiva'}</p>
      <h3>Dados atuais</h3><Figures data={review.current} />
      <h3>Dados que serão restaurados</h3><Figures data={review.file.modules.financeiro} />
      <p>Confirmar substitui os registros deste contexto. A base atual fica guardada como a nova cópia preventiva.</p>
      <div className="wallet-actions">
        <button type="button" disabled={locked} onClick={() => void perform(async c => {
          let alreadyRestored;
          try {
            ({alreadyRestored} = await c.restore(review));
          } catch (cause) {
            // Refresh the generation even if the final read could not attest the write.
            onRestored();
            if (store.current === c) setReview(undefined);
            throw cause;
          }
          if (store.current === c) setReview(undefined);
          onRestored();
          if (store.current !== c) return;
          await refresh(c);
          if (store.current !== c) return;
          setNotice(alreadyRestored ? 'Esta restauração já estava confirmada. O estado foi conferido.' :
            'Restauração confirmada e conferida.');
          heading.current?.focus();
        })}>Confirmar substituição</button>
        <button type="button" disabled={locked} onClick={() => {
          setReview(undefined);
          requestAnimationFrame(() => picker.current?.focus());
        }}>Cancelar restauração</button>
      </div>
    </> : <>
      <button type="button" disabled={locked} onClick={() => void perform(refresh)}>Consultar dados locais</button>
      <button type="button" disabled={locked || !state} onClick={() => void perform(async c => {
        const data = await c.export();
        if (store.current === c) download(data, 'nexo-backup.json');
      })}>Exportar backup</button>
      <label>Restaurar backup
        <input ref={picker} type="file" accept=".json,application/json" disabled={locked || !canRestore}
          onChange={event => {
            const file = event.currentTarget.files?.[0];
            event.currentTarget.value = '';
            if (!file) return;
            void perform(async c => {
              checkBackupSize(file.size);
              const result = await c.preview(await file.text());
              if (store.current === c) setReview(result);
            });
          }} />
      </label>
      <h3>Cópia preventiva</h3>
      {previousError ? <p role="alert" className="wallet-error">{previousError}</p> : !previous ? <p>{ready ? 'Nenhuma cópia preventiva disponível.' : 'Consultando…'}</p> : <>
        <p>Guardada em {new Date(previous).toLocaleString('pt-BR')}.</p>
        <div className="wallet-actions">
          <button type="button" disabled={locked} onClick={() => void perform(async c => {
            const data = await c.exportPreventive();
            if (store.current === c) download(data, 'nexo-copia-preventiva.json');
          })}>Exportar cópia preventiva</button>
          <button type="button" disabled={locked || !canRestore} onClick={() => void perform(async c => {
            const result = await c.previewPreventive();
            if (store.current === c) setReview(result);
          })}>Revisar recuperação desta cópia</button>
        </div>
      </>}
    </>}
  </section>;
}
