import type { BoardConfig } from './types';

/**
 * Estados a los que se puede pasar desde `fromStatusId` según las transiciones del proyecto.
 * Sin transiciones definidas, todos. Incluye siempre el estado actual.
 * (Misma regla que `isTransitionAllowed` en el servidor.)
 */
export function allowedStatusIds(config: Pick<BoardConfig, 'statuses' | 'transitions'>, fromStatusId: number): Set<number> {
  if (config.transitions.length === 0) return new Set(config.statuses.map((s) => s.id));
  const allowed = new Set<number>([fromStatusId]);
  for (const t of config.transitions) {
    if (t.fromStatusId === null || t.fromStatusId === fromStatusId) allowed.add(t.toStatusId);
  }
  return allowed;
}
