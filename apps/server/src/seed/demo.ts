import type { IssueType, Priority } from '@myworkflow/shared';
import type { DB } from '../db/connection';
import type { Ctx } from '../lib/context';
import { addComment, addLink, createIssue, updateIssue } from '../modules/issues/service';
import { addGadget, createDashboard } from '../modules/dashboards/service';
import { createFilter, recordView } from '../modules/filters/service';
import { createProject } from '../modules/projects/service';
import { completeSprint, createSprint, setIssueSprint, startSprint } from '../modules/sprints/service';
import { createVersion, releaseVersion } from '../modules/versions/service';
import { listStatuses } from '../modules/workflow/service';

export function isDatabaseEmpty(db: DB): boolean {
  return (db.prepare('SELECT count(*) FROM projects').pluck().get() as number) === 0;
}

/** true si la base de datos nunca se ha inicializado (user_version = 0). */
export const isFirstRun = (db: DB) => db.pragma('user_version', { simple: true }) === 0;
export const markInitialized = (db: DB) => void db.pragma('user_version = 1');

const DAY = 86_400_000;
const isoDaysAgo = (days: number, hour = 10) => {
  const d = new Date(Date.now() - days * DAY);
  d.setUTCHours(hour, 0, 0, 0);
  return d.toISOString();
};
const dateFromToday = (days: number) => new Date(Date.now() + days * DAY).toISOString().slice(0, 10);

interface SeedIssue {
  ref: string;
  type: IssueType;
  title: string;
  status: 'Por hacer' | 'En curso' | 'En revisión' | 'Hecho';
  priority?: Priority;
  parent?: string;
  points?: number;
  labels?: string[];
  mine?: boolean;
  start?: number;
  due?: number;
  createdDaysAgo: number;
  description?: string;
}

const DEMO_ISSUES: SeedIssue[] = [
  // Épicas
  { ref: 'E1', type: 'epic', title: 'Autenticación de usuarios', status: 'En curso', priority: 'high', labels: ['backend', 'seguridad'], start: -14, due: 10, createdDaysAgo: 21, mine: true,
    description: '<p>Permitir que las personas se registren e inicien sesión de forma segura.</p><ul><li>Registro con email</li><li>Inicio de sesión</li><li>Recuperar contraseña</li></ul>' },
  { ref: 'E2', type: 'epic', title: 'Panel de estadísticas', status: 'Por hacer', priority: 'medium', labels: ['frontend'], start: 7, due: 35, createdDaysAgo: 20,
    description: '<p>Vista con métricas de uso para el equipo.</p>' },
  { ref: 'E3', type: 'epic', title: 'Lanzamiento de la beta pública', status: 'Por hacer', priority: 'highest', labels: ['lanzamiento'], start: 0, due: 28, createdDaysAgo: 19, mine: true },
  // Historias / tareas / bugs
  { ref: 'S1', type: 'story', title: 'Como usuario quiero registrarme con mi email', status: 'Hecho', parent: 'E1', points: 5, labels: ['backend'], mine: true, createdDaysAgo: 18,
    description: '<p><strong>Criterios de aceptación</strong></p><ol><li>Formulario con email y contraseña</li><li>Validación de email duplicado</li><li>Email de confirmación</li></ol>' },
  { ref: 'S2', type: 'story', title: 'Como usuario quiero iniciar sesión', status: 'En revisión', parent: 'E1', points: 3, labels: ['backend', 'frontend'], mine: true, createdDaysAgo: 17, due: 2 },
  { ref: 'S3', type: 'story', title: 'Como usuario quiero recuperar mi contraseña', status: 'En curso', parent: 'E1', points: 5, labels: ['backend'], mine: true, createdDaysAgo: 16, priority: 'high', due: 4 },
  { ref: 'T1', type: 'task', title: 'Configurar el envío de emails transaccionales', status: 'Hecho', parent: 'E1', points: 2, labels: ['infra'], mine: true, createdDaysAgo: 15 },
  { ref: 'B1', type: 'bug', title: 'El botón "Entrar" no responde en Safari', status: 'En curso', parent: 'E1', priority: 'highest', points: 1, labels: ['frontend', 'safari'], mine: true, createdDaysAgo: 6, due: 1,
    description: '<p><strong>Pasos:</strong> abrir /login en Safari 17, rellenar datos y pulsar <code>Entrar</code>.</p><p><strong>Esperado:</strong> iniciar sesión. <strong>Actual:</strong> no ocurre nada.</p>' },
  { ref: 'S4', type: 'story', title: 'Como admin quiero ver usuarios activos por día', status: 'Por hacer', parent: 'E2', points: 8, labels: ['frontend', 'backend'], createdDaysAgo: 12 },
  { ref: 'S5', type: 'story', title: 'Como admin quiero exportar las métricas a CSV', status: 'Por hacer', parent: 'E2', points: 3, labels: ['backend'], createdDaysAgo: 12, priority: 'low' },
  { ref: 'T2', type: 'task', title: 'Elegir librería de gráficos', status: 'Por hacer', parent: 'E2', points: 1, labels: ['frontend'], mine: true, createdDaysAgo: 11, due: 5 },
  { ref: 'T3', type: 'task', title: 'Preparar la landing de la beta', status: 'En curso', parent: 'E3', points: 5, labels: ['frontend', 'marketing'], mine: true, createdDaysAgo: 9, start: -3, due: 6 },
  { ref: 'T4', type: 'task', title: 'Redactar términos y política de privacidad', status: 'Por hacer', parent: 'E3', points: 2, labels: ['legal'], createdDaysAgo: 9, priority: 'high', due: 14 },
  { ref: 'B2', type: 'bug', title: 'Error 500 al guardar un perfil sin foto', status: 'Por hacer', priority: 'high', points: 2, labels: ['backend'], mine: true, createdDaysAgo: 4, due: 3 },
  { ref: 'B3', type: 'bug', title: 'Texto cortado en el menú en pantallas pequeñas', status: 'Hecho', priority: 'low', points: 1, labels: ['frontend', 'responsive'], createdDaysAgo: 10 },
  { ref: 'T5', type: 'task', title: 'Actualizar dependencias del proyecto', status: 'En revisión', priority: 'low', points: 1, labels: ['infra'], mine: true, createdDaysAgo: 3 },
  { ref: 'T6', type: 'task', title: 'Configurar copias de seguridad de la base de datos', status: 'Por hacer', priority: 'medium', points: 3, labels: ['infra'], createdDaysAgo: 2 },
  { ref: 'S6', type: 'story', title: 'Como usuario quiero cambiar el idioma de la app', status: 'Por hacer', priority: 'lowest', points: 5, labels: ['frontend', 'i18n'], createdDaysAgo: 1 },
  // Subtareas
  { ref: 'ST1', type: 'subtask', title: 'Diseñar el formulario de recuperación', status: 'Hecho', parent: 'S3', mine: true, createdDaysAgo: 15 },
  { ref: 'ST2', type: 'subtask', title: 'Endpoint para generar el token de recuperación', status: 'En curso', parent: 'S3', mine: true, createdDaysAgo: 15 },
  { ref: 'ST3', type: 'subtask', title: 'Plantilla del email de recuperación', status: 'Por hacer', parent: 'S3', createdDaysAgo: 15 },
  { ref: 'ST4', type: 'subtask', title: 'Tests end-to-end del login', status: 'Por hacer', parent: 'S2', mine: true, createdDaysAgo: 14 },
  { ref: 'ST5', type: 'subtask', title: 'Revisar textos de error del login', status: 'Hecho', parent: 'S2', createdDaysAgo: 14 },
];

const STATUS_PATH = ['Por hacer', 'En curso', 'En revisión', 'Hecho'];

/**
 * Crea un proyecto demo con contenido variado. Se usan los servicios reales para que
 * historial y status_changes sean coherentes; después se retrasan las fechas para que
 * el proyecto parezca llevar unas semanas en marcha.
 */
export function seedDemo(ctx: Ctx) {
  const { db } = ctx;
  db.transaction(() => {
    const project = createProject(ctx, {
      key: 'DEMO',
      name: 'Proyecto demo',
      description: 'Proyecto de ejemplo para explorar MyWorkflow: épicas, historias, subtareas y un board con contenido.',
    });
    const statuses = new Map(listStatuses(db, project.id).map((s) => [s.name, s.id]));
    const keys = new Map<string, string>();
    const ids = new Map<string, number>();

    for (const s of DEMO_ISSUES) {
      const issue = createIssue(ctx, {
        projectKey: 'DEMO',
        type: s.type,
        title: s.title,
        descriptionHtml: s.description ?? '',
        priority: s.priority ?? 'medium',
        parentId: s.parent ? ids.get(s.parent)! : null,
        assigneeId: s.mine ? ctx.userId : null,
        storyPoints: s.points ?? null,
        startDate: s.start !== undefined ? dateFromToday(s.start) : null,
        dueDate: s.due !== undefined ? dateFromToday(s.due) : null,
        labels: s.labels ?? [],
      });
      keys.set(s.ref, issue.key);
      ids.set(s.ref, issue.id);

      // Avanza por el workflow paso a paso hasta el estado deseado (genera historial realista).
      const target = STATUS_PATH.indexOf(s.status);
      for (let i = 1; i <= target; i++) {
        updateIssue(ctx, issue.key, { statusId: statuses.get(STATUS_PATH[i]!)! });
      }
      backdate(db, issue.id, s.createdDaysAgo);
    }

    // Enlaces entre issues
    addLink(ctx, keys.get('T1')!, { targetKey: keys.get('S3')!, type: 'blocks' });
    addLink(ctx, keys.get('B1')!, { targetKey: keys.get('S2')!, type: 'blocks' });
    addLink(ctx, keys.get('T4')!, { targetKey: keys.get('T3')!, type: 'relates' });
    addLink(ctx, keys.get('B2')!, { targetKey: keys.get('S1')!, type: 'relates' });

    // Comentarios
    addComment(ctx, keys.get('B1')!, { bodyHtml: '<p>Reproducido también en Safari para iOS. Parece un problema con el evento <code>submit</code>.</p>' });
    addComment(ctx, keys.get('B1')!, { bodyHtml: '<p>Probando un <em>polyfill</em>; si no funciona, cambiamos a un botón de tipo <code>button</code>.</p>' });
    addComment(ctx, keys.get('S3')!, { bodyHtml: '<p>El token debería caducar en 30 minutos.</p>' });
    addComment(ctx, keys.get('E3')!, { bodyHtml: '<p>Fecha objetivo de la beta: en 4 semanas. Revisar alcance el viernes.</p>' });

    seedSprints(ctx, project.id, ids);
    seedReleases(ctx, project.id, ids);
    seedDashboard(ctx, seedFiltersAndViews(ctx, ids));

    // Segundo proyecto pequeño para que la lista de proyectos no esté vacía.
    createProject(ctx, { key: 'CASA', name: 'Tareas de casa', description: 'Proyecto personal de ejemplo.' });
    createIssue(ctx, { projectKey: 'CASA', type: 'task', title: 'Renovar el seguro del coche', priority: 'high', assigneeId: ctx.userId, dueDate: dateFromToday(3), labels: ['papeleo'] });
    createIssue(ctx, { projectKey: 'CASA', type: 'task', title: 'Pintar el dormitorio', priority: 'low', labels: ['bricolaje'] });
    createIssue(ctx, { projectKey: 'CASA', type: 'bug', title: 'Gotea el grifo de la cocina', priority: 'medium', assigneeId: ctx.userId, labels: ['bricolaje'] });
  })();
}

/** Retrasa la creación de una issue y espacia sus cambios de estado un día cada uno. */
function backdate(db: DB, issueId: number, daysAgo: number) {
  const created = isoDaysAgo(daysAgo, 9);
  db.prepare('UPDATE issues SET created_at = ? WHERE id = ?').run(created, issueId);
  const changes = db
    .prepare('SELECT id, to_category FROM status_changes WHERE issue_id = ? ORDER BY id')
    .all(issueId) as { id: number; to_category: string }[];
  const histories = db
    .prepare(`SELECT id FROM issue_history WHERE issue_id = ? AND field IN ('created', 'status') ORDER BY id`)
    .pluck()
    .all(issueId) as number[];
  const step = Math.max(1, Math.floor(daysAgo / Math.max(changes.length, 1)));
  let last = created;
  changes.forEach((c, i) => {
    const at = i === 0 ? created : isoDaysAgo(Math.max(daysAgo - i * step, 0), 9 + i);
    last = at;
    db.prepare('UPDATE status_changes SET changed_at = ? WHERE id = ?').run(at, c.id);
    if (histories[i]) db.prepare('UPDATE issue_history SET created_at = ? WHERE id = ?').run(at, histories[i]);
    if (c.to_category === 'done') db.prepare('UPDATE issues SET resolved_at = ? WHERE id = ?').run(at, issueId);
  });
  db.prepare('UPDATE issues SET updated_at = ? WHERE id = ?').run(last, issueId);
}

const dateOnlyFromToday = (days: number) => {
  const d = new Date(Date.now() + days * DAY);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

/**
 * Reparte los cambios de estado de una issue entre su creación y `doneIso` (el último cambio queda en
 * `doneIso`), para que burndown y "completadas por semana" sean coherentes con los sprints.
 */
function respaceChanges(db: DB, issueId: number, createdIso: string, doneIso: string) {
  const changes = db.prepare('SELECT id, to_category FROM status_changes WHERE issue_id = ? ORDER BY id').all(issueId) as {
    id: number;
    to_category: string;
  }[];
  const statusHist = db
    .prepare(`SELECT id FROM issue_history WHERE issue_id = ? AND field IN ('created', 'status') ORDER BY id`)
    .pluck()
    .all(issueId) as number[];
  const t0 = Date.parse(createdIso);
  const t1 = Date.parse(doneIso);
  changes.forEach((c, i) => {
    const at = i === 0 ? createdIso : new Date(t0 + ((t1 - t0) * i) / (changes.length - 1)).toISOString();
    db.prepare('UPDATE status_changes SET changed_at = ? WHERE id = ?').run(at, c.id);
    if (statusHist[i]) db.prepare('UPDATE issue_history SET created_at = ? WHERE id = ?').run(at, statusHist[i]);
    if (c.to_category === 'done') db.prepare('UPDATE issues SET resolved_at = ? WHERE id = ?').run(at, issueId);
  });
  db.prepare('UPDATE issues SET created_at = ?, updated_at = ? WHERE id = ?').run(createdIso, changes.length > 1 ? doneIso : createdIso, issueId);
  // El resto del historial (sprint, puntos…) se fecha en la creación.
  db.prepare(`UPDATE issue_history SET created_at = ? WHERE issue_id = ? AND field NOT IN ('created', 'status')`).run(createdIso, issueId);
}

const HISTORY_ISSUES = [
  { ref: 'H1', type: 'task', title: 'Configurar el repositorio y la integración continua', points: 3, labels: ['infra'] },
  { ref: 'H2', type: 'story', title: 'Diseñar el modelo de datos', points: 5, labels: ['backend'] },
  { ref: 'H3', type: 'task', title: 'Maquetar el layout principal', points: 3, labels: ['frontend'] },
  { ref: 'H4', type: 'bug', title: 'El build falla en Windows por rutas con barra invertida', points: 2, labels: ['infra'] },
  { ref: 'H5', type: 'story', title: 'Como usuario quiero ver una página de bienvenida', points: 5, labels: ['frontend'] },
  { ref: 'H6', type: 'task', title: 'Definir la guía de estilos', points: 2, labels: ['frontend', 'diseño'] },
  { ref: 'H7', type: 'task', title: 'Preparar el entorno de staging', points: 3, labels: ['infra'] },
] as const;

/**
 * Sprints del demo (se usan los servicios reales y después se ajustan las fechas):
 *  - Sprint 1 cerrado (−47 a −33 días): H1–H4; H6 añadida a mitad; H3 pasa al Sprint 2.
 *  - Sprint 2 cerrado (−33 a −19): H3, H5 (re-estimada de 5 a 8) y H7; todo hecho.
 *  - Sprint 3 cerrado (−19 a −5): S1 y T1 hechas; S2 y S3 pasan al Sprint 4.
 *  - Sprint 4 activo (−5 a +9): + B1, T3, T5, B3; B2 añadida a mitad de sprint; B3 hecha ayer.
 *  - Sprint 5 futuro: T2, T4, S4. El resto queda en el backlog.
 */
function seedSprints(ctx: Ctx, projectId: number, ids: Map<string, number>) {
  const { db } = ctx;
  const id = (ref: string) => ids.get(ref)!;
  const done = db.prepare(`SELECT id FROM statuses WHERE project_id = ? AND name = 'Hecho'`).pluck().get(projectId) as number;
  const key = (ref: string) => `DEMO-${db.prepare('SELECT number FROM issues WHERE id = ?').pluck().get(id(ref))}`;
  const finish = (ref: string) => updateIssue(ctx, key(ref), { statusId: done });
  const setEvents = (sprintId: number, events: string[], at: string, issueRef?: string) =>
    db
      .prepare(
        `UPDATE sprint_events SET at = ? WHERE sprint_id = ? AND event IN (SELECT value FROM json_each(?))${issueRef ? ' AND issue_id = ?' : ''}`
      )
      .run(at, sprintId, JSON.stringify(events), ...(issueRef ? [id(issueRef)] : []));
  const setSprintTimes = (sprintId: number, started: string, completed: string | null) =>
    db.prepare('UPDATE sprints SET started_at = ?, completed_at = ?, created_at = ? WHERE id = ?').run(started, completed, started, sprintId);

  for (const h of HISTORY_ISSUES) {
    const issue = createIssue(ctx, {
      projectKey: 'DEMO',
      type: h.type,
      title: h.title,
      storyPoints: h.points,
      labels: [...h.labels],
      assigneeId: ctx.userId,
      priority: 'medium',
    });
    ids.set(h.ref, issue.id);
  }

  // Sprint 1
  const a = createSprint(ctx, projectId, { goal: 'Base técnica del proyecto' });
  for (const r of ['H1', 'H2', 'H3', 'H4']) setIssueSprint(ctx, id(r), a.id);
  startSprint(ctx, a.id, { startDate: dateOnlyFromToday(-47), endDate: dateOnlyFromToday(-34) });
  setIssueSprint(ctx, id('H6'), a.id);
  for (const r of ['H1', 'H2', 'H4', 'H6']) finish(r);
  const b = createSprint(ctx, projectId, { goal: 'Primera pantalla visible' });
  completeSprint(ctx, a.id, { moveOpenTo: 'next' });
  // Sprint 2
  for (const r of ['H5', 'H7']) setIssueSprint(ctx, id(r), b.id);
  startSprint(ctx, b.id, { startDate: dateOnlyFromToday(-33), endDate: dateOnlyFromToday(-20) });
  updateIssue(ctx, key('H5'), { storyPoints: 8 });
  for (const r of ['H3', 'H5', 'H7']) finish(r);
  completeSprint(ctx, b.id, { moveOpenTo: 'backlog' });

  // Sprint 3 (S1 y T1 ya están hechas: sus fechas se ajustan abajo dentro del sprint)
  const s1 = createSprint(ctx, projectId, { goal: 'Registro e inicio de sesión funcionando' });
  for (const r of ['S1', 'T1', 'S2', 'S3']) setIssueSprint(ctx, id(r), s1.id);
  startSprint(ctx, s1.id, { startDate: dateOnlyFromToday(-19), endDate: dateOnlyFromToday(-6) });
  const s2 = createSprint(ctx, projectId, { goal: 'Cerrar autenticación y preparar la landing de la beta' });
  completeSprint(ctx, s1.id, { moveOpenTo: 'next' });
  // Sprint 4 (activo)
  for (const r of ['B1', 'T3', 'T5', 'B3']) setIssueSprint(ctx, id(r), s2.id);
  startSprint(ctx, s2.id, { startDate: dateOnlyFromToday(-5), endDate: dateOnlyFromToday(8) });
  setIssueSprint(ctx, id('B2'), s2.id); // cambio de alcance a mitad de sprint
  // Sprint 5 (futuro)
  const s3 = createSprint(ctx, projectId, { goal: 'Primeras métricas del panel' });
  for (const r of ['T2', 'T4', 'S4']) setIssueSprint(ctx, id(r), s3.id);

  // ---- Fechas realistas
  setSprintTimes(a.id, isoDaysAgo(47, 9), isoDaysAgo(33, 16));
  setEvents(a.id, ['committed'], isoDaysAgo(47, 9));
  setEvents(a.id, ['added'], isoDaysAgo(42, 11));
  setEvents(a.id, ['completed', 'carried_over'], isoDaysAgo(33, 16));
  setSprintTimes(b.id, isoDaysAgo(33, 17), isoDaysAgo(19, 16));
  setEvents(b.id, ['committed'], isoDaysAgo(33, 17));
  setEvents(b.id, ['estimate_changed'], isoDaysAgo(29, 10));
  setEvents(b.id, ['completed', 'carried_over'], isoDaysAgo(19, 16));
  setSprintTimes(s1.id, isoDaysAgo(19, 17), isoDaysAgo(5, 16));
  setEvents(s1.id, ['committed'], isoDaysAgo(19, 17));
  setEvents(s1.id, ['completed', 'carried_over'], isoDaysAgo(5, 16));
  setSprintTimes(s2.id, isoDaysAgo(5, 17), null);
  setEvents(s2.id, ['committed'], isoDaysAgo(5, 17));
  setEvents(s2.id, ['added'], isoDaysAgo(2, 11));
  db.prepare('UPDATE sprints SET created_at = ? WHERE id = ?').run(isoDaysAgo(6, 9), s3.id);

  const doneAt: [string, number, number][] = [
    ['H1', 44, 15],
    ['H2', 39, 12],
    ['H4', 37, 10],
    ['H6', 35, 14],
    ['H3', 31, 11],
    ['H5', 24, 16],
    ['H7', 21, 12],
    ['S1', 13, 15],
    ['T1', 9, 11],
    ['B3', 1, 10],
  ];
  for (const [ref, days, hour] of doneAt) {
    const created = ref.startsWith('H') ? isoDaysAgo(50, 9) : (db.prepare('SELECT created_at FROM issues WHERE id = ?').pluck().get(id(ref)) as string);
    respaceChanges(db, id(ref), created, isoDaysAgo(days, hour));
  }
}

/** Versiones: v1.0 publicada (lo de los dos primeros sprints), v1.1 en curso y v1.2 planificada. */
function seedReleases(ctx: Ctx, projectId: number, ids: Map<string, number>) {
  const { db } = ctx;
  const v10 = createVersion(ctx, projectId, {
    name: 'v1.0',
    description: 'Primera versión interna',
    startDate: dateOnlyFromToday(-47),
    releaseDate: dateOnlyFromToday(-19),
  });
  const v11 = createVersion(ctx, projectId, {
    name: 'v1.1',
    description: 'Beta privada: registro, login y recuperación de contraseña',
    startDate: dateOnlyFromToday(-19),
    releaseDate: dateOnlyFromToday(8),
  });
  const v12 = createVersion(ctx, projectId, {
    name: 'v1.2',
    description: 'Beta pública con panel de estadísticas',
    startDate: dateOnlyFromToday(9),
    releaseDate: dateOnlyFromToday(28),
  });
  const assign = (refs: string[], versionId: number) =>
    refs.forEach((r) => db.prepare('UPDATE issues SET fix_version_id = ? WHERE id = ?').run(versionId, ids.get(r)!));
  assign(['H1', 'H2', 'H3', 'H4', 'H5', 'H6', 'H7'], v10.id);
  assign(['S1', 'S2', 'S3', 'T1', 'B1', 'B2', 'B3', 'T3', 'T5'], v11.id);
  assign(['S4', 'T2', 'T4', 'S5'], v12.id);
  releaseVersion(ctx, v10.id, { releaseDate: dateOnlyFromToday(-19) });
  db.prepare('UPDATE versions SET released_at = ? WHERE id = ?').run(isoDaysAgo(19, 18), v10.id);
}

function seedDashboard(ctx: Ctx, filterIds: number[]) {
  const [myBugs, dueThisWeek] = filterIds;
  const all = createFilter(ctx, { name: 'Todo lo abierto en DEMO', query: { projectKeys: ['DEMO'], statusCategories: ['todo', 'in_progress'], sort: { field: 'priority', dir: 'asc' } } });
  const d = createDashboard(ctx, { name: 'Mi dashboard', description: 'Resumen de lo que tengo entre manos', columns: 2, isFavorite: true });
  addGadget(ctx, d.id, { type: 'filterResults', title: 'Vence esta semana', filterId: dueThisWeek!, config: { limit: 8 }, column: 0 });
  addGadget(ctx, d.id, { type: 'sprintBurndown', config: { projectKey: 'DEMO', unit: 'points' }, column: 0 });
  addGadget(ctx, d.id, { type: 'counter', title: 'Mis bugs abiertos', filterId: myBugs!, column: 1 });
  addGadget(ctx, d.id, { type: 'distribution', title: 'Abiertas por estado', filterId: all.id, config: { groupBy: 'status' }, column: 1 });
  const project = createFilter(ctx, { name: 'Proyecto DEMO', query: { projectKeys: ['DEMO'], sort: { field: 'updated', dir: 'desc' } } });
  addGadget(ctx, d.id, { type: 'createdResolved', title: 'DEMO: creadas vs resueltas', filterId: project.id, config: { days: 60 }, column: 1 });
}

function seedFiltersAndViews(ctx: Ctx, ids: Map<string, number>): number[] {
  const f1 = createFilter(ctx, {
    name: 'Mis bugs abiertos',
    description: 'Bugs asignados a mí que no están terminados',
    query: { types: ['bug'], assignee: ['me'], statusCategories: ['todo', 'in_progress'], sort: { field: 'priority', dir: 'asc' } },
    isFavorite: true,
  });
  const f2 = createFilter(ctx, {
    name: 'Vence esta semana',
    query: { duePreset: 'thisWeek', statusCategories: ['todo', 'in_progress'], sort: { field: 'due', dir: 'asc' } },
  });
  createFilter(ctx, {
    name: 'Sin estimar',
    description: 'Historias, tareas y bugs sin story points',
    query: { types: ['story', 'task', 'bug'], statusCategories: ['todo', 'in_progress'], estimated: false, sort: { field: 'rank', dir: 'asc' } },
  });
  ['E1', 'S3', 'B1', 'T3', 'S2'].forEach((ref, i) => recordView(ctx, ids.get(ref)!, isoDaysAgo(0.1 * (i + 1), 12 - i)));
  return [f1.id, f2.id];
}
