import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import Database from 'better-sqlite3';
import { afterEach, describe, expect, it } from 'vitest';
import { config } from '../src/config';
import { AUTO_BACKUPS_KEPT, autoBackupsDir, DatabaseFileError, inspectDatabaseFile } from '../src/db/backup';
import { openDatabase, openDatabaseWithBackup, type DB } from '../src/db/connection';
import { migrateWithBackup } from '../src/db/migrate';
import { DEFAULT_USER_ID } from '../src/lib/context';
import { createProject } from '../src/modules/projects/service';
import { startServer } from '../src/server';

const ALL = fs.readdirSync(config.migrationsDir).filter((f) => f.endsWith('.sql')).sort();
const LAST = ALL.at(-1)!.replace('.sql', '');
const NEXT = '900_prueba.sql';

const dirs: string[] = [];
const open: DB[] = [];
afterEach(() => {
  for (const db of open.splice(0)) db.close();
  for (const d of dirs.splice(0)) fs.rmSync(d, { recursive: true, force: true });
});

function tempDir() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'myworkflow-backup-'));
  dirs.push(dir);
  return dir;
}

/** Carpeta de migraciones con las reales y, además, `NEXT` (cambia el nombre de todos los proyectos). */
function migrationsWithNext(sql = "UPDATE projects SET name = 'migrado';") {
  const dir = path.join(tempDir(), 'migrations');
  fs.cpSync(config.migrationsDir, dir, { recursive: true });
  fs.writeFileSync(path.join(dir, NEXT), sql);
  return dir;
}

/** Base de datos en archivo con las migraciones reales y un proyecto «Original». */
function existingDatabase(name = 'app.db') {
  const file = path.join(tempDir(), name);
  const db = openDatabase(file);
  createProject({ db, userId: DEFAULT_USER_ID }, { key: 'WEB', name: 'Original' });
  db.close();
  return file;
}

async function openTracked(file: string, migrationsDir?: string) {
  const result = await openDatabaseWithBackup(file, migrationsDir);
  open.push(result.db);
  return result;
}

const projectName = (db: DB) => db.prepare("SELECT name FROM projects WHERE key = 'WEB'").pluck().get();

describe('copia automática antes de migrar', () => {
  it('no copia una base de datos nueva', async () => {
    const file = path.join(tempDir(), 'app.db');
    const { applied, backupPath } = await openTracked(file);
    expect(applied).toEqual(ALL);
    expect(backupPath).toBeNull();
    expect(fs.existsSync(autoBackupsDir(file))).toBe(false);
  });

  it('no copia si no hay migraciones pendientes', async () => {
    const file = existingDatabase();
    const { applied, backupPath } = await openTracked(file);
    expect(applied).toEqual([]);
    expect(backupPath).toBeNull();
    expect(fs.existsSync(autoBackupsDir(file))).toBe(false);
  });

  it('no intenta copiar una base de datos en memoria', async () => {
    const db = openDatabase(':memory:');
    open.push(db);
    expect(await migrateWithBackup(db, migrationsWithNext())).toEqual({ applied: [NEXT], backupPath: null });
  });

  it('con una migración pendiente guarda una copia con los datos previos, que se puede importar', async () => {
    const file = existingDatabase();
    // Otra conexión abierta deja un cambio solo en el WAL: la copia también debe incluirlo.
    const other = new Database(file);
    open.push(other);
    other.prepare("UPDATE projects SET name = 'Solo en el WAL'").run();

    const { db, applied, backupPath } = await openTracked(file, migrationsWithNext());
    expect(applied).toEqual([NEXT]);
    expect(projectName(db)).toBe('migrado');

    expect(path.dirname(backupPath!)).toBe(path.join(path.dirname(file), 'backups'));
    const name = path.basename(backupPath!);
    expect(name.startsWith(`app.pre-${LAST}.`)).toBe(true);
    expect(name).toMatch(/\.\d{8}-\d{6}\.bak$/);
    expect(name).not.toMatch(/[<>:"/\\|?*]/);

    expect(inspectDatabaseFile(backupPath!, config.migrationsDir)).toEqual({ projects: 1, issues: 0 });
    const copy = new Database(backupPath!, { readonly: true });
    open.push(copy);
    expect(projectName(copy)).toBe('Solo en el WAL');
    expect(copy.prepare('SELECT name FROM schema_migrations ORDER BY name').pluck().all()).toEqual(ALL);
    // Un único archivo: ni temporales ni -wal/-shm, tampoco después de leerla.
    expect(fs.readdirSync(path.dirname(backupPath!))).toEqual([name]);
  });

  it('startServer devuelve la ruta de la copia', async () => {
    const file = existingDatabase();
    const migrated = await startServer({ dbFile: file, migrationsDir: migrationsWithNext() });
    await migrated.close();
    expect(fs.existsSync(migrated.migrationBackup!)).toBe(true);

    const again = await startServer({ dbFile: file, migrationsDir: migrationsWithNext() });
    await again.close();
    expect(again.migrationBackup).toBeNull();
  });

  it('conserva las copias más recientes y no toca otros archivos', async () => {
    const file = existingDatabase();
    const dir = autoBackupsDir(file);
    fs.mkdirSync(dir);
    // Orden por fecha, no por nombre: la más antigua es la de la migración 005.
    const old = [
      'app.pre-005_user_settings.20200101-000000.bak',
      'app.pre-001_init.20200102-000000.bak',
      'app.pre-001_init.20200103-000000.bak',
      'app.pre-002_planning.20200104-000000.bak',
      'app.pre-003_extras.20200105-000000.bak',
      'app.pre-004_whiteboards.20200106-000000.bak',
    ];
    const foreign = [
      'app.db',
      'app.pre-001_init.20200101-000000.bak.txt',
      'app.pre-001_init.bak',
      'mi copia.bak',
      'otra.pre-001_init.20190101-000000.bak',
    ];
    for (const f of [...old, ...foreign]) fs.writeFileSync(path.join(dir, f), '');

    const { backupPath } = await openTracked(file, migrationsWithNext());
    const kept = [...old.slice(-(AUTO_BACKUPS_KEPT - 1)), path.basename(backupPath!)];
    expect(fs.readdirSync(dir).sort()).toEqual([...kept, ...foreign].sort());
  });

  it('si la migración falla, conserva todas las copias y los datos', async () => {
    const file = existingDatabase();
    const dir = autoBackupsDir(file);
    fs.mkdirSync(dir);
    for (let i = 1; i <= AUTO_BACKUPS_KEPT; i++) fs.writeFileSync(path.join(dir, `app.pre-001_init.2020010${i}-000000.bak`), '');

    await expect(openDatabaseWithBackup(file, migrationsWithNext('NO ES SQL;'))).rejects.toThrow();
    expect(fs.readdirSync(dir)).toHaveLength(AUTO_BACKUPS_KEPT + 1);
    const { db } = await openTracked(file);
    expect(projectName(db)).toBe('Original');
  });

  it('si no se puede copiar, lanza un error claro y no migra', async () => {
    const file = existingDatabase();
    // Un archivo ocupa el lugar de la carpeta: falla igual en macOS y Windows (y aunque se ejecute como root).
    fs.writeFileSync(autoBackupsDir(file), '');

    const error = await openDatabaseWithBackup(file, migrationsWithNext()).then(
      () => null,
      (err: unknown) => err as Error,
    );
    expect(error).toBeInstanceOf(DatabaseFileError);
    expect(error!.message).toContain('No se pudo guardar la copia de seguridad');
    expect(error!.message).toContain(path.join(autoBackupsDir(file), `app.pre-${LAST}.`));
    expect(error!.message).toMatch(/EEXIST|ENOTDIR/);

    const { db } = await openTracked(file);
    expect(projectName(db)).toBe('Original');
    expect(db.prepare('SELECT name FROM schema_migrations ORDER BY name').pluck().all()).toEqual(ALL);
  });

  it.skipIf(process.platform === 'win32' || process.getuid?.() === 0)('explica la falta de permisos de escritura', async () => {
    const file = existingDatabase();
    fs.mkdirSync(autoBackupsDir(file), { mode: 0o500 });
    await expect(openDatabaseWithBackup(file, migrationsWithNext())).rejects.toThrow(/permisos/);
    const { db } = await openTracked(file);
    expect(projectName(db)).toBe('Original');
  });
});
