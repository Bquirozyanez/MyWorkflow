import {
  createWhiteboardSchema,
  emptyWhiteboardContent,
  saveWhiteboardContentSchema,
  updateWhiteboardSchema,
  WHITEBOARD_MAX_BYTES,
  whiteboardContentSchema,
  type CreateWhiteboardInput,
  type SaveWhiteboardContentInput,
  type UpdateWhiteboardInput,
  type Whiteboard,
  type WhiteboardContent,
  type WhiteboardPreviewItem,
  type WhiteboardSummary,
} from '@myworkflow/shared';
import type { Ctx } from '../../lib/context';
import { AppError, conflict, notFound } from '../../lib/errors';
import { nowIso } from '../../lib/time';
import { userFromPrefixed } from '../users/service';

interface WhiteboardRow {
  id: number;
  name: string;
  description: string;
  content_json: string;
  revision: number;
  is_favorite: number;
  created_at: string;
  updated_at: string;
}
type Row = WhiteboardRow & Record<string, unknown>;

const SELECT = `SELECT w.*, u.id AS u_id, u.name AS u_name, u.email AS u_email, u.avatar_color AS u_color
  FROM whiteboards w LEFT JOIN users u ON u.id = w.owner_id`;

/** Contenido guardado; si estuviera dañado se devuelve vacío en lugar de romper la página. */
function parseContent(json: string): WhiteboardContent {
  try {
    return whiteboardContentSchema.parse(JSON.parse(json));
  } catch {
    return emptyWhiteboardContent();
  }
}

const PREVIEW_LIMIT = 300;
const DEFAULT_SIZE: Record<string, [number, number]> = {
  shape: [160, 72],
  sticky: [200, 200],
  text: [160, 40],
  frame: [480, 320],
  mindmap: [160, 44],
  issueCard: [260, 110],
  gantt: [900, 360],
};

/** Rectángulos en coordenadas absolutas (los hijos de un marco van relativos a él), marcos primero. */
export function buildPreview(content: WhiteboardContent): WhiteboardPreviewItem[] {
  const byId = new Map(content.nodes.map((n) => [n.id, n]));
  const absolute = (id: string, depth = 0): { x: number; y: number } => {
    const n = byId.get(id)!;
    if (!n.parentId || depth > 20 || !byId.has(n.parentId)) return n.position;
    const p = absolute(n.parentId, depth + 1);
    return { x: p.x + n.position.x, y: p.y + n.position.y };
  };
  return [...content.nodes]
    .sort((a, b) => Number(b.type === 'frame') - Number(a.type === 'frame'))
    .slice(0, PREVIEW_LIMIT)
    .map((n) => {
      const [dw, dh] = DEFAULT_SIZE[n.type] ?? [160, 72];
      const { x, y } = absolute(n.id);
      const color = typeof n.data.color === 'string' ? n.data.color : undefined;
      return { x, y, w: n.width ?? dw, h: n.height ?? dh, type: n.type, ...(color ? { color } : {}) };
    });
}

function mapSummary(r: Row, content: WhiteboardContent): WhiteboardSummary {
  return {
    id: r.id,
    name: r.name,
    description: r.description,
    isFavorite: !!r.is_favorite,
    revision: r.revision,
    owner: userFromPrefixed(r, 'u'),
    nodeCount: content.nodes.length,
    preview: buildPreview(content),
    createdAt: r.created_at,
    updatedAt: r.updated_at,
  };
}

function getRow(ctx: Ctx, id: number): Row {
  const row = ctx.db.prepare(`${SELECT} WHERE w.id = ? AND w.owner_id = ?`).get(id, ctx.userId) as Row | undefined;
  if (!row) throw notFound('Whiteboard');
  return row;
}

function serialize(content: WhiteboardContent): string {
  const json = JSON.stringify(content);
  if (Buffer.byteLength(json, 'utf8') > WHITEBOARD_MAX_BYTES) {
    throw new AppError(413, 'TOO_LARGE', 'El whiteboard es demasiado grande (máximo 5 MB)');
  }
  return json;
}

export function getWhiteboard(ctx: Ctx, id: number): Whiteboard {
  const row = getRow(ctx, id);
  const content = parseContent(row.content_json);
  return { ...mapSummary(row, content), content };
}

/** Pizarras del usuario: favoritas primero y después las modificadas más recientemente. */
export function listWhiteboards(ctx: Ctx): WhiteboardSummary[] {
  const rows = ctx.db
    .prepare(`${SELECT} WHERE w.owner_id = ? ORDER BY w.is_favorite DESC, w.updated_at DESC, w.id DESC`)
    .all(ctx.userId) as Row[];
  return rows.map((r) => mapSummary(r, parseContent(r.content_json)));
}

export function createWhiteboard(ctx: Ctx, input: CreateWhiteboardInput): Whiteboard {
  const d = createWhiteboardSchema.parse(input);
  const content = d.content ?? emptyWhiteboardContent();
  const info = ctx.db
    .prepare('INSERT INTO whiteboards (owner_id, name, description, is_favorite, content_json) VALUES (?, ?, ?, ?, ?)')
    .run(ctx.userId, d.name, d.description, d.isFavorite ? 1 : 0, serialize(content));
  return getWhiteboard(ctx, Number(info.lastInsertRowid));
}

/** Nombre, descripción o favorito (no toca el lienzo ni la revisión). */
export function updateWhiteboard(ctx: Ctx, id: number, input: UpdateWhiteboardInput): WhiteboardSummary {
  const d = updateWhiteboardSchema.parse(input);
  const cur = getRow(ctx, id);
  ctx.db
    .prepare('UPDATE whiteboards SET name = ?, description = ?, is_favorite = ?, updated_at = ? WHERE id = ?')
    .run(d.name ?? cur.name, d.description ?? cur.description, (d.isFavorite ?? !!cur.is_favorite) ? 1 : 0, nowIso(), id);
  const row = getRow(ctx, id);
  return mapSummary(row, parseContent(row.content_json));
}

/**
 * Guarda el lienzo. Si la revisión del cliente no es la actual, otra pestaña guardó antes:
 * 409 REVISION_CONFLICT (salvo `force`). Devuelve la nueva revisión.
 */
export function saveWhiteboardContent(ctx: Ctx, id: number, input: SaveWhiteboardContentInput): { revision: number; updatedAt: string } {
  const d = saveWhiteboardContentSchema.parse(input);
  const json = serialize(d.content);
  return ctx.db.transaction(() => {
    const cur = getRow(ctx, id);
    if (!d.force && cur.revision !== d.revision) {
      throw conflict('REVISION_CONFLICT', 'El whiteboard se modificó en otra ventana');
    }
    const revision = cur.revision + 1;
    const updatedAt = nowIso();
    ctx.db.prepare('UPDATE whiteboards SET content_json = ?, revision = ?, updated_at = ? WHERE id = ?').run(json, revision, updatedAt, id);
    return { revision, updatedAt };
  })();
}

export function duplicateWhiteboard(ctx: Ctx, id: number): Whiteboard {
  const src = getRow(ctx, id);
  const name = `${src.name} (copia)`.slice(0, 120);
  const info = ctx.db
    .prepare('INSERT INTO whiteboards (owner_id, name, description, content_json) VALUES (?, ?, ?, ?)')
    .run(ctx.userId, name, src.description, src.content_json);
  return getWhiteboard(ctx, Number(info.lastInsertRowid));
}

export function deleteWhiteboard(ctx: Ctx, id: number): void {
  getRow(ctx, id);
  ctx.db.prepare('DELETE FROM whiteboards WHERE id = ?').run(id);
}

