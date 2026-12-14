import type { DB } from '../db/connection';

/** Contexto de una operación: base de datos y usuario que actúa. */
export interface Ctx {
  db: DB;
  userId: number;
}

/**
 * Usuario actual. Hoy no hay login: siempre el usuario 1.
 * Cuando se añadan usuarios, este es el único punto que debe leer la sesión.
 */
export const DEFAULT_USER_ID = 1;
