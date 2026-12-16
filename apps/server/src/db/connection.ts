import fs from 'node:fs';
import path from 'node:path';
import Database from 'better-sqlite3';
import { migrate, migrateWithBackup, type MigrationResult } from './migrate';

export type DB = Database.Database;

/**
 * Abre (o crea) la base de datos y aplica las migraciones pendientes, sin copia previa: solo para
 * ':memory:' (tests) o archivos nuevos. Para una base de datos existente, `openDatabaseWithBackup`.
 */
export function openDatabase(file: string, migrationsDir?: string): DB {
  const db = connect(file);
  migrate(db, migrationsDir);
  return db;
}

/**
 * Abre (o crea) la base de datos y aplica las migraciones pendientes, guardando antes una copia en
 * `backups/` si ya tenía datos. Si la copia o una migración falla, cierra la base de datos y lanza el
 * error. `migrationsDir` permite a la app de escritorio indicar dónde están los .sql dentro del
 * paquete (por defecto, `src/db/migrations`).
 */
export async function openDatabaseWithBackup(file: string, migrationsDir?: string): Promise<MigrationResult & { db: DB }> {
  const db = connect(file);
  try {
    return { db, ...(await migrateWithBackup(db, migrationsDir)) };
  } catch (err) {
    db.close();
    throw err;
  }
}

function connect(file: string): DB {
  if (file !== ':memory:') {
    fs.mkdirSync(path.dirname(file), { recursive: true });
  }
  const db = new Database(file);
  db.pragma('journal_mode = WAL');
  db.pragma('foreign_keys = ON');
  db.pragma('busy_timeout = 5000');
  return db;
}
