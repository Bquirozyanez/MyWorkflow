import { updateUserSettingsSchema, type UpdateUserSettingsInput, type User, type UserSettings } from '@myworkflow/shared';
import type { DB } from '../../db/connection';
import { badRequest, notFound } from '../../lib/errors';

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

export function getSettings(db: DB, id: number): UserSettings {
  const row = db
    .prepare('SELECT language, theme, first_name AS firstName, last_name AS lastName FROM users WHERE id = ?')
    .get(id) as UserSettings | undefined;
  if (!row) throw notFound('Usuario');
  return { language: row.language, theme: row.theme, firstName: row.firstName, lastName: row.lastName };
}

/**
 * Cambia idioma, tema y/o nombre y apellido; devuelve los ajustes completos. El nombre completo
 * (`users.name`, el que se ve en toda la app) se recalcula a partir de nombre y apellido.
 */
export function updateSettings(db: DB, id: number, input: UpdateUserSettingsInput): UserSettings {
  const data = updateUserSettingsSchema.parse(input);
  const next = { ...getSettings(db, id), ...data };
  const name = [next.firstName, next.lastName].filter(Boolean).join(' ');
  if (!name) throw badRequest('El nombre es obligatorio');
  db.prepare(
    "UPDATE users SET language = ?, theme = ?, first_name = ?, last_name = ?, name = ?, updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now') WHERE id = ?"
  ).run(next.language, next.theme, next.firstName, next.lastName, name, id);
  return next;
}
