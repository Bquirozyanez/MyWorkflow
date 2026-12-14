import { z } from 'zod';
import {
  COMPLETE_SPRINT_TARGETS,
  DATE_ONLY_REGEX,
  ISSUE_TYPES,
  LINK_TYPES,
  PRIORITIES,
  PROJECT_KEY_REGEX,
  STATUS_CATEGORIES,
} from './constants';

const projectKey = z
  .string()
  .trim()
  .toUpperCase()
  .regex(PROJECT_KEY_REGEX, 'La clave debe empezar por letra y tener 2–10 caracteres (A-Z, 0-9)');

const dateOnly = z.string().regex(DATE_ONLY_REGEX, 'Formato de fecha YYYY-MM-DD').nullable();

export const createProjectSchema = z.object({
  key: projectKey,
  name: z.string().trim().min(1, 'El nombre es obligatorio').max(80),
  description: z.string().max(2000).optional().default(''),
  leadId: z.number().int().positive().nullable().optional(),
});
export type CreateProjectInput = z.input<typeof createProjectSchema>;

export const updateProjectSchema = z.object({
  key: projectKey.optional(),
  name: z.string().trim().min(1).max(80).optional(),
  description: z.string().max(2000).optional(),
  leadId: z.number().int().positive().nullable().optional(),
});
export type UpdateProjectInput = z.input<typeof updateProjectSchema>;

const issueFields = {
  title: z.string().trim().min(1, 'El resumen es obligatorio').max(255),
  descriptionHtml: z.string().max(200_000),
  priority: z.enum(PRIORITIES),
  statusId: z.number().int().positive(),
  assigneeId: z.number().int().positive().nullable(),
  parentId: z.number().int().positive().nullable(),
  storyPoints: z.number().min(0).max(1000).nullable(),
  startDate: dateOnly,
  dueDate: dateOnly,
  labels: z.array(z.string().trim().min(1).max(50).regex(/^\S+$/, 'Las etiquetas no llevan espacios')).max(30),
  /** null = backlog. */
  sprintId: z.number().int().positive().nullable(),
};

export const createIssueSchema = z.object({
  projectKey: projectKey,
  type: z.enum(ISSUE_TYPES),
  title: issueFields.title,
  descriptionHtml: issueFields.descriptionHtml.optional().default(''),
  priority: issueFields.priority.optional().default('medium'),
  statusId: issueFields.statusId.optional(),
  assigneeId: issueFields.assigneeId.optional().default(null),
  parentId: issueFields.parentId.optional().default(null),
  storyPoints: issueFields.storyPoints.optional().default(null),
  startDate: issueFields.startDate.optional().default(null),
  dueDate: issueFields.dueDate.optional().default(null),
  labels: issueFields.labels.optional().default([]),
  sprintId: issueFields.sprintId.optional().default(null),
});
export type CreateIssueInput = z.input<typeof createIssueSchema>;

export const updateIssueSchema = z
  .object({
    type: z.enum(ISSUE_TYPES),
    ...issueFields,
  })
  .partial();
export type UpdateIssueInput = z.input<typeof updateIssueSchema>;

/** Mover una issue en el board: nuevo estado y/o posición entre dos vecinas. */
export const moveIssueSchema = z.object({
  statusId: z.number().int().positive().optional(),
  /** Si se indica, mueve la issue a ese sprint (null = backlog). */
  sprintId: z.number().int().positive().nullable().optional(),
  prevIssueId: z.number().int().positive().nullable().optional(),
  nextIssueId: z.number().int().positive().nullable().optional(),
});
export type MoveIssueInput = z.input<typeof moveIssueSchema>;

export const commentSchema = z.object({
  bodyHtml: z.string().trim().min(1, 'El comentario está vacío').max(100_000),
});

export const createLinkSchema = z.object({
  targetKey: z.string().trim().toUpperCase(),
  type: z.enum(LINK_TYPES),
});

export const issueQuerySchema = z.object({
  q: z.string().optional(),
  type: z.union([z.enum(ISSUE_TYPES), z.array(z.enum(ISSUE_TYPES))]).optional(),
  label: z.union([z.string(), z.array(z.string())]).optional(),
  assigneeId: z.coerce.number().int().optional(),
  statusId: z.coerce.number().int().optional(),
  parentId: z.coerce.number().int().optional(),
  limit: z.coerce.number().int().min(1).max(1000).optional(),
});

export const createColumnSchema = z.object({ name: z.string().trim().min(1).max(40) });
export const updateColumnSchema = z.object({
  name: z.string().trim().min(1).max(40).optional(),
  wipLimit: z.number().int().min(1).max(999).nullable().optional(),
});
export const reorderSchema = z.object({ ids: z.array(z.number().int().positive()).min(1) });

export const createStatusSchema = z.object({
  name: z.string().trim().min(1).max(40),
  category: z.enum(STATUS_CATEGORIES),
  columnId: z.number().int().positive().nullable().optional(),
});
export const updateStatusSchema = z.object({
  name: z.string().trim().min(1).max(40).optional(),
  category: z.enum(STATUS_CATEGORIES).optional(),
  columnId: z.number().int().positive().nullable().optional(),
});

// ---- Fase 2: sprints, transiciones, búsqueda y filtros -------------------------

const sprintDates = {
  startDate: dateOnly.optional(),
  endDate: dateOnly.optional(),
};

export const createSprintSchema = z.object({
  name: z.string().trim().min(1).max(80).optional(),
  goal: z.string().max(2000).optional(),
  ...sprintDates,
});
export type CreateSprintInput = z.input<typeof createSprintSchema>;

export const updateSprintSchema = z.object({
  name: z.string().trim().min(1).max(80).optional(),
  goal: z.string().max(2000).optional(),
  ...sprintDates,
});
export type UpdateSprintInput = z.input<typeof updateSprintSchema>;

export const startSprintSchema = z.object({
  name: z.string().trim().min(1).max(80).optional(),
  goal: z.string().max(2000).optional(),
  startDate: z.string().regex(DATE_ONLY_REGEX, 'Fecha de inicio obligatoria (YYYY-MM-DD)'),
  endDate: z.string().regex(DATE_ONLY_REGEX, 'Fecha de fin obligatoria (YYYY-MM-DD)'),
});
export type StartSprintInput = z.input<typeof startSprintSchema>;

export const completeSprintSchema = z.object({
  moveOpenTo: z.enum(COMPLETE_SPRINT_TARGETS).default('backlog'),
});
export type CompleteSprintInput = z.input<typeof completeSprintSchema>;

export const setTransitionsSchema = z.object({
  transitions: z
    .array(
      z.object({
        fromStatusId: z.number().int().positive().nullable(),
        toStatusId: z.number().int().positive(),
        name: z.string().max(60).optional(),
      })
    )
    .max(500),
});
export type SetTransitionsInput = z.input<typeof setTransitionsSchema>;

const dateRange = z
  .object({
    from: z.string().regex(DATE_ONLY_REGEX).optional(),
    to: z.string().regex(DATE_ONLY_REGEX).optional(),
  })
  .optional();

export const SEARCH_SORT_FIELDS = ['rank', 'key', 'created', 'updated', 'due', 'priority', 'status'] as const;
export type SearchSortField = (typeof SEARCH_SORT_FIELDS)[number];
export const DUE_PRESETS = ['overdue', 'thisWeek', 'none'] as const;
export type DuePreset = (typeof DUE_PRESETS)[number];

/**
 * Consulta de búsqueda de issues (Filters, Your work, Dashboards).
 * Dentro de un mismo criterio los valores se combinan con OR; entre criterios, con AND.
 */
export const searchQuerySchema = z.object({
  projectKeys: z.array(z.string().trim().toUpperCase()).optional(),
  types: z.array(z.enum(ISSUE_TYPES)).optional(),
  priorities: z.array(z.enum(PRIORITIES)).optional(),
  labels: z.array(z.string()).optional(),
  /** Estado por nombre (sin distinguir mayúsculas) o por categoría: se unen con OR. */
  statusNames: z.array(z.string()).optional(),
  statusCategories: z.array(z.enum(STATUS_CATEGORIES)).optional(),
  assignee: z.array(z.union([z.literal('me'), z.literal('unassigned'), z.number().int().positive()])).optional(),
  sprint: z
    .array(z.union([z.literal('active'), z.literal('future'), z.literal('closed'), z.literal('backlog'), z.number().int().positive()]))
    .optional(),
  created: dateRange,
  updated: dateRange,
  due: dateRange,
  duePreset: z.enum(DUE_PRESETS).optional(),
  /** true = con story points; false = sin estimar. */
  estimated: z.boolean().optional(),
  text: z.string().max(200).optional(),
  sort: z
    .object({ field: z.enum(SEARCH_SORT_FIELDS), dir: z.enum(['asc', 'desc']).default('asc') })
    .optional(),
  limit: z.number().int().min(1).max(2000).optional(),
});
export type SearchQuery = z.input<typeof searchQuerySchema>;

export const savedFilterSchema = z.object({
  name: z.string().trim().min(1, 'El nombre es obligatorio').max(80),
  description: z.string().max(500).optional().default(''),
  query: searchQuerySchema,
  isFavorite: z.boolean().optional().default(false),
});
export type SavedFilterInput = z.input<typeof savedFilterSchema>;
export const updateSavedFilterSchema = savedFilterSchema.partial();
