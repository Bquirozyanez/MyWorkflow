-- MyWorkflow · ajustes del usuario (menú del perfil): idioma de la interfaz y tema.
-- Se guardan en la BD y no solo en el navegador: la app de escritorio arranca en un puerto libre
-- distinto cada vez (otro origen = otro localStorage) y así viajan con las copias de seguridad.
-- language: 'default' (español con los términos del tracker en inglés) | 'es' | 'en'.
ALTER TABLE users ADD COLUMN language TEXT NOT NULL DEFAULT 'default';
ALTER TABLE users ADD COLUMN theme TEXT NOT NULL DEFAULT 'light';
