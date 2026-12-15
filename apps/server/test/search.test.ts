import { describe, expect, it } from 'vitest';
import { createIssue, updateIssue } from '../src/modules/issues/service';
import { setProjectArchived } from '../src/modules/projects/service';
import { searchIssues } from '../src/modules/search/service';
import { createSprint, startSprint } from '../src/modules/sprints/service';
import { createStatus } from '../src/modules/workflow/service';
import { weekRange } from '../src/lib/dates';
import { makeCtx, makeProject } from './helpers';

// Hoy fijo para que los atajos de fechas sean deterministas: miércoles 16/12/2026.
const TODAY = '2026-12-16';

function setup() {
  const ctx = makeCtx();
  const web = makeProject(ctx, 'WEB');
  const app = makeProject(ctx, 'APP');
  const mk = (projectKey: string, title: string, extra: object = {}) => createIssue(ctx, { projectKey, type: 'task', title, ...extra });
  const search = (q: object) => searchIssues(ctx.db, { sort: { field: 'key', dir: 'asc' }, ...q }, { userId: 1, today: TODAY }).map((i) => i.title);
  return { ctx, web, app, mk, search };
}

describe('búsqueda de issues', () => {
  it('filtra por proyecto (también con clave antigua) y excluye archivados por defecto', () => {
    const { ctx, mk, search } = setup();
    mk('WEB', 'w1');
    mk('APP', 'a1');
    expect(search({ projectKeys: ['web'] })).toEqual(['w1']);
    expect(search({})).toEqual(['a1', 'w1']);
    setProjectArchived(ctx, 'APP', true);
    expect(search({})).toEqual(['w1']);
    expect(search({ projectKeys: ['APP'] })).toEqual(['a1']);
    expect(search({ projectKeys: ['NOEXISTE'] })).toEqual([]);
  });

  it('issues concretas por id (tarjetas de pizarra), también de proyectos archivados', () => {
    const { ctx, mk, search } = setup();
    const w1 = mk('WEB', 'w1');
    mk('WEB', 'w2');
    const a1 = mk('APP', 'a1');
    expect(search({ issueIds: [w1.id, a1.id] })).toEqual(['a1', 'w1']);
    setProjectArchived(ctx, 'APP', true);
    expect(search({ issueIds: [w1.id, a1.id] })).toEqual(['a1', 'w1']);
    expect(search({ issueIds: [w1.id, a1.id], types: ['bug'] })).toEqual([]);
    expect(search({ issueIds: [] })).toEqual([]);
    expect(search({ issueIds: [99999] })).toEqual([]);
  });

  it('combina tipos, prioridades y etiquetas (OR dentro, AND entre criterios)', () => {
    const { mk, search } = setup();
    mk('WEB', 'bug alto', { type: 'bug', priority: 'high', labels: ['ui'] });
    mk('WEB', 'bug bajo', { type: 'bug', priority: 'low', labels: ['api'] });
    mk('WEB', 'tarea alta', { priority: 'high', labels: ['UI'] });
    expect(search({ types: ['bug'] })).toEqual(['bug alto', 'bug bajo']);
    expect(search({ types: ['bug'], priorities: ['high'] })).toEqual(['bug alto']);
    expect(search({ priorities: ['high', 'low'] })).toHaveLength(3);
    expect(search({ labels: ['ui'] })).toEqual(['bug alto', 'tarea alta']);
  });

  it('filtra estados por nombre entre proyectos y por categoría', () => {
    const { ctx, web, app, mk, search } = setup();
    mk('WEB', 'w en curso', { statusId: web.statuses['En curso'] });
    mk('APP', 'a en curso', { statusId: app.statuses['En curso'] });
    const blocked = createStatus(ctx.db, web.project.id, { name: 'Bloqueado', category: 'in_progress' });
    mk('WEB', 'w bloqueada', { statusId: blocked.id });
    mk('WEB', 'w hecha', { statusId: web.statuses['Hecho'] });
    expect(search({ statusNames: ['en curso'] })).toEqual(['a en curso', 'w en curso']);
    expect(search({ statusCategories: ['in_progress'] })).toHaveLength(3);
    expect(search({ statusNames: ['Hecho'], statusCategories: ['in_progress'] })).toHaveLength(4);
  });

  it('responsable: yo, sin asignar o un id', () => {
    const { mk, search } = setup();
    mk('WEB', 'mía', { assigneeId: 1 });
    mk('WEB', 'nadie');
    expect(search({ assignee: ['me'] })).toEqual(['mía']);
    expect(search({ assignee: ['unassigned'] })).toEqual(['nadie']);
    expect(search({ assignee: [1, 'unassigned'] })).toHaveLength(2);
  });

  it('sprint: activo, futuro, backlog o id concreto', () => {
    const { ctx, web, mk, search } = setup();
    const active = createSprint(ctx, web.project.id, {});
    const future = createSprint(ctx, web.project.id, {});
    mk('WEB', 'activa', { sprintId: active.id });
    mk('WEB', 'futura', { sprintId: future.id });
    mk('WEB', 'backlog');
    createIssue(ctx, { projectKey: 'WEB', type: 'epic', title: 'épica' });
    startSprint(ctx, active.id, { startDate: '2026-12-14', endDate: '2026-12-27' });
    expect(search({ sprint: ['active'] })).toEqual(['activa']);
    expect(search({ sprint: ['future'] })).toEqual(['futura']);
    expect(search({ sprint: ['backlog'] })).toEqual(['backlog']);
    expect(search({ sprint: [future.id, 'backlog'] })).toEqual(['futura', 'backlog']);
  });

  it('fechas límite: rango, vencidas, esta semana (lunes–domingo) y sin fecha', () => {
    const { web, mk, search } = setup();
    expect(weekRange(TODAY)).toEqual({ from: '2026-12-14', to: '2026-12-20' });
    mk('WEB', 'vencida', { dueDate: '2026-12-10' });
    mk('WEB', 'vencida pero hecha', { dueDate: '2026-12-10', statusId: web.statuses['Hecho'] });
    mk('WEB', 'lunes', { dueDate: '2026-12-14' });
    mk('WEB', 'domingo', { dueDate: '2026-12-20' });
    mk('WEB', 'próxima semana', { dueDate: '2026-12-21' });
    mk('WEB', 'sin fecha');
    expect(search({ duePreset: 'overdue' })).toEqual(['vencida', 'lunes']); // el lunes ya pasó (hoy es miércoles)
    expect(search({ duePreset: 'thisWeek' })).toEqual(['lunes', 'domingo']);
    expect(search({ duePreset: 'none' })).toEqual(['sin fecha']);
    expect(search({ due: { from: '2026-12-14', to: '2026-12-21' } })).toEqual(['lunes', 'domingo', 'próxima semana']);
  });

  it('fechas de creación y actualización', () => {
    const { ctx, mk, search } = setup();
    const old = mk('WEB', 'antigua');
    mk('WEB', 'reciente');
    ctx.db.prepare(`UPDATE issues SET created_at = '2026-01-05T12:00:00.000Z', updated_at = '2026-01-06T12:00:00.000Z' WHERE id = ?`).run(old.id);
    expect(search({ created: { to: '2026-06-01' } })).toEqual(['antigua']);
    expect(search({ updated: { from: '2026-06-01' } })).toEqual(['reciente']);
  });

  it('estimación: con o sin story points', () => {
    const { mk, search } = setup();
    mk('WEB', 'estimada', { storyPoints: 3 });
    mk('WEB', 'sin estimar');
    expect(search({ estimated: true })).toEqual(['estimada']);
    expect(search({ estimated: false })).toEqual(['sin estimar']);
  });

  it('texto en resumen, descripción o clave', () => {
    const { mk, search } = setup();
    mk('WEB', 'Login roto');
    mk('WEB', 'Otra', { descriptionHtml: '<p>falla el login</p>' });
    mk('WEB', 'Nada que ver');
    expect(search({ text: 'login' })).toEqual(['Login roto', 'Otra']);
    expect(search({ text: 'web-3' })).toEqual(['Nada que ver']);
  });

  it('ordena por prioridad, fecha límite y clave', () => {
    const { ctx, mk } = setup();
    mk('WEB', 'baja', { priority: 'low', dueDate: '2026-12-01' });
    mk('WEB', 'máxima', { priority: 'highest' });
    mk('WEB', 'media', { priority: 'medium', dueDate: '2026-11-01' });
    const order = (sort: object) => searchIssues(ctx.db, { sort } as never, { userId: 1, today: TODAY }).map((i) => i.title);
    expect(order({ field: 'priority', dir: 'asc' })).toEqual(['máxima', 'media', 'baja']);
    expect(order({ field: 'due', dir: 'asc' })).toEqual(['media', 'baja', 'máxima']);
    expect(order({ field: 'key', dir: 'desc' })).toEqual(['media', 'máxima', 'baja']);
  });

  it('rechaza consultas mal formadas', () => {
    const { ctx } = setup();
    expect(() => searchIssues(ctx.db, { types: ['nope'] } as never, { userId: 1 })).toThrow();
    expect(() => searchIssues(ctx.db, { due: { from: '16/12/2026' } } as never, { userId: 1 })).toThrow();
  });

  it('refleja cambios recientes (actualización)', () => {
    const { mk, ctx, search } = setup();
    const a = mk('WEB', 'a');
    updateIssue(ctx, a.key, { priority: 'highest' });
    expect(search({ priorities: ['highest'] })).toEqual(['a']);
  });
});
