import { ISSUE_TYPE_LABELS, PRIORITY_LABELS, searchQuerySchema, STATUS_CATEGORY_LABELS, type SearchQuery } from '@myworkflow/shared';
import { tr } from '../../i18n';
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
  r
    ? `${r.from ? tr('desde {date}', { date: formatDateOnly(r.from) }) : ''}${r.from && r.to ? ' ' : ''}${r.to ? tr('hasta {date}', { date: formatDateOnly(r.to) }) : ''}`
    : '';

const SPRINT_LABELS: Record<string, string> = { active: 'sprint activo', future: 'sprints futuros', closed: 'sprints cerrados', backlog: 'backlog' };
const DUE_LABELS = { overdue: 'vencidas', thisWeek: 'vencen esta semana', none: 'sin fecha límite' } as const;

/** Resumen legible de una consulta, p. ej. "Proyecto DEMO · Tipo: Bug · Responsable: yo". */
export function describeQuery(q: SearchQuery): string {
  const parts: string[] = [];
  if (q.projectKeys?.length) parts.push(tr('Proyecto {list}', { list: q.projectKeys.join(', ') }));
  if (q.types?.length) parts.push(tr('Tipo: {list}', { list: q.types.map((t) => tr(ISSUE_TYPE_LABELS[t])).join(', ') }));
  const st = [...(q.statusNames ?? []), ...(q.statusCategories ?? []).map((c) => tr(STATUS_CATEGORY_LABELS[c]))];
  if (st.length) parts.push(tr('Estado: {list}', { list: st.join(', ') }));
  if (q.priorities?.length) parts.push(tr('Prioridad: {list}', { list: q.priorities.map((p) => tr(PRIORITY_LABELS[p])).join(', ') }));
  if (q.assignee?.length)
    parts.push(
      tr('Responsable: {list}', { list: q.assignee.map((a) => (a === 'me' ? tr('yo') : a === 'unassigned' ? tr('sin asignar') : `#${a}`)).join(', ') })
    );
  if (q.sprint?.length) parts.push(tr('Sprint: {list}', { list: q.sprint.map((s) => (typeof s === 'number' ? `#${s}` : tr(SPRINT_LABELS[s]!))).join(', ') }));
  if (q.versions?.length) parts.push(tr('Versión: {list}', { list: q.versions.map((v) => (v === 'none' ? tr('sin versión') : `#${v}`)).join(', ') }));
  if (q.labels?.length) parts.push(tr('Etiquetas: {list}', { list: q.labels.join(', ') }));
  if (q.duePreset) parts.push(tr(DUE_LABELS[q.duePreset]));
  if (q.estimated != null) parts.push(q.estimated ? tr('con story points') : tr('sin estimar'));
  if (q.due) parts.push(tr('Vence {range}', { range: range(q.due) }));
  if (q.created) parts.push(tr('Creada {range}', { range: range(q.created) }));
  if (q.updated) parts.push(tr('Actualizada {range}', { range: range(q.updated) }));
  if (q.text) parts.push(tr('Texto «{text}»', { text: q.text }));
  return parts.join(' · ');
}
