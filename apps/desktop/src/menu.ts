import { app, BrowserWindow, Menu, type MenuItemConstructorOptions } from 'electron';

export interface MenuActions {
  exportBackup(): Promise<void>;
  importDatabase(): Promise<void>;
  showDataFolder(): Promise<void>;
  showAutoBackups(): Promise<void>;
  showAbout(): void;
}

/** Menú de la aplicación en español (en macOS, el menú Editar es necesario para copiar y pegar). */
export function buildMenu(actions: MenuActions): void {
  const isMac = process.platform === 'darwin';
  const name = app.getName();
  const focused = () => BrowserWindow.getFocusedWindow()?.webContents;

  const template: MenuItemConstructorOptions[] = [
    ...(isMac
      ? [
          {
            label: name,
            submenu: [
              { label: `Acerca de ${name}`, click: () => actions.showAbout() },
              { type: 'separator' },
              { role: 'services', label: 'Servicios' },
              { type: 'separator' },
              { role: 'hide', label: `Ocultar ${name}` },
              { role: 'hideOthers', label: 'Ocultar otros' },
              { role: 'unhide', label: 'Mostrar todo' },
              { type: 'separator' },
              { role: 'quit', label: `Salir de ${name}` },
            ],
          } satisfies MenuItemConstructorOptions,
        ]
      : []),
    {
      label: 'Archivo',
      submenu: [
        { label: 'Exportar copia de seguridad…', accelerator: 'CmdOrCtrl+Shift+S', click: () => void actions.exportBackup() },
        { label: 'Importar base de datos…', click: () => void actions.importDatabase() },
        { type: 'separator' },
        { label: 'Mostrar carpeta de datos', click: () => void actions.showDataFolder() },
        { label: 'Mostrar copias automáticas', click: () => void actions.showAutoBackups() },
        { type: 'separator' },
        isMac ? { role: 'close', label: 'Cerrar ventana' } : { role: 'quit', label: 'Salir' },
      ],
    },
    {
      label: 'Editar',
      submenu: [
        { role: 'undo', label: 'Deshacer' },
        { role: 'redo', label: 'Rehacer' },
        { type: 'separator' },
        { role: 'cut', label: 'Cortar' },
        { role: 'copy', label: 'Copiar' },
        { role: 'paste', label: 'Pegar' },
        { role: 'pasteAndMatchStyle', label: 'Pegar sin formato' },
        { role: 'delete', label: 'Eliminar' },
        { role: 'selectAll', label: 'Seleccionar todo' },
      ],
    },
    {
      label: 'Ver',
      submenu: [
        { label: 'Atrás', accelerator: 'CmdOrCtrl+[', click: () => focused()?.navigationHistory.goBack() },
        { label: 'Adelante', accelerator: 'CmdOrCtrl+]', click: () => focused()?.navigationHistory.goForward() },
        { type: 'separator' },
        { role: 'reload', label: 'Volver a cargar' },
        { role: 'toggleDevTools', label: 'Herramientas de desarrollo' },
        { type: 'separator' },
        { role: 'resetZoom', label: 'Tamaño real' },
        { role: 'zoomIn', label: 'Ampliar' },
        { role: 'zoomOut', label: 'Reducir' },
        { type: 'separator' },
        { role: 'togglefullscreen', label: 'Pantalla completa' },
      ],
    },
    {
      label: 'Ventana',
      role: 'windowMenu',
      submenu: [
        { role: 'minimize', label: 'Minimizar' },
        { role: 'zoom', label: 'Zoom' },
        ...(isMac
          ? ([{ type: 'separator' }, { role: 'front', label: 'Traer todo al frente' }] satisfies MenuItemConstructorOptions[])
          : ([{ role: 'close', label: 'Cerrar' }] satisfies MenuItemConstructorOptions[])),
      ],
    },
    ...(isMac
      ? []
      : [{ label: 'Ayuda', submenu: [{ label: `Acerca de ${name}`, click: () => actions.showAbout() }] } satisfies MenuItemConstructorOptions]),
  ];

  Menu.setApplicationMenu(Menu.buildFromTemplate(template));
}
