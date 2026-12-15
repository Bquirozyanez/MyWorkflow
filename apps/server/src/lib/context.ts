import type { DB } from '../db/connection';
import type { Lang } from './i18n';

/** Contexto de una operación: base de datos y usuario que actúa. */
export interface Ctx {
  db: DB;
  userId: number;
  /**
   * Idioma de la petición (cabecera `X-MW-Lang`). Solo cambia los nombres que se crean por defecto
   * (estados y columnas de un proyecto nuevo) y los errores de fila de la importación CSV.
   * Sin valor, 'default' o 'es' → español.
   */
  lang?: Lang;
}

/**
 * Usuario actual. Hoy no hay login: siempre el usuario 1.
 * Cuando se añadan usuarios, este es el único punto que debe leer la sesión.
 */
export const DEFAULT_USER_ID = 1;
