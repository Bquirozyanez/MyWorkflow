import {
  createColumnSchema,
  createStatusSchema,
  reorderSchema,
  setTransitionsSchema,
  updateColumnSchema,
  updateStatusSchema,
  type BoardColumn,
  type BoardConfig,
  type Status,
  type StatusCategory,
  type Transition,
} from '@myworkflow/shared';
import { z } from 'zod';
import type { DB } from '../../db/connection';
import { badRequest, conflict, notFound } from '../../lib/errors';
import type { Lang } from '../../lib/i18n';

interface StatusRow {
  id: number;
  project_id: number;
  name: string;
  category: StatusCategory;
  position: number;
  column_id: number | null;
}
interface ColumnRow {
  id: number;
  project_id: number;
  name: string;
  position: number;
  wip_limit: number | null;
}
interface TransitionRow {
  id: number;
  project_id: number;
  from_status_id: number | null;
  to_status_id: number;
  name: string;
}

const mapStatus = (r: StatusRow): Status => ({
  id: r.id,
  projectId: r.project_id,
  name: r.name,
  category: r.category,
  position: r.position,
  columnId: r.column_id,
});
const mapColumn = (r: ColumnRow): BoardColumn => ({
  id: r.id,
  projectId: r.project_id,
  name: r.name,
  position: r.position,
  wipLimit: r.wip_limit,
});
const mapTransition = (r: TransitionRow): Transition => ({
  id: r.id,
  projectId: r.project_id,
  fromStatusId: r.from_status_id,
  toStatusId: r.to_status_id,
  name: r.name,
});

/** Workflow por defecto de un proyecto nuevo: 4 estados, cada uno en su columna. */
export const DEFAULT_WORKFLOW: { name: string; category: StatusCategory }[] = [
  { name: 'Por hacer', category: 'todo' },
  { name: 'En curso', category: 'in_progress' },
  { name: 'En revisión', category: 'in_progress' },
  { name: 'Hecho', category: 'done' },
];

/** El mismo workflow en inglés (proyectos creados con la interfaz en inglés). */
export const DEFAULT_WORKFLOW_EN: { name: string; category: StatusCategory }[] = [
  { name: 'To Do', category: 'todo' },
  { name: 'In Progress', category: 'in_progress' },
  { name: 'In Review', category: 'in_progress' },
  { name: 'Done', category: 'done' },
];

export function createDefaultWorkflow(db: DB, projectId: number, lang?: Lang) {
  const insCol = db.prepare('INSERT INTO board_columns (project_id, name, position) VALUES (?, ?, ?)');
  const insStatus = db.prepare(
    'INSERT INTO statuses (project_id, name, category, position, column_id) VALUES (?, ?, ?, ?, ?)'
  );
  (lang === 'en' ? DEFAULT_WORKFLOW_EN : DEFAULT_WORKFLOW).forEach((s, i) => {
    const col = insCol.run(projectId, s.name, i);
    insStatus.run(projectId, s.name, s.category, i, col.lastInsertRowid);
  });
}

export function getStatusRow(db: DB, id: number): StatusRow {
  const row = db.prepare('SELECT * FROM statuses WHERE id = ?').get(id) as StatusRow | undefined;
  if (!row) throw notFound('Estado');
  return row;
}

export function listStatuses(db: DB, projectId: number): Status[] {
  return (
    db.prepare('SELECT * FROM statuses WHERE project_id = ? ORDER BY position, id').all(projectId) as StatusRow[]
  ).map(mapStatus);
}

/** Estado inicial de una issue nueva: el primero de categoría "todo" (o el primero a secas). */
export function defaultStatusId(db: DB, projectId: number): number {
  const id = db
    .prepare(
      `SELECT id FROM statuses WHERE project_id = ?
       ORDER BY CASE category WHEN 'todo' THEN 0 ELSE 1 END, position, id LIMIT 1`
    )
    .pluck()
    .get(projectId) as number | undefined;
  if (!id) throw badRequest('El proyecto no tiene estados');
  return id;
}

export function getBoardConfig(db: DB, projectId: number): BoardConfig {
  const columns = (
    db.prepare('SELECT * FROM board_columns WHERE project_id = ? ORDER BY position, id').all(projectId) as ColumnRow[]
  ).map(mapColumn);
  const transitions = (
    db.prepare('SELECT * FROM transitions WHERE project_id = ? ORDER BY id').all(projectId) as TransitionRow[]
  ).map(mapTransition);
  return { columns, statuses: listStatuses(db, projectId), transitions };
}

/**
 * ¿Se permite pasar de `from` a `to`? Sin transiciones definidas en el proyecto, todo está permitido.
 * Una transición con from_status_id NULL significa "desde cualquier estado".
 */
export function isTransitionAllowed(db: DB, projectId: number, fromStatusId: number, toStatusId: number): boolean {
  if (fromStatusId === toStatusId) return true;
  const total = db.prepare('SELECT count(*) FROM transitions WHERE project_id = ?').pluck().get(projectId) as number;
  if (total === 0) return true;
  const match = db
    .prepare(
      `SELECT 1 FROM transitions
       WHERE project_id = ? AND to_status_id = ? AND (from_status_id IS NULL OR from_status_id = ?)
       LIMIT 1`
    )
    .get(projectId, toStatusId, fromStatusId);
  return !!match;
}

// ---- Columnas ----------------------------------------------------------------

function getColumnRow(db: DB, id: number): ColumnRow {
  const row = db.prepare('SELECT * FROM board_columns WHERE id = ?').get(id) as ColumnRow | undefined;
  if (!row) throw notFound('Columna');
  return row;
}

export function createColumn(db: DB, projectId: number, input: unknown): BoardColumn {
  const data = createColumnSchema.parse(input);
  const pos = db
    .prepare('SELECT coalesce(max(position), -1) + 1 FROM board_columns WHERE project_id = ?')
    .pluck()
    .get(projectId) as number;
  const info = db
    .prepare('INSERT INTO board_columns (project_id, name, position) VALUES (?, ?, ?)')
    .run(projectId, data.name, pos);
  return mapColumn(getColumnRow(db, Number(info.lastInsertRowid)));
}

export function updateColumn(db: DB, id: number, input: unknown): BoardColumn {
  const data = updateColumnSchema.parse(input);
  const row = getColumnRow(db, id);
  db.prepare('UPDATE board_columns SET name = ?, wip_limit = ? WHERE id = ?').run(
    data.name ?? row.name,
    data.wipLimit === undefined ? row.wip_limit : data.wipLimit,
    id
  );
  return mapColumn(getColumnRow(db, id));
}

export function deleteColumn(db: DB, id: number) {
  const row = getColumnRow(db, id);
  const count = db.prepare('SELECT count(*) FROM board_columns WHERE project_id = ?').pluck().get(row.project_id) as number;
  if (count <= 1) throw conflict('LAST_COLUMN', 'El board necesita al menos una columna');
  // Los estados de la columna quedan "sin asignar" (ON DELETE SET NULL).
  db.prepare('DELETE FROM board_columns WHERE id = ?').run(id);
}

export function reorderColumns(db: DB, projectId: number, input: unknown) {
  const { ids } = reorderSchema.parse(input);
  const existing = db.prepare('SELECT id FROM board_columns WHERE project_id = ?').pluck().all(projectId) as number[];
  if (ids.length !== existing.length || !existing.every((id) => ids.includes(id))) {
    throw badRequest('La lista de columnas no coincide con las del proyecto');
  }
  const upd = db.prepare('UPDATE board_columns SET position = ? WHERE id = ?');
  db.transaction(() => ids.forEach((id, i) => upd.run(i, id)))();
}

// ---- Estados -----------------------------------------------------------------

function assertColumnInProject(db: DB, columnId: number | null | undefined, projectId: number) {
  if (columnId == null) return;
  const col = getColumnRow(db, columnId);
  if (col.project_id !== projectId) throw badRequest('La columna no pertenece al proyecto');
}

function assertStatusNameFree(db: DB, projectId: number, name: string, exceptId?: number) {
  const other = db
    .prepare('SELECT id FROM statuses WHERE project_id = ? AND lower(name) = lower(?)')
    .pluck()
    .get(projectId, name) as number | undefined;
  if (other && other !== exceptId) throw conflict('STATUS_NAME_TAKEN', `Ya existe el estado "${name}"`);
}

export function createStatus(db: DB, projectId: number, input: unknown): Status {
  const data = createStatusSchema.parse(input);
  assertColumnInProject(db, data.columnId, projectId);
  assertStatusNameFree(db, projectId, data.name);
  const pos = db
    .prepare('SELECT coalesce(max(position), -1) + 1 FROM statuses WHERE project_id = ?')
    .pluck()
    .get(projectId) as number;
  const info = db
    .prepare('INSERT INTO statuses (project_id, name, category, position, column_id) VALUES (?, ?, ?, ?, ?)')
    .run(projectId, data.name, data.category, pos, data.columnId ?? null);
  return mapStatus(getStatusRow(db, Number(info.lastInsertRowid)));
}

export function updateStatus(db: DB, id: number, input: unknown): Status {
  const data = updateStatusSchema.parse(input);
  const row = getStatusRow(db, id);
  assertColumnInProject(db, data.columnId, row.project_id);
  if (data.name) assertStatusNameFree(db, row.project_id, data.name, id);
  db.prepare('UPDATE statuses SET name = ?, category = ?, column_id = ? WHERE id = ?').run(
    data.name ?? row.name,
    data.category ?? row.category,
    data.columnId === undefined ? row.column_id : data.columnId,
    id
  );
  return mapStatus(getStatusRow(db, id));
}

export const deleteStatusQuery = z.object({ moveTo: z.coerce.number().int().positive().optional() });

/**
 * Borra un estado. Si hay issues en él hay que indicar `moveTo` (otro estado del mismo proyecto);
 * el movimiento se hace con `moveIssuesToStatus` para que quede en el historial.
 */
export function deleteStatus(
  db: DB,
  id: number,
  moveTo: number | undefined,
  moveIssuesToStatus: (issueIds: number[], toStatusId: number) => void
) {
  const row = getStatusRow(db, id);
  const remaining = db.prepare('SELECT count(*) FROM statuses WHERE project_id = ?').pluck().get(row.project_id) as number;
  if (remaining <= 1) throw conflict('LAST_STATUS', 'El proyecto necesita al menos un estado');
  const issueIds = db.prepare('SELECT id FROM issues WHERE status_id = ?').pluck().all(id) as number[];
  db.transaction(() => {
    if (issueIds.length) {
      if (!moveTo || moveTo === id) {
        throw conflict('STATUS_IN_USE', `Hay ${issueIds.length} issues en este estado: elige a qué estado moverlas`);
      }
      const target = getStatusRow(db, moveTo);
      if (target.project_id !== row.project_id) throw badRequest('El estado destino no pertenece al proyecto');
      moveIssuesToStatus(issueIds, moveTo);
    }
    db.prepare('DELETE FROM statuses WHERE id = ?').run(id);
  })();
}

// ---- Transiciones -------------------------------------------------------------

/**
 * Reemplaza el conjunto de transiciones del proyecto. Lista vacía = sin restricciones.
 * Se eliminan duplicados y transiciones de un estado a sí mismo.
 */
export function setTransitions(db: DB, projectId: number, input: unknown): BoardConfig {
  const { transitions } = setTransitionsSchema.parse(input);
  const own = new Set(db.prepare('SELECT id FROM statuses WHERE project_id = ?').pluck().all(projectId) as number[]);
  const seen = new Set<string>();
  const rows: { from: number | null; to: number; name: string }[] = [];
  for (const t of transitions) {
    if (!own.has(t.toStatusId) || (t.fromStatusId != null && !own.has(t.fromStatusId))) {
      throw badRequest('Todas las transiciones deben usar estados del proyecto');
    }
    if (t.fromStatusId === t.toStatusId) continue;
    const k = `${t.fromStatusId ?? '*'}>${t.toStatusId}`;
    if (seen.has(k)) continue;
    seen.add(k);
    rows.push({ from: t.fromStatusId, to: t.toStatusId, name: t.name ?? '' });
  }
  db.transaction(() => {
    db.prepare('DELETE FROM transitions WHERE project_id = ?').run(projectId);
    const ins = db.prepare('INSERT INTO transitions (project_id, from_status_id, to_status_id, name) VALUES (?, ?, ?, ?)');
    for (const r of rows) ins.run(projectId, r.from, r.to, r.name);
  })();
  return getBoardConfig(db, projectId);
}
