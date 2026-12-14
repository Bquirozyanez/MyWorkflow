-- MyWorkflow · Fase 1: núcleo (usuarios, proyectos, estados, board, issues, comentarios, historial).
-- Las fechas-hora se guardan en ISO 8601 UTC; las fechas sin hora como 'YYYY-MM-DD'.

CREATE TABLE users (
  id            INTEGER PRIMARY KEY,
  name          TEXT NOT NULL,
  email         TEXT UNIQUE,
  avatar_color  TEXT NOT NULL DEFAULT '#2b5fd9',
  created_at    TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  updated_at    TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

CREATE TABLE projects (
  id             INTEGER PRIMARY KEY,
  key            TEXT NOT NULL UNIQUE,
  name           TEXT NOT NULL,
  description    TEXT NOT NULL DEFAULT '',
  lead_id        INTEGER REFERENCES users(id) ON DELETE SET NULL,
  issue_counter  INTEGER NOT NULL DEFAULT 0,
  archived_at    TEXT,
  created_at     TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  updated_at     TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

-- Claves antiguas de un proyecto: WEB-12 sigue resolviendo tras renombrar WEB → SITE.
CREATE TABLE project_key_aliases (
  key         TEXT PRIMARY KEY,
  project_id  INTEGER NOT NULL REFERENCES projects(id) ON DELETE CASCADE
);

CREATE TABLE board_columns (
  id          INTEGER PRIMARY KEY,
  project_id  INTEGER NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  name        TEXT NOT NULL,
  position    INTEGER NOT NULL,
  wip_limit   INTEGER
);
CREATE INDEX idx_board_columns_project ON board_columns(project_id, position);

CREATE TABLE statuses (
  id          INTEGER PRIMARY KEY,
  project_id  INTEGER NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  name        TEXT NOT NULL,
  category    TEXT NOT NULL CHECK (category IN ('todo', 'in_progress', 'done')),
  position    INTEGER NOT NULL,
  column_id   INTEGER REFERENCES board_columns(id) ON DELETE SET NULL,
  UNIQUE (project_id, name)
);
CREATE INDEX idx_statuses_project ON statuses(project_id, position);

-- Transiciones permitidas. Sin filas para un proyecto = cualquier transición permitida.
-- from_status_id NULL = "desde cualquier estado".
CREATE TABLE transitions (
  id              INTEGER PRIMARY KEY,
  project_id      INTEGER NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  from_status_id  INTEGER REFERENCES statuses(id) ON DELETE CASCADE,
  to_status_id    INTEGER NOT NULL REFERENCES statuses(id) ON DELETE CASCADE,
  name            TEXT NOT NULL DEFAULT ''
);
CREATE INDEX idx_transitions_project ON transitions(project_id);

CREATE TABLE issues (
  id                INTEGER PRIMARY KEY,
  project_id        INTEGER NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  number            INTEGER NOT NULL,
  type              TEXT NOT NULL CHECK (type IN ('epic', 'story', 'task', 'bug', 'subtask')),
  title             TEXT NOT NULL,
  description_html  TEXT NOT NULL DEFAULT '',
  status_id         INTEGER NOT NULL REFERENCES statuses(id),
  priority          TEXT NOT NULL DEFAULT 'medium' CHECK (priority IN ('highest', 'high', 'medium', 'low', 'lowest')),
  assignee_id       INTEGER REFERENCES users(id) ON DELETE SET NULL,
  reporter_id       INTEGER REFERENCES users(id) ON DELETE SET NULL,
  parent_id         INTEGER REFERENCES issues(id) ON DELETE SET NULL,
  story_points      REAL,
  start_date        TEXT,
  due_date          TEXT,
  rank              TEXT NOT NULL,
  resolved_at       TEXT,
  created_at        TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  updated_at        TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  UNIQUE (project_id, number)
);
CREATE INDEX idx_issues_project_status ON issues(project_id, status_id);
CREATE INDEX idx_issues_project_rank ON issues(project_id, rank);
CREATE INDEX idx_issues_parent ON issues(parent_id);
CREATE INDEX idx_issues_assignee ON issues(assignee_id);
CREATE INDEX idx_issues_due ON issues(due_date);

CREATE TABLE labels (
  id    INTEGER PRIMARY KEY,
  name  TEXT NOT NULL UNIQUE COLLATE NOCASE
);

CREATE TABLE issue_labels (
  issue_id  INTEGER NOT NULL REFERENCES issues(id) ON DELETE CASCADE,
  label_id  INTEGER NOT NULL REFERENCES labels(id) ON DELETE CASCADE,
  PRIMARY KEY (issue_id, label_id)
);
CREATE INDEX idx_issue_labels_label ON issue_labels(label_id);

CREATE TABLE issue_links (
  id          INTEGER PRIMARY KEY,
  source_id   INTEGER NOT NULL REFERENCES issues(id) ON DELETE CASCADE,
  target_id   INTEGER NOT NULL REFERENCES issues(id) ON DELETE CASCADE,
  link_type   TEXT NOT NULL CHECK (link_type IN ('blocks', 'relates', 'duplicates', 'clones')),
  created_at  TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  UNIQUE (source_id, target_id, link_type),
  CHECK (source_id <> target_id)
);
CREATE INDEX idx_issue_links_target ON issue_links(target_id);

CREATE TABLE comments (
  id          INTEGER PRIMARY KEY,
  issue_id    INTEGER NOT NULL REFERENCES issues(id) ON DELETE CASCADE,
  author_id   INTEGER REFERENCES users(id) ON DELETE SET NULL,
  body_html   TEXT NOT NULL,
  created_at  TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  updated_at  TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);
CREATE INDEX idx_comments_issue ON comments(issue_id, created_at);

-- Historial legible de cambios por campo (pestaña "Historial").
CREATE TABLE issue_history (
  id          INTEGER PRIMARY KEY,
  issue_id    INTEGER NOT NULL REFERENCES issues(id) ON DELETE CASCADE,
  actor_id    INTEGER REFERENCES users(id) ON DELETE SET NULL,
  field       TEXT NOT NULL,
  old_value   TEXT,
  new_value   TEXT,
  created_at  TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);
CREATE INDEX idx_issue_history_issue ON issue_history(issue_id, created_at);

-- Registro estructurado de cambios de estado (base de burndown, velocidad, completadas/semana).
-- from_* es NULL en la creación de la issue.
CREATE TABLE status_changes (
  id              INTEGER PRIMARY KEY,
  issue_id        INTEGER NOT NULL REFERENCES issues(id) ON DELETE CASCADE,
  project_id      INTEGER NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  from_status_id  INTEGER REFERENCES statuses(id) ON DELETE SET NULL,
  to_status_id    INTEGER REFERENCES statuses(id) ON DELETE SET NULL,
  from_category   TEXT,
  to_category     TEXT NOT NULL,
  actor_id        INTEGER REFERENCES users(id) ON DELETE SET NULL,
  changed_at      TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);
CREATE INDEX idx_status_changes_issue ON status_changes(issue_id, changed_at);
CREATE INDEX idx_status_changes_project ON status_changes(project_id, changed_at);

-- Usuario único por ahora (sin login). La arquitectura ya referencia users en todos los actores.
INSERT INTO users (id, name, email, avatar_color) VALUES (1, 'Yo', NULL, '#2b5fd9');
