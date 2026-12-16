import type { AddressInfo } from 'node:net';
import type { FastifyInstance } from 'fastify';
import { buildApp } from './app';
import { openDatabaseWithBackup, type DB } from './db/connection';
import { DEFAULT_USER_ID } from './lib/context';
import { isDatabaseEmpty, isFirstRun, markInitialized, seedDemo } from './seed/demo';

export interface StartServerOptions {
  /** Ruta del archivo SQLite (se crea si no existe). */
  dbFile: string;
  host?: string;
  /** 0 = cualquier puerto libre (lo usa la app de escritorio). */
  port?: number;
  /** Carpeta con el build de la web; sin ella solo se sirve la API. */
  webDist?: string;
  /** Carpeta de migraciones; por defecto `src/db/migrations`. */
  migrationsDir?: string;
  /** Crear el proyecto DEMO si es la primera vez que se inicializa la base de datos. */
  seedDemo?: boolean;
}

export interface RunningServer {
  app: FastifyInstance;
  db: DB;
  host: string;
  port: number;
  url: string;
  /** El demo se creó en este arranque. */
  seeded: boolean;
  /** Copia de la base de datos guardada antes de migrarla en este arranque, o null si no hizo falta. */
  migrationBackup: string | null;
  close(): Promise<void>;
}

/**
 * Abre la base de datos (aplicando migraciones, con copia previa si ya tenía datos), crea el demo en
 * el primer arranque y escucha.
 * Lo usan `index.ts` (npm run dev / npm start) y la app de escritorio (Electron).
 */
export async function startServer(opts: StartServerOptions): Promise<RunningServer> {
  const host = opts.host ?? '127.0.0.1';
  const { db, backupPath } = await openDatabaseWithBackup(opts.dbFile, opts.migrationsDir);
  try {
    // El demo solo se crea la primera vez que se inicializa la base de datos: si después borras todos
    // los proyectos, no vuelve a aparecer. `PRAGMA user_version` marca que ya se inicializó.
    let seeded = false;
    if (isFirstRun(db)) {
      if (opts.seedDemo && isDatabaseEmpty(db)) {
        seedDemo({ db, userId: DEFAULT_USER_ID });
        seeded = true;
      }
      markInitialized(db);
    }

    const app = await buildApp({ db, webDist: opts.webDist, logger: false });
    try {
      await app.listen({ port: opts.port ?? 0, host });
    } catch (err) {
      await app.close();
      throw err;
    }
    const port = (app.server.address() as AddressInfo).port;
    let closed = false;
    return {
      app,
      db,
      host,
      port,
      url: `http://${host === '0.0.0.0' ? '127.0.0.1' : host}:${port}`,
      seeded,
      migrationBackup: backupPath,
      async close() {
        if (closed) return;
        closed = true;
        try {
          await app.close();
        } finally {
          db.close();
        }
      },
    };
  } catch (err) {
    if (db.open) db.close();
    throw err;
  }
}
