-- MyWorkflow · Fase 3: versiones (releases) y dashboards.

CREATE TABLE versions (
  id            INTEGER PRIMARY KEY,
  project_id    INTEGER NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  name          TEXT NOT NULL,
  description   TEXT NOT NULL DEFAULT '',
  status        TEXT NOT NULL DEFAULT 'unreleased' CHECK (status IN ('unreleased', 'released', 'archived')),
  start_date    TEXT,
  release_date  TEXT,
  released_at   TEXT,
  position      INTEGER NOT NULL DEFAULT 0,
  created_at    TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  updated_at    TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);
CREATE UNIQUE INDEX idx_versions_name ON versions(project_id, name COLLATE NOCASE);

-- Versión de entrega de la issue (una como máximo). NULL = sin versión.
ALTER TABLE issues ADD COLUMN fix_version_id INTEGER REFERENCES versions(id) ON DELETE SET NULL;
CREATE INDEX idx_issues_fix_version ON issues(fix_version_id);

CREATE TABLE dashboards (
  id           INTEGER PRIMARY KEY,
  owner_id     INTEGER REFERENCES users(id) ON DELETE CASCADE,
  name         TEXT NOT NULL,
  description  TEXT NOT NULL DEFAULT '',
  columns      INTEGER NOT NULL DEFAULT 2 CHECK (columns BETWEEN 1 AND 3),
  is_favorite  INTEGER NOT NULL DEFAULT 0,
  created_at   TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  updated_at   TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

-- Widgets: el filtro se pone a NULL si se borra (el widget avisa en lugar de desaparecer).
CREATE TABLE dashboard_gadgets (
  id            INTEGER PRIMARY KEY,
  dashboard_id  INTEGER NOT NULL REFERENCES dashboards(id) ON DELETE CASCADE,
  type          TEXT NOT NULL,
  title         TEXT NOT NULL DEFAULT '',
  filter_id     INTEGER REFERENCES saved_filters(id) ON DELETE SET NULL,
  config_json   TEXT NOT NULL DEFAULT '{}',
  col           INTEGER NOT NULL DEFAULT 0,
  position      INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX idx_gadgets_dashboard ON dashboard_gadgets(dashboard_id, col, position);
