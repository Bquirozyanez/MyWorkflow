import type { HistoryEntry } from '@myworkflow/shared';
import { ArrowRight } from 'lucide-react';
import { useState } from 'react';
import { useAddComment, useComments, useDeleteComment, useHistory, useMe, useUpdateComment } from '../../api/hooks';
import { Avatar } from '../../components/Avatar';
import { Spinner } from '../../components/Misc';
import { isEmptyHtml, RichTextEditor, RichTextView } from '../../components/RichText';
import { useToast } from '../../components/Toasts';
import { formatDateOnly, formatDateTime, formatRelative } from '../../lib/format';
import styles from './IssueDetail.module.css';

export function Activity({ issueKey }: { issueKey: string }) {
  const [tab, setTab] = useState<'comments' | 'history'>('comments');
  return (
    <section className={styles.section}>
      <h3 className={styles.sectionTitle}>Actividad</h3>
      <div className={styles.tabs}>
        <button className={`btn btn-sm ${tab === 'comments' ? 'is-active' : 'btn-subtle'}`} onClick={() => setTab('comments')}>
          Comentarios
        </button>
        <button className={`btn btn-sm ${tab === 'history' ? 'is-active' : 'btn-subtle'}`} onClick={() => setTab('history')}>
          Historial
        </button>
      </div>
      {tab === 'comments' ? <Comments issueKey={issueKey} /> : <History issueKey={issueKey} />}
    </section>
  );
}

function Comments({ issueKey }: { issueKey: string }) {
  const { data: comments, isLoading } = useComments(issueKey);
  const { data: me } = useMe();
  const add = useAddComment(issueKey);
  const update = useUpdateComment(issueKey);
  const del = useDeleteComment(issueKey);
  const toast = useToast();
  const [composing, setComposing] = useState(false);
  const [draft, setDraft] = useState('');
  const [editorKey, setEditorKey] = useState(0);
  const [editingId, setEditingId] = useState<number | null>(null);
  const [editDraft, setEditDraft] = useState('');

  const submit = async () => {
    if (isEmptyHtml(draft)) return;
    try {
      await add.mutateAsync(draft);
      setDraft('');
      setEditorKey((k) => k + 1);
      setComposing(false);
    } catch (e) {
      toast.error((e as Error).message);
    }
  };

  return (
    <div>
      <div className={styles.commentComposer}>
        <Avatar user={me ?? null} size={30} />
        <div style={{ flex: 1, minWidth: 0 }}>
          {composing ? (
            <>
              <RichTextEditor key={editorKey} onChange={setDraft} autoFocus minHeight={70} />
              <div className={styles.editorActions}>
                <button className="btn btn-primary btn-sm" onClick={submit} disabled={add.isPending || isEmptyHtml(draft)}>
                  Guardar
                </button>
                <button className="btn btn-subtle btn-sm" onClick={() => setComposing(false)}>
                  Cancelar
                </button>
              </div>
            </>
          ) : (
            <button className={styles.fakeInput} onClick={() => setComposing(true)}>
              Añadir un comentario…
            </button>
          )}
        </div>
      </div>
      {isLoading && <Spinner />}
      {[...(comments ?? [])].reverse().map((c) => (
        <div key={c.id} className={styles.comment}>
          <Avatar user={c.author} size={30} />
          <div style={{ flex: 1, minWidth: 0 }}>
            <div className={styles.commentMeta}>
              <strong>{c.author?.name ?? 'Alguien'}</strong>
              <span className="muted small" title={formatDateTime(c.createdAt)}>
                {formatRelative(c.createdAt)}
                {c.updatedAt !== c.createdAt && ' · editado'}
              </span>
            </div>
            {editingId === c.id ? (
              <>
                <RichTextEditor initialHtml={c.bodyHtml} onChange={setEditDraft} autoFocus minHeight={60} />
                <div className={styles.editorActions}>
                  <button
                    className="btn btn-primary btn-sm"
                    disabled={isEmptyHtml(editDraft)}
                    onClick={() =>
                      update.mutate({ id: c.id, bodyHtml: editDraft }, { onSuccess: () => setEditingId(null), onError: (e) => toast.error(e.message) })
                    }
                  >
                    Guardar
                  </button>
                  <button className="btn btn-subtle btn-sm" onClick={() => setEditingId(null)}>
                    Cancelar
                  </button>
                </div>
              </>
            ) : (
              <>
                <RichTextView html={c.bodyHtml} />
                <div className={styles.commentActions}>
                  <button
                    className={styles.linkBtn}
                    onClick={() => {
                      setEditDraft(c.bodyHtml);
                      setEditingId(c.id);
                    }}
                  >
                    Editar
                  </button>
                  <button
                    className={styles.linkBtn}
                    onClick={() => window.confirm('¿Eliminar este comentario?') && del.mutate(c.id)}
                  >
                    Eliminar
                  </button>
                </div>
              </>
            )}
          </div>
        </div>
      ))}
      {comments?.length === 0 && !composing && <p className="muted small">Todavía no hay comentarios.</p>}
    </div>
  );
}

const FIELD_LABELS: Record<string, string> = {
  status: 'Estado',
  type: 'Tipo',
  title: 'Resumen',
  description: 'Descripción',
  priority: 'Prioridad',
  assignee: 'Responsable',
  parent: 'Padre',
  storyPoints: 'Story points',
  sprint: 'Sprint',
  version: 'Versión',
  startDate: 'Fecha de inicio',
  dueDate: 'Fecha límite',
  labels: 'Etiquetas',
  link: 'Enlace',
};

function displayValue(field: string, v: string | null) {
  if (v == null || v === '') return <span className="muted">Ninguno</span>;
  if (field === 'startDate' || field === 'dueDate') return formatDateOnly(v);
  return v;
}

function HistoryLine({ e }: { e: HistoryEntry }) {
  if (e.field === 'created') return <span>creó la issue</span>;
  if (e.field === 'description') return <span>actualizó la <strong>Descripción</strong></span>;
  if (e.field === 'link') {
    return e.newValue ? <span>añadió el enlace <strong>{e.newValue}</strong></span> : <span>quitó el enlace <strong>{e.oldValue}</strong></span>;
  }
  return (
    <span>
      cambió <strong>{FIELD_LABELS[e.field] ?? e.field}</strong>
      <span className={styles.historyValues}>
        {displayValue(e.field, e.oldValue)} <ArrowRight size={13} /> {displayValue(e.field, e.newValue)}
      </span>
    </span>
  );
}

function History({ issueKey }: { issueKey: string }) {
  const { data: history, isLoading } = useHistory(issueKey);
  if (isLoading) return <Spinner />;
  return (
    <div>
      {history?.map((e) => (
        <div key={e.id} className={styles.historyItem}>
          <Avatar user={e.actor} size={24} />
          <div>
            <strong>{e.actor?.name ?? 'Sistema'}</strong> <HistoryLine e={e} />
            <div className="muted small" title={formatDateTime(e.createdAt)}>
              {formatRelative(e.createdAt)}
            </div>
          </div>
        </div>
      ))}
    </div>
  );
}
