import { config, dbPath } from './config';
import { startServer } from './server';

const file = dbPath();
const server = await startServer({
  dbFile: file,
  host: config.host,
  port: config.port,
  webDist: config.isProduction ? config.webDist : undefined,
  migrationsDir: config.migrationsDir,
  seedDemo: config.seedDemo,
});
if (server.seeded) console.log('[MyWorkflow] Base de datos nueva: creado el proyecto demo DEMO.');

// Cierre limpio en macOS (SIGTERM/SIGINT) y Windows (Ctrl+C emite SIGINT; SIGBREAK con Ctrl+Break).
let closing = false;
const shutdown = async (signal: string) => {
  if (closing) return;
  closing = true;
  console.log(`\n[MyWorkflow] ${signal}: cerrando…`);
  try {
    await server.close();
  } finally {
    process.exit(0);
  }
};
for (const sig of ['SIGINT', 'SIGTERM', 'SIGBREAK'] as const) process.on(sig, () => void shutdown(sig));

console.log(`[MyWorkflow] API en http://${config.host}:${config.port}  ·  datos: ${file}`);
if (config.isProduction) {
  console.log(`[MyWorkflow] Abre ${server.url} en el navegador.`);
}
