import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { config } from '../src/config';
import { copyDatabase, DatabaseFileError, inspectDatabaseFile } from '../src/db/backup';
import { startServer, type RunningServer } from '../src/server';

const dirs: string[] = [];
const servers: RunningServer[] = [];
function tempDir() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'myworkflow-test-'));
  dirs.push(dir);
  return dir;
}
afterEach(async () => {
  for (const s of servers.splice(0)) await s.close();
  for (const d of dirs.splice(0)) fs.rmSync(d, { recursive: true, force: true });
});

describe('startServer', () => {
  it('arranca en un puerto libre, crea el demo solo la primera vez y cierra la base de datos', async () => {
    const dbFile = path.join(tempDir(), 'sub', 'app.db');
    const first = await startServer({ dbFile, port: 0, seedDemo: true });
    servers.push(first);
    expect(first.port).toBeGreaterThan(0);
    expect(first.seeded).toBe(true);
    const projects = (await (await fetch(`${first.url}/api/projects`)).json()) as { key: string }[];
    expect(projects.map((p) => p.key)).toContain('DEMO');
    await first.close();
    expect(first.db.open).toBe(false);

    const second = await startServer({ dbFile, port: 0, seedDemo: true });
    servers.push(second);
    expect(second.seeded).toBe(false);
  });

  it('sin seedDemo empieza vacío', async () => {
    const server = await startServer({ dbFile: path.join(tempDir(), 'app.db'), seedDemo: false });
    servers.push(server);
    const projects = (await (await fetch(`${server.url}/api/projects`)).json()) as unknown[];
    expect(projects).toEqual([]);
  });
});

describe('copia e importación de la base de datos', () => {
  it('copia una base de datos abierta (con WAL) y la valida', async () => {
    const dir = tempDir();
    const server = await startServer({ dbFile: path.join(dir, 'a.db'), seedDemo: true });
    servers.push(server);
    const target = path.join(dir, 'copia', 'b.db');
    fs.mkdirSync(path.dirname(target));
    fs.writeFileSync(`${target}-wal`, 'basura');
    await copyDatabase(server.db, target);
    expect(fs.existsSync(`${target}-wal`)).toBe(false);
    const info = inspectDatabaseFile(target, config.migrationsDir);
    expect(info.projects).toBeGreaterThanOrEqual(1);
    expect(info.issues).toBeGreaterThan(10);

    // La copia se abre normalmente y conserva los datos.
    const reopened = await startServer({ dbFile: target, seedDemo: true });
    servers.push(reopened);
    expect(reopened.seeded).toBe(false);
  });

  it('rechaza archivos que no son de MyWorkflow o de una versión más nueva', async () => {
    const dir = tempDir();
    const junk = path.join(dir, 'junk.db');
    fs.writeFileSync(junk, 'esto no es sqlite'.repeat(100));
    expect(() => inspectDatabaseFile(junk, config.migrationsDir)).toThrow(DatabaseFileError);

    const server = await startServer({ dbFile: path.join(dir, 'n.db'), seedDemo: false });
    servers.push(server);
    server.db.prepare("INSERT INTO schema_migrations (name) VALUES ('999_futuro.sql')").run();
    await server.close();
    expect(() => inspectDatabaseFile(path.join(dir, 'n.db'), config.migrationsDir)).toThrow(/más nueva/);
  });
});
