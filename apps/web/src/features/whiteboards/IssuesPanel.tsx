import { ISSUE_TYPES, ISSUE_TYPE_LABELS, type CreateIssueInput, type Issue, type IssueType } from '@myworkflow/shared';
import { Check, Search, X } from 'lucide-react';
import { useEffect, useState } from 'react';
import { useCreateIssue, useProjects, useSearch } from '../../api/hooks';
import { IssueTypeIcon, StatusLozenge } from '../../components/icons';
import { Modal } from '../../components/Modal';
import { tr } from '../../i18n';

export const ISSUE_DND_TYPE = 'application/x-myworkflow-issue';

/** Panel para añadir issues a la pizarra: clic = al centro de la vista; arrastrar = donde se suelte. */
export function IssuesPanel({ onClose, onAdd, onBoard }: { onClose: () => void; onAdd: (issue: Issue) => void; onBoard: Set<number> }) {
  const { data: projects } = useProjects();
  const [text, setText] = useState('');
  const [debounced, setDebounced] = useState('');
  const [projectKey, setProjectKey] = useState('');
  useEffect(() => {
    const h = setTimeout(() => setDebounced(text.trim()), 200);
    return () => clearTimeout(h);
  }, [text]);
  const { data: results, isFetching } = useSearch({
    text: debounced || undefined,
    projectKeys: projectKey ? [projectKey] : undefined,
    sort: { field: 'updated', dir: 'desc' },
    limit: 50,
  });

  return (
    <aside className="wb-panel" aria-label={tr('Añadir issues')}>
      <div className="wb-panel-head">
        <strong>{tr('Issues')}</strong>
        <span className="spacer" />
        <button className="btn btn-subtle btn-icon btn-sm" onClick={onClose} aria-label={tr('Cerrar panel')}>
          <X size={16} />
        </button>
      </div>
      <div className="wb-panel-filters">
        <div className="wb-panel-search">
          <Search size={14} />
          <input className="input" placeholder={tr('Buscar por clave o texto')} value={text} onChange={(e) => setText(e.target.value)} autoFocus />
        </div>
        <select className="select" value={projectKey} onChange={(e) => setProjectKey(e.target.value)} aria-label={tr('Proyecto')}>
          <option value="">{tr('Todos los proyectos')}</option>
          {projects?.map((p) => (
            <option key={p.id} value={p.key}>
              {p.name} ({p.key})
            </option>
          ))}
        </select>
      </div>
      <p className="wb-panel-hint">{tr('Arrastra una issue al lienzo o haz clic para añadirla.')}</p>
      <ul className="wb-panel-list" aria-busy={isFetching}>
        {results?.map((i) => {
          const already = onBoard.has(i.id);
          return (
            <li key={i.id}>
              <button
                className="wb-panel-item"
                draggable
                onDragStart={(e) => {
                  e.dataTransfer.setData(ISSUE_DND_TYPE, JSON.stringify({ id: i.id, key: i.key }));
                  e.dataTransfer.effectAllowed = 'copy';
                }}
                onClick={() => onAdd(i)}
                title={already ? tr('Ya está en el whiteboard (se añadirá otra tarjeta)') : tr('Añadir al whiteboard')}
              >
                <IssueTypeIcon type={i.type} size={16} />
                <span className="wb-panel-item-text">
                  <span className="wb-panel-key">{i.key}</span> {i.title}
                </span>
                {already ? <Check size={14} className="wb-panel-check" aria-label={tr('En el whiteboard')} /> : <StatusLozenge name={i.status.name} category={i.status.category} />}
              </button>
            </li>
          );
        })}
        {results && !results.length && <li className="wb-panel-empty">{tr('Sin resultados')}</li>}
      </ul>
    </aside>
  );
}

const CONVERTIBLE_TYPES = ISSUE_TYPES.filter((t) => t !== 'subtask');

/** «Convertir en issue»: crea la issue con el texto del elemento y la tarjeta ocupa su lugar. */
export function ConvertToIssueModal({ text, onClose, onCreated }: { text: string; onClose: () => void; onCreated: (issue: Issue) => void }) {
  const { data: projects } = useProjects();
  const create = useCreateIssue();
  const [projectKey, setProjectKey] = useState('');
  const [type, setType] = useState<IssueType>('task');
  const [title, setTitle] = useState(text.replace(/\s+/g, ' ').trim().slice(0, 255));
  const [error, setError] = useState<string | null>(null);
  const key = projectKey || projects?.[0]?.key || '';
  const submit = async () => {
    setError(null);
    if (!key) return setError(tr('Crea antes un proyecto'));
    if (!title.trim()) return setError(tr('El resumen es obligatorio'));
    try {
      const input: CreateIssueInput = { projectKey: key, type, title: title.trim() };
      const issue = await create.mutateAsync(input);
      onCreated(issue);
      onClose();
    } catch (e) {
      setError((e as Error).message);
    }
  };
  return (
    <Modal
      title={tr('Convertir en issue')}
      onClose={onClose}
      width={480}
      footer={
        <>
          <button className="btn btn-subtle" onClick={onClose}>
            {tr('Cancelar')}
          </button>
          <button className="btn btn-primary" onClick={() => void submit()} disabled={create.isPending}>
            {tr('Crear issue')}
          </button>
        </>
      }
    >
      <div className="field">
        <label className="required">{tr('Proyecto')}</label>
        <select className="select" value={key} onChange={(e) => setProjectKey(e.target.value)}>
          {projects?.map((p) => (
            <option key={p.id} value={p.key}>
              {p.name} ({p.key})
            </option>
          ))}
        </select>
      </div>
      <div className="field">
        <label className="required">{tr('Tipo')}</label>
        <select className="select" value={type} onChange={(e) => setType(e.target.value as IssueType)}>
          {CONVERTIBLE_TYPES.map((t) => (
            <option key={t} value={t}>
              {tr(ISSUE_TYPE_LABELS[t])}
            </option>
          ))}
        </select>
      </div>
      <div className="field">
        <label className="required">{tr('Resumen')}</label>
        <input className="input" value={title} onChange={(e) => setTitle(e.target.value)} maxLength={255} autoFocus />
      </div>
      {error && <div className="field-error">{error}</div>}
    </Modal>
  );
}
