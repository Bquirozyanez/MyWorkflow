import type { Issue, Sprint } from '@myworkflow/shared';
import {
  CalendarRange,
  ChevronDown,
  ChevronRight,
  Diamond,
  Ellipsis,
  FolderPlus,
  Maximize2,
  Minimize2,
  Plus,
  Ticket,
  TriangleAlert,
  X,
} from 'lucide-react';
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent as ReactKeyboardEvent, type PointerEvent as ReactPointerEvent } from 'react';
import { useAddLink, useBlockLinks, useFilter, useProjects, useRemoveLink, useSearch, useSprints, useUpdateAnyIssue, useVersions } from '../../../api/hooks';
import { Avatar } from '../../../components/Avatar';
import { Dropdown, type DropdownItem } from '../../../components/Dropdown';
import { IssueTypeIcon } from '../../../components/icons';
import { useToast } from '../../../components/Toasts';
import { tr } from '../../../i18n';
import { formatDateOnly, parseDateOnly, todayDateOnly } from '../../../lib/format';
import { addDays, daysBetween, diffDays, isWeekend, monthFmt, monthShort, quarterLabel, shiftDate, ticks, timelineRange, type TickUnit } from '../../../lib/timeline';
import { useSelectIssue } from '../../issues/IssueDrawer';
import { ISSUE_DND_TYPE } from '../IssuesPanel';
import { newId } from '../model';
import { AddIssuesModal, syncQuery } from './AddIssuesModal';
import {
  addIssueRows,
  computeRows,
  drawnDeps,
  GANTT_COLOR_LABELS,
  GANTT_COLORS,
  GANTT_SCALES,
  ganttIssueIds,
  insertRow,
  moveRow,
  newTask,
  removeRow,
  updateRow,
  visibleRows,
  type ComputedRow,
  type GanttColor,
  type GanttData,
  type GanttRow,
  type GanttScale,
  type RowSpan,
} from './ganttModel';
import './gantt.css';

const ROW_H = 34;
const AXIS: Record<GanttScale, { major: TickUnit; minor: TickUnit }> = {
  days: { major: 'month', minor: 'day' },
  weeks: { major: 'month', minor: 'week' },
  months: { major: 'year', minor: 'month' },
  quarters: { major: 'year', minor: 'quarter' },
};
const COLUMNS = {
  compact: [{ id: 'name', label: 'Tarea', w: 230 }],
  full: [
    { id: 'name', label: 'Tarea', w: 250 },
    { id: 'start', label: 'Inicio', w: 128 },
    { id: 'end', label: 'Fin', w: 128 },
    { id: 'days', label: 'Días', w: 58 },
    { id: 'progress', label: '%', w: 62 },
    { id: 'assignee', label: 'Responsable', w: 120 },
  ],
} as const;
type ColumnId = (typeof COLUMNS)['full'][number]['id'];

interface Drag {
  rowId: string;
  mode: 'move' | 'start' | 'end';
  x0: number;
  base: RowSpan;
  delta: number;
  moved: boolean;
  clientX: number;
  clientY: number;
}
interface LinkDrag {
  from: string;
  x: number;
  y: number;
}

export interface GanttChartProps {
  data: GanttData;
  onChange: (fn: (d: GanttData) => GanttData) => void;
  issues: Map<number, Issue>;
  mode: 'compact' | 'full';
  /** Zoom del lienzo (los arrastres se miden en píxeles de pantalla). */
  zoom?: number;
  onOpen?: () => void;
  onClose?: () => void;
}

/** Carta Gantt con filas libres, hitos, grupos e issues; editable en el lienzo y a pantalla completa. */
export function GanttChart({ data, onChange, issues, mode, zoom = 1, onOpen, onClose }: GanttChartProps) {
  const toast = useToast();
  const selectIssue = useSelectIssue();
  const updateIssue = useUpdateAnyIssue();
  const addLink = useAddLink();
  const removeLink = useRemoveLink('');
  const { data: projects } = useProjects();
  const scale = GANTT_SCALES.find((s) => s.id === data.scale) ?? GANTT_SCALES[1];
  const dayW = scale.dayW;
  const columns = COLUMNS[mode];
  const tableW = columns.reduce((a, c) => a + c.w, 0);
  const scroller = useRef<HTMLDivElement>(null);
  const body = useRef<HTMLDivElement>(null);
  const [drag, setDrag] = useState<Drag | null>(null);
  const dragRef = useRef<Drag | null>(null);
  dragRef.current = drag;
  const [linkDrag, setLinkDrag] = useState<LinkDrag | null>(null);
  const [selectedDep, setSelectedDep] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const [quick, setQuick] = useState('');
  // Fechas de issues recién movidas, hasta que llegan los datos nuevos del servidor.
  const [pending, setPending] = useState<Map<number, RowSpan>>(new Map());
  useEffect(() => setPending(new Map()), [issues]);

  const effectiveIssues = useMemo(() => {
    if (!pending.size) return issues;
    const m = new Map(issues);
    for (const [id, sp] of pending) {
      const i = m.get(id);
      if (i) m.set(id, { ...i, startDate: sp.start, dueDate: sp.end });
    }
    return m;
  }, [issues, pending]);

  const computed = useMemo(() => computeRows(data.rows, effectiveIssues), [data.rows, effectiveIssues]);
  const rows = useMemo(() => visibleRows(data.rows), [data.rows]);
  const rowIndex = useMemo(() => new Map(rows.map((r, i) => [r.id, i])), [rows]);
  const issueIds = useMemo(() => [...new Set(ganttIssueIds(data))].sort((a, b) => a - b), [data]);
  const { data: links = [] } = useBlockLinks(issueIds);
  const deps = useMemo(() => drawnDeps(data, computed, links), [data, computed, links]);
  const violatedRows = useMemo(() => new Set(deps.filter((d) => d.violated).map((d) => d.to)), [deps]);

  // ---- Calendario de un proyecto: sprints y versiones en la cabecera
  const { data: sprints = [] } = useSprints(data.calendarProject, true);
  const { data: versions = [] } = useVersions(data.calendarProject);
  const datedSprints = data.calendarProject
    ? sprints.filter((s): s is Sprint & { startDate: string; endDate: string } => !!s.startDate && !!s.endDate)
    : [];
  const releases = data.calendarProject ? versions.filter((v) => v.releaseDate && v.status !== 'archived') : [];

  // ---- Sincronización con un proyecto o filtro
  const { data: syncFilter } = useFilter(data.sync?.filterId);
  const sq = data.sync ? syncQuery(data.sync, syncFilter?.query) : null;
  const { data: synced } = useSearch(sq ?? {}, !!sq);
  useEffect(() => {
    if (!synced || !data.sync) return;
    const excluded = new Set(data.sync.excluded ?? []);
    const present = new Set(issueIds);
    const fresh = synced.filter((i) => !present.has(i.id) && !excluded.has(i.id));
    if (fresh.length) onChange((d) => addIssueRows(d, fresh));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [synced]);

  // ---- Rango visible
  const range = useMemo(() => {
    const dates: Date[] = [];
    for (const c of computed.values()) if (c.span) dates.push(parseDateOnly(c.span.start), parseDateOnly(c.span.end));
    for (const s of datedSprints) dates.push(parseDateOnly(s.startDate), parseDateOnly(s.endDate));
    const big = data.scale === 'months' || data.scale === 'quarters';
    return timelineRange(dates, { before: big ? 1 : 0, after: big ? 4 : 1, quarters: data.scale === 'quarters' });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [computed, data.scale, datedSprints.length]);
  const width = range.days * dayW;
  const idx = (d: string) => diffDays(range.start, parseDateOnly(d));

  // Al abrir o cambiar de escala: muestra el principio del plan (o hoy).
  const firstIdx = useMemo(() => {
    let min = Infinity;
    for (const c of computed.values()) if (c.span) min = Math.min(min, idx(c.span.start));
    return Number.isFinite(min) ? min : range.today;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [computed, range.start]);
  const scrolledFor = useRef('');
  useLayoutEffect(() => {
    const k = `${data.scale}:${range.start.getTime()}`;
    if (!scroller.current || scrolledFor.current === k) return;
    scrolledFor.current = k;
    scroller.current.scrollLeft = Math.max(0, (firstIdx - 3) * dayW);
  }, [data.scale, range.start, firstIdx, dayW]);
  const scrollToToday = () => {
    const el = scroller.current;
    if (el) el.scrollTo({ left: Math.max(0, range.today * dayW - (el.clientWidth - tableW) / 3), behavior: 'smooth' });
  };

  // ---- Cambios
  const change = (fn: (d: GanttData) => GanttData) => onChange(fn);
  const setRow = (id: string, patch: Parameters<typeof updateRow>[2]) => change((d) => updateRow(d, id, patch));
  const issueOf = (r: GanttRow) => (r.kind === 'issue' ? effectiveIssues.get(r.issueId) : undefined);

  const saveIssueDates = async (issue: Issue, sp: RowSpan) => {
    setPending((m) => new Map(m).set(issue.id, sp));
    try {
      await updateIssue.mutateAsync({ key: issue.key, patch: { startDate: sp.start, dueDate: sp.end } });
    } catch (e) {
      setPending((m) => {
        const n = new Map(m);
        n.delete(issue.id);
        return n;
      });
      toast.error((e as Error).message);
    }
  };

  /** Aplica un nuevo intervalo a una fila (tarea, hito o issue). */
  const commitSpan = (row: GanttRow, sp: RowSpan) => {
    if (row.kind === 'task') setRow(row.id, { start: sp.start, end: sp.end });
    else if (row.kind === 'milestone') setRow(row.id, { date: sp.start });
    else if (row.kind === 'issue') {
      const issue = issueOf(row);
      if (issue) void saveIssueDates(issue, { start: sp.start, end: sp.end });
    }
  };

  const applyDrag = (sp: RowSpan, d: Drag): RowSpan => {
    if (d.mode === 'move') return { start: shiftDate(sp.start, d.delta), end: shiftDate(sp.end, d.delta) };
    if (d.mode === 'start') {
      const s = shiftDate(sp.start, d.delta);
      return { start: s > sp.end ? sp.end : s, end: sp.end };
    }
    const e = shiftDate(sp.end, d.delta);
    return { start: sp.start, end: e < sp.start ? sp.start : e };
  };

  // Arrastre de barras (en días; el zoom del lienzo escala los píxeles).
  useEffect(() => {
    if (!drag) return;
    const move = (e: PointerEvent) => {
      const delta = Math.round((e.clientX - drag.x0) / (dayW * zoom));
      setDrag((d) => d && { ...d, delta, moved: d.moved || Math.abs(e.clientX - d.x0) > 3, clientX: e.clientX, clientY: e.clientY });
    };
    const up = () => {
      const d = dragRef.current;
      setDrag(null);
      if (!d) return;
      const row = data.rows.find((r) => r.id === d.rowId);
      if (!row) return;
      if (d.moved && d.delta !== 0) commitSpan(row, applyDrag(d.base, d));
      else if (!d.moved && row.kind === 'issue') {
        const issue = issueOf(row);
        if (issue) selectIssue(issue.key);
      }
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
    return () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [drag?.rowId, dayW, zoom]);

  const startDrag = (e: ReactPointerEvent, row: GanttRow, base: RowSpan, mode: Drag['mode']) => {
    if (e.button !== 0) return;
    e.preventDefault();
    e.stopPropagation();
    setSelectedDep(null);
    setDrag({ rowId: row.id, mode, x0: e.clientX, base, delta: 0, moved: false, clientX: e.clientX, clientY: e.clientY });
  };

  // Crear dependencias arrastrando desde el extremo de una barra hasta otra.
  const toBody = (clientX: number, clientY: number) => {
    const r = body.current!.getBoundingClientRect();
    return { x: (clientX - r.left) / zoom - tableW, y: (clientY - r.top) / zoom };
  };
  useEffect(() => {
    if (!linkDrag) return;
    const move = (e: PointerEvent) => setLinkDrag((l) => l && { ...l, ...toBody(e.clientX, e.clientY) });
    const up = (e: PointerEvent) => {
      const from = linkDrag.from;
      setLinkDrag(null);
      const el = document.elementFromPoint(e.clientX, e.clientY)?.closest<HTMLElement>('[data-gantt-row]');
      const to = el?.dataset.ganttRow;
      if (to && to !== from) void connect(from, to);
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
    return () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [linkDrag?.from]);

  const connect = async (from: string, to: string) => {
    const a = data.rows.find((r) => r.id === from);
    const b = data.rows.find((r) => r.id === to);
    if (!a || !b || a.kind === 'group' || b.kind === 'group') return;
    if (deps.some((d) => d.from === from && d.to === to)) return;
    if (deps.some((d) => d.from === to && d.to === from)) return toast.error(tr('Esas dos filas ya dependen al revés'));
    if (a.kind === 'issue' && b.kind === 'issue') {
      const ia = issueOf(a);
      const ib = issueOf(b);
      if (!ia || !ib) return;
      try {
        await addLink.mutateAsync({ sourceKey: ia.key, targetKey: ib.key, type: 'blocks' });
        toast.success(tr('{a} bloquea a {b}', { a: ia.key, b: ib.key }));
      } catch (e) {
        toast.error((e as Error).message);
      }
      return;
    }
    change((d) => ({ ...d, deps: [...d.deps, { id: newId('d'), from, to }] }));
  };

  const removeDep = async (key: string) => {
    const d = deps.find((x) => x.key === key);
    setSelectedDep(null);
    if (!d) return;
    if (d.dep) return change((g) => ({ ...g, deps: g.deps.filter((x) => x.id !== d.dep!.id) }));
    if (d.link) {
      try {
        await removeLink.mutateAsync(d.link.id);
      } catch (e) {
        toast.error((e as Error).message);
      }
    }
  };

  // ---- Añadir filas
  const lastRowId = data.rows[data.rows.length - 1]?.id;
  const defaultStart = () => {
    // Detrás de la última tarea o, si no hay, hoy.
    let end: string | null = null;
    for (const c of computed.values()) if (c.span && c.row.kind !== 'group' && (!end || c.span.end > end)) end = c.span.end;
    return end ? shiftDate(end, 1) : todayDateOnly();
  };
  const addTask = (name?: string, after?: string) => {
    const row = newTask(name ?? tr('Nueva tarea'), defaultStart(), 5);
    change((d) => insertRow(d, row, after));
    return row.id;
  };
  const addMilestone = (after?: string) =>
    change((d) => insertRow(d, { id: newId('h'), kind: 'milestone', name: tr('Hito'), date: defaultStart(), color: 'purple' }, after));
  const addGroup = () => change((d) => insertRow(d, { id: newId('g'), kind: 'group', name: tr('Nuevo grupo') }));

  const onQuickAdd = () => {
    const name = quick.trim();
    if (!name) return;
    addTask(name, lastRowId);
    setQuick('');
  };

  // Soltar una issue del panel lateral sobre la carta.
  const onDrop = (e: React.DragEvent) => {
    const raw = e.dataTransfer.getData(ISSUE_DND_TYPE);
    if (!raw) return;
    e.preventDefault();
    e.stopPropagation();
    const issue = JSON.parse(raw) as { id: number; key: string };
    if (issueIds.includes(issue.id)) return toast.error(tr('{key} ya está en la carta', { key: issue.key }));
    const over = document.elementFromPoint(e.clientX, e.clientY)?.closest<HTMLElement>('[data-gantt-row]')?.dataset.ganttRow;
    const overRow = over ? data.rows.find((r) => r.id === over) : undefined;
    const group = overRow?.kind === 'group' ? overRow.id : overRow?.group;
    change((d) => addIssueRows(d, [issue], group));
  };

  // Las teclas dentro de la carta son suyas (flechas, Supr…), salvo los atajos con Cmd/Ctrl.
  const stopKeys = (e: ReactKeyboardEvent) => {
    if (!(e.metaKey || e.ctrlKey)) e.stopPropagation();
  };

  // ---- Pintado
  const axis = AXIS[data.scale];
  const majorTicks = useMemo(() => ticks(range.start, range.days, axis.major), [range, axis.major]);
  const minorTicks = useMemo(() => ticks(range.start, range.days, axis.minor), [range, axis.minor]);
  const weekendDays = useMemo(
    () =>
      data.scale === 'days' || data.scale === 'weeks'
        ? Array.from({ length: range.days }, (_, i) => i).filter((i) => isWeekend(addDays(range.start, i)))
        : [],
    [range, data.scale]
  );
  const majorLabel = (d: Date) => (axis.major === 'month' ? monthFmt.format(d) : String(d.getFullYear()));
  const minorLabel = (t: { date: Date; len: number }) => {
    if (axis.minor === 'day') return String(t.date.getDate());
    if (axis.minor === 'week') return t.len * dayW >= 26 ? String(t.date.getDate()) : '';
    if (axis.minor === 'month') return monthShort.format(t.date);
    return quarterLabel(t.date).split(' ')[0];
  };

  const xOf = (sp: RowSpan) => ({ left: idx(sp.start) * dayW, w: Math.max(dayW, (daysBetween(sp.start, sp.end) + 1) * dayW) });
  const liveSpan = (c: ComputedRow): RowSpan | null => {
    if (!c.span) return null;
    return drag?.rowId === c.row.id ? applyDrag(drag.base, drag) : c.span;
  };

  const barColors = (row: GanttRow, issue?: Issue) => {
    if (row.kind === 'issue') {
      const cat = issue?.status.category ?? 'todo';
      if (issue?.type === 'epic') return { bg: 'var(--c-epic-soft)', border: 'var(--c-epic-line)', fill: 'var(--type-epic)' };
      return cat === 'done'
        ? { bg: 'var(--cat-done-bg)', border: 'var(--cat-done-border)', fill: 'var(--cat-done-fg)' }
        : cat === 'in_progress'
          ? { bg: 'var(--cat-progress-bg)', border: 'var(--cat-progress-border)', fill: 'var(--cat-progress-fg)' }
          : { bg: 'var(--cat-todo-bg)', border: 'var(--cat-todo-border)', fill: 'var(--cat-todo-fg)' };
    }
    return GANTT_COLORS[(('color' in row && row.color) || 'blue') as GanttColor];
  };

  const renderBar = (c: ComputedRow) => {
    const row = c.row;
    const issue = issueOf(row);
    const sp = liveSpan(c);
    if (!sp) {
      if (row.kind === 'issue' && issue)
        return (
          <button
            className="gantt-schedule"
            style={{ left: Math.max(0, range.today) * dayW }}
            onClick={() => void saveIssueDates(issue, { start: todayDateOnly(), end: shiftDate(todayDateOnly(), 13) })}
            title={tr('Le da 2 semanas a partir de hoy')}
          >
            <Plus size={12} /> {tr('Planificar')}
          </button>
        );
      return null;
    }
    const { left, w } = xOf(sp);
    const label = `${formatDateOnly(sp.start)}${sp.end !== sp.start ? ` – ${formatDateOnly(sp.end)}` : ''}${sp.partial ? ` ${tr('(falta una fecha)')}` : ''}`;
    const name = row.kind === 'issue' ? (issue ? `${issue.key} ${issue.title}` : (row.issueKey ?? tr('Issue'))) : row.name;
    const linkDot = row.kind !== 'group' && (
      <span
        className="gantt-link-dot"
        title={tr('Arrastra hasta otra fila para crear una dependencia')}
        onPointerDown={(e) => {
          if (e.button !== 0) return;
          e.preventDefault();
          e.stopPropagation();
          setLinkDrag({ from: row.id, ...toBody(e.clientX, e.clientY) });
        }}
      />
    );
    const keyMove = (e: ReactKeyboardEvent) => {
      if (e.key === 'Enter' && issue) return selectIssue(issue.key);
      const d = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0;
      if (!d || !c.span) return;
      e.preventDefault();
      commitSpan(row, applyDrag(c.span, { mode: e.shiftKey && row.kind !== 'milestone' ? 'end' : 'move', delta: d } as Drag));
    };

    if (row.kind === 'group') {
      return (
        <div className="gantt-summary" style={{ left, width: w }} title={`${row.name}: ${label} · ${Math.round(c.progress * 100)} %`}>
          <div className="gantt-summary-fill" style={{ width: `${c.progress * 100}%` }} />
        </div>
      );
    }
    const colors = barColors(row, issue);
    if (row.kind === 'milestone') {
      const cx = left + dayW / 2;
      return (
        <>
          <div
            className="gantt-milestone"
            style={{ left: cx - 8, background: colors.fill }}
            role="button"
            tabIndex={0}
            title={`${row.name}: ${label}`}
            aria-label={tr('Hito {name}: {dates}. Flechas para mover un día.', { name: row.name, dates: label })}
            onPointerDown={(e) => startDrag(e, row, c.span!, 'move')}
            onKeyDown={keyMove}
          />
          <span className="gantt-bar-outside" style={{ left: cx + 12 }}>
            {row.name}
          </span>
          <span style={{ position: 'absolute', left: cx + 2, top: 0, bottom: 0 }}>{linkDot}</span>
        </>
      );
    }
    const inside = w >= Math.min(220, name.length * 6.5 + 20);
    return (
      <>
        <div
          className={`gantt-bar ${sp.partial ? 'gantt-bar-partial' : ''} ${violatedRows.has(row.id) ? 'gantt-bar-late' : ''}`}
          style={{ left, width: w, background: colors.bg, borderColor: colors.border }}
          role="button"
          tabIndex={0}
          title={`${name}: ${label}`}
          aria-label={tr('{name}: {dates}. Flechas para mover un día; Mayús+flechas para cambiar el fin.', { name, dates: label })}
          onPointerDown={(e) => startDrag(e, row, c.span!, 'move')}
          onKeyDown={keyMove}
        >
          <div className="gantt-bar-progress" style={{ width: `${c.progress * 100}%`, background: colors.fill }} />
          {inside && <span className="gantt-bar-text">{name}</span>}
          <div className="gantt-handle gantt-handle-l" onPointerDown={(e) => startDrag(e, row, c.span!, 'start')} />
          <div className="gantt-handle gantt-handle-r" onPointerDown={(e) => startDrag(e, row, c.span!, 'end')} />
          {linkDot}
        </div>
        {!inside && (
          <span className="gantt-bar-outside" style={{ left: left + w + 14 }}>
            {name}
          </span>
        )}
      </>
    );
  };

  // ---- Celdas de la tabla
  const groups = data.rows.filter((r) => r.kind === 'group');
  const rowMenu = (row: GanttRow): DropdownItem[] => {
    const items: DropdownItem[] = [];
    const issue = issueOf(row);
    if (issue) items.push({ key: 'open', label: tr('Abrir {key}', { key: issue.key }), onSelect: () => selectIssue(issue.key) });
    items.push(
      { key: 'up', label: tr('Subir'), onSelect: () => change((d) => moveRow(d, row.id, -1)) },
      { key: 'down', label: tr('Bajar'), onSelect: () => change((d) => moveRow(d, row.id, 1)) },
      { key: 'addT', label: tr('Añadir tarea debajo'), onSelect: () => addTask(undefined, row.id) },
      { key: 'addH', label: tr('Añadir hito debajo'), onSelect: () => addMilestone(row.id) }
    );
    if (row.kind !== 'group') {
      for (const g of groups)
        if (row.group !== g.id) items.push({ key: `g${g.id}`, label: tr('Mover a «{name}»', { name: (g as { name: string }).name }), onSelect: () => setRow(row.id, { group: g.id }) });
      if (row.group) items.push({ key: 'ungroup', label: tr('Sacar del grupo'), onSelect: () => setRow(row.id, { group: undefined }) });
    }
    if (row.kind === 'task')
      items.push({
        key: 'toMilestone',
        label: tr('Convertir en hito'),
        onSelect: () => change((d) => ({ ...d, rows: d.rows.map((r) => (r.id === row.id ? { id: row.id, kind: 'milestone', name: row.name, date: row.start, color: row.color, group: row.group } : r)) })),
      });
    if (row.kind === 'milestone')
      items.push({
        key: 'toTask',
        label: tr('Convertir en tarea'),
        onSelect: () => change((d) => ({ ...d, rows: d.rows.map((r) => (r.id === row.id ? { ...newTask(row.name, row.date, 5, { color: row.color, group: row.group }), id: row.id } : r)) })),
      });
    items.push({
      key: 'del',
      danger: true,
      label: row.kind === 'issue' ? tr('Quitar de la carta') : row.kind === 'group' ? tr('Eliminar grupo (conserva sus filas)') : tr('Eliminar'),
      onSelect: () => change((d) => removeRow(d, row.id)),
    });
    return items;
  };

  const colorHeader = (row: GanttRow) =>
    row.kind === 'task' || row.kind === 'milestone' ? (
      <div className="gantt-swatches" role="group" aria-label={tr('Color')}>
        {(Object.keys(GANTT_COLORS) as GanttColor[]).map((k) => (
          <button
            key={k}
            className={`gantt-swatch ${(row.color ?? 'blue') === k ? 'is-active' : ''}`}
            style={{ background: GANTT_COLORS[k].fill }}
            title={tr(GANTT_COLOR_LABELS[k])}
            aria-label={tr(GANTT_COLOR_LABELS[k])}
            aria-pressed={(row.color ?? 'blue') === k}
            onClick={() => setRow(row.id, { color: k })}
          />
        ))}
      </div>
    ) : undefined;

  const nameCell = (c: ComputedRow) => {
    const row = c.row;
    const issue = issueOf(row);
    const late = violatedRows.has(row.id);
    return (
      <div className="gantt-name" style={{ paddingLeft: 6 + c.depth * 18 }}>
        {row.kind === 'group' ? (
          <button
            className="gantt-expander"
            onClick={() => setRow(row.id, { collapsed: !row.collapsed })}
            aria-label={row.collapsed ? tr('Expandir grupo') : tr('Contraer grupo')}
            aria-expanded={!row.collapsed}
          >
            {row.collapsed ? <ChevronRight size={14} /> : <ChevronDown size={14} />}
          </button>
        ) : row.kind === 'milestone' ? (
          <Diamond size={12} className="gantt-name-icon" style={{ color: GANTT_COLORS[row.color ?? 'purple'].fill }} />
        ) : row.kind === 'task' ? (
          <span className="gantt-dot" style={{ background: GANTT_COLORS[row.color ?? 'blue'].fill }} />
        ) : issue ? (
          <IssueTypeIcon type={issue.type} size={14} />
        ) : (
          <Ticket size={14} className="gantt-name-icon" />
        )}
        {row.kind === 'issue' ? (
          <button className="gantt-issue-name" onClick={() => issue && selectIssue(issue.key)} title={issue ? `${issue.key} ${issue.title}` : tr('La issue ya no existe')}>
            <span className="issue-key">{issue?.key ?? row.issueKey}</span> <span className="truncate">{issue ? issue.title : tr('no encontrada')}</span>
          </button>
        ) : (
          <input
            className={`gantt-input gantt-input-name ${row.kind === 'group' ? 'is-group' : ''}`}
            value={row.name}
            onChange={(e) => setRow(row.id, { name: e.target.value })}
            aria-label={tr('Nombre de la fila')}
          />
        )}
        {row.kind === 'group' && <span className="gantt-count">{c.childCount}</span>}
        {late && (
          <span className="gantt-late" title={tr('Empieza antes de que termine una tarea de la que depende')}>
            <TriangleAlert size={13} aria-label={tr('Dependencia incumplida')} />
          </span>
        )}
        <Dropdown
          align="right"
          header={colorHeader(row)}
          items={rowMenu(row)}
          trigger={({ toggle, open }) => (
            <button className={`gantt-row-menu ${open ? 'is-open' : ''}`} onClick={toggle} aria-label={tr('Acciones de la fila')}>
              <Ellipsis size={14} />
            </button>
          )}
        />
      </div>
    );
  };

  const dateInput = (value: string | null | undefined, onSet: (v: string) => void, label: string, min?: string) => (
    <input
      type="date"
      className="gantt-input gantt-input-date"
      value={value ?? ''}
      min={min}
      onChange={(e) => e.target.value && onSet(e.target.value)}
      aria-label={tr(label)}
    />
  );

  const cell = (c: ComputedRow, col: ColumnId) => {
    const row = c.row;
    if (col === 'name') return nameCell(c);
    const issue = issueOf(row);
    const sp = c.span;
    if (col === 'start' || col === 'end') {
      if (row.kind === 'task')
        return col === 'start'
          ? dateInput(row.start, (v) => setRow(row.id, { start: v, end: v > row.end ? v : row.end }), 'Inicio')
          : dateInput(row.end, (v) => setRow(row.id, { end: v }), 'Fin', row.start);
      if (row.kind === 'milestone') return col === 'start' ? dateInput(row.date, (v) => setRow(row.id, { date: v }), 'Fecha') : <span className="gantt-muted">—</span>;
      if (row.kind === 'issue' && issue) {
        const start = issue.startDate;
        const end = issue.dueDate;
        return col === 'start'
          ? dateInput(start, (v) => void saveIssueDates(issue, { start: v, end: end && end >= v ? end : v }), 'Inicio')
          : dateInput(end, (v) => void saveIssueDates(issue, { start: start && start <= v ? start : v, end: v }), 'Fin', start ?? undefined);
      }
      return <span className="gantt-muted">{sp ? formatDateOnly(col === 'start' ? sp.start : sp.end) : '—'}</span>;
    }
    if (col === 'days') {
      if (row.kind === 'task')
        return (
          <input
            type="number"
            min={1}
            className="gantt-input gantt-input-num"
            value={daysBetween(row.start, row.end) + 1}
            onChange={(e) => {
              const n = Math.max(1, Math.min(3650, Number(e.target.value) || 1));
              setRow(row.id, { end: shiftDate(row.start, n - 1) });
            }}
            aria-label={tr('Duración en días')}
          />
        );
      if (row.kind === 'milestone') return <span className="gantt-muted">{tr('Hito')}</span>;
      return <span className="gantt-muted">{sp ? daysBetween(sp.start, sp.end) + 1 : '—'}</span>;
    }
    if (col === 'progress') {
      if (row.kind === 'task')
        return (
          <input
            type="number"
            min={0}
            max={100}
            step={5}
            className="gantt-input gantt-input-num"
            value={row.progress}
            onChange={(e) => setRow(row.id, { progress: Math.max(0, Math.min(100, Number(e.target.value) || 0)) })}
            aria-label={tr('Progreso en %')}
          />
        );
      if (row.kind === 'milestone') return null;
      return <span className="gantt-muted">{Math.round(c.progress * 100)}</span>;
    }
    // Responsable
    if (row.kind === 'task')
      return (
        <input className="gantt-input" value={row.assignee ?? ''} placeholder="—" onChange={(e) => setRow(row.id, { assignee: e.target.value })} aria-label={tr('Responsable')} />
      );
    if (issue?.assignee)
      return (
        <span className="gantt-assignee">
          <Avatar user={issue.assignee} size={18} /> <span className="truncate">{issue.assignee.name}</span>
        </span>
      );
    return null;
  };

  // ---- Dependencias (flechas en ángulo)
  const depPath = (fromId: string, toId: string) => {
    const a = computed.get(fromId);
    const b = computed.get(toId);
    const ia = rowIndex.get(fromId);
    const ib = rowIndex.get(toId);
    const sa = a && liveSpan(a);
    const sb = b && liveSpan(b);
    if (!sa || !sb || ia === undefined || ib === undefined) return null;
    const xa = xOf(sa);
    const xb = xOf(sb);
    const x1 = a.row.kind === 'milestone' ? xa.left + dayW / 2 + 8 : xa.left + xa.w;
    const x2 = b.row.kind === 'milestone' ? xb.left + dayW / 2 - 8 : xb.left;
    const y1 = ia * ROW_H + ROW_H / 2;
    const y2 = ib * ROW_H + ROW_H / 2;
    const d =
      x2 - x1 >= 16
        ? `M${x1},${y1} H${x1 + 8} V${y2} H${x2}`
        : `M${x1},${y1} H${x1 + 8} V${y1 + (y2 > y1 ? ROW_H / 2 : -ROW_H / 2)} H${x2 - 10} V${y2} H${x2}`;
    return { d, mid: { x: x1 + 8, y: (y1 + y2) / 2 } };
  };

  const bodyH = rows.length * ROW_H;
  const empty = !data.rows.length;
  const projectName = projects?.find((p) => p.key === data.calendarProject)?.name;

  return (
    <div className={`gantt gantt-${mode}`} onKeyDown={stopKeys}>
      <div className="gantt-toolbar">
        <input className="gantt-title nodrag" value={data.title} onChange={(e) => change((d) => ({ ...d, title: e.target.value }))} aria-label={tr('Título de la carta')} />
        <span className="gantt-toolbar-grip" />
        <div className="gantt-toolbar-actions nodrag">
          <button className="btn btn-subtle btn-sm" onClick={() => addTask(undefined, lastRowId)} title={tr('Añadir tarea')}>
            <Plus size={14} /> {tr('Tarea')}
          </button>
          <button className="btn btn-subtle btn-sm" onClick={() => addMilestone(lastRowId)} title={tr('Añadir hito')}>
            <Diamond size={13} /> {tr('Hito')}
          </button>
          <button className="btn btn-subtle btn-sm" onClick={addGroup} title={tr('Añadir grupo')}>
            <FolderPlus size={14} /> {tr('Grupo')}
          </button>
          <button className="btn btn-subtle btn-sm" onClick={() => setAdding(true)} title={tr('Añadir issues')}>
            <Ticket size={14} /> {tr('Issues')}
          </button>
          <span className="gantt-sep" />
          <div className="gantt-seg" role="group" aria-label={tr('Escala')}>
            {GANTT_SCALES.map((s) => (
              <button
                key={s.id}
                className={`btn btn-sm ${data.scale === s.id ? 'is-active' : 'btn-subtle'}`}
                aria-pressed={data.scale === s.id}
                onClick={() => change((d) => ({ ...d, scale: s.id }))}
              >
                {mode === 'compact' ? tr(s.short) : tr(s.label)}
              </button>
            ))}
          </div>
          <button className="btn btn-subtle btn-sm" onClick={scrollToToday}>
            {tr('Hoy')}
          </button>
          <Dropdown
            align="right"
            header={<span className="small muted">{tr('Sprints y versiones en la cabecera')}</span>}
            items={[
              { key: 'none', label: `${data.calendarProject ? '' : '✓ '}${tr('Ninguno')}`, onSelect: () => change((d) => ({ ...d, calendarProject: undefined })) },
              ...(projects ?? []).map((p) => ({
                key: p.key,
                label: `${data.calendarProject === p.key ? '✓ ' : ''}${p.name} (${p.key})`,
                onSelect: () => change((d) => ({ ...d, calendarProject: p.key })),
              })),
            ]}
            trigger={({ toggle }) => (
              <button
                className={`btn btn-sm ${data.calendarProject ? 'is-active' : 'btn-subtle'} btn-icon`}
                onClick={toggle}
                title={data.calendarProject ? tr('Sprints y versiones de {name}', { name: projectName ?? data.calendarProject }) : tr('Mostrar sprints y versiones de un proyecto')}
                aria-label={tr('Sprints y versiones')}
              >
                <CalendarRange size={15} />
              </button>
            )}
          />
          {onOpen && (
            <button className="btn btn-subtle btn-sm btn-icon" onClick={onOpen} title={tr('Abrir a pantalla completa')} aria-label={tr('Abrir a pantalla completa')}>
              <Maximize2 size={15} />
            </button>
          )}
          {onClose && (
            <button className="btn btn-subtle btn-sm" onClick={onClose} title={tr('Volver al lienzo')}>
              <Minimize2 size={14} /> {tr('Volver al lienzo')}
            </button>
          )}
        </div>
      </div>
      {data.sync && (
        <div className="gantt-syncbar nodrag">
          {data.sync.projectKey
            ? data.sync.epicsOnly
              ? tr('Sincronizada con el proyecto {key} (épicas)', { key: data.sync.projectKey })
              : tr('Sincronizada con el proyecto {key}', { key: data.sync.projectKey })
            : tr('Sincronizada con el filtro «{name}»', { name: syncFilter?.name ?? '…' })}
          <button className="btn btn-subtle btn-sm" onClick={() => change((d) => ({ ...d, sync: undefined }))}>
            {tr('Dejar de sincronizar')}
          </button>
        </div>
      )}

      <div
        className="gantt-scroll nowheel nodrag nopan"
        ref={scroller}
        onDragOver={(e) => {
          if (e.dataTransfer.types.includes(ISSUE_DND_TYPE)) {
            e.preventDefault();
            e.stopPropagation();
            e.dataTransfer.dropEffect = 'copy';
          }
        }}
        onDrop={onDrop}
        onPointerDown={(e) => {
          if (!(e.target as HTMLElement).closest('.gantt-dep-x')) setSelectedDep(null);
        }}
      >
        <div className="gantt-grid" style={{ width: tableW + width }}>
          <div className="gantt-head">
            <div className="gantt-head-row">
              <div className="gantt-table gantt-head-cell" style={{ width: tableW }} />
              <div className="gantt-lane" style={{ width }}>
                {majorTicks.map((t) => (
                  <div key={t.i} className="gantt-tick gantt-tick-major" style={{ left: t.i * dayW, width: t.len * dayW }}>
                    <span className="gantt-sticky-text" style={{ left: tableW + 8 }}>
                      {majorLabel(t.date)}
                    </span>
                  </div>
                ))}
              </div>
            </div>
            <div className="gantt-head-row">
              <div className="gantt-table gantt-head-cell gantt-cols" style={{ width: tableW }}>
                {columns.map((c) => (
                  <span key={c.id} style={{ width: c.w }}>
                    {c.label === '%' ? c.label : tr(c.label)}
                  </span>
                ))}
              </div>
              <div className="gantt-lane" style={{ width }}>
                {minorTicks.map((t) => (
                  <div
                    key={t.i}
                    className={`gantt-tick ${axis.minor === 'day' && isWeekend(t.date) ? 'gantt-tick-weekend' : ''} ${t.i === range.today && axis.minor === 'day' ? 'gantt-tick-today' : ''}`}
                    style={{ left: t.i * dayW, width: t.len * dayW }}
                  >
                    {minorLabel(t)}
                  </div>
                ))}
              </div>
            </div>
            {data.calendarProject && (
              <div className="gantt-head-row gantt-cal-row">
                <div className="gantt-table gantt-head-cell" style={{ width: tableW }}>
                  <span className="gantt-cal-label">{tr('Sprints · versiones ({key})', { key: data.calendarProject })}</span>
                </div>
                <div className="gantt-lane" style={{ width }}>
                  {datedSprints.map((s) => (
                    <div
                      key={s.id}
                      className={`gantt-sprint ${s.state === 'active' ? 'is-active' : ''}`}
                      style={{ left: idx(s.startDate) * dayW + 1, width: (daysBetween(s.startDate, s.endDate) + 1) * dayW - 2 }}
                      title={`${s.name}: ${formatDateOnly(s.startDate)} – ${formatDateOnly(s.endDate)}`}
                    >
                      {s.name}
                    </div>
                  ))}
                  {releases.map((v) => (
                    <div
                      key={v.id}
                      className="gantt-release"
                      style={{ left: idx(v.releaseDate!) * dayW + dayW / 2 }}
                      title={`${tr('Versión {name}: {date}', { name: v.name, date: formatDateOnly(v.releaseDate) })}${v.status === 'released' ? ` ${tr('(publicada)')}` : ''}`}
                    >
                      <Diamond size={11} />
                      <span>{v.name}</span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>

          <div className="gantt-body" ref={body} style={{ minHeight: bodyH + ROW_H }}>
            {/* Fondo: fines de semana, líneas, versiones y hoy */}
            <div className="gantt-bg" style={{ left: tableW, width }}>
              {weekendDays.map((i) => (
                <div key={i} className="gantt-weekend" style={{ left: i * dayW, width: dayW }} />
              ))}
              {(axis.minor === 'day' ? majorTicks : minorTicks).map((t) => (
                <div key={t.i} className="gantt-gridline" style={{ left: t.i * dayW }} />
              ))}
              {releases.map((v) => (
                <div key={v.id} className="gantt-release-line" style={{ left: idx(v.releaseDate!) * dayW + dayW / 2 }} />
              ))}
              {range.today >= 0 && range.today < range.days && <div className="gantt-today" style={{ left: range.today * dayW + dayW / 2 }} />}
            </div>

            {rows.map((r) => {
              const c = computed.get(r.id);
              if (!c) return null;
              return (
                <div
                  key={r.id}
                  className={`gantt-row gantt-row-${r.kind} ${linkDrag && linkDrag.from !== r.id && r.kind !== 'group' ? 'is-link-target' : ''}`}
                  data-gantt-row={r.id}
                >
                  <div className="gantt-table" style={{ width: tableW }}>
                    {columns.map((col) => (
                      <div key={col.id} className={`gantt-cell gantt-cell-${col.id}`} style={{ width: col.w }}>
                        {cell(c, col.id)}
                      </div>
                    ))}
                  </div>
                  <div className="gantt-lane" style={{ width }}>
                    {renderBar(c)}
                  </div>
                </div>
              );
            })}

            <div className="gantt-row gantt-add-row">
              <div className="gantt-table" style={{ width: tableW }}>
                <div className="gantt-cell gantt-cell-name" style={{ width: tableW }}>
                  <div className="gantt-name">
                    <Plus size={14} className="gantt-name-icon" />
                    <input
                      className="gantt-input"
                      placeholder={empty ? tr('Escribe la primera tarea y pulsa Enter') : tr('Añadir tarea (Enter)')}
                      value={quick}
                      onChange={(e) => setQuick(e.target.value)}
                      onKeyDown={(e) => e.key === 'Enter' && onQuickAdd()}
                      aria-label={tr('Nombre de la nueva tarea')}
                    />
                  </div>
                </div>
              </div>
            </div>

            <svg className="gantt-deps" style={{ left: tableW }} width={width} height={bodyH} aria-hidden={!deps.length}>
              <defs>
                <marker id="gantt-arrow" viewBox="0 0 8 8" refX="7" refY="4" markerWidth="8" markerHeight="8" orient="auto-start-reverse" markerUnits="userSpaceOnUse">
                  <path d="M0,0 L8,4 L0,8 z" style={{ fill: 'var(--c-line-strong)' }} />
                </marker>
                <marker id="gantt-arrow-late" viewBox="0 0 8 8" refX="7" refY="4" markerWidth="8" markerHeight="8" orient="auto-start-reverse" markerUnits="userSpaceOnUse">
                  <path d="M0,0 L8,4 L0,8 z" style={{ fill: 'var(--c-danger)' }} />
                </marker>
              </defs>
              {deps.map((d) => {
                const p = depPath(d.from, d.to);
                if (!p) return null;
                const sel = selectedDep === d.key;
                return (
                  <g key={d.key} className={`gantt-dep ${d.violated ? 'is-late' : ''} ${sel ? 'is-selected' : ''}`}>
                    <path d={p.d} className="gantt-dep-hit" onPointerDown={(e) => (e.stopPropagation(), setSelectedDep(d.key))}>
                      <title>{d.link ? tr('Enlace «bloquea a» entre issues') : tr('Dependencia')}{d.violated ? ` · ${tr('incumplida')}` : ''}</title>
                    </path>
                    <path d={p.d} className="gantt-dep-line" markerEnd={`url(#${d.violated ? 'gantt-arrow-late' : 'gantt-arrow'})`} />
                  </g>
                );
              })}
              {linkDrag &&
                (() => {
                  const a = computed.get(linkDrag.from);
                  const sp = a && liveSpan(a);
                  const ia = rowIndex.get(linkDrag.from);
                  if (!sp || ia === undefined) return null;
                  const xa = xOf(sp);
                  const x1 = a!.row.kind === 'milestone' ? xa.left + dayW / 2 + 8 : xa.left + xa.w;
                  return <path d={`M${x1},${ia * ROW_H + ROW_H / 2} L${linkDrag.x},${linkDrag.y}`} className="gantt-dep-draft" />;
                })()}
            </svg>
            {drag?.moved &&
              body.current &&
              (() => {
                const sp = applyDrag(drag.base, drag);
                const p = toBody(drag.clientX, drag.clientY);
                return (
                  <div className="gantt-drag-tip" style={{ left: tableW + p.x + 12, top: p.y + 16 }}>
                    {sp.start === sp.end ? formatDateOnly(sp.start) : `${formatDateOnly(sp.start)} → ${formatDateOnly(sp.end)}`}
                  </div>
                );
              })()}
            {selectedDep &&
              (() => {
                const d = deps.find((x) => x.key === selectedDep);
                const p = d && depPath(d.from, d.to);
                if (!p) return null;
                return (
                  <button
                    className="gantt-dep-x"
                    style={{ left: tableW + p.mid.x, top: p.mid.y }}
                    onClick={() => void removeDep(selectedDep)}
                    title={d!.link ? tr('Quitar el enlace «bloquea a»') : tr('Quitar dependencia')}
                    aria-label={tr('Quitar dependencia')}
                  >
                    <X size={12} />
                  </button>
                );
              })()}
          </div>
        </div>
      </div>


      {adding && (
        <AddIssuesModal
          present={new Set(issueIds)}
          onClose={() => setAdding(false)}
          onAdd={(list, sync) => {
            change((d) => ({ ...addIssueRows(d, list), sync: sync ?? d.sync }));
            setAdding(false);
            if (list.length) toast.success(list.length === 1 ? tr('{n} issue añadida', { n: list.length }) : tr('{n} issues añadidas', { n: list.length }));
          }}
        />
      )}
    </div>
  );
}
