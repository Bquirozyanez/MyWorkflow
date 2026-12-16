import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import Database from 'better-sqlite3';
import { afterEach, describe, expect, it } from 'vitest';
import { config } from '../src/config';
import { inspectDatabaseFile } from '../src/db/backup';
import { migrate, migrateWithBackup } from '../src/db/migrate';
import { DEFAULT_USER_ID } from '../src/lib/context';
import { createIssue, listIssues } from '../src/modules/issues/service';
import { listProjects } from '../src/modules/projects/service';
import { seedDemo } from '../src/seed/demo';
import { createWhiteboard } from '../src/modules/whiteboards/service';

/**
 * Simula lo que le pasa a quien actualiza la app: una base de datos creada con las migraciones de la
 * versión anterior (los .sql de `fixtures/migrations-v0.1.0`, copiados tal cual del tag v0.1.0) y con
 * datos de verdad se abre con las migraciones actuales. Los datos que ya existían tienen que seguir
 * ahí, sin cambios, y la copia automática previa tiene que conservar el estado anterior.
 *
 * Al publicar una versión nueva, copiar sus migraciones a `fixtures/migrations-vX.Y.Z` y apuntar
 * `BASELINE` a esa carpeta: así cada release se prueba contra la anterior.
 */
const BASELINE = 'v0.1.0';
const baselineDir = path.join(__dirname, 'fixtures', `migrations-${BASELINE}`);
const baselineFiles = fs.readdirSync(baselineDir).filter((f) => f.endsWith('.sql')).sort();
const currentFiles = fs.readdirSync(config.migrationsDir).filter((f) => f.endsWith('.sql')).sort();
const newFiles = currentFiles.filter((f) => !baselineFiles.includes(f));

const dirs: string[] = [];
const open: Database.Database[] = [];
afterEach(() => {
  for (const db of open.splice(0)) db.close();
  for (const d of dirs.splice(0)) fs.rmSync(d, { recursive: true, force: true });
});

const track = <T extends Database.Database>(db: T) => (open.push(db), db);

/** Base de datos en archivo con el esquema de la versión anterior y el proyecto demo (con historial). */
function baselineDatabase() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'myworkflow-upgrade-'));
  dirs.push(dir);
  const file = path.join(dir, 'app.db');
  const db = new Database(file);
  db.pragma('journal_mode = WAL');
  db.pragma('foreign_keys = ON');
  migrate(db, baselineDir);
  seedDemo({ db, userId: DEFAULT_USER_ID });
  return { db: track(db), file };
}

const dataTables = (db: Database.Database) =>
  db
    .prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' AND name <> 'schema_migrations' ORDER BY name")
    .pluck()
    .all() as string[];

/** Contenido de las tablas indicadas, solo con las columnas dadas, en un orden estable. */
type Snapshot = Record<string, string[]>;
function snapshot(db: Database.Database, columns: Record<string, string[]>): Snapshot {
  const out: Snapshot = {};
  for (const [table, cols] of Object.entries(columns)) {
    const list = cols.map((c) => `"${c}"`).join(', ');
    out[table] = (db.prepare(`SELECT ${list} FROM "${table}"`).all() as object[]).map((r) => JSON.stringify(r)).sort();
  }
  return out;
}

/** Columnas de cada tabla tal como existían en la base de datos anterior. */
const columnsOf = (db: Database.Database) =>
  Object.fromEntries(
    dataTables(db).map((t) => [t, (db.pragma(`table_info("${t}")`) as { name: string }[]).map((c) => c.name)])
  );

describe(`actualizar desde ${BASELINE}`, () => {
  it('las migraciones de la versión anterior siguen idénticas (una migración aplicada nunca se edita)', () => {
    for (const f of baselineFiles) {
      const current = fs.readFileSync(path.join(config.migrationsDir, f), 'utf8');
      const baseline = fs.readFileSync(path.join(baselineDir, f), 'utf8');
      expect(current, `${f} cambió respecto a ${BASELINE}: crea una migración nueva en lugar de editarla`).toBe(baseline);
    }
  });

  it('migra una base de datos con datos reales sin perder ni alterar nada', async () => {
    const { db, file } = baselineDatabase();
    const columns = columnsOf(db);
    const before = snapshot(db, columns);
    expect(Object.values(before).flat().length).toBeGreaterThan(100); // hay datos de verdad
    expect(before.projects.length).toBeGreaterThan(0);
    expect(before.issues.length).toBeGreaterThan(10);

    const result = await migrateWithBackup(db);
    expect(result.applied).toEqual(newFiles);
    expect(result.backupPath).not.toBeNull();

    // Lo que ya existía, tal cual (solo las columnas de antes: las nuevas se comprueban aparte).
    expect(snapshot(db, columns)).toEqual(before);

    expect(db.pragma('integrity_check', { simple: true })).toBe('ok');
    expect(db.pragma('foreign_key_check')).toEqual([]);
    expect(db.prepare('SELECT name FROM schema_migrations ORDER BY name').pluck().all()).toEqual(currentFiles);

    // La app abre la base de datos migrada y se puede seguir trabajando con ella.
    const ctx = { db, userId: DEFAULT_USER_ID };
    const [project] = listProjects(db);
    const issuesBefore = listIssues(db, project.id).length;
    createIssue(ctx, { projectKey: project.key, type: 'task', title: 'Creada tras actualizar' });
    expect(listIssues(db, project.id)).toHaveLength(issuesBefore + 1);
    expect(createWhiteboard(ctx, { name: 'Pizarra nueva' }).name).toBe('Pizarra nueva');
    db.close();
    open.splice(open.indexOf(db), 1);
    expect(fs.existsSync(file)).toBe(true);
  });

  it('las columnas nuevas de los datos existentes toman su valor por defecto', async () => {
    const { db } = baselineDatabase();
    await migrateWithBackup(db);
    const user = db.prepare('SELECT * FROM users WHERE id = ?').get(DEFAULT_USER_ID) as Record<string, unknown>;
    expect(user).toMatchObject({ name: 'Yo', first_name: 'Yo', last_name: '', language: 'default', theme: 'light' });
  });

  it('la copia previa conserva exactamente el estado anterior y se puede restaurar', async () => {
    const { db } = baselineDatabase();
    const columns = columnsOf(db);
    const before = snapshot(db, columns);

    const { backupPath } = await migrateWithBackup(db);
    const copy = track(new Database(backupPath!, { readonly: true }));
    expect(snapshot(copy, columns)).toEqual(before);
    expect(dataTables(copy)).toEqual(Object.keys(columns).sort());
    expect(copy.prepare('SELECT name FROM schema_migrations ORDER BY name').pluck().all()).toEqual(baselineFiles);

    // «Importar base de datos…» la acepta con las migraciones actuales.
    expect(inspectDatabaseFile(backupPath!, config.migrationsDir)).toEqual({
      projects: before.projects.length,
      issues: before.issues.length,
    });
  });

  it('una migración que falla no deja la base de datos a medias y la copia queda intacta', async () => {
    const { db } = baselineDatabase();
    const columns = columnsOf(db);
    const before = snapshot(db, columns);

    const dir = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'myworkflow-upgrade-bad-')), 'migrations');
    dirs.push(path.dirname(dir));
    fs.cpSync(config.migrationsDir, dir, { recursive: true });
    fs.writeFileSync(path.join(dir, '900_rota.sql'), 'UPDATE projects SET name = \'x\'; SELECT * FROM tabla_que_no_existe;');

    await expect(migrateWithBackup(db, dir)).rejects.toThrow(/tabla_que_no_existe/);
    expect(db.prepare('SELECT name FROM schema_migrations').pluck().all()).not.toContain('900_rota.sql');
    expect(snapshot(db, columns)).toEqual(before); // el UPDATE de la migración rota se revirtió
  });
});
