import {
  createProjectSchema,
  updateProjectSchema,
  type CreateProjectInput,
  type Project,
  type UpdateProjectInput,
} from '@myworkflow/shared';
import type { DB } from '../../db/connection';
import type { Ctx } from '../../lib/context';
import { badRequest, conflict, notFound } from '../../lib/errors';
import { nowIso } from '../../lib/time';
import { userFromPrefixed } from '../users/service';
import { createDefaultWorkflow } from '../workflow/service';

export interface ProjectRow {
  id: number;
  key: string;
  name: string;
  description: string;
  lead_id: number | null;
  issue_counter: number;
  archived_at: string | null;
  created_at: string;
  updated_at: string;
}

const PROJECT_SELECT = `
  SELECT p.*,
         u.id AS lead_id, u.name AS lead_name, u.email AS lead_email, u.avatar_color AS lead_color,
         (SELECT count(*) FROM issues i WHERE i.project_id = p.id) AS issue_count
  FROM projects p
  LEFT JOIN users u ON u.id = p.lead_id`;

function mapProject(r: ProjectRow & Record<string, unknown>): Project {
  return {
    id: r.id,
    key: r.key,
    name: r.name,
    description: r.description,
    lead: userFromPrefixed(r, 'lead'),
    issueCount: Number(r.issue_count ?? 0),
    archivedAt: r.archived_at,
    createdAt: r.created_at,
    updatedAt: r.updated_at,
  };
}

export function listProjects(db: DB, opts: { includeArchived?: boolean } = {}): Project[] {
  const where = opts.includeArchived ? '' : 'WHERE p.archived_at IS NULL';
  return (db.prepare(`${PROJECT_SELECT} ${where} ORDER BY p.name COLLATE NOCASE`).all() as never[]).map(
    mapProject
  );
}

/** Busca un proyecto por clave actual o por una clave antigua (alias). */
export function findProjectRowByKey(db: DB, key: string): ProjectRow | undefined {
  const k = key.toUpperCase();
  return (db.prepare('SELECT * FROM projects WHERE key = ?').get(k) ??
    db
      .prepare(
        'SELECT p.* FROM project_key_aliases a JOIN projects p ON p.id = a.project_id WHERE a.key = ?'
      )
      .get(k)) as ProjectRow | undefined;
}

export function getProjectRowByKey(db: DB, key: string): ProjectRow {
  const row = findProjectRowByKey(db, key);
  if (!row) throw notFound('Proyecto');
  return row;
}

export function getProjectById(db: DB, id: number): Project {
  const row = db.prepare(`${PROJECT_SELECT} WHERE p.id = ?`).get(id);
  if (!row) throw notFound('Proyecto');
  return mapProject(row as never);
}

export function getProject(db: DB, key: string): Project {
  return getProjectById(db, getProjectRowByKey(db, key).id);
}

/** Una clave está en uso si es la actual o un alias de cualquier proyecto (excepto `exceptProjectId`). */
function assertKeyAvailable(db: DB, key: string, exceptProjectId?: number) {
  const owner = findProjectRowByKey(db, key);
  if (owner && owner.id !== exceptProjectId) {
    throw conflict('PROJECT_KEY_TAKEN', `La clave ${key} ya está en uso`);
  }
}

export function createProject(ctx: Ctx, input: CreateProjectInput): Project {
  const data = createProjectSchema.parse(input);
  const { db } = ctx;
  return db.transaction(() => {
    assertKeyAvailable(db, data.key);
    const info = db
      .prepare('INSERT INTO projects (key, name, description, lead_id) VALUES (?, ?, ?, ?)')
      .run(data.key, data.name, data.description, data.leadId ?? ctx.userId);
    const projectId = Number(info.lastInsertRowid);
    createDefaultWorkflow(db, projectId, ctx.lang);
    return getProjectById(db, projectId);
  })();
}

export function updateProject(ctx: Ctx, key: string, input: UpdateProjectInput): Project {
  const data = updateProjectSchema.parse(input);
  const { db } = ctx;
  return db.transaction(() => {
    const row = getProjectRowByKey(db, key);
    if (data.key && data.key !== row.key) {
      assertKeyAvailable(db, data.key, row.id);
      // La clave nueva deja de ser alias (si lo era) y la antigua pasa a serlo.
      db.prepare('DELETE FROM project_key_aliases WHERE key = ?').run(data.key);
      db.prepare('INSERT OR IGNORE INTO project_key_aliases (key, project_id) VALUES (?, ?)').run(
        row.key,
        row.id
      );
    }
    db.prepare(
      `UPDATE projects SET key = ?, name = ?, description = ?, lead_id = ?, updated_at = ? WHERE id = ?`
    ).run(
      data.key ?? row.key,
      data.name ?? row.name,
      data.description ?? row.description,
      data.leadId === undefined ? row.lead_id : data.leadId,
      nowIso(),
      row.id
    );
    return getProjectById(db, row.id);
  })();
}

export function setProjectArchived(ctx: Ctx, key: string, archived: boolean): Project {
  const row = getProjectRowByKey(ctx.db, key);
  ctx.db
    .prepare('UPDATE projects SET archived_at = ?, updated_at = ? WHERE id = ?')
    .run(archived ? nowIso() : null, nowIso(), row.id);
  return getProjectById(ctx.db, row.id);
}

/**
 * Elimina un proyecto y todo lo suyo (issues, comentarios, historial, sprints, versiones, board…).
 * Es irreversible: se exige repetir la clave del proyecto. Los enlaces desde issues de otros
 * proyectos se borran con sus issues; los filtros que nombraban el proyecto dejan de devolver sus issues.
 */
export function deleteProject(ctx: Ctx, key: string, confirmKey: string | undefined): void {
  const row = getProjectRowByKey(ctx.db, key);
  if ((confirmKey ?? '').trim().toUpperCase() !== row.key) {
    throw badRequest(`Para eliminar el proyecto escribe su clave (${row.key})`);
  }
  ctx.db.transaction(() => {
    // Primero las issues (sus tablas dependientes caen en cascada) y después el proyecto.
    ctx.db.prepare('DELETE FROM issues WHERE project_id = ?').run(row.id);
    ctx.db.prepare('DELETE FROM projects WHERE id = ?').run(row.id);
  })();
}
