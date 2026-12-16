import fs from 'node:fs';
import path from 'node:path';
import Database from 'better-sqlite3';

/** Error con un mensaje apto para mostrar al usuario (lo usa la app de escritorio). */
export class DatabaseFileError extends Error {}

/** Nombre de un archivo de migración: `NNN_nombre.sql`. */
export const MIGRATION_FILE = /^\d{3}_.+\.sql$/;

/** Copias automáticas (previas a una migración) que se conservan; las más antiguas se borran. */
export const AUTO_BACKUPS_KEPT = 5;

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
 * El destino se reemplaza (junto con sus -wal/-shm) solo cuando la copia ha terminado. La copia queda
 * sin modo WAL: es un único archivo que se puede leer sin crear `-wal`/`-shm` a su lado.
 */
export async function copyDatabase(from: string | Database.Database, to: string): Promise<void> {
  fs.mkdirSync(path.dirname(to), { recursive: true });
  const tmp = `${to}.tmp`;
  fs.rmSync(tmp, { force: true });
  const src = typeof from === 'string' ? new Database(from, { readonly: true, fileMustExist: true }) : from;
  try {
    await src.backup(tmp);
    const copy = new Database(tmp);
    try {
      copy.pragma('journal_mode = DELETE');
    } finally {
      copy.close();
    }
  } catch (err) {
    for (const suffix of ['', '-wal', '-shm']) fs.rmSync(tmp + suffix, { force: true });
    throw err;
  } finally {
    if (typeof from === 'string') src.close();
  }
  for (const suffix of ['', '-wal', '-shm']) fs.rmSync(to + suffix, { force: true });
  fs.renameSync(tmp, to);
}

// ─── Copias automáticas antes de migrar ───────────────────────────────────────

/** Carpeta de las copias automáticas: `backups/`, junto al archivo de la base de datos. */
export function autoBackupsDir(dbFile: string): string {
  return path.join(path.dirname(path.resolve(dbFile)), 'backups');
}

/**
 * Guarda una copia de `db` en `backups/<nombre-bd>.pre-<última-migración>.<YYYYMMDD-HHmmss>.bak` (hora
 * local) y devuelve su ruta. Si no se puede, lanza un `DatabaseFileError` con la ruta y la causa.
 */
export async function createAutoBackup(db: Database.Database, lastMigration: string): Promise<string> {
  const dir = autoBackupsDir(db.name);
  const prefix = `${path.parse(db.name).name}.pre-${path.parse(lastMigration).name}`;
  const when = new Date();
  let target = path.join(dir, `${prefix}.${localStamp(when)}.bak`);
  // Nunca reemplazar una copia anterior hecha en el mismo segundo.
  while (fs.existsSync(target)) {
    when.setSeconds(when.getSeconds() + 1);
    target = path.join(dir, `${prefix}.${localStamp(when)}.bak`);
  }
  try {
    await copyDatabase(db, target);
  } catch (err) {
    throw new DatabaseFileError(
      `No se pudo guardar la copia de seguridad previa a la actualización en "${target}": ${copyFailureReason(err)}. ` +
        'La base de datos no se ha modificado.',
      { cause: err },
    );
  }
  return target;
}

/**
 * Borra las copias automáticas de `dbFile` más antiguas y deja las `AUTO_BACKUPS_KEPT` más recientes.
 * `latest` es la recién creada: cuenta como la más reciente aunque el reloj del equipo haya retrocedido.
 * Solo toca archivos con el patrón de nombre de `createAutoBackup`. Que no se pueda borrar una copia
 * vieja (p. ej. abierta en otro programa) no es un error: se volverá a intentar la próxima vez.
 */
export function pruneAutoBackups(dbFile: string, latest: string): void {
  const dir = autoBackupsDir(dbFile);
  const prefix = `${path.parse(dbFile).name}.pre-`;
  const backups = fs
    .readdirSync(dir, { withFileTypes: true })
    .filter((e) => e.isFile() && e.name.startsWith(prefix) && e.name !== path.basename(latest))
    .flatMap(({ name }) => {
      const stamp = /^\d{3}_.+\.(\d{8}-\d{6})\.bak$/.exec(name.slice(prefix.length))?.[1];
      return stamp ? [{ name, stamp }] : [];
    })
    .sort((a, b) => (a.stamp < b.stamp ? 1 : a.stamp > b.stamp ? -1 : 0));
  for (const { name } of backups.slice(AUTO_BACKUPS_KEPT - 1)) {
    try {
      fs.rmSync(path.join(dir, name), { force: true });
    } catch {
      // Se reintenta tras la próxima migración.
    }
  }
}

/** `YYYYMMDD-HHmmss` en hora local (sin `:`, que Windows no admite en nombres de archivo). */
function localStamp(d: Date): string {
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}`;
}

function copyFailureReason(err: unknown): string {
  const code = String((err as { code?: unknown } | null)?.code ?? '');
  if (['EACCES', 'EPERM', 'EROFS'].includes(code) || code.startsWith('SQLITE_READONLY')) {
    return `no hay permiso de escritura en la carpeta (${code})`;
  }
  if (['ENOSPC', 'EDQUOT', 'SQLITE_FULL'].includes(code)) return `no queda espacio en el disco (${code})`;
  if (code.startsWith('SQLITE_CANTOPEN')) {
    return `no se pudo crear el archivo; comprueba los permisos de la carpeta y el espacio en disco (${code})`;
  }
  return err instanceof Error ? err.message : String(err);
}
