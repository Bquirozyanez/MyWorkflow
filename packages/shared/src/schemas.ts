import { z } from 'zod';
import {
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
