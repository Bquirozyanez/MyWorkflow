import { buildApp } from './app';
import { config, dbPath } from './config';
import { openDatabase } from './db/connection';
import { DEFAULT_USER_ID } from './lib/context';
import { isDatabaseEmpty, isFirstRun, markInitialized, seedDemo } from './seed/demo';

const file = dbPath();
const db = openDatabase(file);

// El demo solo se crea la primera vez que se inicializa la base de datos: si después borras todos
// los proyectos, no vuelve a aparecer. `PRAGMA user_version` marca que ya se inicializó.
if (isFirstRun(db)) {
  if (config.seedDemo && isDatabaseEmpty(db)) {
    seedDemo({ db, userId: DEFAULT_USER_ID });
    console.log('[MyWorkflow] Base de datos nueva: creado el proyecto demo DEMO.');
  }
  markInitialized(db);
}

const app = await buildApp({
  db,
  webDist: config.isProduction ? config.webDist : undefined,
  logger: false,
});

// Cierre limpio en macOS (SIGTERM/SIGINT) y Windows (Ctrl+C emite SIGINT; SIGBREAK con Ctrl+Break).
let closing = false;
const shutdown = async (signal: string) => {
  if (closing) return;
  closing = true;
  console.log(`\n[MyWorkflow] ${signal}: cerrando…`);
  try {
    await app.close();
  } finally {
    db.close();
    process.exit(0);
  }
};
for (const sig of ['SIGINT', 'SIGTERM', 'SIGBREAK'] as const) process.on(sig, () => void shutdown(sig));

await app.listen({ port: config.port, host: config.host });
console.log(`[MyWorkflow] API en http://${config.host}:${config.port}  ·  datos: ${file}`);
if (config.isProduction) {
  const host = config.host === '0.0.0.0' ? '127.0.0.1' : config.host;
  console.log(`[MyWorkflow] Abre http://${host}:${config.port} en el navegador.`);
}
