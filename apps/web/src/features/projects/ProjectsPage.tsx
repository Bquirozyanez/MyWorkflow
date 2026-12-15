import { PROJECT_KEY_REGEX, type Project } from '@myworkflow/shared';
import { Archive, ArchiveRestore, ArrowDownUp, Ellipsis, FolderPlus, Pencil, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { useArchiveProject, useCreateProject, useProjects } from '../../api/hooks';
import { Avatar } from '../../components/Avatar';
import { Dropdown } from '../../components/Dropdown';
import { EmptyState, ErrorMessage, Spinner } from '../../components/Misc';
import { Modal } from '../../components/Modal';
import { ProjectAvatar } from '../../components/ProjectAvatar';
import { useToast } from '../../components/Toasts';
import { suggestProjectKey } from '../../lib/format';
import { downloadFromApi } from '../transfer/download';
import { JsonImportModal } from '../transfer/JsonImportModal';
import { DeleteProjectDialog } from './DeleteProjectDialog';

export function ProjectsPage() {
  const [showArchived, setShowArchived] = useState(false);
  const { data: projects, isLoading, error } = useProjects(showArchived);
  const [creating, setCreating] = useState(false);
  const [importing, setImporting] = useState(false);
  const [deleting, setDeleting] = useState<Project | null>(null);
  const archive = useArchiveProject();
  const toast = useToast();
  const navigate = useNavigate();

  const toggleArchive = (p: Project) =>
    archive.mutate(
      { key: p.key, archived: !p.archivedAt },
      {
        onSuccess: () => toast.success(p.archivedAt ? `${p.name} restaurado` : `${p.name} archivado`),
        onError: (e) => toast.error(e.message),
      }
    );

  return (
    <div className="page">
      <div className="page-header">
        <h1>Projects</h1>
        <div className="spacer" />
        <label className="small" style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
          <input type="checkbox" checked={showArchived} onChange={(e) => setShowArchived(e.target.checked)} />
          Mostrar archivados
        </label>
        <Dropdown
          align="right"
          trigger={({ toggle }) => (
            <button className="btn btn-subtle" onClick={toggle}>
              <ArrowDownUp size={16} /> Importar / exportar
            </button>
          )}
          items={[
            { key: 'import', label: 'Importar proyectos desde JSON…', onSelect: () => setImporting(true) },
            {
              key: 'export',
              label: 'Exportar todo a JSON (proyectos, filtros, dashboards y whiteboards)',
              onSelect: () => void downloadFromApi('/export/json', {}, 'myworkflow.json').catch((e: Error) => toast.error(e.message)),
            },
          ]}
        />
        <button className="btn btn-primary" onClick={() => setCreating(true)}>
          <FolderPlus size={16} /> Crear proyecto
        </button>
      </div>
      {importing && <JsonImportModal onClose={() => setImporting(false)} />}
      {deleting && <DeleteProjectDialog project={deleting} onClose={() => setDeleting(null)} />}

      {isLoading ? (
        <Spinner />
      ) : error ? (
        <ErrorMessage error={error} />
      ) : !projects?.length ? (
        <EmptyState title="Aún no hay proyectos">
          <button className="btn btn-primary" onClick={() => setCreating(true)}>
            Crear el primero
          </button>
        </EmptyState>
      ) : (
        <div className="card">
          <table className="table">
            <thead>
              <tr>
                <th>Nombre</th>
                <th style={{ width: 110 }}>Clave</th>
                <th style={{ width: 90 }}>Issues</th>
                <th style={{ width: 180 }}>Responsable</th>
                <th style={{ width: 50 }} />
              </tr>
            </thead>
            <tbody>
              {projects.map((p) => (
                <tr key={p.id} style={p.archivedAt ? { opacity: 0.6 } : undefined}>
                  <td>
                    <Link to={`/projects/${p.key}/board`} style={{ display: 'inline-flex', alignItems: 'center', gap: 10, fontWeight: 500 }}>
                      <ProjectAvatar projectKey={p.key} />
                      {p.name}
                    </Link>
                    {p.archivedAt && <span className="chip" style={{ marginLeft: 8 }}>Archivado</span>}
                  </td>
                  <td className="mono">{p.key}</td>
                  <td>{p.issueCount}</td>
                  <td>
                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                      <Avatar user={p.lead} size={22} /> {p.lead?.name ?? '—'}
                    </span>
                  </td>
                  <td>
                    <Dropdown
                      align="right"
                      trigger={({ toggle }) => (
                        <button className="btn btn-subtle btn-icon btn-sm" onClick={toggle} aria-label="Acciones">
                          <Ellipsis size={16} />
                        </button>
                      )}
                      items={[
                        { key: 'edit', label: <><Pencil size={14} /> Configuración</>, onSelect: () => navigate(`/projects/${p.key}/settings`) },
                        {
                          key: 'archive',
                          label: p.archivedAt ? <><ArchiveRestore size={14} /> Restaurar</> : <><Archive size={14} /> Archivar</>,
                          onSelect: () => toggleArchive(p),
                        },
                        { key: 'delete', label: <><Trash2 size={14} /> Eliminar…</>, danger: true, onSelect: () => setDeleting(p) },
                      ]}
                    />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {creating && <CreateProjectModal onClose={() => setCreating(false)} />}
    </div>
  );
}

function CreateProjectModal({ onClose }: { onClose: () => void }) {
  const create = useCreateProject();
  const navigate = useNavigate();
  const toast = useToast();
  const [name, setName] = useState('');
  const [key, setKey] = useState('');
  const [keyTouched, setKeyTouched] = useState(false);
  const [description, setDescription] = useState('');
  const [error, setError] = useState<string | null>(null);
  const effectiveKey = keyTouched ? key : suggestProjectKey(name);
  const keyValid = PROJECT_KEY_REGEX.test(effectiveKey);

  const submit = async () => {
    setError(null);
    if (!name.trim()) return setError('El nombre es obligatorio');
    if (!keyValid) return setError('La clave debe empezar por letra y tener 2–10 caracteres (A-Z, 0-9)');
    try {
      const p = await create.mutateAsync({ name: name.trim(), key: effectiveKey, description });
      toast.success(`Proyecto ${p.name} creado`);
      onClose();
      navigate(`/projects/${p.key}/board`);
    } catch (e) {
      setError((e as Error).message);
    }
  };

  return (
    <Modal
      title="Crear proyecto"
      onClose={onClose}
      width={480}
      footer={
        <>
          <button className="btn btn-subtle" onClick={onClose}>
            Cancelar
          </button>
          <button className="btn btn-primary" onClick={submit} disabled={create.isPending}>
            Crear
          </button>
        </>
      }
    >
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void submit();
        }}
      >
        <div className="field">
          <label className="required">Nombre</label>
          <input className="input" value={name} onChange={(e) => setName(e.target.value)} autoFocus maxLength={80} />
        </div>
        <div className="field">
          <label className="required">Clave</label>
          <input
            className="input mono"
            value={effectiveKey}
            maxLength={10}
            onChange={(e) => {
              setKeyTouched(true);
              setKey(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ''));
            }}
          />
          <span className="field-hint">
            Prefijo de las issues: {effectiveKey ? `${effectiveKey}-1, ${effectiveKey}-2…` : '—'}
          </span>
        </div>
        <div className="field">
          <label>Descripción</label>
          <textarea className="textarea" value={description} onChange={(e) => setDescription(e.target.value)} rows={3} />
        </div>
        {error && <div className="field-error">{error}</div>}
        <button type="submit" hidden />
      </form>
    </Modal>
  );
}
