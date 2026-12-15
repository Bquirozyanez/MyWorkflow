import type { Issue, SearchQuery } from '@myworkflow/shared';
import { Search } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { useFilters, useProjects, useSearch } from '../../../api/hooks';
import { IssueTypeIcon, StatusLozenge } from '../../../components/icons';
import { Modal } from '../../../components/Modal';
import { tr } from '../../../i18n';
import type { GanttSync } from './ganttModel';

type Source = 'search' | 'project' | 'filter';

/** Consulta de las issues de un proyecto o filtro que se sincronizan con la carta. */
export function syncQuery(sync: GanttSync, filterQuery?: SearchQuery): SearchQuery | null {
  if (sync.projectKey)
    return {
      projectKeys: [sync.projectKey],
      types: sync.epicsOnly ? ['epic'] : ['epic', 'story', 'task', 'bug'],
      sort: { field: 'rank', dir: 'asc' },
      limit: 500,
    };
  if (sync.filterId && filterQuery) return { ...filterQuery, limit: 500 };
  return null;
}

/** Añadir issues a la carta: una a una, todas las de un proyecto o las de un filtro guardado. */
export function AddIssuesModal({
  present,
  onClose,
  onAdd,
}: {
  present: Set<number>;
  onClose: () => void;
  onAdd: (issues: Issue[], sync?: GanttSync) => void;
}) {
  const [source, setSource] = useState<Source>('search');
  const { data: projects } = useProjects();
  const { data: filters } = useFilters();
  const [text, setText] = useState('');
  const [debounced, setDebounced] = useState('');
  const [picked, setPicked] = useState<Map<number, Issue>>(new Map());
  const [projectKey, setProjectKey] = useState('');
  const [epicsOnly, setEpicsOnly] = useState(false);
  const [filterId, setFilterId] = useState<number | ''>('');
  const [keepSynced, setKeepSynced] = useState(false);
  useEffect(() => {
    const h = setTimeout(() => setDebounced(text.trim()), 200);
    return () => clearTimeout(h);
  }, [text]);
  useEffect(() => {
    if (!projectKey && projects?.[0]) setProjectKey(projects[0].key);
  }, [projects, projectKey]);

  const filter = filters?.find((f) => f.id === filterId);
  const query = useMemo<SearchQuery | null>(() => {
    if (source === 'search') return { text: debounced || undefined, sort: { field: 'updated', dir: 'desc' }, limit: 50 };
    if (source === 'project') return projectKey ? syncQuery({ projectKey, epicsOnly }) : null;
    return filter ? syncQuery({ filterId: filter.id }, filter.query) : null;
  }, [source, debounced, projectKey, epicsOnly, filter]);
  const { data: results, isFetching } = useSearch(query ?? {}, !!query);

  const bulk = source !== 'search' ? (results ?? []).filter((i) => !present.has(i.id)) : [];
  const count = source === 'search' ? picked.size : bulk.length;

  const submit = () => {
    if (source === 'search') return onAdd([...picked.values()]);
    const sync: GanttSync | undefined = keepSynced
      ? source === 'project'
        ? { projectKey, epicsOnly }
        : { filterId: filter!.id }
      : undefined;
    onAdd(bulk, sync);
  };

  return (
    <Modal
      title={tr('Añadir issues a la carta')}
      onClose={onClose}
      width={600}
      footer={
        <>
          <button className="btn btn-subtle" onClick={onClose}>
            {tr('Cancelar')}
          </button>
          <button className="btn btn-primary" onClick={submit} disabled={!count && !(keepSynced && source !== 'search' && query)}>
            {count ? (count === 1 ? tr('Añadir {n} issue', { n: count }) : tr('Añadir {n} issues', { n: count })) : tr('Añadir')}
          </button>
        </>
      }
    >
      <div className="gantt-modal">
        <div className="gantt-seg" role="radiogroup" aria-label={tr('Origen')}>
          {(
            [
              ['search', 'Buscar'],
              ['project', 'Proyecto'],
              ['filter', 'Filtro guardado'],
            ] as const
          ).map(([id, label]) => (
            <button key={id} role="radio" aria-checked={source === id} className={`btn btn-sm ${source === id ? 'is-active' : 'btn-subtle'}`} onClick={() => setSource(id)}>
              {tr(label)}
            </button>
          ))}
        </div>

        {source === 'search' && (
          <div className="wb-panel-search">
            <Search size={14} />
            <input className="input" placeholder={tr('Buscar por clave o texto')} value={text} onChange={(e) => setText(e.target.value)} autoFocus />
          </div>
        )}
        {source === 'project' && (
          <div className="gantt-modal-row">
            <select className="select" value={projectKey} onChange={(e) => setProjectKey(e.target.value)} aria-label={tr('Proyecto')}>
              {projects?.map((p) => (
                <option key={p.id} value={p.key}>
                  {p.name} ({p.key})
                </option>
              ))}
            </select>
            <label className="small gantt-check">
              <input type="checkbox" checked={epicsOnly} onChange={(e) => setEpicsOnly(e.target.checked)} /> {tr('Solo épicas')}
            </label>
          </div>
        )}
        {source === 'filter' && (
          <select className="select" value={filterId} onChange={(e) => setFilterId(e.target.value ? Number(e.target.value) : '')} aria-label={tr('Filtro')}>
            <option value="">{tr('Elige un filtro…')}</option>
            {filters?.map((f) => (
              <option key={f.id} value={f.id}>
                {f.name}
              </option>
            ))}
          </select>
        )}

        <ul className="gantt-modal-list" aria-busy={isFetching}>
          {query &&
            results?.map((i) => {
              const already = present.has(i.id);
              const checked = source === 'search' ? picked.has(i.id) : !already;
              return (
                <li key={i.id}>
                  <label className={`gantt-modal-item ${already ? 'is-present' : ''}`}>
                    <input
                      type="checkbox"
                      checked={already || checked}
                      disabled={already || source !== 'search'}
                      onChange={(e) =>
                        setPicked((m) => {
                          const n = new Map(m);
                          if (e.target.checked) n.set(i.id, i);
                          else n.delete(i.id);
                          return n;
                        })
                      }
                    />
                    <IssueTypeIcon type={i.type} size={16} />
                    <span className="wb-panel-item-text">
                      <span className="wb-panel-key">{i.key}</span> {i.title}
                    </span>
                    {already ? <span className="small muted">{tr('Ya está')}</span> : <StatusLozenge name={i.status.name} category={i.status.category} />}
                  </label>
                </li>
              );
            })}
          {query && results && !results.length && <li className="wb-panel-empty">{tr('Sin resultados')}</li>}
        </ul>

        {source !== 'search' && (
          <label className="small gantt-check">
            <input type="checkbox" checked={keepSynced} onChange={(e) => setKeepSynced(e.target.checked)} />{' '}
            {source === 'project'
              ? tr('Mantener sincronizada: las issues nuevas del proyecto se añadirán solas')
              : tr('Mantener sincronizada: las issues nuevas del filtro se añadirán solas')}
          </label>
        )}
      </div>
    </Modal>
  );
}
