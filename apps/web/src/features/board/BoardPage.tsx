import { allowedStatusIds, type BoardColumn, type BoardConfig, type Issue, type Sprint } from '@myworkflow/shared';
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
  type UniqueIdentifier,
} from '@dnd-kit/core';
import { arrayMove, SortableContext, sortableKeyboardCoordinates, useSortable, verticalListSortingStrategy } from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import { Clock, Info, Plus, Settings } from 'lucide-react';
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Link, useParams, useSearchParams } from 'react-router';
import { useBoardConfig, useMe, useMoveIssue, useProject, useProjectIssues, useSprints } from '../../api/hooks';
import { useOpenCreateIssue } from '../../app/CreateIssueContext';
import { ErrorMessage, Spinner } from '../../components/Misc';
import { useToast } from '../../components/Toasts';
import { tr } from '../../i18n';
import { useSelectIssue } from '../issues/IssueDrawer';
import { CompleteSprintModal } from '../sprints/SprintModals';
import { parseDateOnly } from '../../lib/format';
import { BoardCard } from './BoardCard';
import { emptyFilters, matchesFilters, QuickFilters, type BoardFilters } from './QuickFilters';
import styles from './Board.module.css';

type Containers = Record<string, number[]>;
const colId = (c: BoardColumn) => `col-${c.id}`;

export function BoardPage() {
  const { projectKey = '' } = useParams();
  const { data: project } = useProject(projectKey);
  const { data: config, isLoading: lc, error: ec } = useBoardConfig(projectKey);
  const { data: allIssues, isLoading: li, error: ei } = useProjectIssues(projectKey);
  const { data: sprints, isLoading: ls } = useSprints(projectKey);
  const [filters, setFilters] = useState<BoardFilters>(emptyFilters);
  const [completing, setCompleting] = useState(false);
  const active = sprints?.find((s) => s.state === 'active');
  // Modo Scrum: con un sprint activo, el board muestra solo sus issues.
  const issues = useMemo(() => (active ? allIssues?.filter((i) => i.sprint?.id === active.id) : allIssues), [allIssues, active]);

  if (lc || li || ls) return <Spinner />;
  if (ec || ei || !config || !issues) return <ErrorMessage error={ec ?? ei} />;

  return (
    <div className={styles.page}>
      <div className={styles.header}>
        <div className="breadcrumbs">
          <Link to="/projects">{tr('Projects')}</Link> / <Link to={`/projects/${projectKey}/board`}>{project?.name}</Link>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <h1>{active ? active.name : tr('Board {key}', { key: project?.key ?? '' })}</h1>
          {active && <DaysLeft sprint={active} />}
          <div className="spacer" />
          {active && (
            <button className="btn btn-primary btn-sm" onClick={() => setCompleting(true)}>
              {tr('Completar sprint')}
            </button>
          )}
          <Link to={`/projects/${projectKey}/settings`} className="btn btn-subtle btn-sm">
            <Settings size={15} /> {tr('Configurar board')}
          </Link>
        </div>
        {active?.goal && <p className={styles.goal}>{active.goal}</p>}
        {!active && (
          <p className={styles.notice}>
            <Info size={15} /> {tr('No hay ningún sprint activo: se muestran todas las issues del proyecto.')}{' '}
            <Link to={`/projects/${projectKey}/backlog`}>{tr('Planifica e inicia un sprint en el Backlog')}</Link>.
          </p>
        )}
        <QuickFilters issues={issues} value={filters} onChange={setFilters} />
      </div>
      <Board config={config} issues={issues} filters={filters} projectKey={projectKey} sprintId={active?.id ?? null} />
      {completing && active && <CompleteSprintModal sprint={active} projectKey={projectKey} onClose={() => setCompleting(false)} />}
    </div>
  );
}

function DaysLeft({ sprint }: { sprint: Sprint }) {
  if (!sprint.endDate) return null;
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const days = Math.round((parseDateOnly(sprint.endDate).getTime() - today.getTime()) / 86_400_000);
  const text =
    days > 1
      ? tr('Quedan {n} días', { n: days })
      : days === 1
        ? tr('Queda 1 día')
        : days === 0
          ? tr('Termina hoy')
          : tr('Terminó hace {n} días', { n: -days });
  return (
    <span className="small muted" style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
      <Clock size={14} /> {text}
    </span>
  );
}

function Board({
  config,
  issues,
  filters,
  projectKey,
  sprintId,
}: {
  config: BoardConfig;
  issues: Issue[];
  filters: BoardFilters;
  projectKey: string;
  sprintId: number | null;
}) {
  const { data: me } = useMe();
  const move = useMoveIssue();
  const toast = useToast();
  const selectIssue = useSelectIssue();
  const openCreate = useOpenCreateIssue();
  const [params] = useSearchParams();
  const selectedKey = params.get('selectedIssue');

  // Columna de cada estado y primer estado (por posición) de cada columna.
  const statusColumn = useMemo(() => new Map(config.statuses.map((s) => [s.id, s.columnId])), [config]);
  const columnStatuses = useMemo(() => {
    const m = new Map<number, number[]>();
    for (const s of config.statuses) if (s.columnId != null) m.set(s.columnId, [...(m.get(s.columnId) ?? []), s.id]);
    return m;
  }, [config]);

  // Las épicas se gestionan desde el detalle/roadmap; no aparecen como tarjetas.
  const visible = useMemo(
    () => issues.filter((i) => i.type !== 'epic' && matchesFilters(i, filters, me?.id)),
    [issues, filters, me?.id]
  );
  const byId = useMemo(() => new Map(issues.map((i) => [i.id, i])), [issues]);

  const computeContainers = (): Containers => {
    const c: Containers = Object.fromEntries(config.columns.map((col) => [colId(col), []]));
    for (const i of visible) {
      const column = statusColumn.get(i.status.id);
      if (column != null && c[`col-${column}`]) c[`col-${column}`]!.push(i.id);
    }
    return c; // `issues` ya llega ordenado por rank
  };

  const [containers, setContainers] = useState<Containers>(computeContainers);
  const [activeId, setActiveId] = useState<number | null>(null);
  const dragOrigin = useRef<string | null>(null);

  // Sincroniza con el servidor cuando no se está arrastrando ni guardando un movimiento
  // (así la tarjeta no "salta" de vuelta mientras llega la respuesta).
  useEffect(() => {
    if (activeId == null && !move.isPending) setContainers(computeContainers());
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible, config, activeId, move.isPending]);

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 5 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates })
  );

  const findContainer = (id: UniqueIdentifier, from: Containers = containers) => {
    if (typeof id === 'string' && id in from) return id;
    return Object.keys(from).find((k) => from[k]!.includes(id as number));
  };

  // Columnas a las que el workflow permite mover la issue activa.
  const allowedColumns = useMemo(() => {
    if (activeId == null) return null;
    const issue = byId.get(activeId);
    if (!issue) return null;
    const allowed = allowedStatusIds(config, issue.status.id);
    return new Set(config.columns.filter((c) => (columnStatuses.get(c.id) ?? []).some((s) => allowed.has(s))).map(colId));
  }, [activeId, byId, config, columnStatuses]);

  const onDragStart = ({ active }: DragStartEvent) => {
    setActiveId(active.id as number);
    dragOrigin.current = findContainer(active.id) ?? null;
  };

  const onDragOver = ({ active, over }: DragOverEvent) => {
    if (!over) return;
    const from = findContainer(active.id);
    const to = findContainer(over.id);
    if (!from || !to || from === to) return;
    if (allowedColumns && !allowedColumns.has(to)) return;
    setContainers((prev) => {
      const fromItems = prev[from]!.filter((x) => x !== active.id);
      const toItems = [...prev[to]!];
      const overIndex = toItems.indexOf(over.id as number);
      const index = overIndex >= 0 ? overIndex : toItems.length;
      toItems.splice(index, 0, active.id as number);
      return { ...prev, [from]: fromItems, [to]: toItems };
    });
  };

  const onDragEnd = ({ active, over }: DragEndEvent) => {
    const id = active.id as number;
    const issue = byId.get(id);
    const origin = dragOrigin.current;
    dragOrigin.current = null;
    if (!over || !issue) {
      setActiveId(null);
      return;
    }
    const container = findContainer(id);
    if (!container) {
      setActiveId(null);
      return;
    }
    let list = containers[container]!;
    const overIndex = list.indexOf(over.id as number);
    const activeIndex = list.indexOf(id);
    if (overIndex >= 0 && overIndex !== activeIndex) list = arrayMove(list, activeIndex, overIndex);
    const next = { ...containers, [container]: list };
    setContainers(next);
    setActiveId(null);

    const idx = list.indexOf(id);
    const prevIssueId = list[idx - 1] ?? null;
    const nextIssueId = list[idx + 1] ?? null;
    const columnId = Number(container.slice(4));
    const statuses = columnStatuses.get(columnId) ?? [];
    let statusId: number | undefined;
    if (!statuses.includes(issue.status.id)) {
      const allowed = allowedStatusIds(config, issue.status.id);
      statusId = statuses.find((s) => allowed.has(s));
      if (statusId == null) return; // no permitido: el efecto de sincronización la devuelve
    }
    const original = computeContainers()[container] ?? [];
    const origIdx = original.indexOf(id);
    const samePlace =
      container === origin &&
      statusId == null &&
      origIdx >= 0 &&
      (original[origIdx - 1] ?? null) === prevIssueId &&
      (original[origIdx + 1] ?? null) === nextIssueId;
    if (samePlace) return;
    move.mutate(
      { key: issue.key, statusId, prevIssueId, nextIssueId },
      { onError: (e) => toast.error(e.message) }
    );
  };

  const activeIssue = activeId != null ? byId.get(activeId) : undefined;
  const unmapped = config.statuses.filter((s) => s.columnId == null);

  return (
    <>
      {unmapped.length > 0 && (
        <div className={styles.notice}>
          {tr('Hay estados sin columna ({names}): sus issues no aparecen en el board.', { names: unmapped.map((s) => s.name).join(', ') })}{' '}
          <Link to={`/projects/${projectKey}/settings`}>{tr('Configurar')}</Link>
        </div>
      )}
      <DndContext
        sensors={sensors}
        collisionDetection={closestCorners}
        onDragStart={onDragStart}
        onDragOver={onDragOver}
        onDragEnd={onDragEnd}
        onDragCancel={() => {
          setActiveId(null);
          dragOrigin.current = null;
        }}
      >
        <div className={styles.board}>
          {config.columns.map((col) => {
            const id = colId(col);
            const items = containers[id] ?? [];
            const disabled = allowedColumns != null && !allowedColumns.has(id);
            return (
              <Column key={col.id} column={col} id={id} count={items.length} disabled={disabled}>
                <SortableContext items={items} strategy={verticalListSortingStrategy}>
                  {items.map((issueId) => {
                    const it = byId.get(issueId);
                    return it ? <SortableCard key={issueId} issue={it} selected={it.key === selectedKey} onOpen={() => selectIssue(it.key)} /> : null;
                  })}
                </SortableContext>
                {col.position === Math.min(...config.columns.map((c) => c.position)) && (
                  <button className={styles.addCard} onClick={() => openCreate({ projectKey, statusId: columnStatuses.get(col.id)?.[0], sprintId })}>
                    <Plus size={15} /> {tr('Crear issue')}
                  </button>
                )}
              </Column>
            );
          })}
        </div>
        <DragOverlay dropAnimation={{ duration: 150, easing: 'ease-out' }}>
          {activeIssue ? <BoardCard issue={activeIssue} dragging /> : null}
        </DragOverlay>
      </DndContext>
    </>
  );
}

function Column({ column, id, count, disabled, children }: { column: BoardColumn; id: string; count: number; disabled: boolean; children: ReactNode }) {
  const { setNodeRef, isOver } = useDroppable({ id, disabled });
  const overLimit = column.wipLimit != null && count > column.wipLimit;
  return (
    <section className={`${styles.column} ${overLimit ? styles.overLimit : ''} ${disabled ? styles.disabled : ''}`}>
      <header className={styles.columnHeader}>
        <span className="truncate">{column.name}</span>
        <span className={styles.count}>
          {count}
          {column.wipLimit != null && ` / ${tr('máx. {n}', { n: column.wipLimit })}`}
        </span>
      </header>
      <div ref={setNodeRef} className={`${styles.cards} ${isOver ? styles.over : ''}`}>
        {children}
      </div>
    </section>
  );
}

function SortableCard({ issue, selected, onOpen }: { issue: Issue; selected: boolean; onOpen: () => void }) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id: issue.id });
  return (
    <div
      ref={setNodeRef}
      style={{ transform: CSS.Translate.toString(transform), transition, opacity: isDragging ? 0.35 : 1 }}
      {...attributes}
      {...listeners}
      onClick={onOpen}
      onKeyDown={(e) => {
        // Enter abre la issue; Espacio lo usa dnd-kit para arrastrar con teclado.
        if (e.key === 'Enter') onOpen();
        else listeners?.onKeyDown?.(e);
      }}
    >
      <BoardCard issue={issue} selected={selected} />
    </div>
  );
}
