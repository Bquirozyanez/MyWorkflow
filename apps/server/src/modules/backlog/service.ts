import type { BacklogData } from '@myworkflow/shared';
import type { DB } from '../../db/connection';
import { ISSUE_SELECT, mapIssue, type JoinedRow } from '../issues/service';
import { listSprints } from '../sprints/service';

/**
 * Datos de la vista Backlog: sprints abiertos y las issues planificables (sin épicas ni subtareas)
 * que están en esos sprints o en el backlog sin terminar. Ordenadas por rank.
 */
export function getBacklog(db: DB, projectId: number): BacklogData {
  const sprints = listSprints(db, projectId);
  const rows = db
    .prepare(
      `${ISSUE_SELECT}
       WHERE i.project_id = ? AND i.type NOT IN ('epic', 'subtask')
         AND ((i.sprint_id IS NULL AND s.category <> 'done') OR sp.state IN ('active', 'future'))
       ORDER BY i.rank, i.id`
    )
    .all(projectId) as JoinedRow[];
  return { sprints, issues: rows.map(mapIssue) };
}
