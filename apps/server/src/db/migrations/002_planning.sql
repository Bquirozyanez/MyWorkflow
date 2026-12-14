-- MyWorkflow · Fase 2: sprints, eventos de sprint, vistos recientemente y filtros guardados.

CREATE TABLE sprints (
  id            INTEGER PRIMARY KEY,
  project_id    INTEGER NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  name          TEXT NOT NULL,
  goal          TEXT NOT NULL DEFAULT '',
  state         TEXT NOT NULL DEFAULT 'future' CHECK (state IN ('future', 'active', 'closed')),
  start_date    TEXT,
  end_date      TEXT,
  started_at    TEXT,
  completed_at  TEXT,
  position      INTEGER NOT NULL DEFAULT 0,
  created_at    TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  updated_at    TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);
CREATE INDEX idx_sprints_project ON sprints(project_id, state, position);
-- Un solo sprint activo por proyecto.
CREATE UNIQUE INDEX idx_sprints_one_active ON sprints(project_id) WHERE state = 'active';

-- NULL = la issue está en el backlog.
ALTER TABLE issues ADD COLUMN sprint_id INTEGER REFERENCES sprints(id) ON DELETE SET NULL;
CREATE INDEX idx_issues_sprint ON issues(sprint_id);

-- Cambios de alcance de un sprint (base del burndown):
--   committed        al iniciar el sprint, una fila por issue con sus puntos
--   added / removed  issue que entra/sale de un sprint activo
--   estimate_changed cambio de story points estando en un sprint activo
--   completed        issue hecha al completar el sprint
--   carried_over     issue sin terminar al completar el sprint
CREATE TABLE sprint_events (
  id             INTEGER PRIMARY KEY,
  sprint_id      INTEGER NOT NULL REFERENCES sprints(id) ON DELETE CASCADE,
  issue_id       INTEGER NOT NULL REFERENCES issues(id) ON DELETE CASCADE,
  event          TEXT NOT NULL CHECK (event IN ('committed', 'added', 'removed', 'estimate_changed', 'completed', 'carried_over')),
  points_before  REAL,
  points_after   REAL,
  actor_id       INTEGER REFERENCES users(id) ON DELETE SET NULL,
  at             TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);
CREATE INDEX idx_sprint_events_sprint ON sprint_events(sprint_id, at);

CREATE TABLE recent_views (
  user_id    INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  issue_id   INTEGER NOT NULL REFERENCES issues(id) ON DELETE CASCADE,
  viewed_at  TEXT NOT NULL,
  PRIMARY KEY (user_id, issue_id)
);
CREATE INDEX idx_recent_views_user ON recent_views(user_id, viewed_at DESC);

CREATE TABLE saved_filters (
  id           INTEGER PRIMARY KEY,
  owner_id     INTEGER REFERENCES users(id) ON DELETE CASCADE,
  name         TEXT NOT NULL,
  description  TEXT NOT NULL DEFAULT '',
  query_json   TEXT NOT NULL,
  is_favorite  INTEGER NOT NULL DEFAULT 0,
  created_at   TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  updated_at   TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);
CREATE INDEX idx_saved_filters_owner ON saved_filters(owner_id, name);
