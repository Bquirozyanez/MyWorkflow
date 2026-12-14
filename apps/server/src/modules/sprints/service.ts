import {
  completeSprintSchema,
  createSprintSchema,
  startSprintSchema,
  updateSprintSchema,
  type CompleteSprintInput,
  type CompleteSprintResult,
  type CreateSprintInput,
  type Sprint,
  type SprintState,
  type StartSprintInput,
  type UpdateSprintInput,
} from '@myworkflow/shared';
import type { DB } from '../../db/connection';
import type { Ctx } from '../../lib/context';
import { badRequest, conflict, notFound } from '../../lib/errors';
import { addHistory } from '../../lib/history';
import { nowIso } from '../../lib/time';

export interface SprintRow {
  id: number;
  project_id: number;
  name: string;
  goal: string;
  state: SprintState;
  start_date: string | null;
  end_date: string | null;
  started_at: string | null;
  completed_at: string | null;
  position: number;
  created_at: string;
  updated_at: string;
}

type SprintEvent = 'committed' | 'added' | 'removed' | 'estimate_changed' | 'completed' | 'carried_over';

const SPRINT_SELECT = `SELECT s.*, (SELECT count(*) FROM issues i WHERE i.sprint_id = s.id AND i.type <> 'subtask') AS issue_count FROM sprints s`;

const mapSprint = (r: SprintRow & { issue_count?: number }): Sprint => ({
  id: r.id,
  projectId: r.project_id,
  name: r.name,
  goal: r.goal,
  state: r.state,
  startDate: r.start_date,
  endDate: r.end_date,
  startedAt: r.started_at,
  completedAt: r.completed_at,
  position: r.position,
  issueCount: Number(r.issue_count ?? 0),
  createdAt: r.created_at,
  updatedAt: r.updated_at,
});

export function getSprintRow(db: DB, id: number): SprintRow {
  const row = db.prepare('SELECT * FROM sprints WHERE id = ?').get(id) as SprintRow | undefined;
  if (!row) throw notFound('Sprint');
  return row;
}

export function getSprint(db: DB, id: number): Sprint {
  const row = db.prepare(`${SPRINT_SELECT} WHERE s.id = ?`).get(id) as SprintRow | undefined;
  if (!row) throw notFound('Sprint');
  return mapSprint(row);
}

/** Sprints del proyecto: activo, futuros (por posición) y, opcionalmente, cerrados (más recientes primero). */
export function listSprints(db: DB, projectId: number, opts: { includeClosed?: boolean } = {}): Sprint[] {
  const where = opts.includeClosed ? '' : `AND s.state <> 'closed'`;
  const rows = db
    .prepare(
      `${SPRINT_SELECT} WHERE s.project_id = ? ${where}
       ORDER BY CASE s.state WHEN 'active' THEN 0 WHEN 'future' THEN 1 ELSE 2 END,
                CASE WHEN s.state = 'closed' THEN s.completed_at END DESC, s.position, s.id`
    )
    .all(projectId) as SprintRow[];
  return rows.map(mapSprint);
}

export function getActiveSprint(db: DB, projectId: number): Sprint | null {
  const row = db.prepare(`${SPRINT_SELECT} WHERE s.project_id = ? AND s.state = 'active'`).get(projectId) as SprintRow | undefined;
  return row ? mapSprint(row) : null;
}

function assertDates(start: string | null | undefined, end: string | null | undefined) {
  if (start && end && end < start) throw badRequest('La fecha de fin no puede ser anterior a la de inicio');
}

export function createSprint(ctx: Ctx, projectId: number, input: CreateSprintInput): Sprint {
  const data = createSprintSchema.parse(input);
  const { db } = ctx;
  assertDates(data.startDate, data.endDate);
  const key = db.prepare('SELECT key FROM projects WHERE id = ?').pluck().get(projectId) as string | undefined;
  if (!key) throw notFound('Proyecto');
  const count = db.prepare('SELECT count(*) FROM sprints WHERE project_id = ?').pluck().get(projectId) as number;
  const position = db
    .prepare('SELECT coalesce(max(position), -1) + 1 FROM sprints WHERE project_id = ?')
    .pluck()
    .get(projectId) as number;
  const info = db
    .prepare('INSERT INTO sprints (project_id, name, goal, start_date, end_date, position) VALUES (?, ?, ?, ?, ?, ?)')
    .run(projectId, data.name ?? `${key} Sprint ${count + 1}`, data.goal ?? '', data.startDate ?? null, data.endDate ?? null, position);
  return getSprint(db, Number(info.lastInsertRowid));
}

export function updateSprint(ctx: Ctx, id: number, input: UpdateSprintInput): Sprint {
  const data = updateSprintSchema.parse(input);
  const row = getSprintRow(ctx.db, id);
  if (row.state === 'closed' && (data.startDate !== undefined || data.endDate !== undefined)) {
    throw badRequest('No se pueden cambiar las fechas de un sprint cerrado');
  }
  const start = data.startDate === undefined ? row.start_date : data.startDate;
  const end = data.endDate === undefined ? row.end_date : data.endDate;
  assertDates(start, end);
  if (row.state === 'active' && (!start || !end)) throw badRequest('Un sprint activo necesita fechas de inicio y fin');
  ctx.db
    .prepare('UPDATE sprints SET name = ?, goal = ?, start_date = ?, end_date = ?, updated_at = ? WHERE id = ?')
    .run(data.name ?? row.name, data.goal ?? row.goal, start, end, nowIso(), id);
  return getSprint(ctx.db, id);
}

function logEvent(ctx: Ctx, sprintId: number, issueId: number, event: SprintEvent, before: number | null, after: number | null, at = nowIso()) {
  ctx.db
    .prepare('INSERT INTO sprint_events (sprint_id, issue_id, event, points_before, points_after, actor_id, at) VALUES (?, ?, ?, ?, ?, ?, ?)')
    .run(sprintId, issueId, event, before, after, ctx.userId, at);
}

interface IssueLite {
  id: number;
  project_id: number;
  type: string;
  sprint_id: number | null;
  story_points: number | null;
  parent_id: number | null;
}

const getIssueLite = (db: DB, id: number) =>
  db.prepare('SELECT id, project_id, type, sprint_id, story_points, parent_id FROM issues WHERE id = ?').get(id) as IssueLite | undefined;

/**
 * Asigna una issue (y sus subtareas) a un sprint o al backlog (null), registrando
 * historial y eventos de alcance si entra/sale de un sprint activo.
 * Reglas: las épicas no van a sprints; las subtareas siguen a su padre (`fromParent`).
 */
export function setIssueSprint(ctx: Ctx, issueId: number, sprintId: number | null, opts: { fromParent?: boolean } = {}) {
  const { db } = ctx;
  const issue = getIssueLite(db, issueId);
  if (!issue) throw notFound('Issue');
  if (issue.sprint_id === sprintId) return;
  if (!opts.fromParent) {
    if (issue.type === 'epic' && sprintId != null) throw badRequest('Las épicas no se añaden a sprints');
    if (issue.type === 'subtask') throw badRequest('Las subtareas siguen el sprint de su issue padre');
  }
  let target: SprintRow | null = null;
  if (sprintId != null) {
    target = getSprintRow(db, sprintId);
    if (target.project_id !== issue.project_id) throw badRequest('El sprint no pertenece al proyecto de la issue');
    if (target.state === 'closed') throw badRequest('No se pueden añadir issues a un sprint cerrado');
  }
  const source = issue.sprint_id != null ? getSprintRow(db, issue.sprint_id) : null;
  const now = nowIso();

  db.prepare('UPDATE issues SET sprint_id = ?, updated_at = ? WHERE id = ?').run(sprintId, now, issueId);
  // Las subtareas no cuentan en el alcance (siguen a su padre).
  const tracked = issue.type !== 'subtask';
  if (tracked && source?.state === 'active') logEvent(ctx, source.id, issueId, 'removed', issue.story_points, null, now);
  if (tracked && target?.state === 'active') logEvent(ctx, target.id, issueId, 'added', null, issue.story_points, now);
  if (!opts.fromParent) addHistory(ctx, issueId, 'sprint', source?.name ?? null, target?.name ?? null);

  const subtasks = db.prepare(`SELECT id FROM issues WHERE parent_id = ? AND type = 'subtask'`).pluck().all(issueId) as number[];
  for (const sub of subtasks) setIssueSprint(ctx, sub, sprintId, { fromParent: true });
}

/** Registra el cambio de estimación si la issue está en un sprint activo. */
export function onStoryPointsChanged(ctx: Ctx, issueId: number, before: number | null, after: number | null) {
  const sprint = ctx.db
    .prepare(`SELECT s.id FROM issues i JOIN sprints s ON s.id = i.sprint_id WHERE i.id = ? AND s.state = 'active' AND i.type <> 'subtask'`)
    .pluck()
    .get(issueId) as number | undefined;
  if (sprint) logEvent(ctx, sprint, issueId, 'estimate_changed', before, after);
}

export function startSprint(ctx: Ctx, id: number, input: StartSprintInput): Sprint {
  const data = startSprintSchema.parse(input);
  const { db } = ctx;
  assertDates(data.startDate, data.endDate);
  return db.transaction(() => {
    const row = getSprintRow(db, id);
    if (row.state !== 'future') throw conflict('SPRINT_NOT_FUTURE', 'Solo se puede iniciar un sprint futuro');
    const active = getActiveSprint(db, row.project_id);
    if (active) throw conflict('SPRINT_ALREADY_ACTIVE', `Ya hay un sprint activo: ${active.name}. Complétalo antes de iniciar otro.`);
    const now = nowIso();
    db.prepare(
      `UPDATE sprints SET state = 'active', name = ?, goal = ?, start_date = ?, end_date = ?, started_at = ?, updated_at = ? WHERE id = ?`
    ).run(data.name ?? row.name, data.goal ?? row.goal, data.startDate, data.endDate, now, now, id);
    const issues = db
      .prepare(`SELECT id, story_points FROM issues WHERE sprint_id = ? AND type <> 'subtask'`)
      .all(id) as { id: number; story_points: number | null }[];
    for (const i of issues) logEvent(ctx, id, i.id, 'committed', null, i.story_points, now);
    return getSprint(db, id);
  })();
}

/**
 * Completa el sprint activo. Las issues hechas quedan en él; las demás (y sus subtareas)
 * van al backlog, al siguiente sprint futuro o a uno nuevo.
 */
export function completeSprint(ctx: Ctx, id: number, input: CompleteSprintInput): CompleteSprintResult {
  const { moveOpenTo } = completeSprintSchema.parse(input);
  const { db } = ctx;
  return db.transaction(() => {
    const row = getSprintRow(db, id);
    if (row.state !== 'active') throw conflict('SPRINT_NOT_ACTIVE', 'Solo se puede completar el sprint activo');
    const issues = db
      .prepare(
        `SELECT i.id, i.story_points, st.category FROM issues i JOIN statuses st ON st.id = i.status_id
         WHERE i.sprint_id = ? AND i.type <> 'subtask'`
      )
      .all(id) as { id: number; story_points: number | null; category: string }[];
    const done = issues.filter((i) => i.category === 'done');
    const open = issues.filter((i) => i.category !== 'done');
    const now = nowIso();
    for (const i of done) logEvent(ctx, id, i.id, 'completed', i.story_points, i.story_points, now);
    for (const i of open) logEvent(ctx, id, i.id, 'carried_over', i.story_points, i.story_points, now);

    // Cerrar primero: así mover issues fuera no genera eventos "removed".
    db.prepare(`UPDATE sprints SET state = 'closed', completed_at = ?, updated_at = ? WHERE id = ?`).run(now, now, id);

    let target: Sprint | null = null;
    if (open.length && moveOpenTo !== 'backlog') {
      const next =
        moveOpenTo === 'next'
          ? (db
              .prepare(`SELECT id FROM sprints WHERE project_id = ? AND state = 'future' ORDER BY position, id LIMIT 1`)
              .pluck()
              .get(row.project_id) as number | undefined)
          : undefined;
      target = next ? getSprint(db, next) : createSprint(ctx, row.project_id, {});
    }
    for (const i of open) setIssueSprint(ctx, i.id, target?.id ?? null);
    return {
      sprint: getSprint(db, id),
      completedCount: done.length,
      movedCount: open.length,
      movedTo: target ? getSprint(db, target.id) : null,
    };
  })();
}

/** Borra un sprint futuro; sus issues vuelven al backlog. */
export function deleteSprint(ctx: Ctx, id: number) {
  const { db } = ctx;
  db.transaction(() => {
    const row = getSprintRow(db, id);
    if (row.state !== 'future') throw conflict('SPRINT_NOT_FUTURE', 'Solo se pueden eliminar sprints que no han empezado');
    const ids = db.prepare(`SELECT id FROM issues WHERE sprint_id = ? AND type <> 'subtask'`).pluck().all(id) as number[];
    for (const issueId of ids) setIssueSprint(ctx, issueId, null);
    db.prepare('DELETE FROM sprints WHERE id = ?').run(id);
  })();
}
