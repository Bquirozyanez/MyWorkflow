import {
  exportCsvSchema,
  importCsvSchema,
  ISSUE_KEY_REGEX,
  ISSUE_TYPE_LABELS,
  PRIORITY_LABELS,
  toCsv,
  type CsvImportResult,
  type ImportCsvInput,
  type IssueType,
  type Priority,
} from '@myworkflow/shared';
import type { DB } from '../../db/connection';
import type { Ctx } from '../../lib/context';
import { AppError, badRequest } from '../../lib/errors';
import { htmlToText, textToHtml } from '../../lib/html';
import { translateMessage } from '../../lib/i18n';
import { createIssue, getIssueRowByKey } from '../issues/service';
import { getProjectRowByKey } from '../projects/service';
import { searchIssues } from '../search/service';
import { createVersion } from '../versions/service';
import { listStatuses } from '../workflow/service';

// ---- Exportar -------------------------------------------------------------------

export const CSV_EXPORT_HEADERS = [
  'Clave',
  'Resumen',
  'Tipo',
  'Estado',
  'Prioridad',
  'Responsable',
  'Padre',
  'Sprint',
  'Versión',
  'Story points',
  'Etiquetas',
  'Fecha de inicio',
  'Fecha límite',
  'Creada',
  'Actualizada',
  'Resuelta',
  'Descripción',
];

/** CSV de las issues de una búsqueda. Con `;` los decimales usan coma (Excel en español). */
export function exportIssuesCsv(db: DB, input: unknown, userId: number): string {
  const { query, delimiter } = exportCsvSchema.parse(input);
  const issues = searchIssues(db, { ...query, limit: 2000 }, { userId });
  const num = (n: number | null) => (n == null ? '' : delimiter === ';' ? String(n).replace('.', ',') : String(n));
  const rows = issues.map((i) => [
    i.key,
    i.title,
    ISSUE_TYPE_LABELS[i.type],
    i.status.name,
    PRIORITY_LABELS[i.priority],
    i.assignee?.name ?? '',
    i.parent?.key ?? '',
    i.sprint?.name ?? '',
    i.fixVersion?.name ?? '',
    num(i.storyPoints),
    i.labels.join(' '),
    i.startDate ?? '',
    i.dueDate ?? '',
    i.createdAt,
    i.updatedAt,
    i.resolvedAt ?? '',
    htmlToText(i.descriptionHtml),
  ]);
  return toCsv([CSV_EXPORT_HEADERS, ...rows], delimiter);
}

// ---- Importar -------------------------------------------------------------------

const norm = (s: string) =>
  s
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[\s_-]+/g, '');

const TYPE_ALIASES: Record<string, IssueType> = {
  ...Object.fromEntries(Object.entries(ISSUE_TYPE_LABELS).map(([k, v]) => [norm(v), k as IssueType])),
  ...Object.fromEntries(Object.keys(ISSUE_TYPE_LABELS).map((k) => [norm(k), k as IssueType])),
  error: 'bug',
  defecto: 'bug',
  subtareas: 'subtask',
  historiadeusuario: 'story',
  userstory: 'story',
};

const PRIORITY_ALIASES: Record<string, Priority> = {
  ...Object.fromEntries(Object.entries(PRIORITY_LABELS).map(([k, v]) => [norm(v), k as Priority])),
  ...Object.fromEntries(Object.keys(PRIORITY_LABELS).map((k) => [norm(k), k as Priority])),
  muyalta: 'highest',
  critica: 'highest',
  urgente: 'highest',
  normal: 'medium',
  muybaja: 'lowest',
};

/** Acepta YYYY-MM-DD, D/M/YYYY y D-M-YYYY (formato de Excel en español). */
export function parseDateField(s: string): string | null {
  const t = s.trim();
  if (!t) return null;
  let y: number, m: number, d: number;
  const iso = /^(\d{4})-(\d{1,2})-(\d{1,2})(?:[T ].*)?$/.exec(t);
  const dmy = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})$/.exec(t);
  if (iso) [y, m, d] = [Number(iso[1]), Number(iso[2]), Number(iso[3])];
  else if (dmy) [d, m, y] = [Number(dmy[1]), Number(dmy[2]), Number(dmy[3])];
  else throw new Error(`Fecha no válida: "${t}" (usa AAAA-MM-DD o DD/MM/AAAA)`);
  const date = new Date(Date.UTC(y, m - 1, d));
  if (date.getUTCMonth() !== m - 1 || date.getUTCDate() !== d) throw new Error(`Fecha no válida: "${t}"`);
  return `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
}

export function parsePoints(s: string): number | null {
  const t = s.trim().replace(',', '.');
  if (!t) return null;
  const n = Number(t);
  if (!Number.isFinite(n) || n < 0 || n > 1000) throw new Error(`Story points no válidos: "${s.trim()}"`);
  return n;
}

/** Señal para deshacer la transacción tras validar (dry run) o si hubo errores. */
class Rollback extends Error {}

const TYPE_ORDER: Record<IssueType, number> = { epic: 0, story: 1, task: 1, bug: 1, subtask: 2 };

/**
 * Importa filas (ya asignadas a campos) en un proyecto. Todo o nada: si alguna fila falla
 * no se crea ninguna issue. Con `dryRun` se valida igual (dentro de una transacción que se deshace).
 * Las épicas se crean primero y las subtareas al final para poder resolver padres del propio archivo
 * (columna `key`) o de issues existentes del proyecto.
 */
export function importIssuesCsv(ctx: Ctx, projectKey: string, input: ImportCsvInput): CsvImportResult {
  const { rows, dryRun } = importCsvSchema.parse(input);
  const { db } = ctx;
  const project = getProjectRowByKey(db, projectKey);
  if (project.archived_at) throw badRequest('El proyecto está archivado');
  const statuses = new Map(listStatuses(db, project.id).map((s) => [norm(s.name), s.id]));
  const users = db.prepare('SELECT id, name FROM users').all() as { id: number; name: string }[];
  const result: CsvImportResult = { valid: 0, errors: [], created: [], createdVersions: [] };

  const prepared = rows.map((r, index) => {
    const raw = (f: string) => (r[f] ?? '').trim();
    const typeName = raw('type');
    const type: IssueType | undefined = typeName ? TYPE_ALIASES[norm(typeName)] : 'task';
    return { r, raw, index, type, typeName };
  });
  const order = [...prepared].sort((a, b) => (TYPE_ORDER[a.type ?? 'task'] ?? 1) - (TYPE_ORDER[b.type ?? 'task'] ?? 1) || a.index - b.index);
  const fileKeys = new Map<string, number>();

  try {
    db.transaction(() => {
      for (const p of order) {
        const line = p.index + 2; // +1 cabecera, +1 base 1
        try {
          db.transaction(() => {
            const { raw, type } = p;
            if (!type) throw new Error(`Tipo desconocido: "${p.typeName}"`);
            const title = raw('title');
            if (!title) throw new Error('Falta el resumen');
            if (title.length > 255) throw new Error('El resumen supera los 255 caracteres');

            let statusId: number | undefined;
            if (raw('status')) {
              statusId = statuses.get(norm(raw('status')));
              if (!statusId) throw new Error(`Estado desconocido en este proyecto: "${raw('status')}"`);
            }
            let priority: Priority = 'medium';
            if (raw('priority')) {
              const pr = PRIORITY_ALIASES[norm(raw('priority'))];
              if (!pr) throw new Error(`Prioridad desconocida: "${raw('priority')}"`);
              priority = pr;
            }
            // Un único usuario: "yo"/"me" o su nombre; cualquier otro nombre queda sin asignar.
            const a = norm(raw('assignee'));
            const assigneeId = !a ? null : a === 'yo' || a === 'me' ? ctx.userId : (users.find((u) => norm(u.name) === a)?.id ?? null);

            let parentId: number | null = null;
            const parentKey = raw('parent').toUpperCase();
            if (parentKey) {
              parentId = fileKeys.get(parentKey) ?? null;
              if (parentId == null) {
                if (!ISSUE_KEY_REGEX.test(parentKey)) throw new Error(`Padre no válido: "${raw('parent')}" (usa una clave como ${project.key}-12)`);
                try {
                  parentId = getIssueRowByKey(db, parentKey).id;
                } catch {
                  throw new Error(`No existe la issue padre ${parentKey}`);
                }
              }
            }

            let sprintId: number | null = null;
            if (raw('sprint') && type !== 'epic' && type !== 'subtask') {
              const sp = db
                .prepare(`SELECT id FROM sprints WHERE project_id = ? AND name = ? COLLATE NOCASE AND state <> 'closed'`)
                .pluck()
                .get(project.id, raw('sprint')) as number | undefined;
              if (!sp) throw new Error(`No hay ningún sprint abierto llamado "${raw('sprint')}"`);
              sprintId = sp;
            }

            let fixVersionId: number | null = null;
            if (raw('version')) {
              const v = db
                .prepare('SELECT id, status FROM versions WHERE project_id = ? AND name = ? COLLATE NOCASE')
                .get(project.id, raw('version')) as { id: number; status: string } | undefined;
              if (v?.status === 'archived') throw new Error(`La versión "${raw('version')}" está archivada`);
              if (v) fixVersionId = v.id;
              else {
                fixVersionId = createVersion(ctx, project.id, { name: raw('version') }).id;
                result.createdVersions.push(raw('version'));
              }
            }

            const issue = createIssue(ctx, {
              projectKey: project.key,
              type,
              title,
              descriptionHtml: textToHtml(raw('description')),
              priority,
              statusId,
              assigneeId,
              parentId,
              storyPoints: parsePoints(raw('storyPoints')),
              startDate: parseDateField(raw('startDate')),
              dueDate: parseDateField(raw('dueDate')),
              labels: raw('labels')
                .split(/[\s,;]+/)
                .filter(Boolean)
                .map((l) => l.slice(0, 50)),
              sprintId,
              fixVersionId,
            });
            if (raw('key')) fileKeys.set(raw('key').toUpperCase(), issue.id);
            result.created.push(issue.key);
            result.valid++;
          })();
        } catch (e) {
          const zodIssues = (e as { issues?: { message: string; path: PropertyKey[] }[] }).issues;
          const message = zodIssues?.length
            ? `${zodIssues[0]!.path.join('.')}: ${zodIssues[0]!.message}`
            : e instanceof AppError || e instanceof Error
              ? e.message
              : String(e);
          result.errors.push({ row: line, message: translateMessage(message, ctx.lang) });
        }
      }
      if (dryRun || result.errors.length) throw new Rollback();
    })();
  } catch (e) {
    if (!(e instanceof Rollback)) throw e;
    result.created = [];
    result.createdVersions = dryRun && !result.errors.length ? result.createdVersions : [];
  }
  result.errors.sort((a, b) => a.row - b.row);
  return result;
}
