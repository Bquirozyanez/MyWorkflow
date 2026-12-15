import type { SavedFilter } from '@myworkflow/shared';
import { Ellipsis, Filter, Plus, Star, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { useFilterMutations, useFilters } from '../../api/hooks';
import { Dropdown } from '../../components/Dropdown';
import { EmptyState, ErrorMessage, Spinner } from '../../components/Misc';
import { ConfirmDialog } from '../../components/Modal';
import { useToast } from '../../components/Toasts';
import { tr } from '../../i18n';
import { formatRelative } from '../../lib/format';
import { describeQuery } from './query';
import styles from './Filters.module.css';

/** Lista de filtros guardados (búsquedas), con favoritos primero. */
export function FiltersPage() {
  const { data: filters, isLoading, error } = useFilters();
  const m = useFilterMutations();
  const toast = useToast();
  const navigate = useNavigate();
  const [deleting, setDeleting] = useState<SavedFilter | null>(null);

  return (
    <div className="page">
      <div className="page-header">
        <h1>{tr('Filters')}</h1>
        <div className="spacer" />
        <Link to="/filters/search" className="btn btn-primary">
          <Plus size={16} /> {tr('Buscar issues')}
        </Link>
      </div>
      <p className="muted" style={{ marginTop: 0 }}>
        {tr('Un filtro es una búsqueda de issues guardada. Marca con estrella los que más uses.')}
      </p>
      {isLoading ? (
        <Spinner />
      ) : error ? (
        <ErrorMessage error={error} />
      ) : !filters?.length ? (
        <EmptyState icon={<Filter size={36} />} title={tr('Aún no tienes filtros')}>
          <p>
            {tr('Busca issues con')} <Link to="/filters/search">{tr('el buscador')}</Link> {tr('y pulsa «Guardar como…».')}
          </p>
        </EmptyState>
      ) : (
        <div className="card">
          <table className="table">
            <thead>
              <tr>
                <th style={{ width: 40 }} />
                <th>{tr('Nombre')}</th>
                <th>{tr('Criterios')}</th>
                <th style={{ width: 140 }}>{tr('Actualizado')}</th>
                <th style={{ width: 50 }} />
              </tr>
            </thead>
            <tbody>
              {filters.map((f) => (
                <tr key={f.id} className="clickable" onClick={() => navigate(`/filters/${f.id}`)}>
                  <td>
                    <button
                      className={`${styles.star} ${f.isFavorite ? styles.starOn : ''}`}
                      aria-label={f.isFavorite ? tr('Quitar de favoritos') : tr('Marcar como favorito')}
                      aria-pressed={f.isFavorite}
                      onClick={(e) => {
                        e.stopPropagation();
                        m.update.mutate({ id: f.id, isFavorite: !f.isFavorite }, { onError: (err) => toast.error(err.message) });
                      }}
                    >
                      <Star size={16} fill={f.isFavorite ? 'currentColor' : 'none'} />
                    </button>
                  </td>
                  <td>
                    <div style={{ fontWeight: 500 }}>{f.name}</div>
                    {f.description && <div className="small muted">{f.description}</div>}
                  </td>
                  <td className="small muted">{describeQuery(f.query) || tr('Todas las issues')}</td>
                  <td className="small muted">{formatRelative(f.updatedAt)}</td>
                  <td onClick={(e) => e.stopPropagation()}>
                    <Dropdown
                      align="right"
                      trigger={({ toggle }) => (
                        <button className="btn btn-subtle btn-icon btn-sm" onClick={toggle} aria-label={tr('Acciones del filtro')}>
                          <Ellipsis size={16} />
                        </button>
                      )}
                      items={[{ key: 'del', label: <><Trash2 size={14} /> {tr('Eliminar')}</>, danger: true, onSelect: () => setDeleting(f) }]}
                    />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {deleting && (
        <ConfirmDialog
          title={tr('¿Eliminar el filtro «{name}»?', { name: deleting.name })}
          message={<p>{tr('Las issues no se ven afectadas.')}</p>}
          confirmLabel={tr('Eliminar')}
          danger
          busy={m.remove.isPending}
          onCancel={() => setDeleting(null)}
          onConfirm={() =>
            m.remove.mutate(deleting.id, {
              onSuccess: () => {
                toast.success(tr('Filtro eliminado'));
                setDeleting(null);
              },
              onError: (e) => toast.error(e.message),
            })
          }
        />
      )}
    </div>
  );
}
