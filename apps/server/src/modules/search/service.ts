import { ISSUE_KEY_REGEX, PRIORITIES, searchQuerySchema, type Issue, type SearchQuery } from '@myworkflow/shared';
import type { DB } from '../../db/connection';
import { todayLocal, weekRange } from '../../lib/dates';
import { ISSUE_SELECT, mapIssue, type JoinedRow } from '../issues/service';
import { findProjectRowByKey } from '../projects/service';

export interface SearchContext {
  userId: number;
  /** Fecha local de hoy (YYYY-MM-DD); inyectable para tests. */
  today?: string;
}

const placeholders = (n: number) => Array(n).fill('?').join(',');
const escapeLike = (s: string) => s.replace(/[\\%_]/g, (c) => `\\${c}`);

/**
 * Traduce una SearchQuery a WHERE + ORDER BY. Función pura (salvo resolver claves de proyecto)
 * para poder testear cada criterio por separado.
 */
export function buildSearchSql(db: DB, rawQuery: SearchQuery, sctx: SearchContext) {
  const q = searchQuerySchema.parse(rawQuery);
  const today = sctx.today ?? todayLocal();
  const where: string[] = [];
  const params: unknown[] = [];
  const add = (sql: string, ...p: unknown[]) => {
    where.push(sql);
    params.push(...p);
  };

  if (q.projectKeys?.length) {
    const ids = q.projectKeys.map((k) => findProjectRowByKey(db, k)?.id).filter((x): x is number => x != null);
    if (!ids.length) add('0');
    else add(`i.project_id IN (${placeholders(ids.length)})`, ...ids);
  } else if (!q.issueIds) {
    add('p.archived_at IS NULL');
  }
  if (q.issueIds) {
    if (!q.issueIds.length) add('0');
    else add(`i.id IN (${placeholders(q.issueIds.length)})`, ...q.issueIds);
  }
  if (q.types?.length) add(`i.type IN (${placeholders(q.types.length)})`, ...q.types);
  if (q.priorities?.length) add(`i.priority IN (${placeholders(q.priorities.length)})`, ...q.priorities);
  if (q.labels?.length) {
    add(
      `EXISTS (SELECT 1 FROM issue_labels il JOIN labels l ON l.id = il.label_id
               WHERE il.issue_id = i.id AND l.name IN (${placeholders(q.labels.length)}))`,
      ...q.labels
    );
  }

  const statusOr: string[] = [];
  const statusParams: unknown[] = [];
  if (q.statusNames?.length) {
    statusOr.push(`lower(s.name) IN (${placeholders(q.statusNames.length)})`);
    statusParams.push(...q.statusNames.map((n) => n.toLowerCase()));
  }
  if (q.statusCategories?.length) {
    statusOr.push(`s.category IN (${placeholders(q.statusCategories.length)})`);
    statusParams.push(...q.statusCategories);
  }
  if (statusOr.length) add(`(${statusOr.join(' OR ')})`, ...statusParams);

  if (q.assignee?.length) {
    const or: string[] = [];
    const p: unknown[] = [];
    for (const a of q.assignee) {
      if (a === 'unassigned') or.push('i.assignee_id IS NULL');
      else {
        or.push('i.assignee_id = ?');
        p.push(a === 'me' ? sctx.userId : a);
      }
    }
    add(`(${or.join(' OR ')})`, ...p);
  }

  if (q.sprint?.length) {
    const or: string[] = [];
    const p: unknown[] = [];
    for (const v of q.sprint) {
      if (v === 'backlog') or.push(`(i.sprint_id IS NULL AND i.type NOT IN ('epic', 'subtask'))`);
      else if (typeof v === 'number') {
        or.push('i.sprint_id = ?');
        p.push(v);
      } else {
        or.push('sp.state = ?');
        p.push(v);
      }
    }
    add(`(${or.join(' OR ')})`, ...p);
  }

  // Fechas de creación/actualización: se comparan en hora local del equipo.
  const range = (col: string, r?: { from?: string; to?: string }) => {
    if (r?.from) add(`${col} >= ?`, r.from);
    if (r?.to) add(`${col} <= ?`, r.to);
  };
  range(`date(i.created_at, 'localtime')`, q.created);
  range(`date(i.updated_at, 'localtime')`, q.updated);
  range('i.due_date', q.due);
  if (q.duePreset === 'overdue') add(`(i.due_date < ? AND s.category <> 'done')`, today);
  if (q.duePreset === 'thisWeek') {
    const w = weekRange(today);
    add('i.due_date BETWEEN ? AND ?', w.from, w.to);
  }
  if (q.duePreset === 'none') add('i.due_date IS NULL');
  if (q.versions?.length) {
    const ids = q.versions.filter((v): v is number => typeof v === 'number');
    const or: string[] = [];
    if (ids.length) or.push(`i.fix_version_id IN (${placeholders(ids.length)})`);
    if (q.versions.includes('none')) or.push('i.fix_version_id IS NULL');
    add(`(${or.join(' OR ')})`, ...ids);
  }
  if (q.estimated === true) add('i.story_points IS NOT NULL');
  if (q.estimated === false) add('i.story_points IS NULL');

  const text = q.text?.trim();
  if (text) {
    const like = `%${escapeLike(text)}%`;
    const keyMatch = ISSUE_KEY_REGEX.exec(text.toUpperCase());
    if (keyMatch) add(`((p.key = ? AND i.number = ?) OR i.title LIKE ? ESCAPE '\\')`, keyMatch[1], Number(keyMatch[2]), like);
    else add(`(i.title LIKE ? ESCAPE '\\' OR i.description_html LIKE ? ESCAPE '\\' OR (p.key || '-' || i.number) LIKE ? ESCAPE '\\')`, like, like, like);
  }

  const dir = q.sort?.dir === 'desc' ? 'DESC' : 'ASC';
  const priorityOrder = `CASE i.priority ${PRIORITIES.map((p, idx) => `WHEN '${p}' THEN ${idx}`).join(' ')} END`;
  const orderBy: Record<string, string> = {
    rank: `i.rank ${dir}, i.id`,
    key: `p.key ${dir}, i.number ${dir}`,
    created: `i.created_at ${dir}`,
    updated: `i.updated_at ${dir}`,
    due: `i.due_date IS NULL, i.due_date ${dir}`,
    priority: `${priorityOrder} ${dir}, i.rank`,
    status: `CASE s.category WHEN 'todo' THEN 0 WHEN 'in_progress' THEN 1 ELSE 2 END ${dir}, s.name, i.rank`,
  };
  const order = orderBy[q.sort?.field ?? 'updated'] ?? orderBy.updated;
  const limit = q.limit ?? 500;
  return {
    sql: `${ISSUE_SELECT} WHERE ${where.length ? where.map((w) => `(${w})`).join(' AND ') : '1'} ORDER BY ${order} LIMIT ${limit}`,
    params,
  };
}

export function searchIssues(db: DB, query: SearchQuery, sctx: SearchContext): Issue[] {
  const { sql, params } = buildSearchSql(db, query, sctx);
  return (db.prepare(sql).all(...params) as JoinedRow[]).map(mapIssue);
}
