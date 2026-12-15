-- MyWorkflow · nombre y apellido del usuario (menú del perfil). `users.name` sigue siendo el nombre
-- completo que se muestra en toda la app y se mantiene sincronizado al editar.
ALTER TABLE users ADD COLUMN first_name TEXT NOT NULL DEFAULT '';
ALTER TABLE users ADD COLUMN last_name TEXT NOT NULL DEFAULT '';
UPDATE users SET first_name = name;
