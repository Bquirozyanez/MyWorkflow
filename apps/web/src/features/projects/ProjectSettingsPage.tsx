import { PROJECT_KEY_REGEX, STATUS_CATEGORIES, STATUS_CATEGORY_LABELS, type Status, type StatusCategory } from '@myworkflow/shared';
import { Archive, ArchiveRestore, ArrowLeft, ArrowRight, Download, Plus, Trash2, Upload } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import { useArchiveProject, useBoardConfig, useBoardConfigMutations, useProject, useProjectIssues, useUpdateProject } from '../../api/hooks';
import { StatusLozenge } from '../../components/icons';
import { ErrorMessage, Spinner } from '../../components/Misc';
import { Modal } from '../../components/Modal';
import { useToast } from '../../components/Toasts';
import { tr } from '../../i18n';
import styles from './ProjectSettings.module.css';
import { DeleteProjectDialog } from './DeleteProjectDialog';
import { TransitionsSection } from './TransitionsSection';
import { CsvImportModal } from '../transfer/CsvImportModal';
import { downloadFromApi } from '../transfer/download';

export function ProjectSettingsPage() {
  const { projectKey = '' } = useParams();
  const { data: project } = useProject(projectKey);
  return (
    <div className="page">
      <div className="breadcrumbs">
        <Link to="/projects">{tr('Projects')}</Link> / <Link to={`/projects/${projectKey}/board`}>{project?.name}</Link>
      </div>
      <h1 style={{ marginBottom: 20 }}>{tr('Configuración del proyecto')}</h1>
      <DetailsSection />
      <BoardSection />
      <TransitionsSection />
      <TransferSection />
    </div>
  );
}

function TransferSection() {
  const { projectKey = '' } = useParams();
  const toast = useToast();
  const [importing, setImporting] = useState(false);
  return (
    <section className={`card ${styles.section}`}>
      <h2>{tr('Importar y exportar')}</h2>
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 24 }}>
        <div>
          <h3 style={{ marginTop: 0 }}>{tr('Importar issues desde CSV')}</h3>
          <p className="small muted">
            {tr(
              'Crea issues en este proyecto a partir de una hoja de cálculo. Podrás asignar cada columna a un campo y revisar los errores antes de importar; si alguna fila falla, no se importa nada.'
            )}
          </p>
          <button className="btn btn-subtle" onClick={() => setImporting(true)}>
            <Upload size={16} /> {tr('Importar CSV…')}
          </button>
        </div>
        <div>
          <h3 style={{ marginTop: 0 }}>{tr('Exportar el proyecto a JSON')}</h3>
          <p className="small muted">
            {tr(
              'Copia completa (issues, comentarios, historial, sprints y versiones) que puedes importar en otra instalación de MyWorkflow desde Projects. Para exportar issues a CSV usa la lista de issues o Filters.'
            )}
          </p>
          <button
            className="btn btn-subtle"
            onClick={() => void downloadFromApi(`/export/json?project=${projectKey}`, {}, `${projectKey}.json`).catch((e: Error) => toast.error(e.message))}
          >
            <Download size={16} /> {tr('Exportar JSON')}
          </button>
        </div>
      </div>
      {importing && <CsvImportModal projectKey={projectKey} onClose={() => setImporting(false)} />}
    </section>
  );
}

function DetailsSection() {
  const { projectKey = '' } = useParams();
  const { data: project } = useProject(projectKey);
  const update = useUpdateProject(projectKey);
  const archive = useArchiveProject();
  const toast = useToast();
  const navigate = useNavigate();
  const [name, setName] = useState('');
  const [key, setKey] = useState('');
  const [description, setDescription] = useState('');
  const [deleting, setDeleting] = useState(false);

  useEffect(() => {
    if (project) {
      setName(project.name);
      setKey(project.key);
      setDescription(project.description);
    }
  }, [project]);

  if (!project) return <Spinner />;
  const dirty = name !== project.name || key !== project.key || description !== project.description;

  const save = async () => {
    if (!PROJECT_KEY_REGEX.test(key)) return toast.error(tr('Clave no válida (2–10 caracteres A-Z/0-9, empieza por letra)'));
    try {
      const p = await update.mutateAsync({ name, key, description });
      toast.success(tr('Proyecto actualizado'));
      if (p.key !== projectKey) navigate(`/projects/${p.key}/settings`, { replace: true });
    } catch (e) {
      toast.error((e as Error).message);
    }
  };

  return (
    <section className={`card ${styles.section}`}>
      <h2>{tr('Detalles')}</h2>
      <div className={styles.grid}>
        <div className="field">
          <label>{tr('Nombre')}</label>
          <input className="input" value={name} onChange={(e) => setName(e.target.value)} maxLength={80} />
        </div>
        <div className="field">
          <label>{tr('Clave')}</label>
          <input className="input mono" value={key} maxLength={10} onChange={(e) => setKey(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ''))} />
          {key !== project.key && (
            <span className="field-hint">
              {tr('Las issues pasarán a llamarse {a}, {b}… Los enlaces con {old} seguirán funcionando.', { a: `${key}-1`, b: `${key}-2`, old: `${project.key}-N` })}
            </span>
          )}
        </div>
      </div>
      <div className="field">
        <label>{tr('Descripción')}</label>
        <textarea className="textarea" value={description} onChange={(e) => setDescription(e.target.value)} rows={3} />
      </div>
      <div style={{ display: 'flex', gap: 8 }}>
        <button className="btn btn-primary" disabled={!dirty || update.isPending} onClick={save}>
          {tr('Guardar cambios')}
        </button>
        <div className="spacer" />
        <button
          className="btn"
          onClick={() =>
            archive.mutate(
              { key: project.key, archived: !project.archivedAt },
              { onSuccess: () => toast.success(project.archivedAt ? tr('Proyecto restaurado') : tr('Proyecto archivado')), onError: (e) => toast.error(e.message) }
            )
          }
        >
          {project.archivedAt ? <><ArchiveRestore size={15} /> {tr('Restaurar proyecto')}</> : <><Archive size={15} /> {tr('Archivar proyecto')}</>}
        </button>
        <button className="btn btn-danger" onClick={() => setDeleting(true)}>
          <Trash2 size={15} /> {tr('Eliminar proyecto')}
        </button>
      </div>
      {deleting && <DeleteProjectDialog project={project} onClose={() => setDeleting(false)} onDeleted={() => navigate('/projects')} />}
      {project.archivedAt && <p className="small muted">{tr('Un proyecto archivado no admite issues nuevas y no aparece en las listas por defecto.')}</p>}
    </section>
  );
}

function BoardSection() {
  const { projectKey = '' } = useParams();
  const { data: config, isLoading, error } = useBoardConfig(projectKey);
  const { data: issues = [] } = useProjectIssues(projectKey);
  const m = useBoardConfigMutations(projectKey);
  const toast = useToast();
  const [newColumn, setNewColumn] = useState('');
  const [newStatus, setNewStatus] = useState<{ name: string; category: StatusCategory; columnId: number | null }>({ name: '', category: 'in_progress', columnId: null });
  const [deleting, setDeleting] = useState<Status | null>(null);

  if (isLoading) return <Spinner />;
  if (error || !config) return <ErrorMessage error={error} />;

  const onErr = { onError: (e: Error) => toast.error(e.message) };
  const columns = config.columns;
  const statusesOf = (columnId: number | null) => config.statuses.filter((s) => s.columnId === columnId);
  const countIn = (statusId: number) => issues.filter((i) => i.status.id === statusId).length;

  const moveColumn = (idx: number, dir: -1 | 1) => {
    const ids = columns.map((c) => c.id);
    const j = idx + dir;
    if (j < 0 || j >= ids.length) return;
    [ids[idx], ids[j]] = [ids[j]!, ids[idx]!];
    m.reorderColumns.mutate(ids, onErr);
  };

  const unmapped = statusesOf(null);

  return (
    <section className={`card ${styles.section}`}>
      <h2>{tr('Board y estados')}</h2>
      <p className="muted small" style={{ marginTop: 4 }}>
        {tr(
          'Cada columna del board agrupa uno o más estados. Arrastrar una tarjeta a una columna la pasa al primer estado de esa columna. La categoría de cada estado (Por hacer / En curso / Hecho) se usa para el progreso y los reports.'
        )}
      </p>

      <div className={styles.columns}>
        {columns.map((col, idx) => (
          <div key={col.id} className={styles.column}>
            <div className={styles.columnHead}>
              <input
                className="input input-sm"
                defaultValue={col.name}
                onBlur={(e) => e.target.value.trim() && e.target.value !== col.name && m.updateColumn.mutate({ id: col.id, name: e.target.value.trim() }, onErr)}
                aria-label={tr('Nombre de la columna')}
              />
            </div>
            <div className={styles.columnTools}>
              <label className="small muted" title={tr('Límite de trabajo en curso')}>
                {tr('Máx.')}
                <input
                  className="input input-sm"
                  style={{ width: 56, marginLeft: 4 }}
                  type="number"
                  min={1}
                  defaultValue={col.wipLimit ?? ''}
                  onBlur={(e) => {
                    const v = e.target.value === '' ? null : Number(e.target.value);
                    if (v !== col.wipLimit) m.updateColumn.mutate({ id: col.id, wipLimit: v }, onErr);
                  }}
                />
              </label>
              <div className="spacer" />
              <button className="btn btn-subtle btn-icon btn-sm" disabled={idx === 0} onClick={() => moveColumn(idx, -1)} title={tr('Mover a la izquierda')}>
                <ArrowLeft size={14} />
              </button>
              <button className="btn btn-subtle btn-icon btn-sm" disabled={idx === columns.length - 1} onClick={() => moveColumn(idx, 1)} title={tr('Mover a la derecha')}>
                <ArrowRight size={14} />
              </button>
              <button
                className="btn btn-subtle btn-icon btn-sm"
                disabled={columns.length <= 1}
                onClick={() => window.confirm(tr('¿Eliminar la columna "{name}"? Sus estados quedarán sin columna.', { name: col.name })) && m.deleteColumn.mutate(col.id, onErr)}
                title={tr('Eliminar columna')}
              >
                <Trash2 size={14} />
              </button>
            </div>
            <div className={styles.statusList}>
              {statusesOf(col.id).map((s) => (
                <StatusRow key={s.id} status={s} count={countIn(s.id)} onDelete={() => setDeleting(s)} />
              ))}
              {statusesOf(col.id).length === 0 && <div className="small muted">{tr('Sin estados')}</div>}
            </div>
          </div>
        ))}
        <div className={`${styles.column} ${styles.newColumn}`}>
          <input className="input input-sm" placeholder={tr('Nueva columna')} value={newColumn} onChange={(e) => setNewColumn(e.target.value)} />
          <button
            className="btn btn-sm"
            disabled={!newColumn.trim()}
            onClick={() => m.createColumn.mutate(newColumn.trim(), { ...onErr, onSuccess: () => setNewColumn('') })}
          >
            <Plus size={14} /> {tr('Añadir columna')}
          </button>
        </div>
      </div>

      {unmapped.length > 0 && (
        <div className={styles.unmapped}>
          <h3>{tr('Estados sin columna')}</h3>
          <p className="small muted">{tr('Sus issues no aparecen en el board. Asígnales una columna.')}</p>
          {unmapped.map((s) => (
            <StatusRow key={s.id} status={s} count={countIn(s.id)} onDelete={() => setDeleting(s)} />
          ))}
        </div>
      )}

      <h3 style={{ marginTop: 20, marginBottom: 8 }}>{tr('Añadir estado')}</h3>
      <div className={styles.addStatus}>
        <input className="input input-sm" placeholder={tr('Nombre del estado')} value={newStatus.name} onChange={(e) => setNewStatus({ ...newStatus, name: e.target.value })} />
        <select className="select select-sm" value={newStatus.category} onChange={(e) => setNewStatus({ ...newStatus, category: e.target.value as StatusCategory })}>
          {STATUS_CATEGORIES.map((c) => (
            <option key={c} value={c}>
              {tr(STATUS_CATEGORY_LABELS[c])}
            </option>
          ))}
        </select>
        <select className="select select-sm" value={newStatus.columnId ?? ''} onChange={(e) => setNewStatus({ ...newStatus, columnId: e.target.value ? Number(e.target.value) : null })}>
          <option value="">{tr('Sin columna')}</option>
          {columns.map((c) => (
            <option key={c.id} value={c.id}>
              {tr('Columna: {name}', { name: c.name })}
            </option>
          ))}
        </select>
        <button
          className="btn btn-primary btn-sm"
          disabled={!newStatus.name.trim()}
          onClick={() =>
            m.createStatus.mutate(
              { ...newStatus, name: newStatus.name.trim() },
              { ...onErr, onSuccess: () => setNewStatus({ name: '', category: 'in_progress', columnId: null }) }
            )
          }
        >
          {tr('Añadir')}
        </button>
      </div>

      {deleting && <DeleteStatusModal status={deleting} statuses={config.statuses} count={countIn(deleting.id)} onClose={() => setDeleting(null)} />}
    </section>
  );
}

function StatusRow({ status, count, onDelete }: { status: Status; count: number; onDelete: () => void }) {
  const { projectKey = '' } = useParams();
  const { data: config } = useBoardConfig(projectKey);
  const m = useBoardConfigMutations(projectKey);
  const toast = useToast();
  const onErr = { onError: (e: Error) => toast.error(e.message) };
  return (
    <div className={styles.statusRow}>
      <StatusLozenge name={status.name} category={status.category} />
      <span className="small muted">{count}</span>
      <div className="spacer" />
      <select
        className="select select-sm"
        style={{ width: 'auto' }}
        value={status.category}
        title={tr('Categoría')}
        onChange={(e) => m.updateStatus.mutate({ id: status.id, category: e.target.value as StatusCategory }, onErr)}
      >
        {STATUS_CATEGORIES.map((c) => (
          <option key={c} value={c}>
            {tr(STATUS_CATEGORY_LABELS[c])}
          </option>
        ))}
      </select>
      <select
        className="select select-sm"
        style={{ width: 'auto' }}
        value={status.columnId ?? ''}
        title={tr('Columna')}
        onChange={(e) => m.updateStatus.mutate({ id: status.id, columnId: e.target.value ? Number(e.target.value) : null }, onErr)}
      >
        <option value="">{tr('Sin columna')}</option>
        {config?.columns.map((c) => (
          <option key={c.id} value={c.id}>
            {c.name}
          </option>
        ))}
      </select>
      <button
        className="btn btn-subtle btn-icon btn-sm"
        title={tr('Renombrar')}
        onClick={() => {
          const name = window.prompt(tr('Nuevo nombre del estado'), status.name)?.trim();
          if (name && name !== status.name) m.updateStatus.mutate({ id: status.id, name }, onErr);
        }}
      >
        Aa
      </button>
      <button className="btn btn-subtle btn-icon btn-sm" title={tr('Eliminar estado')} onClick={onDelete}>
        <Trash2 size={14} />
      </button>
    </div>
  );
}

function DeleteStatusModal({ status, statuses, count, onClose }: { status: Status; statuses: Status[]; count: number; onClose: () => void }) {
  const { projectKey = '' } = useParams();
  const m = useBoardConfigMutations(projectKey);
  const toast = useToast();
  const others = statuses.filter((s) => s.id !== status.id);
  const [moveTo, setMoveTo] = useState<number | undefined>(others[0]?.id);
  return (
    <Modal
      title={tr('Eliminar estado "{name}"', { name: status.name })}
      onClose={onClose}
      width={460}
      footer={
        <>
          <button className="btn btn-subtle" onClick={onClose}>
            {tr('Cancelar')}
          </button>
          <button
            className="btn btn-danger"
            disabled={m.deleteStatus.isPending}
            onClick={() =>
              m.deleteStatus.mutate(
                { id: status.id, moveTo: count ? moveTo : undefined },
                { onSuccess: () => { toast.success(tr('Estado eliminado')); onClose(); }, onError: (e) => toast.error(e.message) }
              )
            }
          >
            {tr('Eliminar')}
          </button>
        </>
      }
    >
      {count > 0 ? (
        <div className="field">
          <label>{tr('Hay {n} issues en este estado. ¿A qué estado se mueven?', { n: count })}</label>
          <select className="select" value={moveTo} onChange={(e) => setMoveTo(Number(e.target.value))}>
            {others.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </select>
        </div>
      ) : (
        <p>{tr('No hay issues en este estado.')}</p>
      )}
    </Modal>
  );
}
