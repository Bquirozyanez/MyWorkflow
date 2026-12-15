import type { Dashboard } from '@myworkflow/shared';
import { Ellipsis, LayoutDashboard, Plus, Star } from 'lucide-react';
import { useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { useDashboardMutations, useDashboards } from '../../api/hooks';
import { Dropdown } from '../../components/Dropdown';
import { EmptyState, ErrorMessage, Spinner } from '../../components/Misc';
import { ConfirmDialog, Modal } from '../../components/Modal';
import { useToast } from '../../components/Toasts';
import { formatRelative } from '../../lib/format';
import { tr } from '../../i18n';
import styles from './Dashboards.module.css';

export function DashboardsPage() {
  const { data: dashboards, isLoading, error } = useDashboards();
  const m = useDashboardMutations();
  const toast = useToast();
  const navigate = useNavigate();
  const [editing, setEditing] = useState<Dashboard | 'new' | null>(null);
  const [deleting, setDeleting] = useState<Dashboard | null>(null);

  return (
    <div className="page">
      <div className="page-header">
        <h1>{tr('Dashboards')}</h1>
        <div className="spacer" />
        <button className="btn btn-primary" onClick={() => setEditing('new')}>
          <Plus size={16} /> {tr('Crear dashboard')}
        </button>
      </div>
      <p className="muted" style={{ marginTop: 0 }}>
        {tr('Un dashboard reúne widgets basados en tus filtros guardados. Marca con estrella los que más uses.')}
      </p>
      {isLoading ? (
        <Spinner />
      ) : error ? (
        <ErrorMessage error={error} />
      ) : !dashboards?.length ? (
        <EmptyState icon={<LayoutDashboard size={36} />} title={tr('Aún no tienes dashboards')} />
      ) : (
        <div className="card">
          <table className="table">
            <thead>
              <tr>
                <th style={{ width: 40 }} />
                <th>{tr('Nombre')}</th>
                <th>{tr('Descripción')}</th>
                <th style={{ width: 90 }}>{tr('Columnas')}</th>
                <th style={{ width: 140 }}>{tr('Actualizado')}</th>
                <th style={{ width: 48 }} />
              </tr>
            </thead>
            <tbody>
              {dashboards.map((d) => (
                <tr key={d.id}>
                  <td>
                    <button
                      className={`btn btn-subtle btn-icon btn-sm ${d.isFavorite ? styles.starOn : styles.star}`}
                      onClick={() => m.update.mutate({ id: d.id, isFavorite: !d.isFavorite })}
                      aria-label={d.isFavorite ? tr('Quitar de favoritos') : tr('Marcar como favorito')}
                      aria-pressed={d.isFavorite}
                    >
                      <Star size={16} fill={d.isFavorite ? 'currentColor' : 'none'} />
                    </button>
                  </td>
                  <td>
                    <Link to={`/dashboards/${d.id}`} style={{ fontWeight: 600 }}>
                      {d.name}
                    </Link>
                  </td>
                  <td className="small muted">
                    <div className="truncate" style={{ maxWidth: 360 }}>
                      {d.description}
                    </div>
                  </td>
                  <td className="small">{d.columns}</td>
                  <td className="small muted">{formatRelative(d.updatedAt)}</td>
                  <td>
                    <Dropdown
                      align="right"
                      trigger={({ toggle }) => (
                        <button className="btn btn-subtle btn-icon btn-sm" onClick={toggle} aria-label={tr('Acciones de {name}', { name: d.name })}>
                          <Ellipsis size={16} />
                        </button>
                      )}
                      items={[
                        { key: 'open', label: tr('Abrir'), onSelect: () => navigate(`/dashboards/${d.id}`) },
                        { key: 'edit', label: tr('Editar'), onSelect: () => setEditing(d) },
                        { key: 'delete', label: tr('Eliminar'), danger: true, onSelect: () => setDeleting(d) },
                      ]}
                    />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {editing && (
        <DashboardFormModal
          dashboard={editing === 'new' ? undefined : editing}
          onClose={() => setEditing(null)}
          onCreated={(d) => navigate(`/dashboards/${d.id}`)}
        />
      )}
      {deleting && (
        <ConfirmDialog
          title={tr('Eliminar «{name}»', { name: deleting.name })}
          danger
          confirmLabel={tr('Eliminar')}
          busy={m.remove.isPending}
          message={<p>{tr('Se borran el dashboard y sus widgets (los filtros no se tocan). Esta acción no se puede deshacer.')}</p>}
          onCancel={() => setDeleting(null)}
          onConfirm={async () => {
            try {
              await m.remove.mutateAsync(deleting.id);
              toast.success(tr('Dashboard eliminado'));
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

export function DashboardFormModal({ dashboard, onClose, onCreated }: { dashboard?: Dashboard; onClose: () => void; onCreated?: (d: Dashboard) => void }) {
  const m = useDashboardMutations();
  const toast = useToast();
  const [name, setName] = useState(dashboard?.name ?? '');
  const [description, setDescription] = useState(dashboard?.description ?? '');
  const [columns, setColumns] = useState(dashboard?.columns ?? 2);
  const [error, setError] = useState<string | null>(null);
  const submit = async () => {
    setError(null);
    if (!name.trim()) return setError(tr('El nombre es obligatorio'));
    try {
      if (dashboard) {
        await m.update.mutateAsync({ id: dashboard.id, name: name.trim(), description, columns });
        toast.success(tr('Dashboard actualizado'));
      } else {
        const d = await m.create.mutateAsync({ name: name.trim(), description, columns });
        onCreated?.(d);
      }
      onClose();
    } catch (e) {
      setError((e as Error).message);
    }
  };
  return (
    <Modal
      title={dashboard ? tr('Editar dashboard') : tr('Crear dashboard')}
      onClose={onClose}
      width={480}
      footer={
        <>
          <button className="btn btn-subtle" onClick={onClose}>
            {tr('Cancelar')}
          </button>
          <button className="btn btn-primary" onClick={submit} disabled={m.create.isPending || m.update.isPending}>
            {dashboard ? tr('Guardar') : tr('Crear')}
          </button>
        </>
      }
    >
      <div className="field">
        <label className="required">{tr('Nombre')}</label>
        <input className="input" value={name} onChange={(e) => setName(e.target.value)} maxLength={80} autoFocus />
      </div>
      <div className="field">
        <label>{tr('Descripción')}</label>
        <textarea className="textarea" rows={2} value={description} onChange={(e) => setDescription(e.target.value)} maxLength={500} />
      </div>
      <div className="field">
        <label>{tr('Columnas')}</label>
        <select className="select" value={columns} onChange={(e) => setColumns(Number(e.target.value))}>
          {[1, 2, 3].map((n) => (
            <option key={n} value={n}>
              {n}
            </option>
          ))}
        </select>
        {dashboard && columns < dashboard.columns && <div className="field-hint">{tr('Los widgets de las columnas que sobran pasan a la última.')}</div>}
      </div>
      {error && <div className="field-error">{error}</div>}
    </Modal>
  );
}
