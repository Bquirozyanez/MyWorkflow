/**
 * Proceso principal de la app de escritorio de MyWorkflow (Electron).
 *
 * Arranca el mismo servidor que `npm start` (Fastify + SQLite) dentro del propio proceso, en
 * 127.0.0.1 y en un puerto libre, y abre una ventana con la web. Los datos se guardan en la carpeta
 * de datos de usuario del sistema (macOS: ~/Library/Application Support/MyWorkflow/data,
 * Windows: %APPDATA%\MyWorkflow\data), o en MYWORKFLOW_DATA_DIR si está definida.
 */
import fs from 'node:fs';
import path from 'node:path';
import {
  app,
  BrowserWindow,
  dialog,
  shell,
  type MessageBoxOptions,
  type OpenDialogOptions,
  type SaveDialogOptions,
} from 'electron';
import { developerCredit, type Language } from '@myworkflow/shared';
import { autoBackupsDir, copyDatabase, DatabaseFileError, inspectDatabaseFile } from '../../server/src/db/backup';
import { DEFAULT_USER_ID } from '../../server/src/lib/context';
import { getSettings } from '../../server/src/modules/users/service';
import { startServer, type RunningServer } from '../../server/src/server';
import { showBackupNotice } from './backupNotice';
import { buildMenu } from './menu';
import { loadWindowState, trackWindowState } from './windowState';

const APP_NAME = 'MyWorkflow';
const DB_FILE_NAME = 'myworkflow.db';

app.setName(APP_NAME);

// Sin build empaquetado, `resources` está junto a la carpeta de la app (ver scripts/build.mjs).
const resourcesDir = app.isPackaged ? process.resourcesPath : path.join(app.getAppPath(), '..', 'resources');
const migrationsDir = path.join(resourcesDir, 'migrations');
const webDist = path.join(resourcesDir, 'web');
const dataDir = process.env.MYWORKFLOW_DATA_DIR?.trim() || path.join(app.getPath('userData'), 'data');
const dbFile = path.join(dataDir, DB_FILE_NAME);

let server: RunningServer | null = null;
let mainWindow: BrowserWindow | null = null;
let quitting = false;

// Una sola instancia: dos procesos sobre la misma base de datos darían problemas.
if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (!mainWindow) return;
    if (mainWindow.isMinimized()) mainWindow.restore();
    mainWindow.focus();
  });
  app.whenReady().then(main).catch((err: unknown) => fatal(err));
}

async function main(): Promise<void> {
  setAboutPanel('default');
  buildMenu({ exportBackup, importDatabase, showDataFolder, showAutoBackups, showAbout });

  const seedDemo = await firstRunSetup();
  if (seedDemo === null) {
    app.quit();
    return;
  }
  server = await launchServer(seedDemo);
  createWindow();
}

/**
 * Primer arranque (no hay base de datos): elegir entre el proyecto de ejemplo, empezar vacío o
 * importar una base de datos existente (p. ej. `data/myworkflow.db` de la versión de desarrollo).
 * Devuelve si hay que crear el demo, o null si el usuario cierra el diálogo.
 * `SEED_DEMO=true|false` omite la pregunta (pruebas automáticas).
 */
async function firstRunSetup(): Promise<boolean | null> {
  if (fs.existsSync(dbFile)) return false;
  const envSeed = process.env.SEED_DEMO?.trim().toLowerCase();
  if (envSeed === 'true' || envSeed === 'false') return envSeed === 'true';

  for (;;) {
    const { response } = await showMessageBox({
      type: 'question',
      title: APP_NAME,
      message: 'Bienvenido a MyWorkflow',
      detail:
        'Es la primera vez que abres la aplicación en este equipo. ¿Cómo quieres empezar?\n\n' +
        'Si ya usabas MyWorkflow, importa tu base de datos (el archivo myworkflow.db de la carpeta data/ del proyecto).',
      buttons: ['Con un proyecto de ejemplo', 'Vacío', 'Importar base de datos…', 'Salir'],
      defaultId: 0,
      cancelId: 3,
      noLink: true,
    });
    if (response === 0) return true;
    if (response === 1) return false;
    if (response === 3) return null;
    if (await pickAndCopyDatabase()) return false;
  }
}

async function launchServer(seedDemo: boolean): Promise<RunningServer> {
  const port = Number(process.env.MYWORKFLOW_PORT) || 0;
  return startServer({ dbFile, host: '127.0.0.1', port, webDist, migrationsDir, seedDemo });
}

function createWindow(): void {
  if (!server) return;
  const origin = server.url;
  const state = loadWindowState();
  const win = new BrowserWindow({
    ...state.bounds,
    minWidth: 900,
    minHeight: 600,
    title: APP_NAME,
    backgroundColor: '#f6f8fb',
    show: false,
    webPreferences: { contextIsolation: true, sandbox: true, nodeIntegration: false, spellcheck: true },
  });
  mainWindow = win;
  if (state.maximized) win.maximize();
  trackWindowState(win);

  win.once('ready-to-show', () => {
    win.show();
    notifyMigrationBackup();
  });
  win.on('closed', () => {
    if (mainWindow === win) mainWindow = null;
  });

  // Los enlaces externos se abren en el navegador del sistema; los internos, en una ventana nueva.
  const isInternal = (url: string) => url.startsWith(`${origin}/`) || url === origin;
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (isInternal(url)) return { action: 'allow' };
    if (/^(https?|mailto):/i.test(url)) void shell.openExternal(url);
    return { action: 'deny' };
  });
  win.webContents.on('will-navigate', (event, url) => {
    if (isInternal(url)) return;
    event.preventDefault();
    if (/^(https?|mailto):/i.test(url)) void shell.openExternal(url);
  });

  void win.loadURL(origin);
}

/** Si este arranque del servidor migró la base de datos, avisa de dónde quedó la copia previa. */
function notifyMigrationBackup(): void {
  if (mainWindow && server?.migrationBackup) showBackupNotice(mainWindow, server.migrationBackup);
}

// ─── Menú Archivo ─────────────────────────────────────────────────────────────

async function exportBackup(): Promise<void> {
  if (!server) return;
  const today = new Date();
  const stamp = [today.getFullYear(), today.getMonth() + 1, today.getDate()].map((n) => String(n).padStart(2, '0')).join('-');
  const result = await showSaveDialog({
    title: 'Exportar copia de seguridad',
    defaultPath: path.join(app.getPath('documents'), `MyWorkflow-copia-${stamp}.db`),
    filters: [{ name: 'Base de datos de MyWorkflow', extensions: ['db'] }],
  });
  if (result.canceled || !result.filePath) return;
  try {
    await copyDatabase(server.db, result.filePath);
    await info('Copia de seguridad guardada', result.filePath);
  } catch (err) {
    dialog.showErrorBox('No se pudo guardar la copia', errorMessage(err));
  }
}

async function importDatabase(): Promise<void> {
  if (!server) return;
  const { response } = await showMessageBox({
    type: 'warning',
    title: 'Importar base de datos',
    message: '¿Reemplazar todos los datos actuales?',
    detail:
      'Los proyectos de la aplicación se sustituirán por los del archivo que elijas. ' +
      'Antes se guardará una copia de los datos actuales en la carpeta de datos (subcarpeta "copias").',
    buttons: ['Elegir archivo…', 'Cancelar'],
    defaultId: 0,
    cancelId: 1,
    noLink: true,
  });
  if (response !== 0) return;

  const source = await pickDatabaseFile();
  if (!source) return;
  if (path.resolve(source) === path.resolve(dbFile)) {
    dialog.showErrorBox('No se puede importar', 'Ese archivo es la base de datos que la aplicación ya está usando.');
    return;
  }

  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  const safetyCopy = path.join(dataDir, 'copias', `antes-de-importar-${stamp}.db`);
  try {
    await copyDatabase(server.db, safetyCopy);
    await server.close();
    server = null;
    await copyDatabase(source, dbFile);
  } catch (err) {
    // Si algo falla antes de reemplazar, la base de datos original sigue intacta.
    dialog.showErrorBox('No se pudo importar', errorMessage(err));
  }
  try {
    server ??= await launchServer(false);
  } catch (err) {
    await copyDatabase(safetyCopy, dbFile);
    server = await launchServer(false);
    dialog.showErrorBox('No se pudo abrir la base de datos importada', `${errorMessage(err)}\n\nSe han restaurado los datos anteriores.`);
  }
  for (const win of BrowserWindow.getAllWindows()) if (win !== mainWindow) win.close();
  if (mainWindow) {
    void mainWindow.loadURL(server.url);
    notifyMigrationBackup();
  } else createWindow();
}

async function showDataFolder(): Promise<void> {
  fs.mkdirSync(dataDir, { recursive: true });
  if (fs.existsSync(dbFile)) shell.showItemInFolder(dbFile);
  else await shell.openPath(dataDir);
}

/** «Acerca de»: el crédito sigue el idioma elegido en el menú del perfil (el predeterminado, en inglés). */
function setAboutPanel(language: Language): void {
  const es = language === 'es';
  app.setAboutPanelOptions({
    applicationName: APP_NAME,
    applicationVersion: app.getVersion(),
    version: '',
    copyright: es ? 'Gestor de proyectos local y personal.' : 'A local, personal project manager.',
    credits: developerCredit(language),
  });
}

function showAbout(): void {
  let language: Language = 'default';
  try {
    if (server) language = getSettings(server.db, DEFAULT_USER_ID).language;
  } catch {
    // Sin ajustes legibles: se muestra en el idioma predeterminado.
  }
  setAboutPanel(language);
  app.showAboutPanel();
}

async function showAutoBackups(): Promise<void> {
  const dir = autoBackupsDir(dbFile);
  fs.mkdirSync(dir, { recursive: true });
  await shell.openPath(dir);
}

async function pickDatabaseFile(): Promise<string | null> {
  const result = await showOpenDialog({
    title: 'Elegir base de datos de MyWorkflow',
    properties: ['openFile'],
    filters: [
      { name: 'Base de datos de MyWorkflow', extensions: ['db', 'sqlite', 'sqlite3', 'bak'] },
      { name: 'Todos los archivos', extensions: ['*'] },
    ],
  });
  const file = result.canceled ? undefined : result.filePaths[0];
  if (!file) return null;
  try {
    const { projects, issues } = inspectDatabaseFile(file, migrationsDir);
    const { response } = await showMessageBox({
      type: 'question',
      title: 'Importar base de datos',
      message: `El archivo contiene ${projects} ${projects === 1 ? 'proyecto' : 'proyectos'} y ${issues} issues.`,
      detail: file,
      buttons: ['Importar', 'Cancelar'],
      defaultId: 0,
      cancelId: 1,
      noLink: true,
    });
    return response === 0 ? file : null;
  } catch (err) {
    dialog.showErrorBox('No se puede importar este archivo', errorMessage(err));
    return null;
  }
}

/** Primer arranque: copia una base de datos existente a la carpeta de datos. */
async function pickAndCopyDatabase(): Promise<boolean> {
  const source = await pickDatabaseFile();
  if (!source) return false;
  try {
    await copyDatabase(source, dbFile);
    return true;
  } catch (err) {
    dialog.showErrorBox('No se pudo importar', errorMessage(err));
    return false;
  }
}

// ─── Ciclo de vida ────────────────────────────────────────────────────────────

app.on('window-all-closed', () => app.quit());

app.on('before-quit', (event) => {
  if (quitting || !server) return;
  // Cerrar el servidor y la base de datos (vuelca el WAL) antes de salir.
  event.preventDefault();
  quitting = true;
  const running = server;
  server = null;
  void running.close().finally(() => app.quit());
});

// Diálogos asociados a la ventana principal cuando existe (en macOS aparecen como hoja).
const showMessageBox = (o: MessageBoxOptions) => (mainWindow ? dialog.showMessageBox(mainWindow, o) : dialog.showMessageBox(o));
const showSaveDialog = (o: SaveDialogOptions) => (mainWindow ? dialog.showSaveDialog(mainWindow, o) : dialog.showSaveDialog(o));
const showOpenDialog = (o: OpenDialogOptions) => (mainWindow ? dialog.showOpenDialog(mainWindow, o) : dialog.showOpenDialog(o));

function info(message: string, detail: string) {
  return showMessageBox({ type: 'info', title: APP_NAME, message, detail, buttons: ['Aceptar'] });
}

function errorMessage(err: unknown): string {
  if (err instanceof DatabaseFileError) return err.message;
  return err instanceof Error ? err.message : String(err);
}

function fatal(err: unknown): void {
  dialog.showErrorBox(`${APP_NAME} no pudo iniciarse`, `${errorMessage(err)}\n\nDatos: ${dbFile}`);
  app.exit(1);
}
