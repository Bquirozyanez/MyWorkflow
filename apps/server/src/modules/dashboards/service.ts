import {
  createDashboardSchema,
  createGadgetSchema,
  gadgetConfigSchema,
  gadgetLayoutSchema,
  GADGETS_WITH_FILTER,
  searchQuerySchema,
  updateDashboardSchema,
  updateGadgetSchema,
  type CreateDashboardInput,
  type CreateGadgetInput,
  type Dashboard,
  type Gadget,
  type GadgetConfig,
  type GadgetLayoutInput,
  type GadgetType,
  type SearchQuery,
  type UpdateDashboardInput,
  type UpdateGadgetInput,
} from '@myworkflow/shared';
import type { Ctx } from '../../lib/context';
import { badRequest, notFound } from '../../lib/errors';
import { nowIso } from '../../lib/time';
import { userFromPrefixed } from '../users/service';

interface DashboardRow {
  id: number;
  name: string;
  description: string;
  columns: number;
  is_favorite: number;
  created_at: string;
  updated_at: string;
}

interface GadgetRow {
  id: number;
  dashboard_id: number;
  type: GadgetType;
  title: string;
  filter_id: number | null;
  filter_name: string | null;
  filter_query: string | null;
  config_json: string;
  col: number;
  position: number;
}

const parseJson = <T>(s: string | null, fallback: T, parse: (v: unknown) => T): T => {
  if (s == null) return fallback;
  try {
    return parse(JSON.parse(s));
  } catch {
    return fallback;
  }
};

const mapGadget = (r: GadgetRow): Gadget => ({
  id: r.id,
  dashboardId: r.dashboard_id,
  type: r.type,
  title: r.title,
  filter:
    r.filter_id != null
      ? { id: r.filter_id, name: r.filter_name ?? '', query: parseJson<SearchQuery>(r.filter_query, {}, (v) => searchQuerySchema.parse(v)) }
      : null,
  config: parseJson<GadgetConfig>(r.config_json, {}, (v) => gadgetConfigSchema.parse(v)),
  column: r.col,
  position: r.position,
});

function listGadgets(ctx: Ctx, dashboardId: number): Gadget[] {
  return (
    ctx.db
      .prepare(
        `SELECT g.*, f.name AS filter_name, f.query_json AS filter_query FROM dashboard_gadgets g
         LEFT JOIN saved_filters f ON f.id = g.filter_id
         WHERE g.dashboard_id = ? ORDER BY g.col, g.position, g.id`
      )
      .all(dashboardId) as GadgetRow[]
  ).map(mapGadget);
}

function getDashboardRow(ctx: Ctx, id: number): DashboardRow & Record<string, unknown> {
  const row = ctx.db
    .prepare(
      `SELECT d.*, u.id AS u_id, u.name AS u_name, u.email AS u_email, u.avatar_color AS u_color
       FROM dashboards d LEFT JOIN users u ON u.id = d.owner_id WHERE d.id = ? AND d.owner_id = ?`
    )
    .get(id, ctx.userId) as (DashboardRow & Record<string, unknown>) | undefined;
  if (!row) throw notFound('Dashboard');
  return row;
}

const mapDashboard = (r: DashboardRow & Record<string, unknown>, gadgets: Gadget[]): Dashboard => ({
  id: r.id,
  name: r.name,
  description: r.description,
  columns: r.columns,
  isFavorite: !!r.is_favorite,
  owner: userFromPrefixed(r, 'u'),
  gadgets,
  createdAt: r.created_at,
  updatedAt: r.updated_at,
});

export function getDashboard(ctx: Ctx, id: number): Dashboard {
  return mapDashboard(getDashboardRow(ctx, id), listGadgets(ctx, id));
}

/** Dashboards del usuario (sin widgets): favoritos primero y después por nombre. */
export function listDashboards(ctx: Ctx): Dashboard[] {
  const rows = ctx.db
    .prepare(
      `SELECT d.*, u.id AS u_id, u.name AS u_name, u.email AS u_email, u.avatar_color AS u_color,
         (SELECT count(*) FROM dashboard_gadgets g WHERE g.dashboard_id = d.id) AS gadget_count
       FROM dashboards d LEFT JOIN users u ON u.id = d.owner_id
       WHERE d.owner_id = ? ORDER BY d.is_favorite DESC, d.name COLLATE NOCASE`
    )
    .all(ctx.userId) as (DashboardRow & Record<string, unknown>)[];
  return rows.map((r) => mapDashboard(r, []));
}

export function createDashboard(ctx: Ctx, input: CreateDashboardInput): Dashboard {
  const d = createDashboardSchema.parse(input);
  const info = ctx.db
    .prepare('INSERT INTO dashboards (owner_id, name, description, columns, is_favorite) VALUES (?, ?, ?, ?, ?)')
    .run(ctx.userId, d.name, d.description, d.columns, d.isFavorite ? 1 : 0);
  return getDashboard(ctx, Number(info.lastInsertRowid));
}

/** Al reducir columnas, los widgets de las columnas que desaparecen pasan a la última. */
export function updateDashboard(ctx: Ctx, id: number, input: UpdateDashboardInput): Dashboard {
  const d = updateDashboardSchema.parse(input);
  const cur = getDashboardRow(ctx, id);
  const columns = d.columns ?? cur.columns;
  ctx.db.transaction(() => {
    ctx.db
      .prepare('UPDATE dashboards SET name = ?, description = ?, columns = ?, is_favorite = ?, updated_at = ? WHERE id = ?')
      .run(d.name ?? cur.name, d.description ?? cur.description, columns, (d.isFavorite ?? !!cur.is_favorite) ? 1 : 0, nowIso(), id);
    if (columns < cur.columns) {
      const moved = ctx.db
        .prepare('SELECT id FROM dashboard_gadgets WHERE dashboard_id = ? AND col >= ? ORDER BY col, position')
        .pluck()
        .all(id, columns) as number[];
      let pos = ctx.db
        .prepare('SELECT coalesce(max(position), -1) + 1 FROM dashboard_gadgets WHERE dashboard_id = ? AND col = ?')
        .pluck()
        .get(id, columns - 1) as number;
      for (const g of moved) ctx.db.prepare('UPDATE dashboard_gadgets SET col = ?, position = ? WHERE id = ?').run(columns - 1, pos++, g);
    }
  })();
  return getDashboard(ctx, id);
}

export function deleteDashboard(ctx: Ctx, id: number) {
  getDashboardRow(ctx, id);
  ctx.db.prepare('DELETE FROM dashboards WHERE id = ?').run(id);
}

function assertFilter(ctx: Ctx, type: GadgetType, filterId: number | null) {
  if (filterId == null) {
    if (GADGETS_WITH_FILTER.includes(type)) throw badRequest('Este widget necesita un filtro guardado');
    return;
  }
  const ok = ctx.db.prepare('SELECT 1 FROM saved_filters WHERE id = ? AND owner_id = ?').get(filterId, ctx.userId);
  if (!ok) throw notFound('Filtro');
}

function assertConfig(type: GadgetType, config: GadgetConfig) {
  if (type === 'sprintBurndown' && !config.projectKey) throw badRequest('Elige el proyecto del burndown');
}

export function addGadget(ctx: Ctx, dashboardId: number, input: CreateGadgetInput): Gadget {
  const g = createGadgetSchema.parse(input);
  const dash = getDashboardRow(ctx, dashboardId);
  assertFilter(ctx, g.type, g.filterId);
  assertConfig(g.type, g.config);
  const col = Math.min(g.column, dash.columns - 1);
  const position = ctx.db
    .prepare('SELECT coalesce(max(position), -1) + 1 FROM dashboard_gadgets WHERE dashboard_id = ? AND col = ?')
    .pluck()
    .get(dashboardId, col) as number;
  const info = ctx.db
    .prepare('INSERT INTO dashboard_gadgets (dashboard_id, type, title, filter_id, config_json, col, position) VALUES (?, ?, ?, ?, ?, ?, ?)')
    .run(dashboardId, g.type, g.title, g.filterId, JSON.stringify(g.config), col, position);
  return listGadgets(ctx, dashboardId).find((x) => x.id === Number(info.lastInsertRowid))!;
}

function getGadgetOwned(ctx: Ctx, gadgetId: number) {
  const row = ctx.db
    .prepare('SELECT g.dashboard_id, g.type FROM dashboard_gadgets g JOIN dashboards d ON d.id = g.dashboard_id WHERE g.id = ? AND d.owner_id = ?')
    .get(gadgetId, ctx.userId) as { dashboard_id: number; type: GadgetType } | undefined;
  if (!row) throw notFound('Widget');
  return row;
}

export function updateGadget(ctx: Ctx, gadgetId: number, input: UpdateGadgetInput): Gadget {
  const g = updateGadgetSchema.parse(input);
  const cur = getGadgetOwned(ctx, gadgetId);
  const existing = listGadgets(ctx, cur.dashboard_id).find((x) => x.id === gadgetId)!;
  const filterId = g.filterId === undefined ? (existing.filter?.id ?? null) : g.filterId;
  const config = g.config ?? existing.config;
  assertFilter(ctx, cur.type, filterId);
  assertConfig(cur.type, config);
  ctx.db
    .prepare('UPDATE dashboard_gadgets SET title = ?, filter_id = ?, config_json = ? WHERE id = ?')
    .run(g.title ?? existing.title, filterId, JSON.stringify(config), gadgetId);
  return listGadgets(ctx, cur.dashboard_id).find((x) => x.id === gadgetId)!;
}

export function removeGadget(ctx: Ctx, gadgetId: number) {
  getGadgetOwned(ctx, gadgetId);
  ctx.db.prepare('DELETE FROM dashboard_gadgets WHERE id = ?').run(gadgetId);
}

/** Guarda la disposición completa (columna y orden de cada widget). Debe incluir todos los widgets. */
export function setGadgetLayout(ctx: Ctx, dashboardId: number, input: GadgetLayoutInput): Dashboard {
  const { columns } = gadgetLayoutSchema.parse(input);
  const dash = getDashboardRow(ctx, dashboardId);
  if (columns.length > dash.columns) throw badRequest('Hay más columnas que las del dashboard');
  const current = new Set(ctx.db.prepare('SELECT id FROM dashboard_gadgets WHERE dashboard_id = ?').pluck().all(dashboardId) as number[]);
  const given = columns.flat();
  if (given.length !== current.size || new Set(given).size !== given.length || given.some((id) => !current.has(id))) {
    throw badRequest('La disposición no coincide con los widgets del dashboard');
  }
  const upd = ctx.db.prepare('UPDATE dashboard_gadgets SET col = ?, position = ? WHERE id = ?');
  ctx.db.transaction(() => columns.forEach((ids, col) => ids.forEach((id, pos) => upd.run(col, pos, id))))();
  return getDashboard(ctx, dashboardId);
}
