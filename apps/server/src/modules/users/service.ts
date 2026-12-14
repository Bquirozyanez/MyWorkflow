import type { User } from '@myworkflow/shared';
import type { DB } from '../../db/connection';
import { notFound } from '../../lib/errors';

interface UserRow {
  id: number;
  name: string;
  email: string | null;
  avatar_color: string;
}

export const mapUser = (r: UserRow): User => ({
  id: r.id,
  name: r.name,
  email: r.email,
  avatarColor: r.avatar_color,
});

/** Construye un User a partir de columnas con prefijo (p. ej. a_id, a_name…) de un JOIN. */
export function userFromPrefixed(row: Record<string, unknown>, prefix: string): User | null {
  const id = row[`${prefix}_id`] as number | null;
  if (id == null) return null;
  return {
    id,
    name: row[`${prefix}_name`] as string,
    email: (row[`${prefix}_email`] as string | null) ?? null,
    avatarColor: row[`${prefix}_color`] as string,
  };
}

export function listUsers(db: DB): User[] {
  return (db.prepare('SELECT * FROM users ORDER BY name').all() as UserRow[]).map(mapUser);
}

export function getUser(db: DB, id: number): User {
  const row = db.prepare('SELECT * FROM users WHERE id = ?').get(id) as UserRow | undefined;
  if (!row) throw notFound('Usuario');
  return mapUser(row);
}

export function findUser(db: DB, id: number | null): User | null {
  if (id == null) return null;
  const row = db.prepare('SELECT * FROM users WHERE id = ?').get(id) as UserRow | undefined;
  return row ? mapUser(row) : null;
}
