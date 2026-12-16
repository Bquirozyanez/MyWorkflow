import { BrowserWindow, shell } from 'electron';

const SHOW_URL = 'https://aviso.invalid/mostrar';
const CLOSE_URL = 'https://aviso.invalid/cerrar';

/**
 * Aviso de que se guardó una copia automática antes de migrar. Es una ventana pequeña y no modal: un
 * `dialog.showMessageBox` bloquearía la ventana principal hasta cerrarlo. Los botones son enlaces que
 * se interceptan aquí, así la página no necesita JavaScript ni preload.
 */
export function showBackupNotice(parent: BrowserWindow, backupPath: string): void {
  const win = new BrowserWindow({
    parent,
    width: 480,
    height: 210,
    useContentSize: true,
    resizable: false,
    minimizable: false,
    maximizable: false,
    fullscreenable: false,
    show: false,
    title: 'Base de datos actualizada',
    webPreferences: { contextIsolation: true, sandbox: true, nodeIntegration: false, javascript: false },
  });
  win.setMenuBarVisibility(false);
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  win.webContents.on('will-navigate', (event, url) => {
    event.preventDefault();
    if (url === SHOW_URL) shell.showItemInFolder(backupPath);
    if (url === SHOW_URL || url === CLOSE_URL) win.close();
  });
  // Sin quitar el foco a la ventana principal.
  win.once('ready-to-show', () => win.showInactive());
  void win.loadURL(`data:text/html;charset=utf-8,${encodeURIComponent(noticeHtml(backupPath))}`);
}

function noticeHtml(backupPath: string): string {
  return `<!doctype html>
<html lang="es">
<meta charset="utf-8">
<title>Base de datos actualizada</title>
<style>
  :root { color-scheme: light dark; }
  body { margin: 0; height: 100vh; box-sizing: border-box; padding: 20px; display: flex; flex-direction: column;
    gap: 12px; font: 14px/1.45 system-ui, sans-serif; cursor: default; }
  p { margin: 0; flex: 1; overflow: auto; overflow-wrap: anywhere; user-select: text; }
  div { display: flex; justify-content: flex-end; gap: 8px; }
  a { padding: 6px 14px; border-radius: 6px; border: 1px solid GrayText; color: CanvasText; text-decoration: none; }
  a.primary { background: #2457c5; border-color: #2457c5; color: #fff; }
</style>
<p>Se actualizó la base de datos. Se guardó una copia previa en ${escapeHtml(backupPath)}</p>
<div><a href="${CLOSE_URL}">Cerrar</a><a class="primary" href="${SHOW_URL}">Mostrar carpeta</a></div>
</html>`;
}

function escapeHtml(text: string): string {
  return text.replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);
}
