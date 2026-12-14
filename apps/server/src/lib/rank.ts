import { generateKeyBetween, generateNKeysBetween } from 'fractional-indexing';
import type { DB } from '../db/connection';

/**
 * Orden manual de issues ("rank") con índices fraccionarios: cadenas que se comparan
 * byte a byte (orden BINARY de SQLite). Para ordenar en JS usa `compareRank`, nunca localeCompare.
 */
export const compareRank = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);

export function rankAfterLast(db: DB, projectId: number): string {
  const max = db.prepare('SELECT max(rank) FROM issues WHERE project_id = ?').pluck().get(projectId) as
    | string
    | null;
  return generateKeyBetween(max ?? null, null);
}

/** Reasigna ranks equiespaciados manteniendo el orden actual (raro: solo si los vecinos llegan desordenados). */
export function rebalanceRanks(db: DB, projectId: number) {
  const ids = db
    .prepare('SELECT id FROM issues WHERE project_id = ? ORDER BY rank, id')
    .pluck()
    .all(projectId) as number[];
  const keys = generateNKeysBetween(null, null, ids.length);
  const upd = db.prepare('UPDATE issues SET rank = ? WHERE id = ?');
  ids.forEach((id, i) => upd.run(keys[i], id));
}

/** Rank entre dos vecinos (cualquiera puede ser null = extremo). */
export function rankBetween(prev: string | null, next: string | null): string | null {
  if (prev && next && prev >= next) return null;
  return generateKeyBetween(prev, next);
}
