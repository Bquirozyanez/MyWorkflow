/**
 * Carta Gantt de las pizarras. Se guarda entera en el `data` de su nodo del lienzo.
 *
 * Filas (en el orden en que se ven):
 * - `task`: tarea libre con fechas, progreso, responsable (texto) y color.
 * - `milestone`: hito (una fecha, rombo).
 * - `group`: fila resumen; agrupa las filas con `group = id` que van detrás. Sus fechas y su
 *   progreso se calculan.
 * - `issue`: una issue real; sus fechas son las de la issue (mover la barra las cambia).
 *
 * Dependencias fin → inicio: entre dos filas de issue se guardan como enlaces «bloquea a» de la
 * propia issue (no en `deps`); el resto, en `deps` por id de fila.
 */
import type { BlockLink, Issue } from '@myworkflow/shared';
import { tr } from '../../../i18n';
import { todayDateOnly } from '../../../lib/format';
import { daysBetween, shiftDate } from '../../../lib/timeline';
import { newId } from '../model';

/** `label` y `short` en español: se traducen al pintar (`tr`). */
export const GANTT_SCALES = [
  { id: 'days', label: 'Días', short: 'Día', dayW: 32 },
  { id: 'weeks', label: 'Semanas', short: 'Sem', dayW: 16 },
  { id: 'months', label: 'Meses', short: 'Mes', dayW: 5 },
  { id: 'quarters', label: 'Trimestres', short: 'Tri', dayW: 2 },
] as const;
export type GanttScale = (typeof GANTT_SCALES)[number]['id'];

/** Colores de barra (nombres en español, se traducen al pintar): relleno suave, borde y progreso del mismo tono; el texto siempre en tinta. */
export const GANTT_COLORS = {
  blue: { bg: '#e3ecfd', border: '#7ea4ec', fill: '#2f6fe0' },
  teal: { bg: '#dcf3f1', border: '#6cc3bb', fill: '#18877d' },
  green: { bg: '#e2f3e5', border: '#7cc08a', fill: '#2f8a43' },
  orange: { bg: '#fdecdc', border: '#eda76a', fill: '#c8620d' },
  red: { bg: '#fde4e2', border: '#ec8d85', fill: '#c93a2f' },
  purple: { bg: '#eee7fb', border: '#a991e2', fill: '#6b47c9' },
  gray: { bg: '#eceff3', border: '#a9b2bf', fill: '#5d6878' },
} as const;
export type GanttColor = keyof typeof GANTT_COLORS;
export const GANTT_COLOR_LABELS: Record<GanttColor, string> = {
  blue: 'Azul',
  teal: 'Turquesa',
  green: 'Verde',
  orange: 'Naranja',
  red: 'Rojo',
  purple: 'Morado',
  gray: 'Gris',
};

interface RowBase {
  id: string;
  /** Grupo (fila `group`) al que pertenece. */
  group?: string;
}
export interface GanttTaskRow extends RowBase {
  kind: 'task';
  name: string;
  start: string;
  end: string;
  /** 0–100 */
  progress: number;
  assignee?: string;
  color?: GanttColor;
}
export interface GanttMilestoneRow extends RowBase {
  kind: 'milestone';
  name: string;
  date: string;
  color?: GanttColor;
}
export interface GanttGroupRow {
  id: string;
  kind: 'group';
  name: string;
  collapsed?: boolean;
  group?: undefined;
}
export interface GanttIssueRow extends RowBase {
  kind: 'issue';
  issueId: number;
  /** Clave en el momento de añadirla (para mostrar algo si la issue ya no existe). */
  issueKey?: string;
}
export type GanttRow = GanttTaskRow | GanttMilestoneRow | GanttGroupRow | GanttIssueRow;

export interface GanttDep {
  id: string;
  from: string;
  to: string;
}

/** Mantener la carta sincronizada con un proyecto o un filtro: las issues nuevas se añaden solas. */
export interface GanttSync {
  projectKey?: string;
  filterId?: number;
  /** Tipos del proyecto que se sincronizan (por defecto todos menos subtareas). */
  epicsOnly?: boolean;
  /** Issues quitadas a mano: no se vuelven a añadir. */
  excluded?: number[];
}

export interface GanttData extends Record<string, unknown> {
  title: string;
  scale: GanttScale;
  rows: GanttRow[];
  deps: GanttDep[];
  /** Proyecto cuyos sprints y versiones se muestran en la cabecera. */
  calendarProject?: string;
  sync?: GanttSync;
}

export const isGanttData = (d: unknown): d is GanttData => !!d && Array.isArray((d as GanttData).rows);

export function emptyGantt(title = tr('Carta Gantt')): GanttData {
  return { title, scale: 'weeks', rows: [], deps: [] };
}

export function newTask(name = tr('Nueva tarea'), start = todayDateOnly(), days = 5, extra: Partial<GanttTaskRow> = {}): GanttTaskRow {
  return { id: newId('t'), kind: 'task', name, start, end: shiftDate(start, days - 1), progress: 0, color: 'blue', ...extra };
}

// ---- Cálculos

export interface RowSpan {
  start: string;
  end: string;
  /** A la issue le falta una de las dos fechas (la barra se dibuja punteada). */
  partial?: boolean;
}
const DEFAULT_ISSUE_DAYS = 14;

/** Fechas de una fila (sin grupos). Las issues sin fechas no tienen barra. */
export function leafSpan(row: GanttRow, issues: Map<number, Issue>): RowSpan | null {
  if (row.kind === 'task') return row.end < row.start ? { start: row.start, end: row.start } : { start: row.start, end: row.end };
  if (row.kind === 'milestone') return { start: row.date, end: row.date };
  if (row.kind === 'issue') {
    const i = issues.get(row.issueId);
    if (!i) return null;
    if (i.startDate && i.dueDate) return { start: i.startDate, end: i.dueDate < i.startDate ? i.startDate : i.dueDate };
    if (i.startDate) return { start: i.startDate, end: shiftDate(i.startDate, DEFAULT_ISSUE_DAYS - 1), partial: true };
    if (i.dueDate) return { start: shiftDate(i.dueDate, -(DEFAULT_ISSUE_DAYS - 1)), end: i.dueDate, partial: true };
  }
  return null;
}

/** Progreso 0–1 de una fila hoja: libre = su %, issue = subtareas hechas o la categoría de estado. */
export function leafProgress(row: GanttRow, issues: Map<number, Issue>): number {
  if (row.kind === 'task') return Math.min(100, Math.max(0, row.progress)) / 100;
  if (row.kind === 'issue') {
    const i = issues.get(row.issueId);
    if (!i) return 0;
    if (i.status.category === 'done') return 1;
    if (i.subtaskCount > 0) return i.subtaskDoneCount / i.subtaskCount;
    return i.status.category === 'in_progress' ? 0.5 : 0;
  }
  return 0;
}

export interface ComputedRow {
  row: GanttRow;
  span: RowSpan | null;
  /** 0–1; los grupos, ponderado por duración. */
  progress: number;
  depth: number;
  /** Filas que agrupa (solo grupos). */
  childCount: number;
}

/** Calcula fechas y progreso de todas las filas, incluidos los grupos. */
export function computeRows(rows: GanttRow[], issues: Map<number, Issue>): Map<string, ComputedRow> {
  const out = new Map<string, ComputedRow>();
  const groupIds = new Set(rows.filter((r) => r.kind === 'group').map((r) => r.id));
  for (const r of rows) {
    if (r.kind === 'group') continue;
    out.set(r.id, { row: r, span: leafSpan(r, issues), progress: leafProgress(r, issues), depth: r.group && groupIds.has(r.group) ? 1 : 0, childCount: 0 });
  }
  for (const g of rows) {
    if (g.kind !== 'group') continue;
    const kids = rows.filter((r) => r.group === g.id).map((r) => out.get(r.id)!).filter(Boolean);
    let start: string | null = null;
    let end: string | null = null;
    let weight = 0;
    let done = 0;
    for (const k of kids) {
      if (!k.span) continue;
      if (!start || k.span.start < start) start = k.span.start;
      if (!end || k.span.end > end) end = k.span.end;
      if (k.row.kind === 'milestone') continue;
      const w = daysBetween(k.span.start, k.span.end) + 1;
      weight += w;
      done += w * k.progress;
    }
    out.set(g.id, { row: g, span: start && end ? { start, end } : null, progress: weight ? done / weight : 0, depth: 0, childCount: kids.length });
  }
  return out;
}

/** Filas visibles en orden (las de un grupo plegado se ocultan; los huérfanos pierden el grupo). */
export function visibleRows(rows: GanttRow[]): GanttRow[] {
  const groups = new Map(rows.filter((r): r is GanttGroupRow => r.kind === 'group').map((g) => [g.id, g]));
  return rows.filter((r) => !(r.group && groups.get(r.group)?.collapsed));
}

/**
 * Ordena para que cada fila de un grupo vaya justo detrás de su grupo (conservando el orden
 * relativo). Se aplica tras cualquier cambio de grupo.
 */
export function normalizeRows(rows: GanttRow[]): GanttRow[] {
  const groupIds = new Set(rows.filter((r) => r.kind === 'group').map((r) => r.id));
  const clean = rows.map((r) => (r.kind !== 'group' && r.group && !groupIds.has(r.group) ? { ...r, group: undefined } : r));
  const out: GanttRow[] = [];
  for (const r of clean) {
    if (r.kind === 'group') {
      out.push(r, ...clean.filter((k) => k.group === r.id));
    } else if (!r.group) out.push(r);
  }
  return out;
}

/** Una dependencia dibujada: entre filas (`deps`) o un enlace «bloquea a» entre issues. */
export interface DrawnDep {
  key: string;
  from: string;
  to: string;
  /** La tarea que depende empieza antes de que termine la que la bloquea. */
  violated: boolean;
  dep?: GanttDep;
  link?: BlockLink;
}

export function drawnDeps(data: GanttData, computed: Map<string, ComputedRow>, links: BlockLink[]): DrawnDep[] {
  const byIssue = new Map<number, string>();
  for (const r of data.rows) if (r.kind === 'issue' && !byIssue.has(r.issueId)) byIssue.set(r.issueId, r.id);
  const violated = (from: string, to: string) => {
    const a = computed.get(from)?.span;
    const b = computed.get(to)?.span;
    return !!a && !!b && b.start <= a.end;
  };
  const out: DrawnDep[] = [];
  for (const d of data.deps) {
    if (!computed.has(d.from) || !computed.has(d.to)) continue;
    out.push({ key: d.id, from: d.from, to: d.to, violated: violated(d.from, d.to), dep: d });
  }
  for (const l of links) {
    const from = byIssue.get(l.sourceId);
    const to = byIssue.get(l.targetId);
    if (from && to) out.push({ key: `l${l.id}`, from, to, violated: violated(from, to), link: l });
  }
  return out;
}

/** Ids de issue de una carta (para cargarlas de una vez). */
export const ganttIssueIds = (data: GanttData) => data.rows.flatMap((r) => (r.kind === 'issue' && r.issueId > 0 ? [r.issueId] : []));

/** Añade filas de issue que aún no estén (al final, o al final del grupo indicado). */
export function addIssueRows(data: GanttData, issues: { id: number; key: string }[], group?: string): GanttData {
  const present = new Set(ganttIssueIds(data));
  const fresh = issues.filter((i) => !present.has(i.id));
  if (!fresh.length) return data;
  const rows: GanttRow[] = [...data.rows, ...fresh.map((i) => ({ id: newId('r'), kind: 'issue' as const, issueId: i.id, issueKey: i.key, group }))];
  return { ...data, rows: normalizeRows(rows) };
}

/** Quita una fila y sus dependencias; un grupo deja sueltas sus filas. Las issues sincronizadas se excluyen. */
export function removeRow(data: GanttData, id: string): GanttData {
  const row = data.rows.find((r) => r.id === id);
  if (!row) return data;
  const rows = data.rows.filter((r) => r.id !== id).map((r) => (r.group === id ? { ...r, group: undefined } : r));
  const sync =
    row.kind === 'issue' && data.sync ? { ...data.sync, excluded: [...new Set([...(data.sync.excluded ?? []), row.issueId])] } : data.sync;
  return { ...data, rows: normalizeRows(rows), deps: data.deps.filter((d) => d.from !== id && d.to !== id), sync };
}

/** Mueve una fila (con su contenido si es un grupo) un puesto arriba o abajo entre sus hermanas. */
export function moveRow(data: GanttData, id: string, dir: -1 | 1): GanttData {
  const row = data.rows.find((r) => r.id === id);
  if (!row) return data;
  // Bloques: un grupo con sus filas o una fila suelta; dentro de un grupo, cada fila es un bloque.
  const siblings = (r: GanttRow) => (row.group ? r.group === row.group : !r.group);
  const blocks: GanttRow[][] = [];
  for (const r of data.rows) {
    if (!siblings(r)) continue;
    blocks.push(r.kind === 'group' ? [r, ...data.rows.filter((k) => k.group === r.id)] : [r]);
  }
  const i = blocks.findIndex((b) => b[0]!.id === id);
  const j = i + dir;
  if (i < 0 || j < 0 || j >= blocks.length) return data;
  [blocks[i], blocks[j]] = [blocks[j]!, blocks[i]!];
  let rows: GanttRow[];
  if (row.group) {
    const groupIdx = data.rows.findIndex((r) => r.id === row.group);
    const before = data.rows.slice(0, groupIdx + 1);
    const after = data.rows.slice(groupIdx + 1).filter((r) => r.group !== row.group);
    rows = [...before, ...blocks.flat(), ...after];
  } else rows = blocks.flat();
  return { ...data, rows: normalizeRows(rows) };
}

/** Campos editables de una fila (cada tipo usa los suyos). */
export type RowPatch = Partial<{
  name: string;
  start: string;
  end: string;
  date: string;
  progress: number;
  assignee: string;
  color: GanttColor;
  group: string | undefined;
  collapsed: boolean;
}>;

export function updateRow(data: GanttData, id: string, patch: RowPatch): GanttData {
  const rows = data.rows.map((r) => (r.id === id ? ({ ...r, ...patch } as GanttRow) : r));
  return { ...data, rows: 'group' in patch ? normalizeRows(rows) : rows };
}

/** Inserta una fila nueva detrás de `afterId` (en su mismo grupo) o al final. */
export function insertRow(data: GanttData, row: GanttRow, afterId?: string): GanttData {
  const after = afterId ? data.rows.find((r) => r.id === afterId) : undefined;
  let placed: GanttRow = row;
  if (after && row.kind !== 'group') placed = { ...row, group: after.kind === 'group' ? after.id : after.group };
  const rows = [...data.rows];
  const idx = after ? rows.findIndex((r) => r.id === after.id) : -1;
  if (idx >= 0) {
    // Tras un grupo: al final de sus filas.
    let at = idx + 1;
    if (after!.kind === 'group') while (at < rows.length && rows[at]!.group === after!.id) at++;
    rows.splice(at, 0, placed);
  } else rows.push(placed);
  return { ...data, rows: normalizeRows(rows) };
}
