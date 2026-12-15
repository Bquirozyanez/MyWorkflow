import fs from 'node:fs';
import path from 'node:path';
import Database from 'better-sqlite3';

/** Error con un mensaje apto para mostrar al usuario (lo usa la app de escritorio). */
export class DatabaseFileError extends Error {}

const MIGRATION_FILE = /^\d{3}_.+\.sql$/;

/**
 * Comprueba que `file` es una base de datos de MyWorkflow que esta versión puede abrir
 * (no contiene migraciones desconocidas, es decir, no es de una versión más nueva).
 */
export function inspectDatabaseFile(file: string, migrationsDir: string): { projects: number; issues: number } {
  let src: Database.Database;
  try {
    src = new Database(file, { readonly: true, fileMustExist: true });
  } catch {
    throw new DatabaseFileError('No se pudo abrir el archivo.');
  }
  try {
    let tables: string[];
    try {
      tables = src.prepare("SELECT name FROM sqlite_master WHERE type = 'table'").pluck().all() as string[];
    } catch {
      throw new DatabaseFileError('El archivo no es una base de datos SQLite válida.');
    }
    if (!['schema_migrations', 'projects', 'issues'].every((t) => tables.includes(t))) {
      throw new DatabaseFileError('El archivo no es una base de datos de MyWorkflow.');
    }
    const known = new Set(fs.readdirSync(migrationsDir).filter((f) => MIGRATION_FILE.test(f)));
    const applied = src.prepare('SELECT name FROM schema_migrations').pluck().all() as string[];
    if (applied.some((name) => !known.has(name))) {
      throw new DatabaseFileError(
        'La base de datos es de una versión más nueva de MyWorkflow. Actualiza la aplicación antes de importarla.',
      );
    }
    const count = (table: string) => src.prepare(`SELECT COUNT(*) FROM ${table}`).pluck().get() as number;
    return { projects: count('projects'), issues: count('issues') };
  } finally {
    src.close();
  }
}

/**
 * Copia coherente de una base de datos con la API de backup de SQLite: incluye lo pendiente en el
 * WAL aunque otra aplicación la tenga abierta. `from` puede ser una ruta o una conexión abierta.
 * El destino se reemplaza (junto con sus -wal/-shm) solo cuando la copia ha terminado.
 */
export async function copyDatabase(from: string | Database.Database, to: string): Promise<void> {
  fs.mkdirSync(path.dirname(to), { recursive: true });
  const tmp = `${to}.tmp`;
  fs.rmSync(tmp, { force: true });
  const src = typeof from === 'string' ? new Database(from, { readonly: true, fileMustExist: true }) : from;
  try {
    await src.backup(tmp);
  } catch (err) {
    fs.rmSync(tmp, { force: true });
    throw err;
  } finally {
    if (typeof from === 'string') src.close();
  }
  for (const suffix of ['', '-wal', '-shm']) fs.rmSync(to + suffix, { force: true });
  fs.renameSync(tmp, to);
}
