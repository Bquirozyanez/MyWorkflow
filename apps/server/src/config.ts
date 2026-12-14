import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

// Raíz del repositorio calculada desde este archivo (funciona en macOS y Windows).
// Nunca usar `new URL(...).pathname`: en Windows devuelve rutas tipo "/C:/...".
const here = path.dirname(fileURLToPath(import.meta.url));
export const SERVER_ROOT = path.resolve(here, '..');
export const REPO_ROOT = path.resolve(SERVER_ROOT, '..', '..');

// Carga opcional de .env en la raíz (sin dependencias: API nativa de Node ≥ 21.7).
const envFile = path.join(REPO_ROOT, '.env');
if (fs.existsSync(envFile)) {
  process.loadEnvFile(envFile);
}

function resolveDataDir(): string {
  const raw = process.env.MYWORKFLOW_DATA_DIR?.trim() || 'data';
  return path.isAbsolute(raw) ? raw : path.resolve(REPO_ROOT, raw);
}

export const config = {
  isProduction: process.env.NODE_ENV === 'production',
  port: Number(process.env.MYWORKFLOW_PORT) || 4000,
  host: process.env.MYWORKFLOW_HOST?.trim() || '127.0.0.1',
  dataDir: resolveDataDir(),
  dbFile: process.env.MYWORKFLOW_DB_FILE?.trim() || 'myworkflow.db',
  seedDemo: (process.env.SEED_DEMO ?? 'true').toLowerCase() !== 'false',
  webDist: path.join(REPO_ROOT, 'apps', 'web', 'dist'),
  migrationsDir: path.join(SERVER_ROOT, 'src', 'db', 'migrations'),
};

export function dbPath(): string {
  return path.join(config.dataDir, config.dbFile);
}
