import type { Issue, Sprint } from '@myworkflow/shared';
import { ChevronDown, ChevronRight, GanttChart, Plus } from 'lucide-react';
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';
import { Link, useParams } from 'react-router';
import { useCreateIssue, useProject, useSearch, useSprints, useUpdateAnyIssue } from '../../api/hooks';
import { IssueTypeIcon } from '../../components/icons';
import { EmptyState, ErrorMessage, Spinner } from '../../components/Misc';
import { useToast } from '../../components/Toasts';
import { formatDateOnly, parseDateOnly, toDateOnly, todayDateOnly } from '../../lib/format';
import { useSelectIssue } from '../issues/IssueDrawer';
import styles from './Roadmap.module.css';

type Scale = 'weeks' | 'months' | 'quarters';
const SCALES: { id: Scale; label: string; dayW: number }[] = [
  { id: 'weeks', label: 'Semanas', dayW: 30 },
  { id: 'months', label: 'Meses', dayW: 8 },
  { id: 'quarters', label: 'Trimestres', dayW: 3 },
];
const DEFAULT_SPAN = 13; // una barra nueva o incompleta ocupa 2 semanas (14 días)
const monthFmt = new Intl.DateTimeFormat('es', { month: 'short', year: 'numeric' });
const monthShort = new Intl.DateTimeFormat('es', { month: 'short' });

const addDays = (d: Date, n: number) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
const diffDays = (a: Date, b: Date) => Math.round((b.getTime() - a.getTime()) / 86_400_000);

/** Intervalo [inicio, fin] en índices de día (fin incluido); `partial` si falta una de las fechas. */
interface Span {
  s: number;
  e: number;
  partial: boolean;
}

interface Drag {
  key: string;
  mode: 'move' | 'start' | 'end';
  x0: number;
  span: Span;
  delta: number;
  moved: boolean;
  clientX: number;
  clientY: number;
}

export function RoadmapPage() {
  const { projectKey = '' } = useParams();
  const { data: project } = useProject(projectKey);
  const { data: issues, isLoading, error } = useSearch({
    projectKeys: [projectKey],
    types: ['epic', 'story', 'task', 'bug'],
    sort: { field: 'rank', dir: 'asc' },
    limit: 2000,
  });
  const { data: sprints = [] } = useSprints(projectKey, true);
  const update = useUpdateAnyIssue();
  const create = useCreateIssue();
  const toast = useToast();
  const selectIssue = useSelectIssue();
  const [scale, setScale] = useState<Scale>('weeks');
  const [expanded, setExpanded] = useState<Set<number>>(new Set());
  const [hideDone, setHideDone] = useState(false);
  const [drag, setDrag] = useState<Drag | null>(null);
  const dragRef = useRef<Drag | null>(null);
  dragRef.current = drag;
  const [newTitle, setNewTitle] = useState('');
  const scroller = useRef<HTMLDivElement>(null);
  const dayW = SCALES.find((s) => s.id === scale)!.dayW;

  const epics = useMemo(
    () => (issues ?? []).filter((i) => i.type === 'epic' && !(hideDone && i.status.category === 'done')),
    [issues, hideDone]
  );
  const children = useMemo(() => {
    const m = new Map<number, Issue[]>();
    for (const i of issues ?? []) if (i.type !== 'epic' && i.parent) m.set(i.parent.id, [...(m.get(i.parent.id) ?? []), i]);
    return m;
  }, [issues]);

  // Rango visible: desde un mes antes de lo más temprano hasta unos meses después de lo más tardío.
  const range = useMemo(() => {
    const today = parseDateOnly(todayDateOnly());
    const dates = [today];
    for (const i of issues ?? []) for (const d of [i.startDate, i.dueDate]) if (d) dates.push(parseDateOnly(d));
    for (const s of sprints) for (const d of [s.startDate, s.endDate]) if (d) dates.push(parseDateOnly(d));
    const min = new Date(Math.min(...dates.map((d) => d.getTime())));
    const max = new Date(Math.max(...dates.map((d) => d.getTime()), addDays(today, 150).getTime()));
    let start = new Date(min.getFullYear(), min.getMonth() - 1, 1);
    let end = new Date(max.getFullYear(), max.getMonth() + 3, 0);
    if (scale === 'quarters') {
      start = new Date(start.getFullYear(), Math.floor(start.getMonth() / 3) * 3, 1);
      end = new Date(end.getFullYear(), Math.floor(end.getMonth() / 3) * 3 + 3, 0);
    }
    return { start, days: diffDays(start, end) + 1, today: diffDays(start, today) };
  }, [issues, sprints, scale]);

  const idx = (d: string) => diffDays(range.start, parseDateOnly(d));
  const dateAt = (i: number) => toDateOnly(addDays(range.start, i));
  const width = range.days * dayW;

  const spanOf = (i: Issue): Span | null => {
    if (i.startDate && i.dueDate) return { s: idx(i.startDate), e: Math.max(idx(i.startDate), idx(i.dueDate)), partial: false };
    if (i.startDate) return { s: idx(i.startDate), e: idx(i.startDate) + DEFAULT_SPAN, partial: true };
    if (i.dueDate) return { s: idx(i.dueDate) - DEFAULT_SPAN, e: idx(i.dueDate), partial: true };
    return null;
  };
  const applyDrag = (sp: Span, d: Drag): Span => {
    if (d.mode === 'move') return { ...sp, s: sp.s + d.delta, e: sp.e + d.delta };
    if (d.mode === 'start') return { ...sp, s: Math.min(sp.e, sp.s + d.delta) };
    return { ...sp, e: Math.max(sp.s, sp.e + d.delta) };
  };

  const save = async (issue: Issue, sp: Span) => {
    try {
      await update.mutateAsync({ key: issue.key, patch: { startDate: dateAt(sp.s), dueDate: dateAt(sp.e) } });
    } catch (e) {
      toast.error((e as Error).message);
    }
  };

  // Al cargar o cambiar de escala, centra la vista en hoy.
  const centered = useRef<string>('');
  useLayoutEffect(() => {
    const el = scroller.current;
    const k = `${scale}:${range.start.getTime()}`;
    if (!el || !issues || centered.current === k) return;
    centered.current = k;
    el.scrollLeft = Math.max(0, range.today * dayW - el.clientWidth / 3);
  }, [issues, scale, range.today, range.start, dayW]);

  useEffect(() => {
    if (!drag) return;
    const move = (e: PointerEvent) => {
      const delta = Math.round((e.clientX - drag.x0) / dayW);
      setDrag((d) => d && { ...d, delta, moved: d.moved || Math.abs(e.clientX - d.x0) > 3, clientX: e.clientX, clientY: e.clientY });
    };
    const up = () => {
      // Los efectos (guardar, abrir el detalle) van fuera del actualizador de estado.
      const d = dragRef.current;
      setDrag(null);
      if (!d) return;
      const issue = issues?.find((i) => i.key === d.key);
      if (issue && d.moved && d.delta !== 0) void save(issue, applyDrag(d.span, d));
      else if (issue && !d.moved) selectIssue(issue.key);
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
    return () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [drag?.key, dayW, issues]);

  const startDrag = (e: ReactPointerEvent, issue: Issue, span: Span, mode: Drag['mode']) => {
    if (e.button !== 0) return;
    e.preventDefault();
    e.stopPropagation();
    setDrag({ key: issue.key, mode, x0: e.clientX, span, delta: 0, moved: false, clientX: e.clientX, clientY: e.clientY });
  };

  const createEpic = async () => {
    const title = newTitle.trim();
    if (!title) return;
    try {
      const epic = await create.mutateAsync({ projectKey, type: 'epic', title });
      setNewTitle('');
      toast.success(`${epic.key} creada`);
    } catch (e) {
      toast.error((e as Error).message);
    }
  };

  if (isLoading) return <Spinner />;
  if (error) return <ErrorMessage error={error} />;

  const renderBar = (issue: Issue, isEpic: boolean) => {
    const base = spanOf(issue);
    if (!base) {
      return (
        <button
          className={styles.schedule}
          style={{ left: Math.max(0, range.today) * dayW }}
          onClick={() => save(issue, { s: range.today, e: range.today + DEFAULT_SPAN, partial: false })}
          title="Le da 2 semanas a partir de hoy"
        >
          <Plus size={12} style={{ verticalAlign: -2 }} /> Planificar
        </button>
      );
    }
    const sp = drag?.key === issue.key ? applyDrag(base, drag) : base;
    const kids = isEpic ? (children.get(issue.id) ?? []) : [];
    const done = kids.filter((k) => k.status.category === 'done').length;
    const pct = kids.length ? done / kids.length : issue.status.category === 'done' ? 1 : 0;
    const colors = isEpic
      ? { bg: '#ece5f9', fg: '#4b2a8a', fill: 'var(--type-epic)' }
      : issue.status.category === 'done'
        ? { bg: 'var(--cat-done-bg)', fg: 'var(--cat-done-fg)', fill: 'transparent' }
        : issue.status.category === 'in_progress'
          ? { bg: 'var(--cat-progress-bg)', fg: 'var(--cat-progress-fg)', fill: 'transparent' }
          : { bg: 'var(--cat-todo-bg)', fg: 'var(--cat-todo-fg)', fill: 'transparent' };
    const left = sp.s * dayW;
    const w = Math.max(dayW, (sp.e - sp.s + 1) * dayW);
    const label = `${issue.key} · ${formatDateOnly(dateAt(sp.s))} – ${formatDateOnly(dateAt(sp.e))}${sp.partial ? ' (falta una fecha)' : ''}`;
    return (
      <>
        <div
          className={`${styles.bar} ${sp.partial ? styles.barPartial : ''}`}
          style={{ left, width: w, background: colors.bg, color: colors.fg }}
          title={label}
          role="button"
          tabIndex={0}
          aria-label={`${issue.title}: ${label}. Flechas para mover un día; Mayús+flechas para cambiar el fin.`}
          onPointerDown={(e) => startDrag(e, issue, base, 'move')}
          onKeyDown={(e) => {
            if (e.key === 'Enter') return selectIssue(issue.key);
            const d = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0;
            if (!d) return;
            e.preventDefault();
            void save(issue, e.shiftKey ? { ...base, e: Math.max(base.s, base.e + d) } : { ...base, s: base.s + d, e: base.e + d });
          }}
        >
          {isEpic && <div className={styles.barFill} style={{ top: 'auto', height: 4, width: `${pct * 100}%`, background: colors.fill }} />}
          <span className={styles.barText}>{w > 60 ? issue.title : ''}</span>
          <div className={`${styles.handle} ${styles.handleL}`} onPointerDown={(e) => startDrag(e, issue, base, 'start')} />
          <div className={`${styles.handle} ${styles.handleR}`} onPointerDown={(e) => startDrag(e, issue, base, 'end')} />
        </div>
        {isEpic && kids.length > 0 && (
          <div className={styles.afterBar} style={{ left: left + w }}>
            {done}/{kids.length} hechas
          </div>
        )}
      </>
    );
  };

  const background = (
    <>
      {scale === 'weeks' &&
        Array.from({ length: range.days }, (_, i) => i)
          .filter((i) => [0, 6].includes(addDays(range.start, i).getDay()))
          .map((i) => <div key={i} className={styles.weekend} style={{ left: i * dayW, width: dayW }} />)}
      {ticks(range.start, range.days, scale === 'quarters' ? 'month' : 'week').map((t) => (
        <div key={t.i} className={styles.gridLine} style={{ left: t.i * dayW }} />
      ))}
      {range.today >= 0 && range.today < range.days && <div className={styles.today} style={{ left: range.today * dayW + dayW / 2 }} />}
    </>
  );

  return (
    <div className={styles.page}>
      <div className="breadcrumbs">
        <Link to="/projects">Projects</Link> / <Link to={`/projects/${projectKey}/board`}>{project?.name}</Link>
      </div>
      <div className={styles.toolbar}>
        <h1 style={{ margin: 0 }}>Roadmap</h1>
        <div className="spacer" />
        <label className="small" style={{ display: 'inline-flex', gap: 6, alignItems: 'center' }}>
          <input type="checkbox" checked={hideDone} onChange={(e) => setHideDone(e.target.checked)} /> Ocultar épicas hechas
        </label>
        <button
          className="btn btn-subtle btn-sm"
          onClick={() => scroller.current && (scroller.current.scrollLeft = Math.max(0, range.today * dayW - scroller.current.clientWidth / 3))}
        >
          Hoy
        </button>
        <div style={{ display: 'inline-flex', gap: 2 }} role="group" aria-label="Escala">
          {SCALES.map((s) => (
            <button key={s.id} className={`btn btn-sm ${scale === s.id ? 'is-active' : 'btn-subtle'}`} onClick={() => setScale(s.id)} aria-pressed={scale === s.id}>
              {s.label}
            </button>
          ))}
        </div>
      </div>
      {!epics.length && !(issues ?? []).some((i) => i.type === 'epic') && (
        <EmptyState icon={<GanttChart size={40} />} title="Aún no hay épicas">
          <p>Crea una épica abajo para empezar a planificar. Arrastra sus barras para mover fechas.</p>
        </EmptyState>
      )}
      <div className={styles.scroller} ref={scroller}>
        <div className={styles.grid} style={{ width: 320 + width }}>
          <div className={styles.header}>
            <div className={styles.headerRow}>
              <div className={styles.headerLabel}>Épicas</div>
              <div className={styles.lane} style={{ width }}>
                {ticks(range.start, range.days, scale === 'quarters' ? 'quarter' : 'month').map((t) => (
                  <div key={t.i} className={`${styles.tick} ${styles.tickMajor}`} style={{ left: t.i * dayW, width: t.len * dayW }}>
                    <span className={styles.stickyText}>
                      {scale === 'quarters' ? `T${Math.floor(t.date.getMonth() / 3) + 1} ${t.date.getFullYear()}` : monthFmt.format(t.date)}
                    </span>
                  </div>
                ))}
              </div>
            </div>
            <div className={styles.headerRow}>
              <div className={styles.headerLabel} />
              <div className={styles.lane} style={{ width }}>
                {ticks(range.start, range.days, scale === 'quarters' ? 'month' : 'week').map((t) => (
                  <div key={t.i} className={styles.tick} style={{ left: t.i * dayW, width: t.len * dayW }}>
                    {scale === 'quarters' ? monthShort.format(t.date) : t.len * dayW >= 22 ? t.date.getDate() : ''}
                  </div>
                ))}
              </div>
            </div>
            <div className={styles.headerRow}>
              <div className={styles.headerLabel}>Sprints</div>
              <div className={styles.lane} style={{ width }}>
                {sprints
                  .filter((s): s is Sprint & { startDate: string; endDate: string } => !!s.startDate && !!s.endDate)
                  .map((s) => (
                    <div
                      key={s.id}
                      className={`${styles.sprintChip} ${s.state === 'active' ? styles.sprintActive : ''}`}
                      style={{ left: idx(s.startDate) * dayW + 1, width: (idx(s.endDate) - idx(s.startDate) + 1) * dayW - 2 }}
                      title={`${s.name}: ${formatDateOnly(s.startDate)} – ${formatDateOnly(s.endDate)}`}
                    >
                      {s.name}
                    </div>
                  ))}
              </div>
            </div>
          </div>

          {epics.map((epic) => {
            const kids = children.get(epic.id) ?? [];
            const open = expanded.has(epic.id);
            return (
              <div key={epic.id}>
                <div className={styles.row}>
                  <div className={styles.label}>
                    <button
                      className={styles.expander}
                      style={{ visibility: kids.length ? 'visible' : 'hidden' }}
                      onClick={() =>
                        setExpanded((s) => {
                          const n = new Set(s);
                          if (n.has(epic.id)) n.delete(epic.id);
                          else n.add(epic.id);
                          return n;
                        })
                      }
                      aria-label={open ? 'Contraer' : 'Expandir'}
                      aria-expanded={open}
                    >
                      {open ? <ChevronDown size={15} /> : <ChevronRight size={15} />}
                    </button>
                    <IssueTypeIcon type="epic" />
                    <span className="issue-key">{epic.key}</span>
                    <span className={`${styles.title} truncate`} onClick={() => selectIssue(epic.key)} title={epic.title}>
                      {epic.title}
                    </span>
                    {!epic.startDate && !epic.dueDate && <span className={styles.noDates}>Sin fechas</span>}
                  </div>
                  <div className={styles.lane} style={{ width }}>
                    {background}
                    {renderBar(epic, true)}
                  </div>
                </div>
                {open &&
                  kids.map((k) => (
                    <div key={k.id} className={styles.row}>
                      <div className={`${styles.label} ${styles.childLabel}`}>
                        <IssueTypeIcon type={k.type} size={14} />
                        <span className="issue-key">{k.key}</span>
                        <span className={`${styles.title} truncate`} onClick={() => selectIssue(k.key)} title={k.title}>
                          {k.title}
                        </span>
                      </div>
                      <div className={styles.lane} style={{ width }}>
                        {background}
                        {renderBar(k, false)}
                      </div>
                    </div>
                  ))}
              </div>
            );
          })}
          <div className={`${styles.row} ${styles.createRow}`}>
            <div className={styles.label}>
              <Plus size={15} style={{ color: 'var(--c-text-muted)', marginLeft: 4 }} />
              <input
                placeholder="Crear épica (Enter)"
                value={newTitle}
                onChange={(e) => setNewTitle(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && void createEpic()}
                disabled={create.isPending}
                maxLength={255}
                aria-label="Título de la nueva épica"
              />
            </div>
            <div className={styles.lane} style={{ width }}>
              {background}
            </div>
          </div>
        </div>
      </div>
      {drag?.moved && (
        <div className={styles.dragTip} style={{ left: drag.clientX + 12, top: drag.clientY + 14 }}>
          {(() => {
            const sp = applyDrag(drag.span, drag);
            return `${formatDateOnly(dateAt(sp.s))} → ${formatDateOnly(dateAt(sp.e))}`;
          })()}
        </div>
      )}
    </div>
  );
}

/** Marcas del eje: lunes de cada semana, primer día de cada mes o de cada trimestre. */
function ticks(start: Date, days: number, unit: 'week' | 'month' | 'quarter') {
  const out: { i: number; len: number; date: Date }[] = [];
  for (let i = 0; i < days; i++) {
    const d = addDays(start, i);
    const isStart =
      unit === 'week' ? d.getDay() === 1 : unit === 'month' ? d.getDate() === 1 : d.getDate() === 1 && d.getMonth() % 3 === 0;
    if (isStart || i === 0) out.push({ i, len: 0, date: d });
  }
  out.forEach((t, k) => (t.len = (out[k + 1]?.i ?? days) - t.i));
  return out;
}
