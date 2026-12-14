import type { Ctx } from './context';
import { nowIso } from './time';

/** Añade una entrada legible al historial de una issue. */
export function addHistory(ctx: Ctx, issueId: number, field: string, oldValue: string | null, newValue: string | null) {
  ctx.db
    .prepare('INSERT INTO issue_history (issue_id, actor_id, field, old_value, new_value, created_at) VALUES (?, ?, ?, ?, ?, ?)')
    .run(issueId, ctx.userId, field, oldValue, newValue, nowIso());
}
