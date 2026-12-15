import {
  blockLinksQuerySchema,
  createIssueSchema,
  createLinkSchema,
  commentSchema,
  issueQuerySchema,
  ISSUE_KEY_REGEX,
  ISSUE_TYPE_LABELS,
  LINK_LABELS,
  moveIssueSchema,
  PRIORITY_LABELS,
  updateIssueSchema,
  type BlockLink,
  type Comment,
  type VersionStatus,
  type CreateIssueInput,
  type HistoryEntry,
  type Issue,
  type IssueDetail,
  type IssueLink,
  type IssueRef,
  type IssueType,
  type LinkType,
  type MoveIssueInput,
  type Priority,
  type Sprint,
  type StatusCategory,
  type UpdateIssueInput,
} from '@myworkflow/shared';
import type { DB } from '../../db/connection';
import type { Ctx } from '../../lib/context';
import { AppError, badRequest, conflict, notFound } from '../../lib/errors';
import { addHistory } from '../../lib/history';
import { rankAfterLast, rankBetween, rebalanceRanks } from '../../lib/rank';
import { nowIso } from '../../lib/time';
import { findProjectRowByKey, getProjectRowByKey } from '../projects/service';
import { findUser, userFromPrefixed } from '../users/service';
import { onStoryPointsChanged, setIssueSprint } from '../sprints/service';
import { defaultStatusId, getStatusRow, isTransitionAllowed } from '../workflow/service';

// ---- Lectura -----------------------------------------------------------------

export interface IssueRow {
  id: number;
  project_id: number;
  number: number;
  type: IssueType;
  title: string;
  description_html: string;
  status_id: number;
  priority: Priority;
  assignee_id: number | null;
  reporter_id: number | null;
  parent_id: number | null;
  story_points: number | null;
  start_date: string | null;
  due_date: string | null;
  rank: string;
  resolved_at: string | null;
  sprint_id: number | null;
  fix_version_id: number | null;
  created_at: string;
  updated_at: string;
}

const LABEL_SEP = '\u001f';

export const ISSUE_SELECT = `
  SELECT i.*, p.key AS project_key,
         sp.name AS sprint_name, sp.state AS sprint_state,
         v.name AS version_name, v.status AS version_status,
         s.name AS status_name, s.category AS status_category,
         a.id AS a_id, a.name AS a_name, a.email AS a_email, a.avatar_color AS a_color,
         r.id AS r_id, r.name AS r_name, r.email AS r_email, r.avatar_color AS r_color,
         par.number AS parent_number, par.title AS parent_title, par.type AS parent_type, pp.key AS parent_project_key,
         (SELECT group_concat(l.name, char(31)) FROM issue_labels il JOIN labels l ON l.id = il.label_id
           WHERE il.issue_id = i.id) AS label_names,
         (SELECT count(*) FROM issues c WHERE c.parent_id = i.id AND c.type = 'subtask') AS subtask_count,
         (SELECT count(*) FROM issues c JOIN statuses cs ON cs.id = c.status_id
           WHERE c.parent_id = i.id AND c.type = 'subtask' AND cs.category = 'done') AS subtask_done_count
  FROM issues i
  JOIN projects p ON p.id = i.project_id
  JOIN statuses s ON s.id = i.status_id
  LEFT JOIN users a ON a.id = i.assignee_id
  LEFT JOIN users r ON r.id = i.reporter_id
  LEFT JOIN issues par ON par.id = i.parent_id
  LEFT JOIN projects pp ON pp.id = par.project_id
  LEFT JOIN sprints sp ON sp.id = i.sprint_id
  LEFT JOIN versions v ON v.id = i.fix_version_id`;

export type JoinedRow = IssueRow & Record<string, unknown>;

export function mapIssue(r: JoinedRow): Issue {
  const labels = r.label_names ? String(r.label_names).split(LABEL_SEP).sort((a, b) => a.localeCompare(b)) : [];
  return {
    id: r.id,
    key: `${r.project_key}-${r.number}`,
    projectId: r.project_id,
    projectKey: r.project_key as string,
    number: r.number,
    type: r.type,
    title: r.title,
    descriptionHtml: r.description_html,
    status: { id: r.status_id, name: r.status_name as string, category: r.status_category as StatusCategory },
    priority: r.priority,
    assignee: userFromPrefixed(r, 'a'),
    reporter: userFromPrefixed(r, 'r'),
    parent:
      r.parent_id != null
        ? {
            id: r.parent_id,
            key: `${r.parent_project_key}-${r.parent_number}`,
            title: r.parent_title as string,
            type: r.parent_type as IssueType,
          }
        : null,
    storyPoints: r.story_points,
    startDate: r.start_date,
    dueDate: r.due_date,
    rank: r.rank,
    labels,
    sprint:
      r.sprint_id != null
        ? { id: r.sprint_id, name: r.sprint_name as string, state: r.sprint_state as Sprint['state'] }
        : null,
    fixVersion:
      r.fix_version_id != null
        ? { id: r.fix_version_id, name: r.version_name as string, status: r.version_status as VersionStatus }
        : null,
    subtaskCount: Number(r.subtask_count ?? 0),
    subtaskDoneCount: Number(r.subtask_done_count ?? 0),
    createdAt: r.created_at,
    updatedAt: r.updated_at,
    resolvedAt: r.resolved_at,
  };
}

const toRef = (i: Issue): IssueRef => ({ id: i.id, key: i.key, title: i.title, type: i.type, status: i.status });

export function parseIssueKey(key: string): { projectKey: string; number: number } {
  const m = ISSUE_KEY_REGEX.exec(key.trim().toUpperCase());
  if (!m) throw badRequest(`Clave de issue no válida: ${key}`);
  return { projectKey: m[1]!, number: Number(m[2]) };
}

/** Resuelve WEB-12 (también con claves antiguas del proyecto) a su fila. */
export function getIssueRowByKey(db: DB, key: string): IssueRow {
  const { projectKey, number } = parseIssueKey(key);
  const project = findProjectRowByKey(db, projectKey);
  const row = project
    ? (db.prepare('SELECT * FROM issues WHERE project_id = ? AND number = ?').get(project.id, number) as
        | IssueRow
        | undefined)
    : undefined;
  if (!row) throw notFound(`Issue ${key}`);
  return row;
}

export function getIssueRowById(db: DB, id: number): IssueRow {
  const row = db.prepare('SELECT * FROM issues WHERE id = ?').get(id) as IssueRow | undefined;
  if (!row) throw notFound('Issue');
  return row;
}

export function getIssueById(db: DB, id: number): Issue {
  const row = db.prepare(`${ISSUE_SELECT} WHERE i.id = ?`).get(id) as JoinedRow | undefined;
  if (!row) throw notFound('Issue');
  return mapIssue(row);
}

export function issueKeyOf(db: DB, id: number): string {
  return getIssueById(db, id).key;
}

export interface IssueFilters {
  q?: string;
  type?: IssueType | IssueType[];
  label?: string | string[];
  assigneeId?: number;
  statusId?: number;
  parentId?: number;
  limit?: number;
}

const asArray = <T>(v: T | T[] | undefined): T[] => (v === undefined ? [] : Array.isArray(v) ? v : [v]);

/** Lista issues de un proyecto (o de todos si projectId es null), ordenadas por rank. */
export function listIssues(db: DB, projectId: number | null, rawFilters: unknown = {}): Issue[] {
  const f = issueQuerySchema.parse(rawFilters);
  const where: string[] = ['p.archived_at IS NULL OR i.project_id = coalesce(?, -1)'];
  const params: unknown[] = [projectId];
  if (projectId != null) {
    where.push('i.project_id = ?');
    params.push(projectId);
  }
  const types = asArray(f.type);
  if (types.length) {
    where.push(`i.type IN (${types.map(() => '?').join(',')})`);
    params.push(...types);
  }
  const labels = asArray(f.label);
  if (labels.length) {
    where.push(
      `EXISTS (SELECT 1 FROM issue_labels il JOIN labels l ON l.id = il.label_id
               WHERE il.issue_id = i.id AND l.name IN (${labels.map(() => '?').join(',')}))`
    );
    params.push(...labels);
  }
  if (f.assigneeId !== undefined) {
    // 0 = sin asignar
    if (f.assigneeId === 0) where.push('i.assignee_id IS NULL');
    else {
      where.push('i.assignee_id = ?');
      params.push(f.assigneeId);
    }
  }
  if (f.statusId !== undefined) {
    where.push('i.status_id = ?');
    params.push(f.statusId);
  }
  if (f.parentId !== undefined) {
    where.push('i.parent_id = ?');
    params.push(f.parentId);
  }
  const q = f.q?.trim();
  if (q) {
    const like = `%${q.replace(/[\\%_]/g, (c) => `\\${c}`)}%`;
    const keyMatch = ISSUE_KEY_REGEX.exec(q.toUpperCase());
    if (keyMatch) {
      where.push(`((p.key = ? AND i.number = ?) OR i.title LIKE ? ESCAPE '\\')`);
      params.push(keyMatch[1], Number(keyMatch[2]), like);
    } else if (/^\d+$/.test(q)) {
      where.push(`(i.number = ? OR i.title LIKE ? ESCAPE '\\')`);
      params.push(Number(q), like);
    } else {
      where.push(`(i.title LIKE ? ESCAPE '\\' OR (p.key || '-' || i.number) LIKE ? ESCAPE '\\')`);
      params.push(like, like);
    }
  }
  const limit = f.limit ?? 1000;
  const sql = `${ISSUE_SELECT} WHERE ${where.map((w) => `(${w})`).join(' AND ')} ORDER BY i.rank, i.id LIMIT ${limit}`;
  return (db.prepare(sql).all(...params) as JoinedRow[]).map(mapIssue);
}

export function getIssueDetail(db: DB, key: string): IssueDetail {
  const row = getIssueRowByKey(db, key);
  const issue = getIssueById(db, row.id);
  const children = (
    db.prepare(`${ISSUE_SELECT} WHERE i.parent_id = ? ORDER BY i.rank, i.id`).all(row.id) as JoinedRow[]
  ).map((r) => toRef(mapIssue(r)));
  return { ...issue, children, links: listLinks(db, row.id) };
}

// ---- Validaciones --------------------------------------------------------------

/**
 * Reglas de jerarquía (como en un tracker ágil):
 *  - Épica: sin padre.
 *  - Subtarea: padre obligatorio, que sea Historia, Tarea o Bug.
 *  - Historia/Tarea/Bug: padre opcional, solo una Épica.
 *  - El padre debe ser del mismo proyecto.
 */
export function validateParent(db: DB, projectId: number, type: IssueType, parentId: number | null, selfId?: number) {
  if (type === 'epic') {
    if (parentId != null) throw badRequest('Una épica no puede tener padre');
    return;
  }
  if (parentId == null) {
    if (type === 'subtask') throw badRequest('Una subtarea necesita una issue padre');
    return;
  }
  if (selfId != null && parentId === selfId) throw badRequest('Una issue no puede ser su propio padre');
  const parent = getIssueRowById(db, parentId);
  if (parent.project_id !== projectId) throw badRequest('El padre debe pertenecer al mismo proyecto');
  if (type === 'subtask') {
    if (parent.type === 'subtask' || parent.type === 'epic') {
      throw badRequest('El padre de una subtarea debe ser una Historia, Tarea o Bug');
    }
  } else if (parent.type !== 'epic') {
    throw badRequest('Solo una épica puede ser padre de una Historia, Tarea o Bug');
  }
}

/** Al cambiar el tipo, los hijos existentes deben seguir siendo válidos. */
function validateTypeChangeAgainstChildren(db: DB, issueId: number, newType: IssueType) {
  const childTypes = db.prepare('SELECT DISTINCT type FROM issues WHERE parent_id = ?').pluck().all(issueId) as IssueType[];
  if (!childTypes.length) return;
  const hasSubtasks = childTypes.includes('subtask');
  const hasStandard = childTypes.some((t) => t !== 'subtask');
  if (hasStandard && newType !== 'epic') {
    throw badRequest('Esta épica tiene issues hijas: quítalas antes de cambiar el tipo');
  }
  if (hasSubtasks && !['story', 'task', 'bug'].includes(newType)) {
    throw badRequest('Esta issue tiene subtareas: solo puede ser Historia, Tarea o Bug');
  }
}

function assertUserExists(db: DB, userId: number | null) {
  if (userId != null && !findUser(db, userId)) throw badRequest('El responsable no existe');
}

function assertStatusInProject(db: DB, statusId: number, projectId: number) {
  const s = getStatusRow(db, statusId);
  if (s.project_id !== projectId) throw badRequest('El estado no pertenece al proyecto');
  return s;
}

// ---- Historial ---------------------------------------------------------------

function logStatusChange(
  ctx: Ctx,
  issue: { id: number; project_id: number },
  from: { id: number; category: StatusCategory } | null,
  to: { id: number; category: StatusCategory },
  at: string
) {
  ctx.db
    .prepare(
      `INSERT INTO status_changes (issue_id, project_id, from_status_id, to_status_id, from_category, to_category, actor_id, changed_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .run(issue.id, issue.project_id, from?.id ?? null, to.id, from?.category ?? null, to.category, ctx.userId, at);
}

export function listHistory(db: DB, issueId: number): HistoryEntry[] {
  const rows = db
    .prepare(
      `SELECT h.*, u.id AS u_id, u.name AS u_name, u.email AS u_email, u.avatar_color AS u_color
       FROM issue_history h LEFT JOIN users u ON u.id = h.actor_id
       WHERE h.issue_id = ? ORDER BY h.created_at DESC, h.id DESC`
    )
    .all(issueId) as Record<string, unknown>[];
  return rows.map((r) => ({
    id: r.id as number,
    issueId: r.issue_id as number,
    actor: userFromPrefixed(r, 'u'),
    field: r.field as string,
    oldValue: r.old_value as string | null,
    newValue: r.new_value as string | null,
    createdAt: r.created_at as string,
  }));
}

// ---- Etiquetas ---------------------------------------------------------------

export function normalizeLabels(labels: string[]): string[] {
  const seen = new Map<string, string>();
  for (const l of labels) {
    const t = l.trim();
    if (t && !seen.has(t.toLowerCase())) seen.set(t.toLowerCase(), t);
  }
  return [...seen.values()].sort((a, b) => a.localeCompare(b));
}

export function setLabels(db: DB, issueId: number, labels: string[]) {
  db.prepare('DELETE FROM issue_labels WHERE issue_id = ?').run(issueId);
  const ins = db.prepare('INSERT INTO labels (name) VALUES (?) ON CONFLICT(name) DO NOTHING');
  const get = db.prepare('SELECT id FROM labels WHERE name = ?').pluck();
  const link = db.prepare('INSERT OR IGNORE INTO issue_labels (issue_id, label_id) VALUES (?, ?)');
  for (const name of labels) {
    ins.run(name);
    link.run(issueId, get.get(name));
  }
}

export function listLabels(db: DB): string[] {
  return db.prepare('SELECT name FROM labels ORDER BY name COLLATE NOCASE').pluck().all() as string[];
}

// ---- Crear / editar / mover / borrar -------------------------------------------

/**
 * Crea una issue. La numeración por proyecto se obtiene incrementando
 * projects.issue_counter dentro de la misma transacción: los números son
 * consecutivos, únicos y nunca se reutilizan (aunque se borren issues).
 */
export function createIssue(ctx: Ctx, input: CreateIssueInput): Issue {
  const data = createIssueSchema.parse(input);
  const { db } = ctx;
  return db.transaction(() => {
    const project = getProjectRowByKey(db, data.projectKey);
    if (project.archived_at) throw conflict('PROJECT_ARCHIVED', 'El proyecto está archivado');
    validateParent(db, project.id, data.type, data.parentId);
    assertUserExists(db, data.assigneeId);
    assertVersionInProject(db, data.fixVersionId, project.id);
    const statusId = data.statusId ?? defaultStatusId(db, project.id);
    const status = assertStatusInProject(db, statusId, project.id);

    const number = db
      .prepare('UPDATE projects SET issue_counter = issue_counter + 1 WHERE id = ? RETURNING issue_counter')
      .pluck()
      .get(project.id) as number;
    const now = nowIso();
    const info = db
      .prepare(
        `INSERT INTO issues (project_id, number, type, title, description_html, status_id, priority,
           assignee_id, reporter_id, parent_id, story_points, start_date, due_date, rank, resolved_at, created_at, updated_at, fix_version_id)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        project.id,
        number,
        data.type,
        data.title,
        data.descriptionHtml,
        statusId,
        data.priority,
        data.assigneeId,
        ctx.userId,
        data.parentId,
        data.storyPoints,
        data.startDate,
        data.dueDate,
        rankAfterLast(db, project.id),
        status.category === 'done' ? now : null,
        now,
        now,
        data.fixVersionId
      );
    const id = Number(info.lastInsertRowid);
    setLabels(db, id, normalizeLabels(data.labels));
    addHistory(ctx, id, 'created', null, `${project.key}-${number}`);
    logStatusChange(ctx, { id, project_id: project.id }, null, { id: status.id, category: status.category }, now);
    // Sprint: las subtareas heredan el de su padre; el resto, el indicado (si lo hay).
    if (data.type === 'subtask' && data.parentId != null) {
      const parentSprint = getIssueRowById(db, data.parentId).sprint_id;
      if (parentSprint != null) setIssueSprint(ctx, id, parentSprint, { fromParent: true });
    } else if (data.sprintId != null) {
      setIssueSprint(ctx, id, data.sprintId);
    }
    return getIssueById(db, id);
  })();
}

/** Cambia el estado de una issue validando el workflow y registrándolo en historial y status_changes. */
function applyStatusChange(ctx: Ctx, row: IssueRow, toStatusId: number, opts: { skipTransitionCheck?: boolean } = {}) {
  if (row.status_id === toStatusId) return;
  const { db } = ctx;
  const from = getStatusRow(db, row.status_id);
  const to = assertStatusInProject(db, toStatusId, row.project_id);
  if (!opts.skipTransitionCheck && !isTransitionAllowed(db, row.project_id, from.id, to.id)) {
    throw new AppError(409, 'TRANSITION_NOT_ALLOWED', `No se permite pasar de "${from.name}" a "${to.name}"`);
  }
  const now = nowIso();
  // resolved_at: se fija al entrar en "done" y se limpia al salir.
  const resolvedAt = to.category === 'done' ? (from.category === 'done' ? row.resolved_at : now) : null;
  db.prepare('UPDATE issues SET status_id = ?, resolved_at = ?, updated_at = ? WHERE id = ?').run(
    to.id,
    resolvedAt,
    now,
    row.id
  );
  addHistory(ctx, row.id, 'status', from.name, to.name);
  logStatusChange(ctx, row, { id: from.id, category: from.category }, { id: to.id, category: to.category }, now);
}

/** Usado al borrar un estado: mueve sus issues a otro sin comprobar transiciones. */
export function moveIssuesToStatus(ctx: Ctx, issueIds: number[], toStatusId: number) {
  for (const id of issueIds) applyStatusChange(ctx, getIssueRowById(ctx.db, id), toStatusId, { skipTransitionCheck: true });
}

const userName = (db: DB, id: number | null) => findUser(db, id)?.name ?? null;
const versionName = (db: DB, id: number | null) =>
  id == null ? null : ((db.prepare('SELECT name FROM versions WHERE id = ?').pluck().get(id) as string | undefined) ?? null);

function assertVersionInProject(db: DB, versionId: number | null | undefined, projectId: number) {
  if (versionId == null) return;
  const v = db.prepare('SELECT project_id, status FROM versions WHERE id = ?').get(versionId) as
    | { project_id: number; status: string }
    | undefined;
  if (!v || v.project_id !== projectId) throw badRequest('La versión no pertenece al proyecto');
  if (v.status === 'archived') throw badRequest('No se pueden asignar issues a una versión archivada');
}
const issueKeyOrNull = (db: DB, id: number | null) => (id == null ? null : issueKeyOf(db, id));
const fmtNum = (n: number | null) => (n == null ? null : String(n));

export function updateIssue(ctx: Ctx, key: string, input: UpdateIssueInput): Issue {
  const data = updateIssueSchema.parse(input);
  const { db } = ctx;
  return db.transaction(() => {
    const row = getIssueRowByKey(db, key);
    const nextType = data.type ?? row.type;
    const nextParent = data.parentId === undefined ? row.parent_id : data.parentId;

    if (data.type !== undefined || data.parentId !== undefined) {
      validateParent(db, row.project_id, nextType, nextParent, row.id);
      if (data.type !== undefined && data.type !== row.type) validateTypeChangeAgainstChildren(db, row.id, data.type);
    }
    if (data.assigneeId !== undefined) assertUserExists(db, data.assigneeId);
    if (data.fixVersionId !== undefined) assertVersionInProject(db, data.fixVersionId, row.project_id);

    // Estado primero (valida transición y registra en status_changes).
    if (data.statusId !== undefined) applyStatusChange(ctx, row, data.statusId);

    const changes: [column: string, value: unknown][] = [];
    const track = <T>(field: string, column: string, oldV: T, newV: T | undefined, fmt: (v: T) => string | null) => {
      if (newV === undefined || newV === oldV) return;
      changes.push([column, newV]);
      addHistory(ctx, row.id, field, fmt(oldV), fmt(newV));
    };
    track('type', 'type', row.type, data.type, (v) => ISSUE_TYPE_LABELS[v]);
    track('title', 'title', row.title, data.title, (v) => v);
    track('description', 'description_html', row.description_html, data.descriptionHtml, () => null);
    track('priority', 'priority', row.priority, data.priority, (v) => PRIORITY_LABELS[v]);
    track('assignee', 'assignee_id', row.assignee_id, data.assigneeId, (v) => userName(db, v));
    track('parent', 'parent_id', row.parent_id, data.parentId, (v) => issueKeyOrNull(db, v));
    track('storyPoints', 'story_points', row.story_points, data.storyPoints, fmtNum);
    track('version', 'fix_version_id', row.fix_version_id, data.fixVersionId, (v) => versionName(db, v));
    track('startDate', 'start_date', row.start_date, data.startDate, (v) => v);
    track('dueDate', 'due_date', row.due_date, data.dueDate, (v) => v);

    if (data.labels !== undefined) {
      const current = getIssueById(db, row.id).labels;
      const next = normalizeLabels(data.labels);
      if (current.join('\n').toLowerCase() !== next.join('\n').toLowerCase()) {
        setLabels(db, row.id, next);
        addHistory(ctx, row.id, 'labels', current.join(', ') || null, next.join(', ') || null);
        changes.push(['updated_at', nowIso()]);
      }
    }

    if (changes.length) {
      const map = new Map(changes);
      map.set('updated_at', nowIso());
      const cols = [...map.keys()];
      db.prepare(`UPDATE issues SET ${cols.map((c) => `${c} = ?`).join(', ')} WHERE id = ?`).run(
        ...cols.map((c) => map.get(c)),
        row.id
      );
    }

    // Story points en un sprint activo → evento de alcance (burndown).
    if (data.storyPoints !== undefined && data.storyPoints !== row.story_points) {
      onStoryPointsChanged(ctx, row.id, row.story_points, data.storyPoints);
    }

    // Sprint: las épicas salen del sprint; las subtareas siguen al padre; el resto, lo indicado.
    if (nextType === 'epic') {
      if (row.sprint_id != null) setIssueSprint(ctx, row.id, null, { fromParent: true });
      if (data.sprintId != null) throw badRequest('Las épicas no se añaden a sprints');
    } else if (nextType === 'subtask') {
      const parentSprint = nextParent != null ? getIssueRowById(db, nextParent).sprint_id : null;
      setIssueSprint(ctx, row.id, parentSprint, { fromParent: true });
    } else if (data.sprintId !== undefined) {
      setIssueSprint(ctx, row.id, data.sprintId);
    }
    return getIssueById(db, row.id);
  })();
}

/**
 * Mueve una issue en el board/backlog: cambia de estado (si se indica) y la coloca entre
 * `prevIssueId` y `nextIssueId` (vecinos en la lista destino; null = extremo).
 */
export function moveIssue(ctx: Ctx, key: string, input: MoveIssueInput): Issue {
  const data = moveIssueSchema.parse(input);
  const { db } = ctx;
  return db.transaction(() => {
    const row = getIssueRowByKey(db, key);
    if (data.statusId !== undefined) applyStatusChange(ctx, row, data.statusId);
    if (data.sprintId !== undefined) setIssueSprint(ctx, row.id, data.sprintId);

    if (data.prevIssueId !== undefined || data.nextIssueId !== undefined) {
      const neighbourRank = (id: number | null | undefined) => {
        if (id == null) return null;
        if (id === row.id) throw badRequest('Una issue no puede ser su propia vecina');
        const n = getIssueRowById(db, id);
        if (n.project_id !== row.project_id) throw badRequest('Las vecinas deben ser del mismo proyecto');
        return n;
      };
      const prev = neighbourRank(data.prevIssueId);
      const next = neighbourRank(data.nextIssueId);
      if (prev || next) {
        let rank = rankBetween(prev?.rank ?? null, next?.rank ?? null);
        if (rank == null) {
          rebalanceRanks(db, row.project_id);
          const p = prev ? getIssueRowById(db, prev.id).rank : null;
          const n = next ? getIssueRowById(db, next.id).rank : null;
          rank = rankBetween(p, n) ?? rankAfterLast(db, row.project_id);
        }
        db.prepare('UPDATE issues SET rank = ? WHERE id = ?').run(rank, row.id);
      }
    }
    return getIssueById(db, row.id);
  })();
}

/** Borra la issue y sus subtareas. Las hijas de una épica quedan sin padre. El número no se reutiliza. */
export function deleteIssue(ctx: Ctx, key: string) {
  const { db } = ctx;
  db.transaction(() => {
    const row = getIssueRowByKey(db, key);
    db.prepare(`DELETE FROM issues WHERE parent_id = ? AND type = 'subtask'`).run(row.id);
    db.prepare('DELETE FROM issues WHERE id = ?').run(row.id);
  })();
}

// ---- Enlaces -----------------------------------------------------------------

function listLinks(db: DB, issueId: number): IssueLink[] {
  const rows = db
    .prepare(
      `SELECT id, link_type, source_id, target_id FROM issue_links WHERE source_id = ? OR target_id = ? ORDER BY id`
    )
    .all(issueId, issueId) as { id: number; link_type: LinkType; source_id: number; target_id: number }[];
  return rows.map((r) => {
    const outward = r.source_id === issueId;
    return {
      id: r.id,
      type: r.link_type,
      direction: outward ? 'outward' : 'inward',
      issue: toRef(getIssueById(db, outward ? r.target_id : r.source_id)),
    };
  });
}

export function addLink(ctx: Ctx, key: string, input: unknown): IssueLink[] {
  const data = createLinkSchema.parse(input);
  const { db } = ctx;
  return db.transaction(() => {
    const source = getIssueRowByKey(db, key);
    const target = getIssueRowByKey(db, data.targetKey);
    if (source.id === target.id) throw badRequest('Una issue no puede enlazarse consigo misma');
    const dup = db
      .prepare(
        `SELECT 1 FROM issue_links WHERE link_type = ? AND
          ((source_id = ? AND target_id = ?) OR (? = 'relates' AND source_id = ? AND target_id = ?))`
      )
      .get(data.type, source.id, target.id, data.type, target.id, source.id);
    if (dup) throw conflict('LINK_EXISTS', 'Ese enlace ya existe');
    db.prepare('INSERT INTO issue_links (source_id, target_id, link_type) VALUES (?, ?, ?)').run(
      source.id,
      target.id,
      data.type
    );
    const targetKey = issueKeyOf(db, target.id);
    const sourceKey = issueKeyOf(db, source.id);
    addHistory(ctx, source.id, 'link', null, `${LINK_LABELS[data.type].outward} ${targetKey}`);
    addHistory(ctx, target.id, 'link', null, `${LINK_LABELS[data.type].inward} ${sourceKey}`);
    return listLinks(db, source.id);
  })();
}

/** Enlaces «bloquea a» cuyas dos issues están en el conjunto dado. */
export function listBlockLinks(db: DB, input: unknown): BlockLink[] {
  const { issueIds } = blockLinksQuerySchema.parse(input);
  if (!issueIds.length) return [];
  const ph = issueIds.map(() => '?').join(',');
  return db
    .prepare(
      `SELECT id, source_id AS sourceId, target_id AS targetId FROM issue_links
       WHERE link_type = 'blocks' AND source_id IN (${ph}) AND target_id IN (${ph}) ORDER BY id`
    )
    .all(...issueIds, ...issueIds) as BlockLink[];
}

export function removeLink(ctx: Ctx, linkId: number) {
  const { db } = ctx;
  db.transaction(() => {
    const link = db.prepare('SELECT * FROM issue_links WHERE id = ?').get(linkId) as
      | { source_id: number; target_id: number; link_type: LinkType }
      | undefined;
    if (!link) throw notFound('Enlace');
    db.prepare('DELETE FROM issue_links WHERE id = ?').run(linkId);
    const sk = issueKeyOf(db, link.source_id);
    const tk = issueKeyOf(db, link.target_id);
    addHistory(ctx, link.source_id, 'link', `${LINK_LABELS[link.link_type].outward} ${tk}`, null);
    addHistory(ctx, link.target_id, 'link', `${LINK_LABELS[link.link_type].inward} ${sk}`, null);
  })();
}

// ---- Comentarios -------------------------------------------------------------

function mapComment(r: Record<string, unknown>): Comment {
  return {
    id: r.id as number,
    issueId: r.issue_id as number,
    author: userFromPrefixed(r, 'u'),
    bodyHtml: r.body_html as string,
    createdAt: r.created_at as string,
    updatedAt: r.updated_at as string,
  };
}

const COMMENT_SELECT = `SELECT c.*, u.id AS u_id, u.name AS u_name, u.email AS u_email, u.avatar_color AS u_color
  FROM comments c LEFT JOIN users u ON u.id = c.author_id`;

export function listComments(db: DB, issueId: number): Comment[] {
  return (db.prepare(`${COMMENT_SELECT} WHERE c.issue_id = ? ORDER BY c.created_at, c.id`).all(issueId) as never[]).map(
    mapComment
  );
}

function getComment(db: DB, id: number): Comment {
  const r = db.prepare(`${COMMENT_SELECT} WHERE c.id = ?`).get(id);
  if (!r) throw notFound('Comentario');
  return mapComment(r as never);
}

export function addComment(ctx: Ctx, key: string, input: unknown): Comment {
  const { bodyHtml } = commentSchema.parse(input);
  const row = getIssueRowByKey(ctx.db, key);
  const now = nowIso();
  const info = ctx.db
    .prepare('INSERT INTO comments (issue_id, author_id, body_html, created_at, updated_at) VALUES (?, ?, ?, ?, ?)')
    .run(row.id, ctx.userId, bodyHtml, now, now);
  return getComment(ctx.db, Number(info.lastInsertRowid));
}

export function updateComment(ctx: Ctx, id: number, input: unknown): Comment {
  const { bodyHtml } = commentSchema.parse(input);
  getComment(ctx.db, id);
  ctx.db.prepare('UPDATE comments SET body_html = ?, updated_at = ? WHERE id = ?').run(bodyHtml, nowIso(), id);
  return getComment(ctx.db, id);
}

export function deleteComment(ctx: Ctx, id: number) {
  getComment(ctx.db, id);
  ctx.db.prepare('DELETE FROM comments WHERE id = ?').run(id);
}
