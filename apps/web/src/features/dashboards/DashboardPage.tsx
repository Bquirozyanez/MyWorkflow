import {
  closestCorners,
  DndContext,
  DragOverlay,
  KeyboardSensor,
  PointerSensor,
  useDroppable,
  useSensor,
  useSensors,
  type DragEndEvent,
  type DragOverEvent,
  type DragStartEvent,
} from '@dnd-kit/core';
import { arrayMove, SortableContext, sortableKeyboardCoordinates, useSortable, verticalListSortingStrategy } from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import type { Dashboard, Gadget } from '@myworkflow/shared';
import { Ellipsis, GripVertical, Plus, Star } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { Link, useParams } from 'react-router';
import { useDashboard, useDashboardMutations } from '../../api/hooks';
import { Dropdown } from '../../components/Dropdown';
import { ErrorMessage, Spinner } from '../../components/Misc';
import { useToast } from '../../components/Toasts';
import { tr } from '../../i18n';
import styles from './Dashboards.module.css';
import { DashboardFormModal } from './DashboardsPage';
import { GadgetModal } from './GadgetModal';
import { GadgetBody, gadgetTitle } from './Gadgets';

const colId = (i: number) => `col-${i}`;

/** Disposición (ids por columna) a partir de los widgets del dashboard. */
function layoutOf(d: Dashboard): number[][] {
  const cols: number[][] = Array.from({ length: d.columns }, () => []);
  [...d.gadgets].sort((a, b) => a.column - b.column || a.position - b.position).forEach((g) => cols[Math.min(g.column, d.columns - 1)]!.push(g.id));
  return cols;
}

export function DashboardPage() {
  const id = Number(useParams().dashboardId);
  const { data: dashboard, isLoading, error } = useDashboard(id);
  const m = useDashboardMutations();
  const toast = useToast();
  const [layout, setLayout] = useState<number[][]>([]);
  const [activeId, setActiveId] = useState<number | null>(null);
  const [adding, setAdding] = useState(false);
  const [configuring, setConfiguring] = useState<Gadget | null>(null);
  const [editing, setEditing] = useState(false);
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 4 } }), useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }));

  useEffect(() => {
    if (dashboard && activeId === null) setLayout(layoutOf(dashboard));
  }, [dashboard, activeId]);
  const byId = useMemo(() => new Map((dashboard?.gadgets ?? []).map((g) => [g.id, g])), [dashboard]);

  if (isLoading) return <Spinner />;
  if (error || !dashboard) return <ErrorMessage error={error ?? new Error(tr('Dashboard no encontrado'))} />;

  const findCol = (gid: number | string) => {
    if (typeof gid === 'string' && gid.startsWith('col-')) return Number(gid.slice(4));
    return layout.findIndex((c) => c.includes(Number(gid)));
  };

  const onDragStart = (e: DragStartEvent) => setActiveId(Number(e.active.id));
  // Al pasar sobre otra columna, el widget se mueve allí (vista previa).
  const onDragOver = ({ active, over }: DragOverEvent) => {
    if (!over) return;
    const from = findCol(active.id);
    const to = findCol(over.id);
    if (from < 0 || to < 0 || from === to) return;
    setLayout((l) => {
      const next = l.map((c) => [...c]);
      next[from] = next[from]!.filter((x) => x !== Number(active.id));
      const overIdx = next[to]!.indexOf(Number(over.id));
      next[to]!.splice(overIdx < 0 ? next[to]!.length : overIdx, 0, Number(active.id));
      return next;
    });
  };
  const onDragEnd = async ({ active, over }: DragEndEvent) => {
    let next = layout;
    if (over) {
      const col = findCol(active.id);
      const overCol = findCol(over.id);
      if (col >= 0 && col === overCol) {
        const a = layout[col]!.indexOf(Number(active.id));
        const b = layout[col]!.indexOf(Number(over.id));
        if (b >= 0 && a !== b) next = layout.map((c, i) => (i === col ? arrayMove(c, a, b) : c));
      }
    }
    setLayout(next);
    setActiveId(null);
    if (JSON.stringify(next) === JSON.stringify(layoutOf(dashboard))) return;
    try {
      await m.layout.mutateAsync({ id: dashboard.id, columns: next });
    } catch (e) {
      toast.error((e as Error).message);
      setLayout(layoutOf(dashboard));
    }
  };

  const active = activeId !== null ? byId.get(activeId) : undefined;

  return (
    <div className="page" style={{ maxWidth: dashboard.columns === 3 ? 1500 : dashboard.columns === 2 ? 1200 : 760 }}>
      <div className="breadcrumbs">
        <Link to="/dashboards">{tr('Dashboards')}</Link>
      </div>
      <div className="page-header">
        <h1>{dashboard.name}</h1>
        <button
          className={`btn btn-subtle btn-icon btn-sm ${dashboard.isFavorite ? styles.starOn : styles.star}`}
          onClick={() => m.update.mutate({ id: dashboard.id, isFavorite: !dashboard.isFavorite })}
          aria-label={dashboard.isFavorite ? tr('Quitar de favoritos') : tr('Marcar como favorito')}
          aria-pressed={dashboard.isFavorite}
        >
          <Star size={18} fill={dashboard.isFavorite ? 'currentColor' : 'none'} />
        </button>
        <div className="spacer" />
        <button className="btn btn-subtle" onClick={() => setEditing(true)}>
          {tr('Editar')}
        </button>
        <button className="btn btn-primary" onClick={() => setAdding(true)}>
          <Plus size={16} /> {tr('Añadir widget')}
        </button>
      </div>
      {dashboard.description && (
        <p className="muted" style={{ marginTop: 0 }}>
          {dashboard.description}
        </p>
      )}
      <DndContext sensors={sensors} collisionDetection={closestCorners} onDragStart={onDragStart} onDragOver={onDragOver} onDragEnd={onDragEnd} onDragCancel={() => setActiveId(null)}>
        <div className={styles.columns} style={{ gridTemplateColumns: `repeat(${dashboard.columns}, minmax(0, 1fr))` }}>
          {layout.map((ids, ci) => (
            <Column key={ci} index={ci} ids={ids}>
              {ids.map((gid) => {
                const g = byId.get(gid);
                return g ? <SortableGadget key={gid} gadget={g} onConfigure={() => setConfiguring(g)} /> : null;
              })}
            </Column>
          ))}
        </div>
        <DragOverlay dropAnimation={{ duration: 150, easing: 'ease-out' }}>
          {active ? (
            <div className={styles.gadget} style={{ boxShadow: 'var(--shadow-lg)' }}>
              <div className={styles.gadgetHeader}>
                <span className={styles.grip}>
                  <GripVertical size={16} />
                </span>
                <span className={`${styles.gadgetTitle} truncate`}>{gadgetTitle(active)}</span>
              </div>
            </div>
          ) : null}
        </DragOverlay>
      </DndContext>
      {adding && <GadgetModal dashboardId={dashboard.id} columns={dashboard.columns} onClose={() => setAdding(false)} />}
      {configuring && <GadgetModal dashboardId={dashboard.id} columns={dashboard.columns} gadget={configuring} onClose={() => setConfiguring(null)} />}
      {editing && <DashboardFormModal dashboard={dashboard} onClose={() => setEditing(false)} />}
    </div>
  );
}

function Column({ index, ids, children }: { index: number; ids: number[]; children: React.ReactNode }) {
  const { setNodeRef } = useDroppable({ id: colId(index) });
  return (
    <SortableContext id={colId(index)} items={ids} strategy={verticalListSortingStrategy}>
      <div ref={setNodeRef} className={`${styles.column} ${ids.length ? '' : styles.columnEmpty}`}>
        {ids.length ? children : tr('Arrastra widgets aquí')}
      </div>
    </SortableContext>
  );
}

function SortableGadget({ gadget, onConfigure }: { gadget: Gadget; onConfigure: () => void }) {
  const { attributes, listeners, setNodeRef, setActivatorNodeRef, transform, transition, isDragging } = useSortable({ id: gadget.id });
  const m = useDashboardMutations();
  const toast = useToast();
  return (
    <section
      ref={setNodeRef}
      className={`${styles.gadget} ${isDragging ? styles.gadgetDragging : ''}`}
      style={{ transform: CSS.Translate.toString(transform), transition }}
      aria-label={gadgetTitle(gadget)}
    >
      <div className={styles.gadgetHeader}>
        <button ref={setActivatorNodeRef} className={styles.grip} {...attributes} {...listeners} aria-label={tr('Mover widget')}>
          <GripVertical size={16} />
        </button>
        <h3 className={`${styles.gadgetTitle} truncate`} style={{ margin: 0 }} title={gadgetTitle(gadget)}>
          {gadgetTitle(gadget)}
        </h3>
        <Dropdown
          align="right"
          trigger={({ toggle }) => (
            <button className="btn btn-subtle btn-icon btn-sm" onClick={toggle} aria-label={tr('Opciones del widget')}>
              <Ellipsis size={16} />
            </button>
          )}
          items={[
            { key: 'config', label: tr('Configurar'), onSelect: onConfigure },
            {
              key: 'remove',
              label: tr('Quitar del dashboard'),
              danger: true,
              onSelect: async () => {
                try {
                  await m.removeGadget.mutateAsync(gadget.id);
                  toast.success(tr('Widget quitado'));
                } catch (e) {
                  toast.error((e as Error).message);
                }
              },
            },
          ]}
        />
      </div>
      <div className={styles.gadgetBody}>
        <GadgetBody gadget={gadget} />
      </div>
    </section>
  );
}
