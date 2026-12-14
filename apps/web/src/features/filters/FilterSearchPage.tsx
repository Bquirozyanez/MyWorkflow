import {
  DUE_PRESETS,
  ISSUE_TYPE_LABELS,
  ISSUE_TYPES,
  PRIORITIES,
  PRIORITY_LABELS,
  STATUS_CATEGORIES,
  STATUS_CATEGORY_LABELS,
  type SavedFilter,
  type SearchQuery,
} from '@myworkflow/shared';
import { CalendarRange, ChevronDown, Search, Star, X } from 'lucide-react';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router';
import { useFilter, useFilterMutations, useLabels, useMe, useProjects, useSearch, useSprints, useStatusNames, useUsers, useVersions } from '../../api/hooks';
import { Dropdown } from '../../components/Dropdown';
import { IssueTypeIcon, PriorityIcon } from '../../components/icons';
import { IssueTable } from '../../components/IssueTable';
import { EmptyState, ErrorMessage, Spinner } from '../../components/Misc';
import { Modal } from '../../components/Modal';
import { useToast } from '../../components/Toasts';
import { ExportCsvButton } from '../transfer/ExportCsvButton';
import { DEFAULT_SORT, decodeQuery, describeQuery, encodeQuery, normalizeQuery, sameQuery } from './query';
import styles from './Filters.module.css';

/** `/filters/search` (búsqueda sin guardar) y `/filters/:filterId` (filtro guardado). */
export function FilterSearchPage() {
  const { filterId } = useParams();
  const id = filterId ? Number(filterId) : undefined;
  const { data: saved, isLoading, error } = useFilter(id);
  if (id && isLoading) return <Spinner />;
  if (id && (error || !saved)) return <ErrorMessage error={error ?? new Error('Filtro no encontrado')} />;
  return <SearchView key={saved?.id ?? 'new'} saved={saved} />;
}

function SearchView({ saved }: { saved?: SavedFilter }) {
  const [params, setParams] = useSearchParams();
  const navigate = useNavigate();
  const toast = useToast();
  const m = useFilterMutations();
  const raw = params.get('q');
  const query: SearchQuery = raw != null ? decodeQuery(raw) : normalizeQuery(saved?.query ?? {});
  const dirty = saved ? !sameQuery(query, saved.query) : false;
  const [saveAs, setSaveAs] = useState(false);

  const setQuery = (next: SearchQuery) =>
    setParams(
      (p) => {
        p.set('q', encodeQuery(next));
        return p;
      },
      { replace: true }
    );
  const patch = (p: Partial<SearchQuery>) => setQuery(normalizeQuery({ ...query, ...p }));

  const sort = query.sort ?? DEFAULT_SORT;
  const { data: issues, isLoading, error, isFetching } = useSearch({ ...query, sort });

  const save = () =>
    saved &&
    m.update.mutate(
      { id: saved.id, query },
      {
        onSuccess: () => {
          toast.success('Filtro guardado');
          setParams({}, { replace: true });
        },
        onError: (e) => toast.error(e.message),
      }
    );

  return (
    <div className="page" style={{ maxWidth: 'none' }}>
      <div className="breadcrumbs">
        <Link to="/filters">Filters</Link>
      </div>
      <div className="page-header">
        <h1 style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          {saved ? saved.name : 'Buscar issues'}
          {saved && (
            <button
              className={`${styles.star} ${saved.isFavorite ? styles.starOn : ''}`}
              aria-label={saved.isFavorite ? 'Quitar de favoritos' : 'Marcar como favorito'}
              aria-pressed={saved.isFavorite}
              onClick={() => m.update.mutate({ id: saved.id, isFavorite: !saved.isFavorite })}
            >
              <Star size={18} fill={saved.isFavorite ? 'currentColor' : 'none'} />
            </button>
          )}
          {dirty && <span className="lozenge lozenge-todo">Editado</span>}
        </h1>
        <div className="spacer" />
        <ExportCsvButton query={query} small={false} />
        {saved && dirty && (
          <>
            <button className="btn btn-subtle" onClick={() => setParams({}, { replace: true })}>
              Descartar cambios
            </button>
            <button className="btn btn-primary" onClick={save} disabled={m.update.isPending}>
              Guardar
            </button>
          </>
        )}
        <button className={`btn ${saved ? '' : 'btn-primary'}`} onClick={() => setSaveAs(true)}>
          Guardar como…
        </button>
      </div>
      {saved?.description && <p className="muted" style={{ marginTop: -8 }}>{saved.description}</p>}

      <Criteria query={query} patch={patch} onClear={() => setQuery({ sort: query.sort })} />

      {isLoading ? (
        <Spinner />
      ) : error ? (
        <ErrorMessage error={error} />
      ) : !issues?.length ? (
        <EmptyState icon={<Search size={36} />} title="Ninguna issue coincide">
          <p>Prueba a quitar algún criterio.</p>
        </EmptyState>
      ) : (
        <div style={{ opacity: isFetching ? 0.6 : 1, transition: 'opacity .15s' }}>
          <IssueTable
            issues={issues}
            sort={sort}
            onSort={(s) => patch({ sort: s })}
            onOpen={(i) => navigate(`/browse/${i.key}`)}
            showSprint
            showVersion={issues.some((i) => i.fixVersion)}
          />
        </div>
      )}
      <p className="small muted" style={{ marginTop: 8 }}>
        {issues?.length ?? 0} issues{issues?.length === 500 && !query.limit ? ' (se muestran las 500 primeras)' : ''}
      </p>

      {saveAs && (
        <SaveAsModal
          initialName={saved ? `${saved.name} (copia)` : ''}
          query={query}
          onClose={() => setSaveAs(false)}
          onSaved={(f) => navigate(`/filters/${f.id}`)}
        />
      )}
    </div>
  );
}

// ---- Criterios ---------------------------------------------------------------

type Opt<V> = { value: V; label: ReactNode; text?: string };

function MultiSelect<V extends string | number>({
  label,
  options,
  value,
  onChange,
  emptyText = 'Sin opciones',
}: {
  label: string;
  options: Opt<V>[];
  value: V[] | undefined;
  onChange: (v: V[]) => void;
  emptyText?: string;
}) {
  const selected = value ?? [];
  const names = options.filter((o) => selected.includes(o.value)).map((o) => o.text ?? String(o.value));
  return (
    <Dropdown
      keepOpen
      trigger={({ toggle }) => (
        <button className={`btn btn-sm ${selected.length ? 'is-active' : ''}`} onClick={toggle} title={names.join(', ')}>
          <span className="truncate" style={{ maxWidth: 220 }}>
            {label}
            {selected.length ? `: ${names.length <= 2 ? names.join(', ') : `${names[0]} +${names.length - 1}`}` : ''}
          </span>
          <ChevronDown size={14} />
        </button>
      )}
      items={
        options.length
          ? options.map((o) => ({
              key: String(o.value),
              label: (
                <>
                  <input type="checkbox" readOnly checked={selected.includes(o.value)} /> {o.label}
                </>
              ),
              onSelect: () => onChange(selected.includes(o.value) ? selected.filter((x) => x !== o.value) : [...selected, o.value]),
            }))
          : [{ key: 'none', label: emptyText, disabled: true, onSelect: () => {} }]
      }
    />
  );
}

function Popover({ trigger, children }: { trigger: (p: { toggle: () => void }) => ReactNode; children: ReactNode }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const onDoc = (e: MouseEvent) => ref.current && !ref.current.contains(e.target as Node) && setOpen(false);
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false);
    document.addEventListener('mousedown', onDoc);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDoc);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);
  return (
    <div className={styles.popWrap} ref={ref}>
      {trigger({ toggle: () => setOpen((o) => !o) })}
      {open && <div className={styles.pop}>{children}</div>}
    </div>
  );
}

type Range = { from?: string; to?: string };
const DUE_PRESET_LABELS = { overdue: 'Vencidas', thisWeek: 'Esta semana', none: 'Sin fecha límite' } as const;

function DatesFilter({ query, patch }: { query: SearchQuery; patch: (p: Partial<SearchQuery>) => void }) {
  const count = [query.created, query.updated, query.due, query.duePreset].filter(Boolean).length;
  const row = (label: string, field: 'created' | 'updated' | 'due') => {
    const r: Range = query[field] ?? {};
    return (
      <div className={styles.dateRow}>
        <span className={styles.dateLabel}>{label}</span>
        <input
          className="input input-sm"
          type="date"
          aria-label={`${label}: desde`}
          value={r.from ?? ''}
          onChange={(e) => patch({ [field]: { ...r, from: e.target.value || undefined } })}
        />
        <span className="muted">–</span>
        <input
          className="input input-sm"
          type="date"
          aria-label={`${label}: hasta`}
          value={r.to ?? ''}
          min={r.from}
          onChange={(e) => patch({ [field]: { ...r, to: e.target.value || undefined } })}
        />
      </div>
    );
  };
  return (
    <Popover
      trigger={({ toggle }) => (
        <button className={`btn btn-sm ${count ? 'is-active' : ''}`} onClick={toggle}>
          <CalendarRange size={14} /> Fechas{count ? ` (${count})` : ''} <ChevronDown size={14} />
        </button>
      )}
    >
      {row('Creada', 'created')}
      {row('Actualizada', 'updated')}
      {row('Vence', 'due')}
      <div className={styles.dateRow}>
        <span className={styles.dateLabel}>Atajo</span>
        <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap' }}>
          {DUE_PRESETS.map((p) => (
            <button
              key={p}
              className={`btn btn-sm ${query.duePreset === p ? 'is-active' : 'btn-subtle'}`}
              onClick={() => patch({ duePreset: query.duePreset === p ? undefined : p })}
            >
              {DUE_PRESET_LABELS[p]}
            </button>
          ))}
        </div>
      </div>
      <p className="small muted" style={{ margin: '6px 0 0' }}>
        La semana va de lunes a domingo. «Vencidas» solo incluye issues sin terminar.
      </p>
    </Popover>
  );
}

function Criteria({ query, patch, onClear }: { query: SearchQuery; patch: (p: Partial<SearchQuery>) => void; onClear: () => void }) {
  const { data: projects = [] } = useProjects(true);
  const { data: statusNames = [] } = useStatusNames();
  const { data: labels = [] } = useLabels();
  const { data: users = [] } = useUsers();
  const { data: me } = useMe();
  const singleProject = query.projectKeys?.length === 1 ? query.projectKeys[0] : undefined;
  const { data: sprints = [] } = useSprints(singleProject, true);
  const { data: versions = [] } = useVersions(singleProject);
  const [text, setText] = useState(query.text ?? '');

  // Texto con un pequeño retardo para no buscar en cada pulsación.
  useEffect(() => {
    if ((query.text ?? '') === text) return;
    const t = setTimeout(() => patch({ text }), 300);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [text]);
  useEffect(() => setText(query.text ?? ''), [query.text]);

  // Estado: nombres concretos y categorías comparten desplegable (prefijo "cat:").
  const statusValue = [...(query.statusCategories ?? []).map((c) => `cat:${c}`), ...(query.statusNames ?? [])];
  const statusOptions: Opt<string>[] = [
    ...STATUS_CATEGORIES.map((c) => ({
      value: `cat:${c}`,
      text: `Categoría ${STATUS_CATEGORY_LABELS[c]}`,
      label: <span className={`lozenge lozenge-${c}`}>Cualquier «{STATUS_CATEGORY_LABELS[c]}»</span>,
    })),
    ...statusNames.map((s) => ({ value: s.name, text: s.name, label: <span className={`lozenge lozenge-${s.category}`}>{s.name}</span> })),
  ];

  const sprintOptions: Opt<string | number>[] = [
    { value: 'active', label: 'Sprint activo', text: 'activo' },
    { value: 'future', label: 'Sprints futuros', text: 'futuros' },
    { value: 'closed', label: 'Sprints cerrados', text: 'cerrados' },
    { value: 'backlog', label: 'Backlog (sin sprint)', text: 'backlog' },
    ...sprints.map((s) => ({ value: s.id, label: s.name, text: s.name })),
  ];

  const any = Object.keys(query).some((k) => k !== 'sort');

  return (
    <div className={styles.criteria}>
      <div className={styles.textBox}>
        <Search size={15} />
        <input className="input input-sm" placeholder="Buscar texto o clave" value={text} onChange={(e) => setText(e.target.value)} />
      </div>
      <MultiSelect
        label="Proyecto"
        options={projects.map((p) => ({ value: p.key, text: p.key, label: `${p.name} (${p.key})${p.archivedAt ? ' · archivado' : ''}` }))}
        value={query.projectKeys}
        onChange={(v) =>
          patch({ projectKeys: v, sprint: query.sprint?.filter((s) => typeof s !== 'number'), versions: query.versions?.filter((s) => s === 'none') })
        }
      />
      <MultiSelect
        label="Tipo"
        options={ISSUE_TYPES.map((t) => ({ value: t, text: ISSUE_TYPE_LABELS[t], label: <><IssueTypeIcon type={t} /> {ISSUE_TYPE_LABELS[t]}</> }))}
        value={query.types}
        onChange={(v) => patch({ types: v })}
      />
      <MultiSelect
        label="Estado"
        options={statusOptions}
        value={statusValue}
        onChange={(v) =>
          patch({
            statusCategories: v.filter((x) => x.startsWith('cat:')).map((x) => x.slice(4)) as SearchQuery['statusCategories'],
            statusNames: v.filter((x) => !x.startsWith('cat:')),
          })
        }
      />
      <MultiSelect
        label="Prioridad"
        options={PRIORITIES.map((p) => ({ value: p, text: PRIORITY_LABELS[p], label: <><PriorityIcon priority={p} /> {PRIORITY_LABELS[p]}</> }))}
        value={query.priorities}
        onChange={(v) => patch({ priorities: v })}
      />
      <MultiSelect<string | number>
        label="Responsable"
        options={[
          { value: 'me', label: `Yo${me ? ` (${me.name})` : ''}`, text: 'yo' },
          { value: 'unassigned', label: 'Sin asignar', text: 'sin asignar' },
          ...users.filter((u) => u.id !== me?.id).map((u) => ({ value: u.id, label: u.name, text: u.name })),
        ]}
        value={query.assignee}
        onChange={(v) => patch({ assignee: v as SearchQuery['assignee'] })}
      />
      <MultiSelect<string | number>
        label="Sprint"
        options={sprintOptions}
        value={query.sprint}
        onChange={(v) => patch({ sprint: v as SearchQuery['sprint'] })}
      />
      <MultiSelect<string | number>
        label="Versión"
        options={[
          { value: 'none', label: 'Sin versión', text: 'sin versión' },
          ...versions.map((v) => ({ value: v.id, label: `${v.name}${v.status === 'released' ? ' (publicada)' : v.status === 'archived' ? ' (archivada)' : ''}`, text: v.name })),
        ]}
        value={query.versions}
        onChange={(v) => patch({ versions: v as SearchQuery['versions'] })}
        emptyText="Elige un proyecto"
      />
      <MultiSelect
        label="Etiqueta"
        options={labels.map((l) => ({ value: l, label: l, text: l }))}
        value={query.labels}
        onChange={(v) => patch({ labels: v })}
        emptyText="No hay etiquetas"
      />
      <MultiSelect
        label="Story points"
        options={[
          { value: 'yes', label: 'Con story points', text: 'con' },
          { value: 'no', label: 'Sin estimar', text: 'sin estimar' },
        ]}
        value={query.estimated == null ? [] : [query.estimated ? 'yes' : 'no']}
        onChange={(v) => {
          // Elección única: la última marcada gana; desmarcar quita el criterio.
          const last = v.filter((x) => x !== (query.estimated == null ? '' : query.estimated ? 'yes' : 'no')).at(-1);
          patch({ estimated: last ? last === 'yes' : undefined });
        }}
      />
      <DatesFilter query={query} patch={patch} />
      {any && (
        <button className="btn btn-subtle btn-sm" onClick={onClear}>
          <X size={14} /> Limpiar
        </button>
      )}
      {any && <div className={styles.summary}>{describeQuery(query)}</div>}
    </div>
  );
}

function SaveAsModal({
  initialName,
  query,
  onClose,
  onSaved,
}: {
  initialName: string;
  query: SearchQuery;
  onClose: () => void;
  onSaved: (f: SavedFilter) => void;
}) {
  const m = useFilterMutations();
  const toast = useToast();
  const [name, setName] = useState(initialName);
  const [description, setDescription] = useState('');
  const [isFavorite, setFavorite] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const submit = () => {
    if (!name.trim()) return setError('El nombre es obligatorio');
    m.create.mutate(
      { name: name.trim(), description, query, isFavorite },
      {
        onSuccess: (f) => {
          toast.success(`Filtro «${f.name}» guardado`);
          onSaved(f);
        },
        onError: (e) => setError(e.message),
      }
    );
  };
  return (
    <Modal
      title="Guardar filtro"
      onClose={onClose}
      width={460}
      footer={
        <>
          <button className="btn btn-subtle" onClick={onClose}>
            Cancelar
          </button>
          <button className="btn btn-primary" onClick={submit} disabled={m.create.isPending}>
            Guardar
          </button>
        </>
      }
    >
      <form
        onSubmit={(e) => {
          e.preventDefault();
          submit();
        }}
      >
        <div className="field">
          <label className="required">Nombre</label>
          <input className="input" value={name} onChange={(e) => setName(e.target.value)} maxLength={80} autoFocus />
        </div>
        <div className="field">
          <label>Descripción</label>
          <textarea className="textarea" rows={2} value={description} onChange={(e) => setDescription(e.target.value)} maxLength={500} />
        </div>
        <label className="small" style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
          <input type="checkbox" checked={isFavorite} onChange={(e) => setFavorite(e.target.checked)} /> Marcar como favorito
        </label>
        <p className="small muted">{describeQuery(query) || 'Todas las issues'}</p>
        {error && <div className="field-error">{error}</div>}
        <button type="submit" hidden />
      </form>
    </Modal>
  );
}

