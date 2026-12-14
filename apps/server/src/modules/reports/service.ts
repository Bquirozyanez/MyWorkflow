import {
  GROUP_BY_LABELS,
  ISSUE_TYPE_LABELS,
  PRIORITIES,
  PRIORITY_LABELS,
  STATUS_CATEGORY_LABELS,
  type BurndownPoint,
  type BurndownReport,
  type CompletedPerWeekReport,
  type DayCreatedResolved,
  type GroupByField,
  type Issue,
  type IssueRef,
  type IssueType,
  type ReportUnit,
  type ScopeChange,
  type StatBucket,
  type StatusCategory,
  type VelocityReport,
  type WeekBucket,
} from '@myworkflow/shared';
import type { DB } from '../../db/connection';
import { addDays, parseDateOnly, todayLocal, toDateOnly, weekRange } from '../../lib/dates';
import { getSprint } from '../sprints/service';

// ---- Funciones puras (testeadas) ----------------------------------------------

export interface ScopeEvent {
  issueId: number;
  event: 'committed' | 'added' | 'removed' | 'estimate_changed' | 'completed' | 'carried_over';
  pointsBefore: number | null;
  pointsAfter: number | null;
  at: string;
}

export interface DoneChange {
  issueId: number;
  at: string;
  /** ¿Queda la issue en un estado "Hecho" tras el cambio? */
  done: boolean;
}

export interface BurndownState {
  /** Puntos actuales de cada issue en el alcance. */
  scope: Map<number, number | null>;
  done: Set<number>;
}

/**
 * Burndown de un sprint a partir de sus eventos de alcance y de los cambios de estado.
 * - El alcance empieza con los `committed` y cambia con `added`, `removed` y `estimate_changed`.
 * - Lo pendiente es la suma (puntos o número) de las issues del alcance que no están hechas.
 * - Una issue reabierta vuelve a contar como pendiente.
 * Devuelve el valor al inicio y un punto por cada cambio entre `startAt` y `endAt`.
 */
export function computeBurndown(input: {
  events: ScopeEvent[];
  doneChanges: DoneChange[];
  startAt: string;
  endAt: string;
  unit: ReportUnit;
}): { startValue: number; series: BurndownPoint[]; state: BurndownState } {
  const { unit, startAt, endAt } = input;
  const value = (points: number | null) => (unit === 'count' ? 1 : (points ?? 0));
  const scope = new Map<number, number | null>();
  const done = new Set<number>();
  const totals = () => {
    let remaining = 0;
    let total = 0;
    for (const [id, pts] of scope) {
      total += value(pts);
      if (!done.has(id)) remaining += value(pts);
    }
    return { remaining, scope: total };
  };

  type Item = { at: string; order: number; apply: () => void };
  const items: Item[] = [
    ...input.events.map((e) => ({
      at: e.at,
      order: 0,
      apply: () => {
        if (e.event === 'committed' || e.event === 'added') scope.set(e.issueId, e.pointsAfter);
        else if (e.event === 'removed') scope.delete(e.issueId);
        else if (e.event === 'estimate_changed' && scope.has(e.issueId)) scope.set(e.issueId, e.pointsAfter);
      },
    })),
    ...input.doneChanges.map((c) => ({
      at: c.at,
      order: 1,
      apply: () => {
        if (c.done) done.add(c.issueId);
        else done.delete(c.issueId);
      },
    })),
  ].sort((a, b) => (a.at < b.at ? -1 : a.at > b.at ? 1 : a.order - b.order));

  let i = 0;
  for (; i < items.length && items[i]!.at <= startAt; i++) items[i]!.apply();
  const start = totals();
  const series: BurndownPoint[] = [{ at: startAt, ...start }];
  for (; i < items.length && items[i]!.at <= endAt; i++) {
    items[i]!.apply();
    const t = totals();
    const last = series[series.length - 1]!;
    if (t.remaining !== last.remaining || t.scope !== last.scope) series.push({ at: items[i]!.at, ...t });
  }
  series.push({ at: endAt, ...totals() });
  return { startValue: start.remaining, series, state: { scope, done } };
}

/** Velocidad: comprometido al iniciar frente a completado al cerrar, por sprint. */
export function computeVelocity(sprintEvents: ScopeEvent[], unit: ReportUnit): { committed: number; completed: number } {
  const value = (p: number | null) => (unit === 'count' ? 1 : (p ?? 0));
  let committed = 0;
  let completed = 0;
  for (const e of sprintEvents) {
    if (e.event === 'committed') committed += value(e.pointsAfter);
    if (e.event === 'completed') completed += value(e.pointsAfter);
  }
  return { committed, completed };
}

const localDate = (iso: string) => toDateOnly(new Date(iso));
const round1 = (n: number) => Math.round(n * 10) / 10;

/** Issues resueltas por semana (lunes–domingo, hora local) en las últimas `weeks` semanas, incluida la actual. */
export function completedPerWeek(
  resolved: { resolvedAt: string; points: number | null }[],
  today: string,
  weeks = 12
): CompletedPerWeekReport {
  const current = weekRange(today).from;
  const buckets: WeekBucket[] = Array.from({ length: weeks }, (_, i) => ({
    weekStart: addDays(current, -7 * (weeks - 1 - i)),
    count: 0,
    points: 0,
  }));
  const index = new Map(buckets.map((b, i) => [b.weekStart, i]));
  for (const r of resolved) {
    const b = index.get(weekRange(localDate(r.resolvedAt)).from);
    if (b === undefined) continue;
    buckets[b]!.count++;
    buckets[b]!.points += r.points ?? 0;
  }
  // La media excluye la semana en curso (está incompleta).
  const past = buckets.slice(0, -1);
  return {
    weeks: buckets,
    averageCount: past.length ? round1(past.reduce((s, b) => s + b.count, 0) / past.length) : 0,
    averagePoints: past.length ? round1(past.reduce((s, b) => s + b.points, 0) / past.length) : 0,
  };
}

/** Creadas y resueltas por día en los últimos `days` días (incluido hoy), en hora local. */
export function createdResolvedSeries(
  issues: { createdAt: string; resolvedAt: string | null }[],
  today: string,
  days: number
): DayCreatedResolved[] {
  const out: DayCreatedResolved[] = Array.from({ length: days }, (_, i) => ({ date: addDays(today, i - days + 1), created: 0, resolved: 0 }));
  const index = new Map(out.map((d, i) => [d.date, i]));
  for (const i of issues) {
    const c = index.get(localDate(i.createdAt));
    if (c !== undefined) out[c]!.created++;
    if (i.resolvedAt) {
      const r = index.get(localDate(i.resolvedAt));
      if (r !== undefined) out[r]!.resolved++;
    }
  }
  return out;
}

const CATEGORY_ORDER: StatusCategory[] = ['todo', 'in_progress', 'done'];

/** Agrupa issues por un campo para el widget de distribución. Las etiquetas cuentan una vez por etiqueta. */
export function groupIssues(issues: Issue[], groupBy: GroupByField): StatBucket[] {
  const map = new Map<string, StatBucket>();
  const bump = (key: string, label: string, category?: StatusCategory) => {
    const b = map.get(key) ?? { key, label, count: 0, ...(category ? { category } : {}) };
    b.count++;
    map.set(key, b);
  };
  for (const i of issues) {
    switch (groupBy) {
      case 'status':
        bump(`s:${i.status.name.toLowerCase()}`, i.status.name, i.status.category);
        break;
      case 'category':
        bump(i.status.category, STATUS_CATEGORY_LABELS[i.status.category], i.status.category);
        break;
      case 'type':
        bump(i.type, ISSUE_TYPE_LABELS[i.type]);
        break;
      case 'priority':
        bump(i.priority, PRIORITY_LABELS[i.priority]);
        break;
      case 'assignee':
        bump(i.assignee ? `u:${i.assignee.id}` : 'none', i.assignee?.name ?? 'Sin asignar');
        break;
      case 'project':
        bump(i.projectKey, i.projectKey);
        break;
      case 'label':
        if (!i.labels.length) bump('none', 'Sin etiqueta');
        for (const l of i.labels) bump(`l:${l.toLowerCase()}`, l);
        break;
      case 'version':
        bump(i.fixVersion ? `v:${i.fixVersion.id}` : 'none', i.fixVersion ? `${i.projectKey} ${i.fixVersion.name}` : 'Sin versión');
        break;
      case 'sprint':
        bump(i.sprint ? `sp:${i.sprint.id}` : 'none', i.sprint?.name ?? 'Sin sprint');
        break;
    }
  }
  const buckets = [...map.values()];
  // Orden natural para campos con orden propio; el resto, de más a menos.
  if (groupBy === 'priority') return buckets.sort((a, b) => PRIORITIES.indexOf(a.key as never) - PRIORITIES.indexOf(b.key as never));
  if (groupBy === 'category') return buckets.sort((a, b) => CATEGORY_ORDER.indexOf(a.key as never) - CATEGORY_ORDER.indexOf(b.key as never));
  return buckets.sort((a, b) => b.count - a.count || a.label.localeCompare(b.label));
}

export const groupByLabel = (g: GroupByField) => GROUP_BY_LABELS[g];

// ---- Acceso a datos -----------------------------------------------------------

const EVENT_SELECT = `SELECT issue_id AS issueId, event, points_before AS pointsBefore, points_after AS pointsAfter, at
  FROM sprint_events WHERE sprint_id = ? ORDER BY at, id`;

function issueRefs(db: DB, ids: number[]): Map<number, IssueRef> {
  if (!ids.length) return new Map();
  const rows = db
    .prepare(
      `SELECT i.id, p.key || '-' || i.number AS key, i.title, i.type, s.id AS sid, s.name AS sname, s.category
       FROM issues i JOIN projects p ON p.id = i.project_id JOIN statuses s ON s.id = i.status_id
       WHERE i.id IN (${ids.map(() => '?').join(',')})`
    )
    .all(...ids) as { id: number; key: string; title: string; type: IssueType; sid: number; sname: string; category: StatusCategory }[];
  return new Map(
    rows.map((r) => [r.id, { id: r.id, key: r.key, title: r.title, type: r.type, status: { id: r.sid, name: r.sname, category: r.category } }])
  );
}

export function getBurndownReport(db: DB, sprintId: number, unit: ReportUnit, now = new Date().toISOString()): BurndownReport {
  const sprint = getSprint(db, sprintId);
  if (sprint.state === 'future' || !sprint.startedAt) {
    return { sprint, unit, startValue: 0, series: [], endAt: now, scopeChanges: [], completed: [], notCompleted: [] };
  }
  const events = db.prepare(EVENT_SELECT).all(sprintId) as ScopeEvent[];
  const issueIds = [...new Set(events.map((e) => e.issueId))];
  const endAt = sprint.completedAt ?? now;
  const doneChanges = issueIds.length
    ? (
        db
          .prepare(
            `SELECT issue_id AS issueId, changed_at AS at, to_category AS cat FROM status_changes
             WHERE issue_id IN (${issueIds.map(() => '?').join(',')}) AND changed_at <= ? ORDER BY changed_at, id`
          )
          .all(...issueIds, endAt) as { issueId: number; at: string; cat: string }[]
      ).map((c) => ({ issueId: c.issueId, at: c.at, done: c.cat === 'done' }))
    : [];
  const { startValue, series, state } = computeBurndown({ events, doneChanges, startAt: sprint.startedAt, endAt, unit });
  const refs = issueRefs(db, issueIds);
  const scopeChanges: ScopeChange[] = events
    .filter((e) => (e.event === 'added' || e.event === 'removed' || e.event === 'estimate_changed') && e.at > sprint.startedAt!)
    .map((e) => ({
      at: e.at,
      event: e.event as ScopeChange['event'],
      issue: refs.get(e.issueId)!,
      pointsBefore: e.pointsBefore,
      pointsAfter: e.pointsAfter,
    }))
    .filter((c) => c.issue);
  const inScope = [...state.scope.keys()].map((id) => refs.get(id)).filter((r): r is IssueRef => !!r);
  return {
    sprint,
    unit,
    startValue,
    series,
    endAt,
    scopeChanges,
    completed: inScope.filter((r) => state.done.has(r.id)),
    notCompleted: inScope.filter((r) => !state.done.has(r.id)),
  };
}

export function getVelocityReport(db: DB, projectId: number, unit: ReportUnit, limit = 7): VelocityReport {
  const sprints = (
    db
      .prepare(`SELECT id FROM sprints WHERE project_id = ? AND state = 'closed' ORDER BY completed_at DESC, id DESC LIMIT ?`)
      .pluck()
      .all(projectId, limit) as number[]
  )
    .reverse()
    .map((id) => getSprint(db, id));
  const entries = sprints.map((s) => ({
    sprint: { id: s.id, name: s.name, startDate: s.startDate, endDate: s.endDate, completedAt: s.completedAt },
    ...computeVelocity(db.prepare(EVENT_SELECT).all(s.id) as ScopeEvent[], unit),
  }));
  const avg = entries.length ? entries.reduce((sum, e) => sum + e.completed, 0) / entries.length : 0;
  return { unit, sprints: entries, averageCompleted: round1(avg) };
}

/** Historias, tareas y bugs resueltos por semana (las épicas y subtareas no cuentan). */
export function getCompletedPerWeekReport(db: DB, projectId: number, weeks = 12, today = todayLocal()): CompletedPerWeekReport {
  const from = addDays(weekRange(today).from, -7 * (weeks - 1));
  // Margen de un día para cubrir diferencias de zona horaria; completedPerWeek filtra con precisión.
  const since = new Date(parseDateOnly(addDays(from, -1)).getTime()).toISOString();
  const rows = db
    .prepare(
      `SELECT i.resolved_at AS resolvedAt, i.story_points AS points FROM issues i JOIN statuses s ON s.id = i.status_id
       WHERE i.project_id = ? AND i.type NOT IN ('epic', 'subtask') AND s.category = 'done' AND i.resolved_at >= ?`
    )
    .all(projectId, since) as { resolvedAt: string; points: number | null }[];
  return completedPerWeek(rows, today, weeks);
}
