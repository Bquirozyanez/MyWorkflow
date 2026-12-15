-- MyWorkflow · Fase 4: pizarras (diagramas, mapas mentales, tarjetas de issues y cartas Gantt).
-- El lienzo completo se guarda como JSON (`content_json`); `revision` sube en cada guardado y
-- permite detectar que otra pestaña guardó antes (409).

CREATE TABLE whiteboards (
  id            INTEGER PRIMARY KEY,
  owner_id      INTEGER REFERENCES users(id) ON DELETE CASCADE,
  name          TEXT NOT NULL,
  description   TEXT NOT NULL DEFAULT '',
  content_json  TEXT NOT NULL DEFAULT '{"version":1,"nodes":[],"edges":[]}',
  revision      INTEGER NOT NULL DEFAULT 0,
  is_favorite   INTEGER NOT NULL DEFAULT 0,
  created_at    TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  updated_at    TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);
CREATE INDEX idx_whiteboards_owner ON whiteboards(owner_id, updated_at);
