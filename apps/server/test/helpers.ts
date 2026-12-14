import { openDatabase, type DB } from '../src/db/connection';
import { DEFAULT_USER_ID, type Ctx } from '../src/lib/context';
import { createProject } from '../src/modules/projects/service';
import { listStatuses } from '../src/modules/workflow/service';

/** Base de datos en memoria con migraciones aplicadas y el usuario por defecto. */
export function makeCtx(): Ctx & { db: DB } {
  return { db: openDatabase(':memory:'), userId: DEFAULT_USER_ID };
}

export function makeProject(ctx: Ctx, key = 'WEB') {
  const project = createProject(ctx, { key, name: `Proyecto ${key}` });
  const statuses = Object.fromEntries(listStatuses(ctx.db, project.id).map((s) => [s.name, s.id])) as Record<
    'Por hacer' | 'En curso' | 'En revisión' | 'Hecho',
    number
  >;
  return { project, statuses };
}
