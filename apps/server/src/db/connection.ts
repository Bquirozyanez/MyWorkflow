import fs from 'node:fs';
import path from 'node:path';
import Database from 'better-sqlite3';
import { migrate } from './migrate';

export type DB = Database.Database;

/**
 * Abre (o crea) la base de datos y aplica las migraciones pendientes.
 * Usa ':memory:' en los tests. `migrationsDir` permite a la app de escritorio indicar dónde están
 * los .sql dentro del paquete (por defecto, `src/db/migrations`).
 */
export function openDatabase(file: string, migrationsDir?: string): DB {
  if (file !== ':memory:') {
    fs.mkdirSync(path.dirname(file), { recursive: true });
  }
  const db = new Database(file);
  db.pragma('journal_mode = WAL');
  db.pragma('foreign_keys = ON');
  db.pragma('busy_timeout = 5000');
  migrate(db, migrationsDir);
  return db;
}
