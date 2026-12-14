// Añade el proyecto demo a la base de datos actual (si no existe ya un proyecto DEMO).
import { dbPath } from '../config';
import { openDatabase } from '../db/connection';
import { DEFAULT_USER_ID } from '../lib/context';
import { findProjectRowByKey } from '../modules/projects/service';
import { seedDemo } from '../seed/demo';

const db = openDatabase(dbPath());
if (findProjectRowByKey(db, 'DEMO')) {
  console.log('[MyWorkflow] El proyecto DEMO ya existe. Usa `npm run db:reset` para empezar de cero.');
} else {
  seedDemo({ db, userId: DEFAULT_USER_ID });
  console.log('[MyWorkflow] Proyecto demo creado.');
}
db.close();
