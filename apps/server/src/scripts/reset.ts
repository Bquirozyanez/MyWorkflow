// Borra la base de datos y la vuelve a crear con el proyecto demo. ¡Elimina todos tus datos!
import fs from 'node:fs';
import { dbPath } from '../config';
import { openDatabase } from '../db/connection';
import { DEFAULT_USER_ID } from '../lib/context';
import { markInitialized, seedDemo } from '../seed/demo';

const file = dbPath();
for (const f of [file, `${file}-wal`, `${file}-shm`]) fs.rmSync(f, { force: true });
const db = openDatabase(file);
seedDemo({ db, userId: DEFAULT_USER_ID });
markInitialized(db);
db.close();
console.log(`[MyWorkflow] Base de datos reiniciada con datos demo: ${file}`);
