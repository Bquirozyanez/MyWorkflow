// Añade el proyecto demo a la base de datos actual (si no existe ya un proyecto DEMO).
import { dbPath } from '../config';
import { openDatabaseWithBackup } from '../db/connection';
import { DEFAULT_USER_ID } from '../lib/context';
import { findProjectRowByKey } from '../modules/projects/service';
import { seedDemo } from '../seed/demo';

const { db, backupPath } = await openDatabaseWithBackup(dbPath());
if (backupPath) console.log(`[MyWorkflow] Se actualizó la base de datos. Se guardó una copia previa en ${backupPath}`);
if (findProjectRowByKey(db, 'DEMO')) {
  console.log('[MyWorkflow] El proyecto DEMO ya existe. Usa `npm run db:reset` para empezar de cero.');
} else {
  seedDemo({ db, userId: DEFAULT_USER_ID });
  console.log('[MyWorkflow] Proyecto demo creado.');
}
db.close();
