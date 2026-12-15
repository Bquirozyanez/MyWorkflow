import type { Theme } from '@myworkflow/shared';

/**
 * Tema claro/oscuro: `data-theme` en <html>; los colores salen de las variables de global.css.
 * Se recuerda también en el navegador para aplicarlo antes de pintar (la BD manda después).
 */
const STORAGE_KEY = 'mw-theme';

export function storedTheme(): Theme {
  try {
    return localStorage.getItem(STORAGE_KEY) === 'dark' ? 'dark' : 'light';
  } catch {
    return 'light';
  }
}

export function applyTheme(theme: Theme) {
  document.documentElement.dataset.theme = theme;
  try {
    localStorage.setItem(STORAGE_KEY, theme);
  } catch {
    /* sin almacenamiento */
  }
}
