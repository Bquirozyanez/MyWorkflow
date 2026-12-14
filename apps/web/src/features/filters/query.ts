import { ISSUE_TYPE_LABELS, PRIORITY_LABELS, searchQuerySchema, STATUS_CATEGORY_LABELS, type SearchQuery } from '@myworkflow/shared';
import { formatDateOnly } from '../../lib/format';

export const DEFAULT_SORT: NonNullable<SearchQuery['sort']> = { field: 'updated', dir: 'desc' };

/** Quita listas vacías, textos vacíos y rangos sin extremos para que dos consultas equivalentes sean iguales. */
export function normalizeQuery(q: SearchQuery): SearchQuery {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(q)) {
    if (v == null) continue;
    if (Array.isArray(v) && v.length === 0) continue;
    if (typeof v === 'string' && v.trim() === '') continue;
    if (typeof v === 'object' && !Array.isArray(v) && k !== 'sort') {
      const r = v as { from?: string; to?: string };
      if (!r.from && !r.to) continue;
      out[k] = { ...(r.from ? { from: r.from } : {}), ...(r.to ? { to: r.to } : {}) };
      continue;
    }
    out[k] = v;
  }
  return out as SearchQuery;
}

const stable = (q: SearchQuery) => JSON.stringify(normalizeQuery(q), Object.keys(normalizeQuery(q)).sort());
export const sameQuery = (a: SearchQuery, b: SearchQuery) => stable(a) === stable(b);

export const encodeQuery = (q: SearchQuery) => JSON.stringify(normalizeQuery(q));

/** Lee la consulta de la URL; si no es válida, devuelve una vacía. */
export function decodeQuery(raw: string | null): SearchQuery {
  if (!raw) return {};
  try {
    return normalizeQuery(searchQuerySchema.parse(JSON.parse(raw)));
  } catch {
    return {};
  }
}

const range = (r?: { from?: string; to?: string }) =>
  r ? `${r.from ? `desde ${formatDateOnly(r.from)}` : ''}${r.from && r.to ? ' ' : ''}${r.to ? `hasta ${formatDateOnly(r.to)}` : ''}` : '';

const SPRINT_LABELS: Record<string, string> = { active: 'sprint activo', future: 'sprints futuros', closed: 'sprints cerrados', backlog: 'backlog' };
const DUE_LABELS = { overdue: 'vencidas', thisWeek: 'vencen esta semana', none: 'sin fecha límite' } as const;

/** Resumen legible de una consulta, p. ej. "Proyecto DEMO · Tipo: Bug · Responsable: yo". */
export function describeQuery(q: SearchQuery): string {
  const parts: string[] = [];
  if (q.projectKeys?.length) parts.push(`Proyecto ${q.projectKeys.join(', ')}`);
  if (q.types?.length) parts.push(`Tipo: ${q.types.map((t) => ISSUE_TYPE_LABELS[t]).join(', ')}`);
  const st = [...(q.statusNames ?? []), ...(q.statusCategories ?? []).map((c) => STATUS_CATEGORY_LABELS[c])];
  if (st.length) parts.push(`Estado: ${st.join(', ')}`);
  if (q.priorities?.length) parts.push(`Prioridad: ${q.priorities.map((p) => PRIORITY_LABELS[p]).join(', ')}`);
  if (q.assignee?.length)
    parts.push(`Responsable: ${q.assignee.map((a) => (a === 'me' ? 'yo' : a === 'unassigned' ? 'sin asignar' : `#${a}`)).join(', ')}`);
  if (q.sprint?.length) parts.push(`Sprint: ${q.sprint.map((s) => (typeof s === 'number' ? `#${s}` : SPRINT_LABELS[s])).join(', ')}`);
  if (q.versions?.length) parts.push(`Versión: ${q.versions.map((v) => (v === 'none' ? 'sin versión' : `#${v}`)).join(', ')}`);
  if (q.labels?.length) parts.push(`Etiquetas: ${q.labels.join(', ')}`);
  if (q.duePreset) parts.push(DUE_LABELS[q.duePreset]);
  if (q.estimated != null) parts.push(q.estimated ? 'con story points' : 'sin estimar');
  if (q.due) parts.push(`Vence ${range(q.due)}`);
  if (q.created) parts.push(`Creada ${range(q.created)}`);
  if (q.updated) parts.push(`Actualizada ${range(q.updated)}`);
  if (q.text) parts.push(`Texto «${q.text}»`);
  return parts.join(' · ');
}
