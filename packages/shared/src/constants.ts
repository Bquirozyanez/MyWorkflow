export const ISSUE_TYPES = ['epic', 'story', 'task', 'bug', 'subtask'] as const;
export type IssueType = (typeof ISSUE_TYPES)[number];

export const PRIORITIES = ['highest', 'high', 'medium', 'low', 'lowest'] as const;
export type Priority = (typeof PRIORITIES)[number];

export const STATUS_CATEGORIES = ['todo', 'in_progress', 'done'] as const;
export type StatusCategory = (typeof STATUS_CATEGORIES)[number];

export const LINK_TYPES = ['blocks', 'relates', 'duplicates', 'clones'] as const;
export type LinkType = (typeof LINK_TYPES)[number];

/** Texto de cada dirección de un enlace (saliente / entrante). */
export const LINK_LABELS: Record<LinkType, { outward: string; inward: string }> = {
  blocks: { outward: 'bloquea a', inward: 'está bloqueada por' },
  relates: { outward: 'se relaciona con', inward: 'se relaciona con' },
  duplicates: { outward: 'duplica a', inward: 'está duplicada por' },
  clones: { outward: 'clona a', inward: 'es clonada por' },
};

export const ISSUE_TYPE_LABELS: Record<IssueType, string> = {
  epic: 'Épica',
  story: 'Historia',
  task: 'Tarea',
  bug: 'Bug',
  subtask: 'Subtarea',
};

export const PRIORITY_LABELS: Record<Priority, string> = {
  highest: 'Máxima',
  high: 'Alta',
  medium: 'Media',
  low: 'Baja',
  lowest: 'Mínima',
};

export const STATUS_CATEGORY_LABELS: Record<StatusCategory, string> = {
  todo: 'Por hacer',
  in_progress: 'En curso',
  done: 'Hecho',
};

/** Clave de proyecto: empieza por letra, 2–10 caracteres A-Z/0-9. */
export const PROJECT_KEY_REGEX = /^[A-Z][A-Z0-9]{1,9}$/;
/** Clave de issue, p. ej. WEB-12. */
export const ISSUE_KEY_REGEX = /^([A-Z][A-Z0-9]{1,9})-(\d+)$/;

/** Fecha sin hora (YYYY-MM-DD) para evitar desfases de zona horaria. */
export const DATE_ONLY_REGEX = /^\d{4}-\d{2}-\d{2}$/;

export const SPRINT_STATES = ['future', 'active', 'closed'] as const;
export type SprintState = (typeof SPRINT_STATES)[number];

export const SPRINT_STATE_LABELS: Record<SprintState, string> = {
  future: 'Futuro',
  active: 'Activo',
  closed: 'Cerrado',
};

/** Destino de las issues sin terminar al completar un sprint. */
export const COMPLETE_SPRINT_TARGETS = ['backlog', 'next', 'new'] as const;
export type CompleteSprintTarget = (typeof COMPLETE_SPRINT_TARGETS)[number];
