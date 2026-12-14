import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import { buildApp } from '../src/app';
import { seedDemo } from '../src/seed/demo';
import { makeCtx } from './helpers';

let app: FastifyInstance;

beforeEach(async () => {
  const ctx = makeCtx();
  seedDemo(ctx);
  app = await buildApp({ db: ctx.db });
});
afterEach(() => app.close());

describe('API', () => {
  it('lista proyectos del seed', async () => {
    const res = await app.inject({ method: 'GET', url: '/api/projects' });
    expect(res.statusCode).toBe(200);
    expect(res.json().map((p: { key: string }) => p.key).sort()).toEqual(['CASA', 'DEMO']);
  });

  it('crea una issue y la mueve de columna', async () => {
    const cfg = (await app.inject({ method: 'GET', url: '/api/projects/DEMO/board-config' })).json();
    const created = await app.inject({
      method: 'POST',
      url: '/api/issues',
      payload: { projectKey: 'DEMO', type: 'task', title: 'Nueva desde la API', labels: ['api'] },
    });
    expect(created.statusCode).toBe(201);
    const key = created.json().key;
    expect(key).toBe('DEMO-24');
    const done = cfg.statuses.find((s: { category: string }) => s.category === 'done');
    const moved = await app.inject({ method: 'POST', url: `/api/issues/${key}/move`, payload: { statusId: done.id } });
    expect(moved.json().status.category).toBe('done');
    const history = (await app.inject({ method: 'GET', url: `/api/issues/${key}/history` })).json();
    expect(history[0]).toMatchObject({ field: 'status', newValue: done.name });
  });

  it('devuelve 400 con mensaje legible si los datos no son válidos', async () => {
    const res = await app.inject({ method: 'POST', url: '/api/issues', payload: { projectKey: 'DEMO', type: 'task', title: '' } });
    expect(res.statusCode).toBe(400);
    expect(res.json()).toMatchObject({ error: 'VALIDATION_ERROR' });
  });

  it('devuelve 404 para issues que no existen y 409 para claves repetidas', async () => {
    expect((await app.inject({ method: 'GET', url: '/api/issues/DEMO-999' })).statusCode).toBe(404);
    const dup = await app.inject({ method: 'POST', url: '/api/projects', payload: { key: 'DEMO', name: 'x' } });
    expect(dup.statusCode).toBe(409);
  });

  it('archiva un proyecto y lo oculta de la lista por defecto', async () => {
    await app.inject({ method: 'POST', url: '/api/projects/CASA/archive' });
    const list = (await app.inject({ method: 'GET', url: '/api/projects' })).json();
    expect(list.map((p: { key: string }) => p.key)).toEqual(['DEMO']);
    const all = (await app.inject({ method: 'GET', url: '/api/projects?includeArchived=1' })).json();
    expect(all).toHaveLength(2);
    const create = await app.inject({ method: 'POST', url: '/api/issues', payload: { projectKey: 'CASA', type: 'task', title: 'x' } });
    expect(create.statusCode).toBe(409);
  });
});
