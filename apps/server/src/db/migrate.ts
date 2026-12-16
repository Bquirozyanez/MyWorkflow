import fs from 'node:fs';
import path from 'node:path';
import type Database from 'better-sqlite3';
import { config } from '../config';
import { createAutoBackup, MIGRATION_FILE, pruneAutoBackups } from './backup';

export interface MigrationResult {
  /** Migraciones aplicadas en esta llamada. */
  applied: string[];
  /** Copia automática creada antes de migrar, o null si no hacía falta. */
  backupPath: string | null;
}

/**
 * Runner de migraciones mínimo: aplica en orden los archivos NNN_nombre.sql
 * que aún no figuran en schema_migrations. Cada archivo va en su propia transacción.
 * No hace copia previa: para bases de datos con datos del usuario, usar `migrateWithBackup`.
 */
export function migrate(db: Database.Database, dir = config.migrationsDir): string[] {
  db.exec(`CREATE TABLE IF NOT EXISTS schema_migrations (
    name TEXT PRIMARY KEY,
    applied_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
  )`);

  const ran: string[] = [];
  for (const file of pendingMigrations(dir, appliedMigrations(db))) {
    const sql = fs.readFileSync(path.join(dir, file), 'utf8');
    db.transaction(() => {
      db.exec(sql);
      db.prepare('INSERT INTO schema_migrations (name) VALUES (?)').run(file);
    })();
    ran.push(file);
  }
  return ran;
}

/**
 * Como `migrate`, pero si la base de datos es un archivo que ya tenía migraciones y hay alguna
 * pendiente, antes guarda una copia en `backups/` (ver `createAutoBackup`). Si la copia falla, lanza
 * el error sin migrar. Las copias antiguas solo se borran cuando la migración ha terminado bien.
 * Es asíncrona porque la API de backup de SQLite lo es.
 */
export async function migrateWithBackup(db: Database.Database, dir = config.migrationsDir): Promise<MigrationResult> {
  const last = db.memory ? undefined : appliedMigrations(db).at(-1);
  const needsBackup = last !== undefined && pendingMigrations(dir, appliedMigrations(db)).length > 0;
  const backupPath = needsBackup ? await createAutoBackup(db, last) : null;
  const applied = migrate(db, dir);
  if (backupPath) pruneAutoBackups(db.name, backupPath);
  return { applied, backupPath };
}

/** Migraciones ya aplicadas, en orden; vacío si la base de datos es nueva. */
function appliedMigrations(db: Database.Database): string[] {
  const exists = db.prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'schema_migrations'").get();
  return exists ? (db.prepare('SELECT name FROM schema_migrations ORDER BY name').pluck().all() as string[]) : [];
}

function pendingMigrations(dir: string, applied: string[]): string[] {
  const done = new Set(applied);
  return fs
    .readdirSync(dir)
    .filter((f) => MIGRATION_FILE.test(f) && !done.has(f))
    .sort();
}
