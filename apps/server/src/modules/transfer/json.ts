import {
  gadgetConfigSchema,
  GADGET_TYPES,
  importJsonSchema,
  ISSUE_TYPES,
  LINK_TYPES,
  PRIORITIES,
  PROJECT_KEY_REGEX,
  searchQuerySchema,
  STATUS_CATEGORIES,
  whiteboardContentSchema,
  type JsonImportResult,
  type SearchQuery,
  type WhiteboardContent,
} from '@myworkflow/shared';
import { z } from 'zod';
import type { DB } from '../../db/connection';
import type { Ctx } from '../../lib/context';
import { AppError, badRequest } from '../../lib/errors';
import { nowIso } from '../../lib/time';
import { setLabels } from '../issues/service';
import { findProjectRowByKey, getProjectRowByKey } from '../projects/service';

export const EXPORT_FORMAT = 'myworkflow-export';
export const EXPORT_VERSION = 1;

// ---- Formato ------------------------------------------------------------------
// Los ids son locales al archivo: solo sirven para relacionar filas entre sí.

const id = z.number().int();
const nid = id.nullable();
const str = z.string();
const nstr = str.nullable();

const projectExport = z.object({
  key: str.regex(PROJECT_KEY_REGEX),
  name: str.min(1),
  description: str.default(''),
  archivedAt: nstr.default(null),
  createdAt: str,
  issueCounter: id,
  columns: z.array(z.object({ id, name: str, position: id, wipLimit: nid })),
  statuses: z.array(z.object({ id, name: str, category: z.enum(STATUS_CATEGORIES), position: id, columnId: nid })),
  transitions: z.array(z.object({ fromStatusId: nid, toStatusId: id, name: str.default('') })),
  sprints: z.array(
    z.object({
      id,
      name: str,
      goal: str.default(''),
      state: z.enum(['future', 'active', 'closed']),
      startDate: nstr,
      endDate: nstr,
      startedAt: nstr,
      completedAt: nstr,
      position: id,
      createdAt: str,
    })
  ),
  versions: z.array(
    z.object({
      id,
      name: str,
      description: str.default(''),
      status: z.enum(['unreleased', 'released', 'archived']),
      startDate: nstr,
      releaseDate: nstr,
      releasedAt: nstr,
      position: id,
      createdAt: str,
    })
  ),
  issues: z.array(
    z.object({
      id,
      number: id,
      type: z.enum(ISSUE_TYPES),
      title: str,
      descriptionHtml: str.default(''),
      statusId: id,
      priority: z.enum(PRIORITIES),
      assigneeId: nid,
      reporterId: nid,
      parentId: nid,
      storyPoints: z.number().nullable(),
      startDate: nstr,
      dueDate: nstr,
      rank: str,
      sprintId: nid,
      fixVersionId: nid,
      labels: z.array(str).default([]),
      resolvedAt: nstr,
      createdAt: str,
      updatedAt: str,
    })
  ),
  links: z.array(z.object({ sourceId: id, targetId: id, type: z.enum(LINK_TYPES), createdAt: str })),
  comments: z.array(z.object({ issueId: id, authorId: nid, bodyHtml: str, createdAt: str, updatedAt: str })),
  history: z.array(z.object({ issueId: id, actorId: nid, field: str, oldValue: nstr, newValue: nstr, createdAt: str })),
  statusChanges: z.array(
    z.object({
      issueId: id,
      fromStatusId: nid,
      toStatusId: nid,
      fromCategory: nstr,
      toCategory: str,
      actorId: nid,
      changedAt: str,
    })
  ),
  sprintEvents: z.array(
    z.object({
      sprintId: id,
      issueId: id,
      event: z.enum(['committed', 'added', 'removed', 'estimate_changed', 'completed', 'carried_over']),
      pointsBefore: z.number().nullable(),
      pointsAfter: z.number().nullable(),
      actorId: nid,
      at: str,
    })
  ),
});
type ProjectExport = z.infer<typeof projectExport>;

const exportSchema = z.object({
  format: z.literal(EXPORT_FORMAT),
  version: z.literal(EXPORT_VERSION),
  exportedAt: str,
  projects: z.array(projectExport),
  filters: z.array(z.object({ id, name: str, description: str.default(''), query: z.unknown(), isFavorite: z.boolean() })).default([]),
  dashboards: z
    .array(
      z.object({
        name: str,
        description: str.default(''),
        columns: id,
        isFavorite: z.boolean(),
        gadgets: z.array(
          z.object({ type: z.enum(GADGET_TYPES), title: str.default(''), filterId: nid, config: z.unknown(), column: id, position: id })
        ),
      })
    )
    .default([]),
  /** Pizarras: el contenido referencia issues por su id en el archivo (y por clave, de respaldo). */
  whiteboards: z.array(z.object({ name: str, description: str.default(''), isFavorite: z.boolean(), content: z.unknown() })).default([]),
});
export type ExportData = z.infer<typeof exportSchema>;

// ---- Exportar -----------------------------------------------------------------

type Row = Record<string, unknown>;

function exportProject(db: DB, projectId: number): ProjectExport {
  const p = db.prepare('SELECT * FROM projects WHERE id = ?').get(projectId) as Row;
  const all = (sql: string) => db.prepare(sql).all(projectId) as Row[];
  const issues = all('SELECT * FROM issues WHERE project_id = ? ORDER BY number');
  const labels = new Map<number, string[]>();
  for (const r of all(
    'SELECT il.issue_id, l.name FROM issue_labels il JOIN labels l ON l.id = il.label_id JOIN issues i ON i.id = il.issue_id WHERE i.project_id = ?'
  )) {
    labels.set(r.issue_id as number, [...(labels.get(r.issue_id as number) ?? []), r.name as string]);
  }
  return {
    key: p.key as string,
    name: p.name as string,
    description: p.description as string,
    archivedAt: p.archived_at as string | null,
    createdAt: p.created_at as string,
    issueCounter: p.issue_counter as number,
    columns: all('SELECT * FROM board_columns WHERE project_id = ? ORDER BY position').map((c) => ({
      id: c.id as number,
      name: c.name as string,
      position: c.position as number,
      wipLimit: c.wip_limit as number | null,
    })),
    statuses: all('SELECT * FROM statuses WHERE project_id = ? ORDER BY position').map((s) => ({
      id: s.id as number,
      name: s.name as string,
      category: s.category as never,
      position: s.position as number,
      columnId: s.column_id as number | null,
    })),
    transitions: all('SELECT * FROM transitions WHERE project_id = ?').map((t) => ({
      fromStatusId: t.from_status_id as number | null,
      toStatusId: t.to_status_id as number,
      name: t.name as string,
    })),
    sprints: all('SELECT * FROM sprints WHERE project_id = ? ORDER BY id').map((s) => ({
      id: s.id as number,
      name: s.name as string,
      goal: s.goal as string,
      state: s.state as never,
      startDate: s.start_date as string | null,
      endDate: s.end_date as string | null,
      startedAt: s.started_at as string | null,
      completedAt: s.completed_at as string | null,
      position: s.position as number,
      createdAt: s.created_at as string,
    })),
    versions: all('SELECT * FROM versions WHERE project_id = ? ORDER BY id').map((v) => ({
      id: v.id as number,
      name: v.name as string,
      description: v.description as string,
      status: v.status as never,
      startDate: v.start_date as string | null,
      releaseDate: v.release_date as string | null,
      releasedAt: v.released_at as string | null,
      position: v.position as number,
      createdAt: v.created_at as string,
    })),
    issues: issues.map((i) => ({
      id: i.id as number,
      number: i.number as number,
      type: i.type as never,
      title: i.title as string,
      descriptionHtml: i.description_html as string,
      statusId: i.status_id as number,
      priority: i.priority as never,
      assigneeId: i.assignee_id as number | null,
      reporterId: i.reporter_id as number | null,
      parentId: i.parent_id as number | null,
      storyPoints: i.story_points as number | null,
      startDate: i.start_date as string | null,
      dueDate: i.due_date as string | null,
      rank: i.rank as string,
      sprintId: i.sprint_id as number | null,
      fixVersionId: i.fix_version_id as number | null,
      labels: (labels.get(i.id as number) ?? []).sort(),
      resolvedAt: i.resolved_at as string | null,
      createdAt: i.created_at as string,
      updatedAt: i.updated_at as string,
    })),
    // Solo enlaces entre issues del mismo proyecto (los de otros proyectos no se pueden reconstruir).
    links: all(
      `SELECT l.* FROM issue_links l JOIN issues s ON s.id = l.source_id JOIN issues t ON t.id = l.target_id
       WHERE s.project_id = ? AND t.project_id = s.project_id`
    ).map((l) => ({ sourceId: l.source_id as number, targetId: l.target_id as number, type: l.link_type as never, createdAt: l.created_at as string })),
    comments: all('SELECT c.* FROM comments c JOIN issues i ON i.id = c.issue_id WHERE i.project_id = ? ORDER BY c.id').map((c) => ({
      issueId: c.issue_id as number,
      authorId: c.author_id as number | null,
      bodyHtml: c.body_html as string,
      createdAt: c.created_at as string,
      updatedAt: c.updated_at as string,
    })),
    history: all('SELECT h.* FROM issue_history h JOIN issues i ON i.id = h.issue_id WHERE i.project_id = ? ORDER BY h.id').map((h) => ({
      issueId: h.issue_id as number,
      actorId: h.actor_id as number | null,
      field: h.field as string,
      oldValue: h.old_value as string | null,
      newValue: h.new_value as string | null,
      createdAt: h.created_at as string,
    })),
    statusChanges: all('SELECT * FROM status_changes WHERE project_id = ? ORDER BY id').map((c) => ({
      issueId: c.issue_id as number,
      fromStatusId: c.from_status_id as number | null,
      toStatusId: c.to_status_id as number | null,
      fromCategory: c.from_category as string | null,
      toCategory: c.to_category as string,
      actorId: c.actor_id as number | null,
      changedAt: c.changed_at as string,
    })),
    sprintEvents: all('SELECT e.* FROM sprint_events e JOIN sprints s ON s.id = e.sprint_id WHERE s.project_id = ? ORDER BY e.id').map((e) => ({
      sprintId: e.sprint_id as number,
      issueId: e.issue_id as number,
      event: e.event as never,
      pointsBefore: e.points_before as number | null,
      pointsAfter: e.points_after as number | null,
      actorId: e.actor_id as number | null,
      at: e.at as string,
    })),
  };
}

/** Exporta un proyecto o, sin clave, todos los proyectos con los filtros y dashboards del usuario. */
export function exportJson(ctx: Ctx, projectKey?: string): ExportData {
  const { db } = ctx;
  const ids = projectKey
    ? [getProjectRowByKey(db, projectKey).id]
    : (db.prepare('SELECT id FROM projects ORDER BY id').pluck().all() as number[]);
  const data: ExportData = {
    format: EXPORT_FORMAT,
    version: EXPORT_VERSION,
    exportedAt: nowIso(),
    projects: ids.map((i) => exportProject(db, i)),
    filters: [],
    dashboards: [],
    whiteboards: [],
  };
  if (!projectKey) {
    data.filters = (db.prepare('SELECT * FROM saved_filters WHERE owner_id = ? ORDER BY id').all(ctx.userId) as Row[]).map((f) => ({
      id: f.id as number,
      name: f.name as string,
      description: f.description as string,
      query: JSON.parse(f.query_json as string),
      isFavorite: !!f.is_favorite,
    }));
    data.dashboards = (db.prepare('SELECT * FROM dashboards WHERE owner_id = ? ORDER BY id').all(ctx.userId) as Row[]).map((d) => ({
      name: d.name as string,
      description: d.description as string,
      columns: d.columns as number,
      isFavorite: !!d.is_favorite,
      gadgets: (db.prepare('SELECT * FROM dashboard_gadgets WHERE dashboard_id = ? ORDER BY col, position').all(d.id) as Row[]).map((g) => ({
        type: g.type as never,
        title: g.title as string,
        filterId: g.filter_id as number | null,
        config: JSON.parse(g.config_json as string),
        column: g.col as number,
        position: g.position as number,
      })),
    }));
    data.whiteboards = (db.prepare('SELECT * FROM whiteboards WHERE owner_id = ? ORDER BY id').all(ctx.userId) as Row[]).map((w) => ({
      name: w.name as string,
      description: w.description as string,
      isFavorite: !!w.is_favorite,
      content: JSON.parse(w.content_json as string),
    }));
  }
  return data;
}

/**
 * Traduce las referencias de una pizarra importada: ids de issue (tarjetas y filas de Gantt),
 * claves, proyecto y filtro sincronizados y proyecto del calendario. Una issue que no venga en el
 * archivo queda con id 0 («no encontrada»).
 */
export function remapWhiteboardContent(
  content: WhiteboardContent,
  maps: { issues: Map<number, number>; keys: Map<string, string>; filters: Map<number, number> }
): WhiteboardContent {
  const key = (k: unknown) => (typeof k === 'string' ? (maps.keys.get(k) ?? k) : k);
  const issueKey = (k: unknown) => {
    if (typeof k !== 'string') return k;
    const i = k.lastIndexOf('-');
    return i > 0 ? `${key(k.slice(0, i))}${k.slice(i)}` : k;
  };
  const issue = (id: unknown) => (typeof id === 'number' ? (maps.issues.get(id) ?? 0) : 0);
  const nodes = content.nodes.map((n) => {
    const d = n.data as Record<string, unknown>;
    if (n.type === 'issueCard') return { ...n, data: { ...d, issueId: issue(d.issueId), issueKey: issueKey(d.issueKey) } };
    if (n.type === 'gantt' && Array.isArray(d.rows)) {
      const rows = (d.rows as Record<string, unknown>[]).map((r) =>
        r.kind === 'issue' ? { ...r, issueId: issue(r.issueId), issueKey: issueKey(r.issueKey) } : r
      );
      const sync = d.sync as { projectKey?: string; filterId?: number; excluded?: number[] } | undefined;
      let nextSync: typeof sync;
      if (sync?.projectKey) nextSync = { ...sync, projectKey: key(sync.projectKey) as string, excluded: (sync.excluded ?? []).map(issue).filter(Boolean) };
      else if (sync?.filterId && maps.filters.has(sync.filterId))
        nextSync = { ...sync, filterId: maps.filters.get(sync.filterId), excluded: (sync.excluded ?? []).map(issue).filter(Boolean) };
      const { sync: _s, ...rest } = d;
      return {
        ...n,
        data: { ...rest, rows, ...(nextSync ? { sync: nextSync } : {}), ...(d.calendarProject ? { calendarProject: key(d.calendarProject) } : {}) },
      };
    }
    return n;
  });
  return { ...content, nodes };
}

// ---- Importar -----------------------------------------------------------------

/** Comprueba el archivo y devuelve las claves que ya existen (para pedir otras). */
export function inspectJson(db: DB, raw: unknown) {
  const data = parseExport(raw);
  return {
    projects: data.projects.map((p) => ({ key: p.key, name: p.name, issues: p.issues.length, exists: !!findProjectRowByKey(db, p.key) })),
    filters: data.filters.length,
    dashboards: data.dashboards.length,
    whiteboards: data.whiteboards.length,
  };
}

function parseExport(raw: unknown): ExportData {
  const r = exportSchema.safeParse(raw);
  if (!r.success) {
    const f = (raw ?? {}) as { format?: unknown };
    if (f.format !== EXPORT_FORMAT) throw badRequest('El archivo no es una exportación JSON de MyWorkflow');
    throw badRequest(`El archivo JSON no es válido: ${r.error.issues[0]?.path.join('.')} ${r.error.issues[0]?.message}`);
  }
  return r.data;
}

/**
 * Crea proyectos nuevos a partir de una exportación (conserva números de issue, fechas, historial,
 * sprints y versiones). Las claves que ya existen deben cambiarse con `keyMap`. Todo en una transacción.
 */
export function importJson(ctx: Ctx, input: unknown): JsonImportResult {
  const { data: raw, keyMap, includeFilters } = importJsonSchema.parse(input);
  const data = parseExport(raw);
  const { db } = ctx;
  const userIds = new Set(db.prepare('SELECT id FROM users').pluck().all() as number[]);
  const user = (u: number | null) => (u == null ? null : userIds.has(u) ? u : ctx.userId);

  const finalKey = (k: string) => (keyMap[k] ?? k).toUpperCase();
  const keys = data.projects.map((p) => finalKey(p.key));
  const conflicts = data.projects.filter((p) => findProjectRowByKey(db, finalKey(p.key))).map((p) => p.key);
  const dupes = keys.filter((k, i) => keys.indexOf(k) !== i);
  if (conflicts.length || dupes.length) {
    throw new AppError(409, 'KEY_CONFLICT', `Ya existen proyectos con la clave ${[...conflicts, ...dupes].join(', ')}. Elige otra clave.`, {
      keys: [...new Set([...conflicts, ...dupes])],
    });
  }

  const result: JsonImportResult = { projects: [], filters: 0, dashboards: 0, whiteboards: 0 };
  const sprintMap = new Map<number, number>();
  const issueMap = new Map<number, number>();
  const versionMap = new Map<number, number>();
  const keyRename = new Map<string, string>();

  db.transaction(() => {
    for (const p of data.projects) {
      const key = finalKey(p.key);
      keyRename.set(p.key, key);
      const maxNumber = Math.max(0, ...p.issues.map((i) => i.number));
      const projectId = Number(
        db
          .prepare('INSERT INTO projects (key, name, description, issue_counter, archived_at, created_at) VALUES (?, ?, ?, ?, ?, ?)')
          .run(key, p.name, p.description, Math.max(p.issueCounter, maxNumber), p.archivedAt, p.createdAt).lastInsertRowid
      );
      const map = <T extends { id: number }>(rows: T[], insert: (r: T) => number) => new Map(rows.map((r) => [r.id, insert(r)]));
      const req = (m: Map<number, number>, v: number, what: string) => {
        const x = m.get(v);
        if (x === undefined) throw badRequest(`Referencia rota en ${p.key}: ${what} ${v}`);
        return x;
      };
      const opt = (m: Map<number, number>, v: number | null) => (v == null ? null : (m.get(v) ?? null));

      const cols = map(p.columns, (c) =>
        Number(db.prepare('INSERT INTO board_columns (project_id, name, position, wip_limit) VALUES (?, ?, ?, ?)').run(projectId, c.name, c.position, c.wipLimit).lastInsertRowid)
      );
      const sts = map(p.statuses, (s) =>
        Number(
          db
            .prepare('INSERT INTO statuses (project_id, name, category, position, column_id) VALUES (?, ?, ?, ?, ?)')
            .run(projectId, s.name, s.category, s.position, opt(cols, s.columnId)).lastInsertRowid
        )
      );
      if (!p.statuses.length) throw badRequest(`El proyecto ${p.key} no tiene estados`);
      for (const t of p.transitions) {
        db.prepare('INSERT INTO transitions (project_id, from_status_id, to_status_id, name) VALUES (?, ?, ?, ?)').run(
          projectId,
          opt(sts, t.fromStatusId),
          req(sts, t.toStatusId, 'estado'),
          t.name
        );
      }
      if (p.sprints.filter((s) => s.state === 'active').length > 1) throw badRequest(`El proyecto ${p.key} tiene más de un sprint activo`);
      for (const s of p.sprints) {
        sprintMap.set(
          s.id,
          Number(
            db
              .prepare(
                'INSERT INTO sprints (project_id, name, goal, state, start_date, end_date, started_at, completed_at, position, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)'
              )
              .run(projectId, s.name, s.goal, s.state, s.startDate, s.endDate, s.startedAt, s.completedAt, s.position, s.createdAt, s.createdAt).lastInsertRowid
          )
        );
      }
      for (const v of p.versions) {
        versionMap.set(
          v.id,
          Number(
            db
              .prepare(
                'INSERT INTO versions (project_id, name, description, status, start_date, release_date, released_at, position, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)'
              )
              .run(projectId, v.name, v.description, v.status, v.startDate, v.releaseDate, v.releasedAt, v.position, v.createdAt, v.createdAt).lastInsertRowid
          )
        );
      }
      // Issues en dos pasadas: primero todas, después los padres.
      const iss = map(p.issues, (i) =>
        Number(
          db
            .prepare(
              `INSERT INTO issues (project_id, number, type, title, description_html, status_id, priority, assignee_id, reporter_id,
                 story_points, start_date, due_date, rank, sprint_id, fix_version_id, resolved_at, created_at, updated_at)
               VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
            )
            .run(
              projectId,
              i.number,
              i.type,
              i.title,
              i.descriptionHtml,
              req(sts, i.statusId, 'estado'),
              i.priority,
              user(i.assigneeId),
              user(i.reporterId),
              i.storyPoints,
              i.startDate,
              i.dueDate,
              i.rank,
              opt(sprintMap, i.sprintId),
              opt(versionMap, i.fixVersionId),
              i.resolvedAt,
              i.createdAt,
              i.updatedAt
            ).lastInsertRowid
        )
      );
      for (const [from, to] of iss) issueMap.set(from, to);
      for (const i of p.issues) {
        if (i.parentId != null) db.prepare('UPDATE issues SET parent_id = ? WHERE id = ?').run(opt(iss, i.parentId), iss.get(i.id));
        if (i.labels.length) setLabels(db, iss.get(i.id)!, i.labels);
      }
      for (const l of p.links) {
        db.prepare('INSERT OR IGNORE INTO issue_links (source_id, target_id, link_type, created_at) VALUES (?, ?, ?, ?)').run(
          req(iss, l.sourceId, 'issue'),
          req(iss, l.targetId, 'issue'),
          l.type,
          l.createdAt
        );
      }
      for (const c of p.comments) {
        db.prepare('INSERT INTO comments (issue_id, author_id, body_html, created_at, updated_at) VALUES (?, ?, ?, ?, ?)').run(
          req(iss, c.issueId, 'issue'),
          user(c.authorId),
          c.bodyHtml,
          c.createdAt,
          c.updatedAt
        );
      }
      for (const h of p.history) {
        db.prepare('INSERT INTO issue_history (issue_id, actor_id, field, old_value, new_value, created_at) VALUES (?, ?, ?, ?, ?, ?)').run(
          req(iss, h.issueId, 'issue'),
          user(h.actorId),
          h.field,
          h.oldValue,
          h.newValue,
          h.createdAt
        );
      }
      for (const c of p.statusChanges) {
        db.prepare(
          'INSERT INTO status_changes (issue_id, project_id, from_status_id, to_status_id, from_category, to_category, actor_id, changed_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)'
        ).run(req(iss, c.issueId, 'issue'), projectId, opt(sts, c.fromStatusId), opt(sts, c.toStatusId), c.fromCategory, c.toCategory, user(c.actorId), c.changedAt);
      }
      for (const e of p.sprintEvents) {
        db.prepare(
          'INSERT INTO sprint_events (sprint_id, issue_id, event, points_before, points_after, actor_id, at) VALUES (?, ?, ?, ?, ?, ?, ?)'
        ).run(req(sprintMap, e.sprintId, 'sprint'), req(iss, e.issueId, 'issue'), e.event, e.pointsBefore, e.pointsAfter, user(e.actorId), e.at);
      }
      result.projects.push({ key, name: p.name, issues: p.issues.length });
    }

    if (includeFilters) {
      // Las consultas guardadas apuntan a claves, sprints y versiones del archivo: se traducen.
      const remap = (q: SearchQuery): SearchQuery => ({
        ...q,
        ...(q.projectKeys ? { projectKeys: q.projectKeys.map((k) => keyRename.get(k.toUpperCase()) ?? k) } : {}),
        ...(q.sprint ? { sprint: q.sprint.map((s) => (typeof s === 'number' ? sprintMap.get(s) : s)).filter((s) => s !== undefined) } : {}),
        ...(q.versions ? { versions: q.versions.map((v) => (typeof v === 'number' ? versionMap.get(v) : v)).filter((v) => v !== undefined) } : {}),
      });
      const filterMap = new Map<number, number>();
      for (const f of data.filters) {
        const parsed = searchQuerySchema.safeParse(f.query);
        if (!parsed.success) continue;
        const query = remap(parsed.data as SearchQuery);
        filterMap.set(
          f.id,
          Number(
            db
              .prepare('INSERT INTO saved_filters (owner_id, name, description, query_json, is_favorite) VALUES (?, ?, ?, ?, ?)')
              .run(ctx.userId, f.name, f.description, JSON.stringify(query), f.isFavorite ? 1 : 0).lastInsertRowid
          )
        );
        result.filters++;
      }
      for (const d of data.dashboards) {
        const dashId = Number(
          db
            .prepare('INSERT INTO dashboards (owner_id, name, description, columns, is_favorite) VALUES (?, ?, ?, ?, ?)')
            .run(ctx.userId, d.name, d.description, Math.min(Math.max(d.columns, 1), 3), d.isFavorite ? 1 : 0).lastInsertRowid
        );
        for (const g of d.gadgets) {
          const cfg = gadgetConfigSchema.safeParse(g.config);
          const config = cfg.success ? cfg.data : {};
          if (config.projectKey) config.projectKey = keyRename.get(config.projectKey) ?? config.projectKey;
          db.prepare('INSERT INTO dashboard_gadgets (dashboard_id, type, title, filter_id, config_json, col, position) VALUES (?, ?, ?, ?, ?, ?, ?)').run(
            dashId,
            g.type,
            g.title,
            g.filterId == null ? null : (filterMap.get(g.filterId) ?? null),
            JSON.stringify(config),
            Math.min(g.column, 2),
            g.position
          );
        }
        result.dashboards++;
      }
      for (const w of data.whiteboards) {
        const parsed = whiteboardContentSchema.safeParse(w.content);
        if (!parsed.success) continue;
        const content = remapWhiteboardContent(parsed.data, { issues: issueMap, keys: keyRename, filters: filterMap });
        db.prepare('INSERT INTO whiteboards (owner_id, name, description, content_json, is_favorite) VALUES (?, ?, ?, ?, ?)').run(
          ctx.userId,
          w.name,
          w.description,
          JSON.stringify(content),
          w.isFavorite ? 1 : 0
        );
        result.whiteboards++;
      }
    }
  })();
  return result;
}
