import fs from 'node:fs';
import path from 'node:path';
import { app, screen, type BrowserWindow, type Rectangle } from 'electron';

interface WindowState {
  bounds: Partial<Rectangle> & { width: number; height: number };
  maximized: boolean;
}

const DEFAULT: WindowState = { bounds: { width: 1280, height: 820 }, maximized: false };
const stateFile = () => path.join(app.getPath('userData'), 'window-state.json');

/** Tamaño y posición de la última sesión, si sigue cabiendo en alguna pantalla. */
export function loadWindowState(): WindowState {
  try {
    const saved = JSON.parse(fs.readFileSync(stateFile(), 'utf8')) as WindowState;
    const { x, y, width, height } = saved.bounds;
    if (!(width >= 400 && height >= 300)) return DEFAULT;
    if (x === undefined || y === undefined) return { bounds: { width, height }, maximized: !!saved.maximized };
    const visible = screen.getAllDisplays().some(({ workArea: a }) =>
      x + 100 > a.x && y >= a.y - 10 && x < a.x + a.width - 100 && y < a.y + a.height - 50,
    );
    return { bounds: visible ? { x, y, width, height } : { width, height }, maximized: !!saved.maximized };
  } catch {
    return DEFAULT;
  }
}

export function trackWindowState(win: BrowserWindow): void {
  win.on('close', () => {
    const state: WindowState = { bounds: win.getNormalBounds(), maximized: win.isMaximized() };
    try {
      fs.writeFileSync(stateFile(), JSON.stringify(state));
    } catch {
      // No es importante: la próxima vez se abre con el tamaño por defecto.
    }
  });
}
