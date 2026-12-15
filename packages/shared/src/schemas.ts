import { z } from 'zod';
import {
  COMPLETE_SPRINT_TARGETS,
  DATE_ONLY_REGEX,
  GADGET_TYPES,
  GROUP_BY_FIELDS,
  ISSUE_TYPES,
  LANGUAGES,
  LINK_TYPES,
  PRIORITIES,
  PROJECT_KEY_REGEX,
  STATUS_CATEGORIES,
  THEMES,
  WHITEBOARD_NODE_TYPES,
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
  /** Versión de entrega (null = ninguna). */
  fixVersionId: z.number().int().positive().nullable(),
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
  fixVersionId: issueFields.fixVersionId.optional().default(null),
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

/** Enlaces «bloquea a» entre un conjunto de issues (dependencias de la carta Gantt). */
export const blockLinksQuerySchema = z.object({
  issueIds: z.array(z.number().int().positive()).max(2000),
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
  /** Versión de entrega por id; 'none' = sin versión. */
  versions: z.array(z.union([z.literal('none'), z.number().int().positive()])).optional(),
  /** true = con story points; false = sin estimar. */
  estimated: z.boolean().optional(),
  text: z.string().max(200).optional(),
  /** Issues concretas por id (tarjetas de las pizarras). Incluye proyectos archivados. */
  issueIds: z.array(z.number().int().positive()).max(2000).optional(),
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

// ---- Fase 3 -------------------------------------------------------------------

export const createVersionSchema = z.object({
  name: z.string().trim().min(1, 'El nombre es obligatorio').max(60),
  description: z.string().max(2000).optional().default(''),
  startDate: dateOnly.optional().default(null),
  releaseDate: dateOnly.optional().default(null),
});
export type CreateVersionInput = z.input<typeof createVersionSchema>;

export const updateVersionSchema = z.object({
  name: z.string().trim().min(1).max(60).optional(),
  description: z.string().max(2000).optional(),
  startDate: dateOnly.optional(),
  releaseDate: dateOnly.optional(),
  /** Archivar/desarchivar o deshacer una publicación ('released' solo con la acción Publicar). */
  status: z.enum(['unreleased', 'archived']).optional(),
});
export type UpdateVersionInput = z.input<typeof updateVersionSchema>;

export const releaseVersionSchema = z.object({
  /** Fecha de publicación; por defecto, la prevista o hoy. */
  releaseDate: dateOnly.optional(),
  /** Mover las issues sin terminar a otra versión (si se omite, se quedan). */
  moveOpenToVersionId: z.number().int().positive().optional(),
});
export type ReleaseVersionInput = z.input<typeof releaseVersionSchema>;

export const reportQuerySchema = z.object({
  unit: z.enum(['points', 'count']).optional().default('points'),
});

export const createDashboardSchema = z.object({
  name: z.string().trim().min(1, 'El nombre es obligatorio').max(80),
  description: z.string().max(500).optional().default(''),
  columns: z.number().int().min(1).max(3).optional().default(2),
  isFavorite: z.boolean().optional().default(false),
});
export type CreateDashboardInput = z.input<typeof createDashboardSchema>;
export const updateDashboardSchema = createDashboardSchema.partial();
export type UpdateDashboardInput = z.input<typeof updateDashboardSchema>;

/** Configuración de cada tipo de widget (todas opcionales con valores por defecto). */
export const gadgetConfigSchema = z.object({
  limit: z.number().int().min(1).max(50).optional(),
  groupBy: z.enum(GROUP_BY_FIELDS).optional(),
  days: z.number().int().min(7).max(180).optional(),
  projectKey: z.string().trim().toUpperCase().optional(),
  unit: z.enum(['points', 'count']).optional(),
});
export type GadgetConfig = z.infer<typeof gadgetConfigSchema>;

export const createGadgetSchema = z.object({
  type: z.enum(GADGET_TYPES),
  title: z.string().trim().max(80).optional().default(''),
  filterId: z.number().int().positive().nullable().optional().default(null),
  config: gadgetConfigSchema.optional().default({}),
  column: z.number().int().min(0).max(2).optional().default(0),
});
export type CreateGadgetInput = z.input<typeof createGadgetSchema>;
export const updateGadgetSchema = z.object({
  title: z.string().trim().max(80).optional(),
  filterId: z.number().int().positive().nullable().optional(),
  config: gadgetConfigSchema.optional(),
});
export type UpdateGadgetInput = z.input<typeof updateGadgetSchema>;
/** Nueva disposición completa: lista de widgets por columna, en orden. */
export const gadgetLayoutSchema = z.object({ columns: z.array(z.array(z.number().int().positive())).min(1).max(3) });
export type GadgetLayoutInput = z.input<typeof gadgetLayoutSchema>;

export const statsQuerySchema = z.object({ query: searchQuerySchema, groupBy: z.enum(GROUP_BY_FIELDS) });
export const createdResolvedQuerySchema = z.object({ query: searchQuerySchema, days: z.number().int().min(7).max(180).default(30) });

export const exportCsvSchema = z.object({
  query: searchQuerySchema,
  delimiter: z.enum([',', ';']).optional().default(';'),
});

/** Campos destino al importar un CSV. */
export const CSV_IMPORT_FIELDS = [
  'key',
  'title',
  'type',
  'status',
  'priority',
  'assignee',
  'parent',
  'storyPoints',
  'labels',
  'startDate',
  'dueDate',
  'description',
  'sprint',
  'version',
] as const;
export type CsvImportField = (typeof CSV_IMPORT_FIELDS)[number];

export const importCsvSchema = z.object({
  rows: z.array(z.record(z.string(), z.string())).min(1, 'El archivo no tiene filas').max(5000),
  dryRun: z.boolean().optional().default(false),
});
export type ImportCsvInput = z.input<typeof importCsvSchema>;

export const importJsonSchema = z.object({
  data: z.unknown(),
  /** Nuevas claves para proyectos cuya clave ya existe: { CLAVE_ANTIGUA: CLAVE_NUEVA }. */
  keyMap: z.record(z.string(), projectKey).optional().default({}),
  includeFilters: z.boolean().optional().default(true),
});

// ---- Pizarras (Fase 4)
const finite = z.number().finite();
const elementId = z.string().min(1).max(64);

/** Elemento del lienzo. `data` depende del tipo y lo interpreta la web. */
export const whiteboardNodeSchema = z.object({
  id: elementId,
  type: z.enum(WHITEBOARD_NODE_TYPES),
  position: z.object({ x: finite, y: finite }),
  width: z.number().positive().max(50_000).optional(),
  height: z.number().positive().max(50_000).optional(),
  /** Marco que contiene al elemento (su posición es relativa al marco). */
  parentId: elementId.optional(),
  zIndex: z.number().int().optional(),
  data: z.record(z.string(), z.unknown()).optional().default({}),
});
export type WhiteboardNode = z.infer<typeof whiteboardNodeSchema>;

/** Conector entre dos elementos. */
export const whiteboardEdgeSchema = z.object({
  id: elementId,
  source: elementId,
  target: elementId,
  sourceHandle: z.string().max(32).nullable().optional(),
  targetHandle: z.string().max(32).nullable().optional(),
  data: z.record(z.string(), z.unknown()).optional().default({}),
});
export type WhiteboardEdge = z.infer<typeof whiteboardEdgeSchema>;

export const whiteboardContentSchema = z
  .object({
    version: z.literal(1),
    nodes: z.array(whiteboardNodeSchema).max(5000),
    edges: z.array(whiteboardEdgeSchema).max(10_000),
    viewport: z.object({ x: finite, y: finite, zoom: z.number().min(0.01).max(20) }).optional(),
  })
  .superRefine((c, ctx) => {
    const ids = new Set<string>();
    for (const n of c.nodes) {
      if (ids.has(n.id)) ctx.addIssue({ code: 'custom', message: `Elemento repetido: ${n.id}`, path: ['nodes'] });
      ids.add(n.id);
    }
    for (const n of c.nodes) {
      if (n.parentId && !ids.has(n.parentId)) ctx.addIssue({ code: 'custom', message: `Marco inexistente: ${n.parentId}`, path: ['nodes'] });
    }
    for (const e of c.edges) {
      if (!ids.has(e.source) || !ids.has(e.target)) ctx.addIssue({ code: 'custom', message: `Conector sin extremo: ${e.id}`, path: ['edges'] });
    }
  });
export type WhiteboardContent = z.infer<typeof whiteboardContentSchema>;
export type WhiteboardContentInput = z.input<typeof whiteboardContentSchema>;

export const emptyWhiteboardContent = (): WhiteboardContent => ({ version: 1, nodes: [], edges: [] });

export const createWhiteboardSchema = z.object({
  name: z.string().trim().min(1, 'El nombre es obligatorio').max(120),
  description: z.string().max(1000).optional().default(''),
  isFavorite: z.boolean().optional().default(false),
  content: whiteboardContentSchema.optional(),
});
export type CreateWhiteboardInput = z.input<typeof createWhiteboardSchema>;

export const updateWhiteboardSchema = z.object({
  name: z.string().trim().min(1, 'El nombre es obligatorio').max(120).optional(),
  description: z.string().max(1000).optional(),
  isFavorite: z.boolean().optional(),
});
export type UpdateWhiteboardInput = z.input<typeof updateWhiteboardSchema>;

/** Guardar el lienzo: `revision` es la que tenía el cliente (control de concurrencia). `force` sobrescribe. */
export const saveWhiteboardContentSchema = z.object({
  content: whiteboardContentSchema,
  revision: z.number().int().min(0),
  force: z.boolean().optional().default(false),
});
export type SaveWhiteboardContentInput = z.input<typeof saveWhiteboardContentSchema>;

// ---- Ajustes del usuario
export const updateUserSettingsSchema = z.object({
  language: z.enum(LANGUAGES).optional(),
  theme: z.enum(THEMES).optional(),
  firstName: z.string().trim().max(60).optional(),
  lastName: z.string().trim().max(60).optional(),
});
export type UpdateUserSettingsInput = z.input<typeof updateUserSettingsSchema>;
