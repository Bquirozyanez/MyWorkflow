import type { FastifyInstance, FastifyRequest } from 'fastify';
import { z } from 'zod';
import type { DB } from './db/connection';
import { DEFAULT_USER_ID, type Ctx } from './lib/context';
import * as issues from './modules/issues/service';
import * as projects from './modules/projects/service';
import * as users from './modules/users/service';
import * as workflow from './modules/workflow/service';

const idParam = z.object({ id: z.coerce.number().int().positive() });
const keyParam = z.object({ key: z.string().min(1) });
const includeArchivedQuery = z.object({ includeArchived: z.enum(['0', '1', 'true', 'false']).optional() });

export function registerRoutes(app: FastifyInstance, db: DB) {
  // Único punto donde se decide el usuario actual (sin login de momento).
  const ctx = (_req: FastifyRequest): Ctx => ({ db, userId: DEFAULT_USER_ID });
  const projectIdOf = (key: string) => projects.getProjectRowByKey(db, key).id;

  app.get('/api/health', async () => ({ ok: true }));

  // ---- Usuarios
  app.get('/api/me', async (req) => users.getUser(db, ctx(req).userId));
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
  app.delete('/api/links/:id', async (req, reply) => {
    issues.removeLink(ctx(req), idParam.parse(req.params).id);
    reply.code(204);
  });
  app.get('/api/labels', async () => issues.listLabels(db));
}
