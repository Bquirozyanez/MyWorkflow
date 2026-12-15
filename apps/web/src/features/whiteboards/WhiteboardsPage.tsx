import type { WhiteboardPreviewItem, WhiteboardSummary } from '@myworkflow/shared';
import { Copy, Ellipsis, PenLine, Plus, Presentation, Star, Trash2 } from 'lucide-react';
import { useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { useWhiteboardMutations, useWhiteboards } from '../../api/hooks';
import { Dropdown } from '../../components/Dropdown';
import { EmptyState, ErrorMessage, Spinner } from '../../components/Misc';
import { ConfirmDialog, Modal } from '../../components/Modal';
import { useToast } from '../../components/Toasts';
import { tr } from '../../i18n';
import { formatRelative } from '../../lib/format';
import { previewColors } from './palette';
import { TEMPLATES } from './templates';
import styles from './Whiteboards.module.css';

export function WhiteboardsPage() {
  const { data: boards, isLoading, error } = useWhiteboards();
  const m = useWhiteboardMutations();
  const toast = useToast();
  const navigate = useNavigate();
  const [creating, setCreating] = useState(false);
  const [renaming, setRenaming] = useState<WhiteboardSummary | null>(null);
  const [deleting, setDeleting] = useState<WhiteboardSummary | null>(null);

  const duplicate = async (b: WhiteboardSummary) => {
    try {
      const copy = await m.duplicate.mutateAsync(b.id);
      toast.success(tr('Creada «{name}»', { name: copy.name }));
    } catch (e) {
      toast.error((e as Error).message);
    }
  };

  return (
    <div className="page">
      <div className="page-header">
        <h1>{tr('Whiteboards')}</h1>
        <div className="spacer" />
        <button className="btn btn-primary" onClick={() => setCreating(true)}>
          <Plus size={16} /> {tr('Crear whiteboard')}
        </button>
      </div>
      <p className="muted" style={{ marginTop: 0 }}>
        {tr('Lienzos libres para diagramas de flujo, notas, mapas mentales, tarjetas de issues y cartas Gantt.')}
      </p>
      {isLoading ? (
        <Spinner />
      ) : error ? (
        <ErrorMessage error={error} />
      ) : !boards?.length ? (
        <EmptyState icon={<Presentation size={36} />} title={tr('Aún no tienes whiteboards')}>
          <button className="btn btn-primary" style={{ marginTop: 8 }} onClick={() => setCreating(true)}>
            <Plus size={16} /> {tr('Crear whiteboard')}
          </button>
        </EmptyState>
      ) : (
        <div className={styles.grid}>
          {boards.map((b) => (
            <div key={b.id} className={styles.card}>
              <Link to={`/whiteboards/${b.id}`} className={styles.thumb} aria-label={tr('Abrir {name}', { name: b.name })}>
                <Thumbnail items={b.preview} />
              </Link>
              <div className={styles.cardBody}>
                <button
                  className={`btn btn-subtle btn-icon btn-sm ${b.isFavorite ? styles.starOn : styles.star}`}
                  onClick={() => m.update.mutate({ id: b.id, isFavorite: !b.isFavorite })}
                  aria-label={b.isFavorite ? tr('Quitar de favoritos') : tr('Marcar como favorito')}
                  aria-pressed={b.isFavorite}
                >
                  <Star size={16} fill={b.isFavorite ? 'currentColor' : 'none'} />
                </button>
                <div className={styles.cardText}>
                  <Link to={`/whiteboards/${b.id}`} className={styles.cardTitle}>
                    {b.name}
                  </Link>
                  <div className="small muted truncate">
                    {formatRelative(b.updatedAt)} · {b.nodeCount === 1 ? tr('1 elemento') : tr('{n} elementos', { n: b.nodeCount })}
                  </div>
                </div>
                <Dropdown
                  align="right"
                  trigger={({ toggle }) => (
                    <button className="btn btn-subtle btn-icon btn-sm" onClick={toggle} aria-label={tr('Acciones de {name}', { name: b.name })}>
                      <Ellipsis size={16} />
                    </button>
                  )}
                  items={[
                    { key: 'open', label: tr('Abrir'), onSelect: () => navigate(`/whiteboards/${b.id}`) },
                    { key: 'rename', label: <><PenLine size={14} /> {tr('Renombrar')}</>, onSelect: () => setRenaming(b) },
                    { key: 'dup', label: <><Copy size={14} /> {tr('Duplicar')}</>, onSelect: () => void duplicate(b) },
                    { key: 'delete', label: <><Trash2 size={14} /> {tr('Eliminar')}</>, danger: true, onSelect: () => setDeleting(b) },
                  ]}
                />
              </div>
            </div>
          ))}
        </div>
      )}
      {creating && <CreateWhiteboardModal onClose={() => setCreating(false)} onCreated={(path) => navigate(path)} />}
      {renaming && <RenameWhiteboardModal board={renaming} onClose={() => setRenaming(null)} />}
      {deleting && (
        <ConfirmDialog
          title={tr('Eliminar «{name}»', { name: deleting.name })}
          danger
          confirmLabel={tr('Eliminar')}
          busy={m.remove.isPending}
          message={<p>{tr('Se borra el whiteboard con todo su contenido. Las issues de sus tarjetas no se tocan. Esta acción no se puede deshacer.')}</p>}
          onCancel={() => setDeleting(null)}
          onConfirm={async () => {
            try {
              await m.remove.mutateAsync(deleting.id);
              toast.success(tr('Whiteboard eliminado'));
            } catch (e) {
              toast.error((e as Error).message);
            }
            setDeleting(null);
          }}
        />
      )}
    </div>
  );
}

/** Miniatura SVG a partir de los rectángulos que devuelve el servidor. */
export function Thumbnail({ items }: { items: WhiteboardPreviewItem[] }) {
  const box = useMemo(() => {
    if (!items.length) return null;
    const minX = Math.min(...items.map((i) => i.x));
    const minY = Math.min(...items.map((i) => i.y));
    const maxX = Math.max(...items.map((i) => i.x + i.w));
    const maxY = Math.max(...items.map((i) => i.y + i.h));
    const pad = Math.max(maxX - minX, maxY - minY) * 0.06 + 8;
    return { x: minX - pad, y: minY - pad, w: maxX - minX + pad * 2, h: maxY - minY + pad * 2 };
  }, [items]);
  if (!box) return <div className={styles.thumbEmpty}>{tr('Vacía')}</div>;
  const stroke = Math.max(box.w, box.h) / 180;
  return (
    <svg viewBox={`${box.x} ${box.y} ${box.w} ${box.h}`} preserveAspectRatio="xMidYMid meet" className={styles.thumbSvg} aria-hidden>
      {items.map((it, i) => {
        const c = previewColors(it.type, it.color);
        return (
          <rect
            key={i}
            x={it.x}
            y={it.y}
            width={it.w}
            height={it.h}
            rx={it.type === 'sticky' ? 0 : Math.min(it.w, it.h) * 0.08}
            fill={c.fill}
            stroke={c.stroke}
            strokeWidth={it.type === 'sticky' ? 0 : stroke}
            strokeDasharray={it.type === 'text' ? `${stroke * 3} ${stroke * 2}` : undefined}
          />
        );
      })}
    </svg>
  );
}

function CreateWhiteboardModal({ onClose, onCreated }: { onClose: () => void; onCreated: (path: string) => void }) {
  const m = useWhiteboardMutations();
  const [name, setName] = useState('');
  const [template, setTemplate] = useState(TEMPLATES[0]!.id);
  const [error, setError] = useState<string | null>(null);
  const submit = async (tplId = template) => {
    setError(null);
    const tpl = TEMPLATES.find((t) => t.id === tplId)!;
    const finalName = name.trim() || (tpl.id === 'blank' ? tr('Whiteboard sin título') : tr(tpl.name));
    try {
      const wb = await m.create.mutateAsync({ name: finalName, content: tpl.build() });
      onClose();
      onCreated(tpl.openGantt ? `/whiteboards/${wb.id}/gantt/${tpl.openGantt}` : `/whiteboards/${wb.id}`);
    } catch (e) {
      setError((e as Error).message);
    }
  };
  return (
    <Modal
      title={tr('Crear whiteboard')}
      onClose={onClose}
      width={620}
      footer={
        <>
          <button className="btn btn-subtle" onClick={onClose}>
            {tr('Cancelar')}
          </button>
          <button className="btn btn-primary" onClick={() => void submit()} disabled={m.create.isPending}>
            {tr('Crear')}
          </button>
        </>
      }
    >
      <div className="field">
        <label>{tr('Nombre')}</label>
        <input
          className="input"
          value={name}
          placeholder={tr('Whiteboard sin título')}
          onChange={(e) => setName(e.target.value)}
          onKeyDown={(e) => e.key === 'Enter' && void submit()}
          maxLength={120}
          autoFocus
        />
      </div>
      <div className="field">
        <label>{tr('Plantilla')}</label>
        <div className={styles.templates} role="radiogroup" aria-label={tr('Plantilla')}>
          {TEMPLATES.map((t) => {
            const content = t.build();
            return (
              <button
                key={t.id}
                type="button"
                role="radio"
                aria-checked={template === t.id}
                className={`${styles.template} ${template === t.id ? styles.templateOn : ''}`}
                onClick={() => setTemplate(t.id)}
                onDoubleClick={() => void submit(t.id)}
              >
                <div className={styles.templateThumb}>
                  <Thumbnail items={(content?.nodes ?? []).map((n) => previewOf(n, content!.nodes))} />
                </div>
                <strong>{tr(t.name)}</strong>
                <span className="small muted">{tr(t.description)}</span>
              </button>
            );
          })}
        </div>
      </div>
      {error && <div className="field-error">{error}</div>}
    </Modal>
  );
}

type TplNode = NonNullable<ReturnType<(typeof TEMPLATES)[number]['build']>>['nodes'][number];
function previewOf(n: TplNode, all: TplNode[]): WhiteboardPreviewItem {
  const parent = n.parentId ? all.find((p) => p.id === n.parentId) : undefined;
  return {
    x: n.position.x + (parent?.position.x ?? 0),
    y: n.position.y + (parent?.position.y ?? 0),
    w: n.width ?? 160,
    h: n.height ?? 72,
    type: n.type,
    color: typeof n.data?.color === 'string' ? n.data.color : undefined,
  };
}

export function RenameWhiteboardModal({ board, onClose }: { board: Pick<WhiteboardSummary, 'id' | 'name' | 'description'>; onClose: () => void }) {
  const m = useWhiteboardMutations();
  const [name, setName] = useState(board.name);
  const [description, setDescription] = useState(board.description);
  const [error, setError] = useState<string | null>(null);
  const submit = async () => {
    if (!name.trim()) return setError(tr('El nombre es obligatorio'));
    try {
      await m.update.mutateAsync({ id: board.id, name: name.trim(), description });
      onClose();
    } catch (e) {
      setError((e as Error).message);
    }
  };
  return (
    <Modal
      title={tr('Renombrar whiteboard')}
      onClose={onClose}
      width={460}
      footer={
        <>
          <button className="btn btn-subtle" onClick={onClose}>
            {tr('Cancelar')}
          </button>
          <button className="btn btn-primary" onClick={submit} disabled={m.update.isPending}>
            {tr('Guardar')}
          </button>
        </>
      }
    >
      <div className="field">
        <label className="required">{tr('Nombre')}</label>
        <input className="input" value={name} onChange={(e) => setName(e.target.value)} maxLength={120} autoFocus />
      </div>
      <div className="field">
        <label>{tr('Descripción')}</label>
        <textarea className="textarea" rows={2} value={description} onChange={(e) => setDescription(e.target.value)} maxLength={1000} />
      </div>
      {error && <div className="field-error">{error}</div>}
    </Modal>
  );
}
