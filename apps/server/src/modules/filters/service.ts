import {
  savedFilterSchema,
  searchQuerySchema,
  updateSavedFilterSchema,
  type RecentIssue,
  type SavedFilter,
  type SavedFilterInput,
} from '@myworkflow/shared';
import type { Ctx } from '../../lib/context';
import { notFound } from '../../lib/errors';
import { nowIso } from '../../lib/time';
import { ISSUE_SELECT, mapIssue, type JoinedRow } from '../issues/service';
import { userFromPrefixed } from '../users/service';

// ---- Filtros guardados --------------------------------------------------------

const FILTER_SELECT = `SELECT f.*, u.id AS u_id, u.name AS u_name, u.email AS u_email, u.avatar_color AS u_color
  FROM saved_filters f LEFT JOIN users u ON u.id = f.owner_id`;

function mapFilter(r: Record<string, unknown>): SavedFilter {
  let query = {};
  try {
    query = searchQuerySchema.parse(JSON.parse(r.query_json as string));
  } catch {
    // Consulta antigua o corrupta: se muestra vacía en vez de romper la lista.
  }
  return {
    id: r.id as number,
    name: r.name as string,
    description: r.description as string,
    query,
    isFavorite: !!r.is_favorite,
    owner: userFromPrefixed(r, 'u'),
    createdAt: r.created_at as string,
    updatedAt: r.updated_at as string,
  };
}

/** Filtros del usuario: favoritos primero y después por nombre. */
export function listFilters(ctx: Ctx): SavedFilter[] {
  return (
    ctx.db.prepare(`${FILTER_SELECT} WHERE f.owner_id = ? ORDER BY f.is_favorite DESC, f.name COLLATE NOCASE`).all(ctx.userId) as Record<
      string,
      unknown
    >[]
  ).map(mapFilter);
}

export function getFilter(ctx: Ctx, id: number): SavedFilter {
  const r = ctx.db.prepare(`${FILTER_SELECT} WHERE f.id = ? AND f.owner_id = ?`).get(id, ctx.userId);
  if (!r) throw notFound('Filtro');
  return mapFilter(r as Record<string, unknown>);
}

export function createFilter(ctx: Ctx, input: SavedFilterInput): SavedFilter {
  const data = savedFilterSchema.parse(input);
  const info = ctx.db
    .prepare('INSERT INTO saved_filters (owner_id, name, description, query_json, is_favorite) VALUES (?, ?, ?, ?, ?)')
    .run(ctx.userId, data.name, data.description, JSON.stringify(data.query), data.isFavorite ? 1 : 0);
  return getFilter(ctx, Number(info.lastInsertRowid));
}

export function updateFilter(ctx: Ctx, id: number, input: unknown): SavedFilter {
  const data = updateSavedFilterSchema.parse(input);
  const current = getFilter(ctx, id);
  ctx.db
    .prepare('UPDATE saved_filters SET name = ?, description = ?, query_json = ?, is_favorite = ?, updated_at = ? WHERE id = ?')
    .run(
      data.name ?? current.name,
      data.description ?? current.description,
      JSON.stringify(data.query ?? current.query),
      (data.isFavorite ?? current.isFavorite) ? 1 : 0,
      nowIso(),
      id
    );
  return getFilter(ctx, id);
}

export function deleteFilter(ctx: Ctx, id: number) {
  getFilter(ctx, id);
  ctx.db.prepare('DELETE FROM saved_filters WHERE id = ?').run(id);
}

// ---- Vistos recientemente -----------------------------------------------------

const MAX_RECENT = 50;

/** Registra que el usuario abrió una issue (actualiza la fecha si ya estaba) y conserva las 50 últimas. */
export function recordView(ctx: Ctx, issueId: number, at = nowIso()) {
  ctx.db
    .prepare(
      `INSERT INTO recent_views (user_id, issue_id, viewed_at) VALUES (?, ?, ?)
       ON CONFLICT(user_id, issue_id) DO UPDATE SET viewed_at = excluded.viewed_at`
    )
    .run(ctx.userId, issueId, at);
  ctx.db
    .prepare(
      `DELETE FROM recent_views WHERE user_id = ? AND issue_id NOT IN
         (SELECT issue_id FROM recent_views WHERE user_id = ? ORDER BY viewed_at DESC LIMIT ${MAX_RECENT})`
    )
    .run(ctx.userId, ctx.userId);
}

export function listRecent(ctx: Ctx, limit = 20): RecentIssue[] {
  const rows = ctx.db
    .prepare(
      // ISSUE_SELECT no incluye columnas de recent_views: se añade la fecha de la visita.
      `${ISSUE_SELECT.replace('SELECT i.*,', 'SELECT i.*, rv.viewed_at AS viewed_at,')} JOIN recent_views rv ON rv.issue_id = i.id AND rv.user_id = ?
       WHERE p.archived_at IS NULL ORDER BY rv.viewed_at DESC LIMIT ?`
    )
    .all(ctx.userId, Math.min(Math.max(limit, 1), MAX_RECENT)) as (JoinedRow & { viewed_at: string })[];
  return rows.map((r) => ({ ...mapIssue(r), viewedAt: r.viewed_at }));
}
