import { VERSION_STATUS_LABELS, type Version, type VersionStatus } from '@myworkflow/shared';
import { AlertTriangle, MoreHorizontal, Package, Plus } from 'lucide-react';
import { useState } from 'react';
import { Link, useParams } from 'react-router';
import { useProject, useVersionMutations, useVersions } from '../../api/hooks';
import { CategoryProgress } from '../../components/charts/Charts';
import { Dropdown } from '../../components/Dropdown';
import { ConfirmDialog } from '../../components/Modal';
import { EmptyState, ErrorMessage, Spinner } from '../../components/Misc';
import { useToast } from '../../components/Toasts';
import { formatDateOnly, todayDateOnly } from '../../lib/format';
import styles from './Releases.module.css';
import { ReleaseModal, VersionFormModal } from './VersionModals';

type Tab = VersionStatus | 'all';
const TABS: { id: Tab; label: string }[] = [
  { id: 'unreleased', label: 'Sin publicar' },
  { id: 'released', label: 'Publicadas' },
  { id: 'archived', label: 'Archivadas' },
  { id: 'all', label: 'Todas' },
];

export const versionLozenge = (s: VersionStatus) => (
  <span className={`lozenge ${s === 'released' ? 'lozenge-done' : s === 'unreleased' ? 'lozenge-in_progress' : 'lozenge-todo'}`}>
    {VERSION_STATUS_LABELS[s]}
  </span>
);

/** Una versión sin publicar con fecha pasada y trabajo pendiente. */
export const isOverdue = (v: Version) =>
  v.status === 'unreleased' && !!v.releaseDate && v.releaseDate < todayDateOnly() && v.counts.todo + v.counts.in_progress > 0;

export function ReleasesPage() {
  const { projectKey = '' } = useParams();
  const { data: project } = useProject(projectKey);
  const { data: versions, isLoading, error } = useVersions(projectKey);
  const m = useVersionMutations(projectKey);
  const toast = useToast();
  const [tab, setTab] = useState<Tab>('unreleased');
  const [editing, setEditing] = useState<Version | 'new' | null>(null);
  const [releasing, setReleasing] = useState<Version | null>(null);
  const [deleting, setDeleting] = useState<Version | null>(null);

  const shown = (versions ?? []).filter((v) => tab === 'all' || v.status === tab);
  const count = (t: Tab) => (versions ?? []).filter((v) => t === 'all' || v.status === t).length;
  const setStatus = async (v: Version, status: 'unreleased' | 'archived', msg: string) => {
    try {
      await m.update.mutateAsync({ id: v.id, status });
      toast.success(msg);
    } catch (e) {
      toast.error((e as Error).message);
    }
  };

  return (
    <div className="page" style={{ maxWidth: 1200 }}>
      <div className="breadcrumbs">
        <Link to="/projects">Projects</Link> / <Link to={`/projects/${projectKey}/board`}>{project?.name}</Link>
      </div>
      <div className="page-header">
        <h1>Releases</h1>
        <div className="spacer" />
        <button className="btn btn-primary" onClick={() => setEditing('new')}>
          <Plus size={16} /> Crear versión
        </button>
      </div>
      <div className={styles.tabs} role="tablist">
        {TABS.map((t) => (
          <button key={t.id} role="tab" aria-selected={tab === t.id} className={`btn btn-sm ${tab === t.id ? 'is-active' : 'btn-subtle'}`} onClick={() => setTab(t.id)}>
            {t.label} <span className="muted">{count(t.id)}</span>
          </button>
        ))}
      </div>
      {isLoading ? (
        <Spinner />
      ) : error ? (
        <ErrorMessage error={error} />
      ) : !shown.length ? (
        <EmptyState icon={<Package size={40} />} title={versions?.length ? 'No hay versiones en esta vista' : 'Aún no hay versiones'}>
          <p>Agrupa issues en versiones para planificar entregas y seguir su progreso.</p>
        </EmptyState>
      ) : (
        <div className="card" style={{ overflow: 'auto' }}>
          <table className="table" style={{ minWidth: 900 }}>
            <thead>
              <tr>
                <th>Versión</th>
                <th style={{ width: 120 }}>Estado</th>
                <th style={{ width: 220 }}>Progreso</th>
                <th style={{ width: 120 }}>Inicio</th>
                <th style={{ width: 150 }}>Publicación</th>
                <th>Descripción</th>
                <th style={{ width: 48 }} />
              </tr>
            </thead>
            <tbody>
              {shown.map((v) => {
                const total = v.counts.todo + v.counts.in_progress + v.counts.done;
                return (
                  <tr key={v.id}>
                    <td className={styles.nameCell}>
                      <Link to={String(v.id)}>{v.name}</Link>
                    </td>
                    <td>{versionLozenge(v.status)}</td>
                    <td className={styles.progressCell}>
                      <CategoryProgress counts={v.counts} />
                      <div className="small muted" style={{ marginTop: 4 }}>
                        {total ? `${v.counts.done} de ${total} hechas` : 'Sin issues'}
                      </div>
                    </td>
                    <td className="small" style={{ whiteSpace: 'nowrap' }}>
                      {formatDateOnly(v.startDate) || <span className="muted">—</span>}
                    </td>
                    <td className="small" style={{ whiteSpace: 'nowrap' }}>
                      {isOverdue(v) ? (
                        <span className={styles.overdue} title="La fecha de publicación ha pasado y quedan issues sin terminar">
                          <AlertTriangle size={14} /> {formatDateOnly(v.releaseDate)}
                        </span>
                      ) : (
                        formatDateOnly(v.releaseDate) || <span className="muted">—</span>
                      )}
                    </td>
                    <td className="small muted">
                      <div className="truncate" style={{ maxWidth: 320 }}>
                        {v.description}
                      </div>
                    </td>
                    <td>
                      <Dropdown
                        align="right"
                        trigger={({ toggle }) => (
                          <button className="btn btn-subtle btn-icon btn-sm" onClick={toggle} aria-label={`Acciones de ${v.name}`}>
                            <MoreHorizontal size={16} />
                          </button>
                        )}
                        items={[
                          { key: 'edit', label: 'Editar', onSelect: () => setEditing(v) },
                          ...(v.status === 'unreleased' ? [{ key: 'release', label: 'Publicar', onSelect: () => setReleasing(v) }] : []),
                          ...(v.status === 'released'
                            ? [{ key: 'unrelease', label: 'Deshacer publicación', onSelect: () => setStatus(v, 'unreleased', `${v.name} vuelve a estar sin publicar`) }]
                            : []),
                          v.status === 'archived'
                            ? { key: 'restore', label: 'Desarchivar', onSelect: () => setStatus(v, 'unreleased', `${v.name} desarchivada`) }
                            : { key: 'archive', label: 'Archivar', onSelect: () => setStatus(v, 'archived', `${v.name} archivada`) },
                          { key: 'delete', label: 'Eliminar', danger: true, onSelect: () => setDeleting(v) },
                        ]}
                      />
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      {editing && <VersionFormModal projectKey={projectKey} version={editing === 'new' ? undefined : editing} onClose={() => setEditing(null)} />}
      {releasing && <ReleaseModal projectKey={projectKey} version={releasing} onClose={() => setReleasing(null)} />}
      {deleting && (
        <ConfirmDialog
          title={`Eliminar ${deleting.name}`}
          danger
          confirmLabel="Eliminar"
          busy={m.remove.isPending}
          message={
            <p>
              Las issues de esta versión se quedarán sin versión (el cambio queda en su historial). Las issues no se borran. Esta acción no se puede
              deshacer.
            </p>
          }
          onCancel={() => setDeleting(null)}
          onConfirm={async () => {
            try {
              await m.remove.mutateAsync(deleting.id);
              toast.success(`${deleting.name} eliminada`);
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
