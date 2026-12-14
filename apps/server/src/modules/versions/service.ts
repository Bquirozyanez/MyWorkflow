import {
  createVersionSchema,
  releaseVersionSchema,
  updateVersionSchema,
  type CreateVersionInput,
  type ReleaseVersionInput,
  type UpdateVersionInput,
  type Version,
  type VersionStatus,
} from '@myworkflow/shared';
import type { DB } from '../../db/connection';
import type { Ctx } from '../../lib/context';
import { toDateOnly } from '../../lib/dates';
import { badRequest, conflict, notFound } from '../../lib/errors';
import { addHistory } from '../../lib/history';
import { nowIso } from '../../lib/time';

interface VersionRow {
  id: number;
  project_id: number;
  name: string;
  description: string;
  status: VersionStatus;
  start_date: string | null;
  release_date: string | null;
  released_at: string | null;
  position: number;
  created_at: string;
  updated_at: string;
}

type Agg = { todo_n: number; prog_n: number; done_n: number; todo_p: number; prog_p: number; done_p: number };

const VERSION_SELECT = `
  SELECT v.*,
    coalesce(sum(CASE WHEN s.category = 'todo' THEN 1 END), 0) AS todo_n,
    coalesce(sum(CASE WHEN s.category = 'in_progress' THEN 1 END), 0) AS prog_n,
    coalesce(sum(CASE WHEN s.category = 'done' THEN 1 END), 0) AS done_n,
    coalesce(sum(CASE WHEN s.category = 'todo' THEN i.story_points END), 0) AS todo_p,
    coalesce(sum(CASE WHEN s.category = 'in_progress' THEN i.story_points END), 0) AS prog_p,
    coalesce(sum(CASE WHEN s.category = 'done' THEN i.story_points END), 0) AS done_p
  FROM versions v
  LEFT JOIN issues i ON i.fix_version_id = v.id
  LEFT JOIN statuses s ON s.id = i.status_id`;

const mapVersion = (r: VersionRow & Agg): Version => ({
  id: r.id,
  projectId: r.project_id,
  name: r.name,
  description: r.description,
  status: r.status,
  startDate: r.start_date,
  releaseDate: r.release_date,
  releasedAt: r.released_at,
  position: r.position,
  counts: { todo: r.todo_n, in_progress: r.prog_n, done: r.done_n },
  points: { todo: r.todo_p, in_progress: r.prog_p, done: r.done_p },
  createdAt: r.created_at,
  updatedAt: r.updated_at,
});

function getVersionRow(db: DB, id: number): VersionRow {
  const row = db.prepare('SELECT * FROM versions WHERE id = ?').get(id) as VersionRow | undefined;
  if (!row) throw notFound('Versión');
  return row;
}

export function getVersion(db: DB, id: number): Version {
  const row = db.prepare(`${VERSION_SELECT} WHERE v.id = ? GROUP BY v.id`).get(id) as (VersionRow & Agg) | undefined;
  if (!row) throw notFound('Versión');
  return mapVersion(row);
}

/** Versiones del proyecto: sin publicar (por posición), publicadas (recientes primero) y archivadas. */
export function listVersions(db: DB, projectId: number): Version[] {
  const rows = db
    .prepare(
      `${VERSION_SELECT} WHERE v.project_id = ? GROUP BY v.id
       ORDER BY CASE v.status WHEN 'unreleased' THEN 0 WHEN 'released' THEN 1 ELSE 2 END,
                CASE WHEN v.status = 'unreleased' THEN v.position END,
                coalesce(v.release_date, v.released_at) DESC, v.id DESC`
    )
    .all(projectId) as (VersionRow & Agg)[];
  return rows.map(mapVersion);
}

function assertUniqueName(db: DB, projectId: number, name: string, exceptId?: number) {
  const other = db
    .prepare('SELECT id FROM versions WHERE project_id = ? AND name = ? COLLATE NOCASE AND id <> ?')
    .pluck()
    .get(projectId, name, exceptId ?? 0);
  if (other) throw conflict('VERSION_EXISTS', `Ya existe una versión llamada "${name}"`);
}

const assertDates = (start: string | null | undefined, end: string | null | undefined) => {
  if (start && end && end < start) throw badRequest('La fecha de entrega no puede ser anterior a la de inicio');
};

export function createVersion(ctx: Ctx, projectId: number, input: CreateVersionInput): Version {
  const data = createVersionSchema.parse(input);
  const { db } = ctx;
  assertUniqueName(db, projectId, data.name);
  assertDates(data.startDate, data.releaseDate);
  const position = db.prepare('SELECT coalesce(max(position), -1) + 1 FROM versions WHERE project_id = ?').pluck().get(projectId) as number;
  const info = db
    .prepare('INSERT INTO versions (project_id, name, description, start_date, release_date, position) VALUES (?, ?, ?, ?, ?, ?)')
    .run(projectId, data.name, data.description, data.startDate, data.releaseDate, position);
  return getVersion(db, Number(info.lastInsertRowid));
}

export function updateVersion(ctx: Ctx, id: number, input: UpdateVersionInput): Version {
  const data = updateVersionSchema.parse(input);
  const { db } = ctx;
  const row = getVersionRow(db, id);
  if (data.name !== undefined) assertUniqueName(db, row.project_id, data.name, id);
  const start = data.startDate === undefined ? row.start_date : data.startDate;
  const release = data.releaseDate === undefined ? row.release_date : data.releaseDate;
  assertDates(start, release);
  const status = data.status ?? row.status;
  // Volver a "sin publicar" desde publicada deshace la publicación.
  const releasedAt = status === 'unreleased' ? null : row.released_at;
  db.prepare(
    'UPDATE versions SET name = ?, description = ?, start_date = ?, release_date = ?, status = ?, released_at = ?, updated_at = ? WHERE id = ?'
  ).run(data.name ?? row.name, data.description ?? row.description, start, release, status, releasedAt, nowIso(), id);
  return getVersion(db, id);
}

/** Publica una versión. Las issues sin terminar se quedan o se mueven a otra versión sin publicar. */
export function releaseVersion(ctx: Ctx, id: number, input: ReleaseVersionInput): Version {
  const data = releaseVersionSchema.parse(input);
  const { db } = ctx;
  return db.transaction(() => {
    const row = getVersionRow(db, id);
    if (row.status !== 'unreleased') throw conflict('VERSION_NOT_UNRELEASED', 'Solo se pueden publicar versiones sin publicar');
    if (data.moveOpenToVersionId !== undefined) {
      const target = getVersionRow(db, data.moveOpenToVersionId);
      if (target.id === id) throw badRequest('Elige otra versión');
      if (target.project_id !== row.project_id) throw badRequest('La versión destino no pertenece al proyecto');
      if (target.status !== 'unreleased') throw badRequest('La versión destino debe estar sin publicar');
      const open = db
        .prepare(
          `SELECT i.id FROM issues i JOIN statuses s ON s.id = i.status_id WHERE i.fix_version_id = ? AND s.category <> 'done'`
        )
        .pluck()
        .all(id) as number[];
      const now = nowIso();
      for (const issueId of open) {
        db.prepare('UPDATE issues SET fix_version_id = ?, updated_at = ? WHERE id = ?').run(target.id, now, issueId);
        addHistory(ctx, issueId, 'version', row.name, target.name);
      }
    }
    const now = nowIso();
    const releaseDate = data.releaseDate ?? row.release_date ?? toDateOnly(new Date());
    db.prepare(`UPDATE versions SET status = 'released', released_at = ?, release_date = ?, updated_at = ? WHERE id = ?`).run(
      now,
      releaseDate,
      now,
      id
    );
    return getVersion(db, id);
  })();
}

/** Borra una versión; sus issues se quedan sin versión (queda en su historial). */
export function deleteVersion(ctx: Ctx, id: number) {
  const { db } = ctx;
  db.transaction(() => {
    const row = getVersionRow(db, id);
    const ids = db.prepare('SELECT id FROM issues WHERE fix_version_id = ?').pluck().all(id) as number[];
    for (const issueId of ids) addHistory(ctx, issueId, 'version', row.name, null);
    db.prepare('DELETE FROM versions WHERE id = ?').run(id);
  })();
}
