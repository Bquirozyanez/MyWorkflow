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

export const VERSION_STATUSES = ['unreleased', 'released', 'archived'] as const;
export type VersionStatus = (typeof VERSION_STATUSES)[number];

export const VERSION_STATUS_LABELS: Record<VersionStatus, string> = {
  unreleased: 'Sin publicar',
  released: 'Publicada',
  archived: 'Archivada',
};

/** Tipos de widget de un dashboard. */
export const GADGET_TYPES = ['filterResults', 'distribution', 'counter', 'createdResolved', 'sprintBurndown'] as const;
export type GadgetType = (typeof GADGET_TYPES)[number];

export const GADGET_TYPE_LABELS: Record<GadgetType, string> = {
  filterResults: 'Resultados de un filtro',
  distribution: 'Distribución',
  counter: 'Contador',
  createdResolved: 'Creadas vs resueltas',
  sprintBurndown: 'Burndown del sprint activo',
};

/** Widgets que necesitan un filtro guardado. */
export const GADGETS_WITH_FILTER: readonly GadgetType[] = ['filterResults', 'distribution', 'counter', 'createdResolved'];

/** Campos por los que se puede agrupar una distribución. */
export const GROUP_BY_FIELDS = ['status', 'category', 'type', 'priority', 'assignee', 'project', 'label', 'version', 'sprint'] as const;
export type GroupByField = (typeof GROUP_BY_FIELDS)[number];

export const GROUP_BY_LABELS: Record<GroupByField, string> = {
  status: 'Estado',
  category: 'Categoría de estado',
  type: 'Tipo',
  priority: 'Prioridad',
  assignee: 'Responsable',
  project: 'Proyecto',
  label: 'Etiqueta',
  version: 'Versión',
  sprint: 'Sprint',
};

/** Unidad de los reports de sprint. */
export const REPORT_UNITS = ['points', 'count'] as const;
export type ReportUnit = (typeof REPORT_UNITS)[number];

// ---- Pizarras (Fase 4)
/** Tipos de elemento de una pizarra. */
export const WHITEBOARD_NODE_TYPES = ['shape', 'sticky', 'text', 'frame', 'mindmap', 'issueCard', 'gantt'] as const;
export type WhiteboardNodeType = (typeof WHITEBOARD_NODE_TYPES)[number];
/** Tamaño máximo del contenido serializado de una pizarra. */
export const WHITEBOARD_MAX_BYTES = 5 * 1024 * 1024;

// ---- Ajustes del usuario (menú del perfil)
/** 'default' = español con los términos del tracker en inglés (como siempre); 'es' = todo en español. */
export const LANGUAGES = ['default', 'es', 'en'] as const;
export type Language = (typeof LANGUAGES)[number];

/** Crédito del autor (menú del perfil y «Acerca de» del escritorio): en español solo con el idioma `es`; el predeterminado va en inglés. */
export const DEVELOPER_NAME = 'Benjamin Quiroz';
export function developerCredit(language: Language): string {
  return language === 'es' ? `Desarrollado por ${DEVELOPER_NAME}` : `Developed by ${DEVELOPER_NAME}`;
}
export const THEMES = ['light', 'dark'] as const;
export type Theme = (typeof THEMES)[number];
