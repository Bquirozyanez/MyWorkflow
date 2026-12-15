import type { FastifyInstance, FastifyRequest } from 'fastify';
import { createdResolvedQuerySchema, reportQuerySchema, statsQuerySchema } from '@myworkflow/shared';
import { z } from 'zod';
import type { DB } from './db/connection';
import { DEFAULT_USER_ID, type Ctx } from './lib/context';
import { todayLocal } from './lib/dates';
import { langOf } from './lib/i18n';
import { getBacklog } from './modules/backlog/service';
import * as dashboards from './modules/dashboards/service';
import * as filters from './modules/filters/service';
import * as issues from './modules/issues/service';
import * as projects from './modules/projects/service';
import * as reports from './modules/reports/service';
import { searchIssues } from './modules/search/service';
import * as sprints from './modules/sprints/service';
import { exportIssuesCsv, importIssuesCsv } from './modules/transfer/csv';
import { exportJson, importJson, inspectJson } from './modules/transfer/json';
import * as users from './modules/users/service';
import * as versions from './modules/versions/service';
import * as whiteboards from './modules/whiteboards/service';
import * as workflow from './modules/workflow/service';

const idParam = z.object({ id: z.coerce.number().int().positive() });
const keyParam = z.object({ key: z.string().min(1) });
const includeArchivedQuery = z.object({ includeArchived: z.enum(['0', '1', 'true', 'false']).optional() });

export function registerRoutes(app: FastifyInstance, db: DB) {
  // Único punto donde se decide el usuario actual (sin login de momento).
  const ctx = (req: FastifyRequest): Ctx => ({ db, userId: DEFAULT_USER_ID, lang: langOf(req) });
  const projectIdOf = (key: string) => projects.getProjectRowByKey(db, key).id;

  app.get('/api/health', async () => ({ ok: true }));

  // ---- Usuarios
  app.get('/api/me', async (req) => users.getUser(db, ctx(req).userId));
  app.get('/api/me/settings', async (req) => users.getSettings(db, ctx(req).userId));
  app.patch('/api/me/settings', async (req) => users.updateSettings(db, ctx(req).userId, req.body as object));
  app.get('/api/users', async () => users.listUsers(db));

  // ---- Proyectos
  app.get('/api/projects', async (req) => {
    const q = includeArchivedQuery.parse(req.query);
    return projects.listProjects(db, { includeArchived: q.includeArchived === '1' || q.includeArchived === 'true' });
  });
  app.post('/api/projects', async (req, reply) => {
    reply.code(201);
    return projects.createProject(ctx(req), req.body as never);
  });
  app.get('/api/projects/:key', async (req) => projects.getProject(db, keyParam.parse(req.params).key));
  app.patch('/api/projects/:key', async (req) =>
    projects.updateProject(ctx(req), keyParam.parse(req.params).key, req.body as never)
  );
  app.post('/api/projects/:key/archive', async (req) =>
    projects.setProjectArchived(ctx(req), keyParam.parse(req.params).key, true)
  );
  app.post('/api/projects/:key/restore', async (req) =>
    projects.setProjectArchived(ctx(req), keyParam.parse(req.params).key, false)
  );
  app.delete('/api/projects/:key', async (req, reply) => {
    const { confirm } = z.object({ confirm: z.string().optional() }).parse(req.query);
    projects.deleteProject(ctx(req), keyParam.parse(req.params).key, confirm);
    reply.code(204);
  });

  // ---- Workflow y board
  app.get('/api/projects/:key/board-config', async (req) =>
    workflow.getBoardConfig(db, projectIdOf(keyParam.parse(req.params).key))
  );
  app.post('/api/projects/:key/columns', async (req, reply) => {
    reply.code(201);
    return workflow.createColumn(db, projectIdOf(keyParam.parse(req.params).key), req.body);
  });
  app.put('/api/projects/:key/columns/order', async (req) => {
    const projectId = projectIdOf(keyParam.parse(req.params).key);
    workflow.reorderColumns(db, projectId, req.body);
    return workflow.getBoardConfig(db, projectId);
  });
  app.patch('/api/columns/:id', async (req) => workflow.updateColumn(db, idParam.parse(req.params).id, req.body));
  app.delete('/api/columns/:id', async (req, reply) => {
    workflow.deleteColumn(db, idParam.parse(req.params).id);
    reply.code(204);
  });
  app.post('/api/projects/:key/statuses', async (req, reply) => {
    reply.code(201);
    return workflow.createStatus(db, projectIdOf(keyParam.parse(req.params).key), req.body);
  });
  app.patch('/api/statuses/:id', async (req) => workflow.updateStatus(db, idParam.parse(req.params).id, req.body));
  app.delete('/api/statuses/:id', async (req, reply) => {
    const { moveTo } = workflow.deleteStatusQuery.parse(req.query);
    const c = ctx(req);
    workflow.deleteStatus(db, idParam.parse(req.params).id, moveTo, (ids, to) => issues.moveIssuesToStatus(c, ids, to));
    reply.code(204);
  });

  // ---- Issues
  app.get('/api/projects/:key/issues', async (req) =>
    issues.listIssues(db, projectIdOf(keyParam.parse(req.params).key), req.query)
  );
  app.get('/api/issues', async (req) => issues.listIssues(db, null, req.query));
  app.post('/api/issues', async (req, reply) => {
    reply.code(201);
    return issues.createIssue(ctx(req), req.body as never);
  });
  app.get('/api/issues/:key', async (req) => issues.getIssueDetail(db, keyParam.parse(req.params).key));
  app.patch('/api/issues/:key', async (req) =>
    issues.updateIssue(ctx(req), keyParam.parse(req.params).key, req.body as never)
  );
  app.post('/api/issues/:key/move', async (req) =>
    issues.moveIssue(ctx(req), keyParam.parse(req.params).key, req.body as never)
  );
  app.delete('/api/issues/:key', async (req, reply) => {
    issues.deleteIssue(ctx(req), keyParam.parse(req.params).key);
    reply.code(204);
  });
  app.get('/api/issues/:key/history', async (req) =>
    issues.listHistory(db, issues.getIssueRowByKey(db, keyParam.parse(req.params).key).id)
  );

  // ---- Comentarios
  app.get('/api/issues/:key/comments', async (req) =>
    issues.listComments(db, issues.getIssueRowByKey(db, keyParam.parse(req.params).key).id)
  );
  app.post('/api/issues/:key/comments', async (req, reply) => {
    reply.code(201);
    return issues.addComment(ctx(req), keyParam.parse(req.params).key, req.body);
  });
  app.patch('/api/comments/:id', async (req) => issues.updateComment(ctx(req), idParam.parse(req.params).id, req.body));
  app.delete('/api/comments/:id', async (req, reply) => {
    issues.deleteComment(ctx(req), idParam.parse(req.params).id);
    reply.code(204);
  });

  // ---- Enlaces y etiquetas
  app.post('/api/issues/:key/links', async (req, reply) => {
    reply.code(201);
    return issues.addLink(ctx(req), keyParam.parse(req.params).key, req.body);
  });
  app.post('/api/links/blocks', async (req) => issues.listBlockLinks(db, req.body));
  app.delete('/api/links/:id', async (req, reply) => {
    issues.removeLink(ctx(req), idParam.parse(req.params).id);
    reply.code(204);
  });
  app.get('/api/labels', async () => issues.listLabels(db));
  // Nombres de estado de todos los proyectos activos (para el buscador de Filters).
  app.get('/api/statuses', async () =>
    db
      .prepare(
        `SELECT s.name, min(s.category) AS category FROM statuses s JOIN projects p ON p.id = s.project_id
         WHERE p.archived_at IS NULL GROUP BY lower(s.name) ORDER BY min(CASE s.category WHEN 'todo' THEN 0 WHEN 'in_progress' THEN 1 ELSE 2 END), s.name`
      )
      .all()
  );

  // ---- Sprints y backlog
  const sprintsQuery = z.object({ includeClosed: z.enum(['0', '1', 'true', 'false']).optional() });
  app.get('/api/projects/:key/sprints', async (req) => {
    const q = sprintsQuery.parse(req.query);
    return sprints.listSprints(db, projectIdOf(keyParam.parse(req.params).key), {
      includeClosed: q.includeClosed === '1' || q.includeClosed === 'true',
    });
  });
  app.post('/api/projects/:key/sprints', async (req, reply) => {
    reply.code(201);
    return sprints.createSprint(ctx(req), projectIdOf(keyParam.parse(req.params).key), req.body as never);
  });
  app.get('/api/sprints/:id', async (req) => sprints.getSprint(db, idParam.parse(req.params).id));
  app.patch('/api/sprints/:id', async (req) => sprints.updateSprint(ctx(req), idParam.parse(req.params).id, req.body as never));
  app.delete('/api/sprints/:id', async (req, reply) => {
    sprints.deleteSprint(ctx(req), idParam.parse(req.params).id);
    reply.code(204);
  });
  app.post('/api/sprints/:id/start', async (req) => sprints.startSprint(ctx(req), idParam.parse(req.params).id, req.body as never));
  app.post('/api/sprints/:id/complete', async (req) =>
    sprints.completeSprint(ctx(req), idParam.parse(req.params).id, req.body as never)
  );
  app.get('/api/projects/:key/backlog', async (req) => getBacklog(db, projectIdOf(keyParam.parse(req.params).key)));

  // ---- Transiciones
  app.put('/api/projects/:key/transitions', async (req) =>
    workflow.setTransitions(db, projectIdOf(keyParam.parse(req.params).key), req.body)
  );

  // ---- Búsqueda, filtros guardados y vistos recientemente
  app.post('/api/search', async (req) => {
    const body = z.object({ query: z.unknown() }).parse(req.body ?? {});
    return searchIssues(db, (body.query ?? {}) as never, { userId: ctx(req).userId });
  });
  app.get('/api/filters', async (req) => filters.listFilters(ctx(req)));
  app.post('/api/filters', async (req, reply) => {
    reply.code(201);
    return filters.createFilter(ctx(req), req.body as never);
  });
  app.get('/api/filters/:id', async (req) => filters.getFilter(ctx(req), idParam.parse(req.params).id));
  app.patch('/api/filters/:id', async (req) => filters.updateFilter(ctx(req), idParam.parse(req.params).id, req.body));
  app.delete('/api/filters/:id', async (req, reply) => {
    filters.deleteFilter(ctx(req), idParam.parse(req.params).id);
    reply.code(204);
  });
  app.post('/api/issues/:key/view', async (req, reply) => {
    filters.recordView(ctx(req), issues.getIssueRowByKey(db, keyParam.parse(req.params).key).id);
    reply.code(204);
  });
  const recentQuery = z.object({ limit: z.coerce.number().int().min(1).max(50).optional() });
  app.get('/api/me/recent', async (req) => filters.listRecent(ctx(req), recentQuery.parse(req.query).limit));

  // ---- Releases (versiones)
  app.get('/api/projects/:key/versions', async (req) => versions.listVersions(db, projectIdOf(keyParam.parse(req.params).key)));
  app.post('/api/projects/:key/versions', async (req, reply) => {
    reply.code(201);
    return versions.createVersion(ctx(req), projectIdOf(keyParam.parse(req.params).key), req.body as never);
  });
  app.get('/api/versions/:id', async (req) => versions.getVersion(db, idParam.parse(req.params).id));
  app.patch('/api/versions/:id', async (req) => versions.updateVersion(ctx(req), idParam.parse(req.params).id, req.body as never));
  app.post('/api/versions/:id/release', async (req) =>
    versions.releaseVersion(ctx(req), idParam.parse(req.params).id, (req.body ?? {}) as never)
  );
  app.delete('/api/versions/:id', async (req, reply) => {
    versions.deleteVersion(ctx(req), idParam.parse(req.params).id);
    reply.code(204);
  });

  // ---- Reports
  app.get('/api/sprints/:id/burndown', async (req) =>
    reports.getBurndownReport(db, idParam.parse(req.params).id, reportQuerySchema.parse(req.query).unit)
  );
  app.get('/api/projects/:key/reports/velocity', async (req) =>
    reports.getVelocityReport(db, projectIdOf(keyParam.parse(req.params).key), reportQuerySchema.parse(req.query).unit)
  );
  app.get('/api/projects/:key/reports/completed-per-week', async (req) =>
    reports.getCompletedPerWeekReport(db, projectIdOf(keyParam.parse(req.params).key))
  );
  app.post('/api/search/stats', async (req) => {
    const { query, groupBy } = statsQuerySchema.parse(req.body);
    return reports.groupIssues(searchIssues(db, { ...query, limit: 2000 }, { userId: ctx(req).userId }), groupBy);
  });
  app.post('/api/search/created-resolved', async (req) => {
    const { query, days } = createdResolvedQuerySchema.parse(req.body);
    const issues = searchIssues(db, { ...query, limit: 2000 }, { userId: ctx(req).userId });
    return reports.createdResolvedSeries(issues, todayLocal(), days);
  });

  // ---- Dashboards
  app.get('/api/dashboards', async (req) => dashboards.listDashboards(ctx(req)));
  app.post('/api/dashboards', async (req, reply) => {
    reply.code(201);
    return dashboards.createDashboard(ctx(req), req.body as never);
  });
  app.get('/api/dashboards/:id', async (req) => dashboards.getDashboard(ctx(req), idParam.parse(req.params).id));
  app.patch('/api/dashboards/:id', async (req) => dashboards.updateDashboard(ctx(req), idParam.parse(req.params).id, req.body as never));
  app.delete('/api/dashboards/:id', async (req, reply) => {
    dashboards.deleteDashboard(ctx(req), idParam.parse(req.params).id);
    reply.code(204);
  });
  // ---- Pizarras
  app.get('/api/whiteboards', async (req) => whiteboards.listWhiteboards(ctx(req)));
  app.post('/api/whiteboards', async (req, reply) => {
    reply.code(201);
    return whiteboards.createWhiteboard(ctx(req), req.body as never);
  });
  app.get('/api/whiteboards/:id', async (req) => whiteboards.getWhiteboard(ctx(req), idParam.parse(req.params).id));
  app.patch('/api/whiteboards/:id', async (req) => whiteboards.updateWhiteboard(ctx(req), idParam.parse(req.params).id, req.body as never));
  app.put('/api/whiteboards/:id/content', async (req) =>
    whiteboards.saveWhiteboardContent(ctx(req), idParam.parse(req.params).id, req.body as never)
  );
  app.post('/api/whiteboards/:id/duplicate', async (req, reply) => {
    reply.code(201);
    return whiteboards.duplicateWhiteboard(ctx(req), idParam.parse(req.params).id);
  });
  app.delete('/api/whiteboards/:id', async (req, reply) => {
    whiteboards.deleteWhiteboard(ctx(req), idParam.parse(req.params).id);
    reply.code(204);
  });

  app.put('/api/dashboards/:id/layout', async (req) => dashboards.setGadgetLayout(ctx(req), idParam.parse(req.params).id, req.body as never));
  app.post('/api/dashboards/:id/gadgets', async (req, reply) => {
    reply.code(201);
    return dashboards.addGadget(ctx(req), idParam.parse(req.params).id, req.body as never);
  });
  app.patch('/api/gadgets/:id', async (req) => dashboards.updateGadget(ctx(req), idParam.parse(req.params).id, req.body as never));
  app.delete('/api/gadgets/:id', async (req, reply) => {
    dashboards.removeGadget(ctx(req), idParam.parse(req.params).id);
    reply.code(204);
  });

  // ---- Importar / exportar
  const stamp = () => new Date().toISOString().slice(0, 10);
  app.post('/api/export/csv', async (req, reply) => {
    reply.header('content-type', 'text/csv; charset=utf-8');
    reply.header('content-disposition', `attachment; filename="issues-${stamp()}.csv"`);
    return exportIssuesCsv(db, req.body, ctx(req).userId);
  });
  const exportQuery = z.object({ project: z.string().optional() });
  app.get('/api/export/json', async (req, reply) => {
    const { project } = exportQuery.parse(req.query);
    const data = exportJson(ctx(req), project);
    const name = project ? project.toUpperCase() : 'todo';
    reply.header('content-disposition', `attachment; filename="myworkflow-${name}-${stamp()}.json"`);
    return data;
  });
  app.post('/api/import/json/inspect', async (req) => inspectJson(db, req.body));
  app.post('/api/import/json', async (req, reply) => {
    reply.code(201);
    return importJson(ctx(req), req.body);
  });
  app.post('/api/projects/:key/import/csv', async (req) => importIssuesCsv(ctx(req), keyParam.parse(req.params).key, req.body as never));
}
