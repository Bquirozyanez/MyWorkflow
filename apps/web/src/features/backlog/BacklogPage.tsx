import type { Issue, Sprint, StatusCategory } from '@myworkflow/shared';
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
  type UniqueIdentifier,
} from '@dnd-kit/core';
import { arrayMove, SortableContext, sortableKeyboardCoordinates, useSortable, verticalListSortingStrategy } from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import { ChevronDown, ChevronRight, Ellipsis, Pencil, Plus, Trash2 } from 'lucide-react';
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Link, useParams, useSearchParams } from 'react-router';
import { useBacklog, useCreateIssue, useMe, useMoveIssue, useProject, useProjectIssues, useSprintMutations } from '../../api/hooks';
import { Avatar } from '../../components/Avatar';
import { Dropdown } from '../../components/Dropdown';
import { IssueTypeIcon, PriorityIcon, StatusLozenge } from '../../components/icons';
import { ErrorMessage, Spinner } from '../../components/Misc';
import { ConfirmDialog } from '../../components/Modal';
import { useToast } from '../../components/Toasts';
import { tr } from '../../i18n';
import { formatDateRange } from '../../lib/format';
import { emptyFilters, matchesFilters, QuickFilters, type BoardFilters } from '../board/QuickFilters';
import { useSelectIssue } from '../issues/IssueDrawer';
import { CompleteSprintModal, SprintFormModal } from '../sprints/SprintModals';
import styles from './Backlog.module.css';

const BACKLOG = 'backlog';
const sectionId = (s: Sprint) => `sprint-${s.id}`;
const sprintIdOf = (section: string) => (section === BACKLOG ? null : Number(section.slice(7)));
type Sections = Record<string, number[]>;

export function BacklogPage() {
  const { projectKey = '' } = useParams();
  const { data: project } = useProject(projectKey);
  const { data, isLoading, error } = useBacklog(projectKey);
  const { data: allIssues = [] } = useProjectIssues(projectKey);
  const [filters, setFilters] = useState<BoardFilters>(emptyFilters);
  const epics = useMemo(() => allIssues.filter((i) => i.type === 'epic'), [allIssues]);

  if (isLoading) return <Spinner />;
  if (error || !data) return <ErrorMessage error={error} />;

  return (
    <div className="page" style={{ maxWidth: 1100 }}>
      <div className="breadcrumbs">
        <Link to="/projects">{tr('Projects')}</Link> / <Link to={`/projects/${projectKey}/board`}>{project?.name}</Link>
      </div>
      <h1 style={{ marginBottom: 12 }}>{tr('Backlog')}</h1>
      <div style={{ marginBottom: 16 }}>
        <QuickFilters issues={data.issues} value={filters} onChange={setFilters} epics={epics} placeholder={tr('Buscar en el backlog')} />
      </div>
      <BacklogLists sprints={data.sprints} issues={data.issues} filters={filters} projectKey={projectKey} />
    </div>
  );
}

function BacklogLists({ sprints, issues, filters, projectKey }: { sprints: Sprint[]; issues: Issue[]; filters: BoardFilters; projectKey: string }) {
  const { data: me } = useMe();
  const move = useMoveIssue();
  const toast = useToast();
  const selectIssue = useSelectIssue();
  const [params] = useSearchParams();
  const selected = params.get('selectedIssue');
  const sm = useSprintMutations(projectKey);

  const byId = useMemo(() => new Map(issues.map((i) => [i.id, i])), [issues]);
  const visible = useMemo(() => issues.filter((i) => matchesFilters(i, filters, me?.id)), [issues, filters, me?.id]);

  const compute = (): Sections => {
    const s: Sections = Object.fromEntries([...sprints.map((sp) => [sectionId(sp), [] as number[]]), [BACKLOG, []]]);
    for (const i of visible) {
      const k = i.sprint ? `sprint-${i.sprint.id}` : BACKLOG;
      s[k]?.push(i.id);
    }
    return s;
  };
  const [sections, setSections] = useState<Sections>(compute);
  const [activeId, setActiveId] = useState<number | null>(null);
  const origin = useRef<string | null>(null);

  useEffect(() => {
    if (activeId == null && !move.isPending) setSections(compute());
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible, sprints, activeId, move.isPending]);

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 5 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates })
  );
  const findSection = (id: UniqueIdentifier) =>
    typeof id === 'string' && id in sections ? id : Object.keys(sections).find((k) => sections[k]!.includes(id as number));

  const onDragOver = ({ active, over }: DragOverEvent) => {
    if (!over) return;
    const from = findSection(active.id);
    const to = findSection(over.id);
    if (!from || !to || from === to) return;
    setSections((prev) => {
      const toItems = [...prev[to]!];
      const idx = toItems.indexOf(over.id as number);
      toItems.splice(idx >= 0 ? idx : toItems.length, 0, active.id as number);
      return { ...prev, [from]: prev[from]!.filter((x) => x !== active.id), [to]: toItems };
    });
  };

  const onDragEnd = ({ active, over }: DragEndEvent) => {
    const id = active.id as number;
    const issue = byId.get(id);
    const from = origin.current;
    origin.current = null;
    const section = findSection(id);
    if (!over || !issue || !section) {
      setActiveId(null);
      return;
    }
    let list = sections[section]!;
    const a = list.indexOf(id);
    const o = list.indexOf(over.id as number);
    if (o >= 0 && o !== a) list = arrayMove(list, a, o);
    setSections({ ...sections, [section]: list });
    setActiveId(null);

    const idx = list.indexOf(id);
    const prevIssueId = list[idx - 1] ?? null;
    const nextIssueId = list[idx + 1] ?? null;
    const targetSprint = sprintIdOf(section);
    const sprintChanged = (issue.sprint?.id ?? null) !== targetSprint;
    const original = compute()[section] ?? [];
    const oi = original.indexOf(id);
    if (!sprintChanged && from === section && oi >= 0 && (original[oi - 1] ?? null) === prevIssueId && (original[oi + 1] ?? null) === nextIssueId) return;
    move.mutate(
      { key: issue.key, ...(sprintChanged ? { sprintId: targetSprint } : {}), prevIssueId, nextIssueId },
      { onError: (e) => toast.error(e.message) }
    );
  };

  const active = sprints.find((s) => s.state === 'active');
  const firstFuture = sprints.find((s) => s.state === 'future');
  const activeIssue = activeId != null ? byId.get(activeId) : undefined;

  return (
    <DndContext
      sensors={sensors}
      collisionDetection={closestCorners}
      onDragStart={({ active: a }) => {
        setActiveId(a.id as number);
        origin.current = findSection(a.id) ?? null;
      }}
      onDragOver={onDragOver}
      onDragEnd={onDragEnd}
      onDragCancel={() => setActiveId(null)}
    >
      {sprints.map((sp) => (
        <SprintSection
          key={sp.id}
          sprint={sp}
          projectKey={projectKey}
          ids={sections[sectionId(sp)] ?? []}
          allIssues={issues.filter((i) => i.sprint?.id === sp.id)}
          byId={byId}
          selected={selected}
          onOpen={selectIssue}
          canStart={!active && sp.id === firstFuture?.id}
        />
      ))}
      <Section
        id={BACKLOG}
        title={tr('Backlog')}
        ids={sections[BACKLOG] ?? []}
        allIssues={issues.filter((i) => !i.sprint)}
        byId={byId}
        selected={selected}
        onOpen={selectIssue}
        projectKey={projectKey}
        sprintId={null}
        actions={
          <button className="btn btn-sm" onClick={() => sm.create.mutate({}, { onError: (e) => toast.error(e.message) })} disabled={sm.create.isPending}>
            {tr('Crear sprint')}
          </button>
        }
        emptyText={tr('El backlog está vacío.')}
      />
      <DragOverlay dropAnimation={{ duration: 150, easing: 'ease-out' }}>
        {activeIssue ? <Row issue={activeIssue} overlay /> : null}
      </DragOverlay>
    </DndContext>
  );
}

function SprintSection({
  sprint,
  projectKey,
  canStart,
  ...rest
}: {
  sprint: Sprint;
  projectKey: string;
  canStart: boolean;
  ids: number[];
  allIssues: Issue[];
  byId: Map<number, Issue>;
  selected: string | null;
  onOpen: (key: string) => void;
}) {
  const [modal, setModal] = useState<'start' | 'edit' | 'complete' | 'delete' | null>(null);
  const sm = useSprintMutations(projectKey);
  const toast = useToast();
  const isActive = sprint.state === 'active';

  return (
    <>
      <Section
        {...rest}
        id={sectionId(sprint)}
        projectKey={projectKey}
        sprintId={sprint.id}
        title={sprint.name}
        badge={isActive ? <span className="lozenge lozenge-in_progress">{tr('Activo')}</span> : undefined}
        subtitle={
          <>
            {formatDateRange(sprint.startDate, sprint.endDate)}
            {sprint.goal && <span className={styles.goal}> · {sprint.goal}</span>}
          </>
        }
        emptyText={tr('Arrastra issues aquí para planificar este sprint.')}
        actions={
          <>
            {isActive ? (
              <button className="btn btn-sm btn-primary" onClick={() => setModal('complete')}>
                {tr('Completar sprint')}
              </button>
            ) : (
              <button
                className={`btn btn-sm ${canStart ? 'btn-primary' : ''}`}
                disabled={!canStart}
                title={canStart ? undefined : tr('Solo puede haber un sprint activo; empieza por el primero de la lista')}
                onClick={() => setModal('start')}
              >
                {tr('Iniciar sprint')}
              </button>
            )}
            <Dropdown
              align="right"
              trigger={({ toggle }) => (
                <button className="btn btn-subtle btn-icon btn-sm" onClick={toggle} aria-label={tr('Acciones del sprint')}>
                  <Ellipsis size={16} />
                </button>
              )}
              items={[
                { key: 'edit', label: <><Pencil size={14} /> {tr('Editar sprint')}</>, onSelect: () => setModal('edit') },
                ...(isActive
                  ? []
                  : [{ key: 'del', label: <><Trash2 size={14} /> {tr('Eliminar sprint')}</>, danger: true, onSelect: () => setModal('delete') }]),
              ]}
            />
          </>
        }
      />
      {(modal === 'start' || modal === 'edit') && <SprintFormModal sprint={sprint} projectKey={projectKey} mode={modal} onClose={() => setModal(null)} />}
      {modal === 'complete' && <CompleteSprintModal sprint={sprint} projectKey={projectKey} onClose={() => setModal(null)} />}
      {modal === 'delete' && (
        <ConfirmDialog
          title={tr('¿Eliminar {name}?', { name: sprint.name })}
          message={<p>{tr('Sus {n} issues volverán al backlog.', { n: sprint.issueCount })}</p>}
          confirmLabel={tr('Eliminar')}
          danger
          busy={sm.remove.isPending}
          onCancel={() => setModal(null)}
          onConfirm={() =>
            sm.remove.mutate(sprint.id, {
              onSuccess: () => {
                toast.success(tr('Sprint eliminado'));
                setModal(null);
              },
              onError: (e) => toast.error(e.message),
            })
          }
        />
      )}
    </>
  );
}

const CATS: StatusCategory[] = ['todo', 'in_progress', 'done'];

function Section({
  id,
  title,
  badge,
  subtitle,
  actions,
  ids,
  allIssues,
  byId,
  selected,
  onOpen,
  projectKey,
  sprintId,
  emptyText,
}: {
  id: string;
  title: string;
  badge?: ReactNode;
  subtitle?: ReactNode;
  actions?: ReactNode;
  ids: number[];
  allIssues: Issue[];
  byId: Map<number, Issue>;
  selected: string | null;
  onOpen: (key: string) => void;
  projectKey: string;
  sprintId: number | null;
  emptyText: string;
}) {
  const [collapsed, setCollapsed] = useState(false);
  const { setNodeRef, isOver } = useDroppable({ id });
  const points = CATS.map((c) => allIssues.filter((i) => i.status.category === c).reduce((sum, i) => sum + (i.storyPoints ?? 0), 0));

  return (
    <section className={styles.section}>
      <header className={styles.header}>
        <button className="btn btn-subtle btn-icon btn-sm" onClick={() => setCollapsed((c) => !c)} aria-label={collapsed ? tr('Expandir') : tr('Contraer')}>
          {collapsed ? <ChevronRight size={16} /> : <ChevronDown size={16} />}
        </button>
        <h2 className={styles.title}>{title}</h2>
        {badge}
        <span className="small muted">{subtitle}</span>
        <span className="small muted">
          {allIssues.length === 1 ? tr('(1 issue)') : tr('({n} issues)', { n: allIssues.length })}
        </span>
        <div className="spacer" />
        <span className={styles.points} title={tr('Story points: por hacer / en curso / hecho')}>
          <span className={`${styles.pt} ${styles.ptTodo}`}>{points[0]}</span>
          <span className={`${styles.pt} ${styles.ptProgress}`}>{points[1]}</span>
          <span className={`${styles.pt} ${styles.ptDone}`}>{points[2]}</span>
        </span>
        {actions}
      </header>
      {!collapsed && (
        <>
          <div ref={setNodeRef} className={`${styles.list} ${isOver ? styles.over : ''}`}>
            <SortableContext items={ids} strategy={verticalListSortingStrategy}>
              {ids.map((issueId) => {
                const it = byId.get(issueId);
                return it ? <SortableRow key={issueId} issue={it} selected={it.key === selected} onOpen={() => onOpen(it.key)} /> : null;
              })}
            </SortableContext>
            {ids.length === 0 && <div className={styles.empty}>{allIssues.length ? tr('Ninguna issue coincide con los filtros.') : emptyText}</div>}
          </div>
          <InlineCreate projectKey={projectKey} sprintId={sprintId} />
        </>
      )}
    </section>
  );
}

function SortableRow({ issue, selected, onOpen }: { issue: Issue; selected: boolean; onOpen: () => void }) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id: issue.id });
  return (
    <div
      ref={setNodeRef}
      style={{ transform: CSS.Translate.toString(transform), transition, opacity: isDragging ? 0.35 : 1 }}
      {...attributes}
      {...listeners}
      onClick={onOpen}
      onKeyDown={(e) => {
        if (e.key === 'Enter') onOpen();
        else listeners?.onKeyDown?.(e);
      }}
    >
      <Row issue={issue} selected={selected} />
    </div>
  );
}

function Row({ issue, selected, overlay }: { issue: Issue; selected?: boolean; overlay?: boolean }) {
  const done = issue.status.category === 'done';
  return (
    <div className={`${styles.row} ${selected ? styles.selected : ''} ${overlay ? styles.overlay : ''}`}>
      <IssueTypeIcon type={issue.type} />
      <span className={`issue-key ${done ? styles.strike : ''}`}>{issue.key}</span>
      <span className={`truncate ${styles.rowTitle}`}>{issue.title}</span>
      <span className={styles.rowMeta}>
        {issue.parent && issue.parent.type === 'epic' && <span className={styles.epic}>{issue.parent.title}</span>}
        {issue.labels.slice(0, 2).map((l) => (
          <span key={l} className="chip">
            {l}
          </span>
        ))}
      </span>
      <StatusLozenge name={issue.status.name} category={issue.status.category} />
      <span className="badge" title={tr('Story points')} style={{ minWidth: 26 }}>
        {issue.storyPoints ?? '–'}
      </span>
      <PriorityIcon priority={issue.priority} />
      <Avatar user={issue.assignee} size={22} />
    </div>
  );
}

function InlineCreate({ projectKey, sprintId }: { projectKey: string; sprintId: number | null }) {
  const [open, setOpen] = useState(false);
  const [title, setTitle] = useState('');
  const [type, setType] = useState<'story' | 'task' | 'bug'>('story');
  const create = useCreateIssue();
  const toast = useToast();
  if (!open) {
    return (
      <button className={styles.create} onClick={() => setOpen(true)}>
        <Plus size={15} /> {tr('Crear issue')}
      </button>
    );
  }
  const submit = () => {
    if (!title.trim()) return;
    create.mutate(
      { projectKey, type, title: title.trim(), sprintId },
      { onSuccess: () => setTitle(''), onError: (e) => toast.error(e.message) }
    );
  };
  return (
    <div className={styles.createForm}>
      <select className="select select-sm" style={{ width: 110 }} value={type} onChange={(e) => setType(e.target.value as typeof type)}>
        <option value="story">{tr('Historia')}</option>
        <option value="task">{tr('Tarea')}</option>
        <option value="bug">{tr('Bug')}</option>
      </select>
      <input
        className="input input-sm"
        autoFocus
        placeholder={tr('¿Qué hay que hacer? (Enter para crear, Esc para cerrar)')}
        value={title}
        onChange={(e) => setTitle(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter') submit();
          if (e.key === 'Escape') setOpen(false);
        }}
      />
      <button className="btn btn-primary btn-sm" onClick={submit} disabled={create.isPending}>
        {tr('Crear')}
      </button>
      <button className="btn btn-subtle btn-sm" onClick={() => setOpen(false)}>
        {tr('Cancelar')}
      </button>
    </div>
  );
}
