/**
 * Idioma de la interfaz. Los textos se escriben en el código en español (como siempre) y pasan
 * por `tr()`; la frase en español es la clave de los diccionarios:
 * - 'default': el texto tal cual (español con los términos del tracker en inglés: Board, Backlog…).
 * - 'en': diccionario `en/*.ts` (frase en español → inglés).
 * - 'es': diccionario `es/*.ts`, solo con las frases que llevan un término en inglés
 *   (Board → Tablero, Crear whiteboard → Crear pizarra…); el resto sale tal cual.
 *
 * `tr()` debe llamarse al pintar (nunca al cargar un módulo): al cambiar de idioma la app se vuelve
 * a montar entera (ver main.tsx). Variables con llaves: tr('{n} issues', { n: 3 }).
 */
import type { Language } from '@myworkflow/shared';

type Dict = Record<string, string>;
const load = (mods: Record<string, { default: Dict }>): Dict => Object.assign({}, ...Object.values(mods).map((m) => m.default));
const EN = load(import.meta.glob<{ default: Dict }>('./en/*.ts', { eager: true }));
const ES = load(import.meta.glob<{ default: Dict }>('./es/*.ts', { eager: true }));

const STORAGE_KEY = 'mw-language';
const LANGS: Language[] = ['default', 'es', 'en'];

function readStored(): Language {
  try {
    const v = localStorage.getItem(STORAGE_KEY) as Language | null;
    return v && LANGS.includes(v) ? v : 'default';
  } catch {
    return 'default';
  }
}

let current: Language = readStored();
document.documentElement.lang = current === 'en' ? 'en' : 'es';

export const getLanguage = (): Language => current;

/** Cambia el idioma (y lo recuerda en este navegador para el próximo arranque, antes de leer la BD). */
export function setLanguage(lang: Language) {
  current = lang;
  document.documentElement.lang = lang === 'en' ? 'en' : 'es';
  try {
    localStorage.setItem(STORAGE_KEY, lang);
  } catch {
    /* sin almacenamiento: no pasa nada */
  }
}

/** Locale para Intl (fechas). */
export const locale = () => (current === 'en' ? 'en' : 'es');

const warned = new Set<string>();

/** Traduce una frase escrita en español al idioma actual. */
export function tr(text: string, vars?: Record<string, string | number>): string {
  let out = text;
  if (current === 'en') {
    const hit = EN[text];
    if (hit !== undefined) out = hit;
    else if (import.meta.env.DEV && !warned.has(text)) {
      warned.add(text);
      console.warn(`[i18n] Falta la traducción al inglés: ${JSON.stringify(text)}`);
    }
  } else if (current === 'es') out = ES[text] ?? text;
  return vars ? out.replace(/\{(\w+)\}/g, (m, k: string) => (k in vars ? String(vars[k]) : m)) : out;
}

/** Para el test de cobertura: diccionarios cargados. */
export const dictionaries = { en: EN, es: ES };
