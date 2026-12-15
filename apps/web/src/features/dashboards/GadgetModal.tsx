import { GADGET_TYPE_LABELS, GADGET_TYPES, GADGETS_WITH_FILTER, GROUP_BY_FIELDS, GROUP_BY_LABELS, type Gadget, type GadgetConfig, type GadgetType } from '@myworkflow/shared';
import { useState } from 'react';
import { Link } from 'react-router';
import { useDashboardMutations, useFilters, useProjects } from '../../api/hooks';
import { Modal } from '../../components/Modal';
import { useToast } from '../../components/Toasts';
import { tr } from '../../i18n';
import styles from './Dashboards.module.css';

// Descripciones en español: se traducen al pintar.
const DESCRIPTIONS: Record<GadgetType, string> = {
  filterResults: 'Lista de las issues de un filtro guardado.',
  distribution: 'Cuántas issues de un filtro hay por estado, tipo, responsable…',
  counter: 'Un número grande: cuántas issues cumplen un filtro.',
  createdResolved: 'Issues creadas y resueltas por día.',
  sprintBurndown: 'Burndown del sprint activo de un proyecto.',
};

interface Props {
  dashboardId: number;
  columns: number;
  gadget?: Gadget;
  onClose: () => void;
}

/** Añadir o configurar un widget. */
export function GadgetModal({ dashboardId, columns, gadget, onClose }: Props) {
  const m = useDashboardMutations();
  const toast = useToast();
  const { data: filters = [] } = useFilters();
  const { data: projects = [] } = useProjects();
  const [type, setType] = useState<GadgetType>(gadget?.type ?? 'filterResults');
  const [title, setTitle] = useState(gadget?.title ?? '');
  const [filterId, setFilterId] = useState<string>(gadget?.filter ? String(gadget.filter.id) : '');
  const [config, setConfig] = useState<GadgetConfig>(gadget?.config ?? {});
  const [column, setColumn] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const needsFilter = GADGETS_WITH_FILTER.includes(type);
  const set = (p: Partial<GadgetConfig>) => setConfig((c) => ({ ...c, ...p }));

  const submit = async () => {
    setError(null);
    if (needsFilter && !filterId) return setError(tr('Elige un filtro'));
    if (type === 'sprintBurndown' && !config.projectKey) return setError(tr('Elige un proyecto'));
    const clean: GadgetConfig =
      type === 'filterResults'
        ? { limit: config.limit ?? 10 }
        : type === 'distribution'
          ? { groupBy: config.groupBy ?? 'status' }
          : type === 'createdResolved'
            ? { days: config.days ?? 30 }
            : type === 'sprintBurndown'
              ? { projectKey: config.projectKey, unit: config.unit ?? 'points' }
              : {};
    try {
      if (gadget) await m.updateGadget.mutateAsync({ id: gadget.id, title: title.trim(), filterId: needsFilter ? Number(filterId) : null, config: clean });
      else
        await m.addGadget.mutateAsync({
          dashboardId,
          type,
          title: title.trim(),
          filterId: needsFilter ? Number(filterId) : null,
          config: clean,
          column,
        });
      toast.success(gadget ? tr('Widget actualizado') : tr('Widget añadido'));
      onClose();
    } catch (e) {
      setError((e as Error).message);
    }
  };

  return (
    <Modal
      title={gadget ? tr('Configurar widget') : tr('Añadir widget')}
      onClose={onClose}
      width={560}
      footer={
        <>
          <button className="btn btn-subtle" onClick={onClose}>
            {tr('Cancelar')}
          </button>
          <button className="btn btn-primary" onClick={submit} disabled={m.addGadget.isPending || m.updateGadget.isPending}>
            {gadget ? tr('Guardar') : tr('Añadir')}
          </button>
        </>
      }
    >
      {!gadget && (
        <div className="field">
          <label>{tr('Tipo')}</label>
          <div className={styles.typeGrid}>
            {GADGET_TYPES.map((t) => (
              <button key={t} type="button" className={`${styles.typeOption} ${type === t ? styles.typeOptionActive : ''}`} onClick={() => setType(t)} aria-pressed={type === t}>
                <strong style={{ display: 'block', fontSize: 13 }}>{tr(GADGET_TYPE_LABELS[t])}</strong>
                <span className="small muted">{tr(DESCRIPTIONS[t])}</span>
              </button>
            ))}
          </div>
        </div>
      )}
      {needsFilter && (
        <div className="field">
          <label className="required">{tr('Filtro')}</label>
          {filters.length ? (
            <select className="select" value={filterId} onChange={(e) => setFilterId(e.target.value)}>
              <option value="">{tr('Elige un filtro guardado…')}</option>
              {filters.map((f) => (
                <option key={f.id} value={f.id}>
                  {f.name}
                </option>
              ))}
            </select>
          ) : (
            <p className="small muted" style={{ margin: 0 }}>
              {tr('No tienes filtros guardados.')} <Link to="/filters/search">{tr('Crea uno en Filters')}</Link>.
            </p>
          )}
        </div>
      )}
      {type === 'filterResults' && (
        <div className="field">
          <label>{tr('Número de filas')}</label>
          <select className="select" value={config.limit ?? 10} onChange={(e) => set({ limit: Number(e.target.value) })}>
            {[5, 10, 15, 20, 30, 50].map((n) => (
              <option key={n} value={n}>
                {n}
              </option>
            ))}
          </select>
        </div>
      )}
      {type === 'distribution' && (
        <div className="field">
          <label>{tr('Agrupar por')}</label>
          <select className="select" value={config.groupBy ?? 'status'} onChange={(e) => set({ groupBy: e.target.value as GadgetConfig['groupBy'] })}>
            {GROUP_BY_FIELDS.map((f) => (
              <option key={f} value={f}>
                {tr(GROUP_BY_LABELS[f])}
              </option>
            ))}
          </select>
        </div>
      )}
      {type === 'createdResolved' && (
        <div className="field">
          <label>{tr('Periodo')}</label>
          <select className="select" value={config.days ?? 30} onChange={(e) => set({ days: Number(e.target.value) })}>
            {[7, 14, 30, 60, 90, 180].map((n) => (
              <option key={n} value={n}>
                {tr('Últimos {n} días', { n })}
              </option>
            ))}
          </select>
        </div>
      )}
      {type === 'sprintBurndown' && (
        <div className="row">
          <div className="field">
            <label className="required">{tr('Proyecto')}</label>
            <select className="select" value={config.projectKey ?? ''} onChange={(e) => set({ projectKey: e.target.value || undefined })}>
              <option value="">{tr('Elige un proyecto…')}</option>
              {projects.map((p) => (
                <option key={p.key} value={p.key}>
                  {p.name} ({p.key})
                </option>
              ))}
            </select>
          </div>
          <div className="field">
            <label>{tr('Unidad')}</label>
            <select className="select" value={config.unit ?? 'points'} onChange={(e) => set({ unit: e.target.value as 'points' | 'count' })}>
              <option value="points">{tr('Story points')}</option>
              <option value="count">{tr('Nº de issues')}</option>
            </select>
          </div>
        </div>
      )}
      <div className="row">
        <div className="field">
          <label>{tr('Título')}</label>
          <input className="input" value={title} onChange={(e) => setTitle(e.target.value)} maxLength={80} placeholder={tr('Automático')} />
        </div>
        {!gadget && columns > 1 && (
          <div className="field">
            <label>{tr('Columna')}</label>
            <select className="select" value={column} onChange={(e) => setColumn(Number(e.target.value))}>
              {Array.from({ length: columns }, (_, i) => (
                <option key={i} value={i}>
                  {i + 1}
                </option>
              ))}
            </select>
          </div>
        )}
      </div>
      {error && <div className="field-error">{error}</div>}
    </Modal>
  );
}
