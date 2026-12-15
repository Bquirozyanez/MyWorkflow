import { describe, expect, it } from 'vitest';
import {
  addComment,
  addLink,
  createIssue,
  listBlockLinks,
  deleteIssue,
  getIssueDetail,
  listHistory,
  listIssues,
  listLabels,
  moveIssue,
  removeLink,
  updateIssue,
} from '../src/modules/issues/service';
import { makeCtx, makeProject } from './helpers';

const statusChanges = (ctx: ReturnType<typeof makeCtx>, issueId: number) =>
  ctx.db
    .prepare('SELECT from_category, to_category, resolved_at FROM status_changes s JOIN issues i ON i.id = s.issue_id WHERE issue_id = ? ORDER BY s.id')
    .all(issueId) as { from_category: string | null; to_category: string; resolved_at: string | null }[];

describe('jerarquía de issues', () => {
  it('épica → historia → subtarea es válido', () => {
    const ctx = makeCtx();
    makeProject(ctx);
    const epic = createIssue(ctx, { projectKey: 'WEB', type: 'epic', title: 'Épica' });
    const story = createIssue(ctx, { projectKey: 'WEB', type: 'story', title: 'Historia', parentId: epic.id });
    const sub = createIssue(ctx, { projectKey: 'WEB', type: 'subtask', title: 'Sub', parentId: story.id });
    expect(sub.parent?.key).toBe(story.key);
    const detail = getIssueDetail(ctx.db, story.key);
    expect(detail.children.map((c) => c.key)).toEqual([sub.key]);
    expect(detail.subtaskCount).toBe(1);
  });

  it('rechaza jerarquías inválidas', () => {
    const ctx = makeCtx();
    makeProject(ctx);
    makeProject(ctx, 'APP');
    const epic = createIssue(ctx, { projectKey: 'WEB', type: 'epic', title: 'E' });
    const task = createIssue(ctx, { projectKey: 'WEB', type: 'task', title: 'T' });
    const otherTask = createIssue(ctx, { projectKey: 'APP', type: 'task', title: 'O' });
    expect(() => createIssue(ctx, { projectKey: 'WEB', type: 'subtask', title: 's' })).toThrow(/necesita/);
    expect(() => createIssue(ctx, { projectKey: 'WEB', type: 'subtask', title: 's', parentId: epic.id })).toThrow();
    expect(() => createIssue(ctx, { projectKey: 'WEB', type: 'task', title: 't', parentId: task.id })).toThrow(/épica/);
    expect(() => createIssue(ctx, { projectKey: 'WEB', type: 'epic', title: 'e', parentId: epic.id })).toThrow();
    expect(() => createIssue(ctx, { projectKey: 'WEB', type: 'subtask', title: 's', parentId: otherTask.id })).toThrow(/mismo proyecto/);
  });

  it('no permite cambiar el tipo si deja hijos inválidos', () => {
    const ctx = makeCtx();
    makeProject(ctx);
    const epic = createIssue(ctx, { projectKey: 'WEB', type: 'epic', title: 'E' });
    createIssue(ctx, { projectKey: 'WEB', type: 'task', title: 'T', parentId: epic.id });
    expect(() => updateIssue(ctx, epic.key, { type: 'task' })).toThrow(/hijas/);
    const task = createIssue(ctx, { projectKey: 'WEB', type: 'task', title: 'T2' });
    createIssue(ctx, { projectKey: 'WEB', type: 'subtask', title: 'S', parentId: task.id });
    expect(updateIssue(ctx, task.key, { type: 'bug' }).type).toBe('bug');
    expect(() => updateIssue(ctx, task.key, { type: 'epic' })).toThrow(/subtareas/);
  });

  it('borrar una issue borra sus subtareas y deja sin padre a las hijas de una épica', () => {
    const ctx = makeCtx();
    makeProject(ctx);
    const epic = createIssue(ctx, { projectKey: 'WEB', type: 'epic', title: 'E' });
    const story = createIssue(ctx, { projectKey: 'WEB', type: 'story', title: 'S', parentId: epic.id });
    const sub = createIssue(ctx, { projectKey: 'WEB', type: 'subtask', title: 'x', parentId: story.id });
    deleteIssue(ctx, story.key);
    expect(() => getIssueDetail(ctx.db, sub.key)).toThrow(/no encontrado/);
    const t = createIssue(ctx, { projectKey: 'WEB', type: 'task', title: 'T', parentId: epic.id });
    deleteIssue(ctx, epic.key);
    expect(getIssueDetail(ctx.db, t.key).parent).toBeNull();
  });
});

describe('historial y cambios de estado', () => {
  it('registra la creación y cada cambio de estado en status_changes', () => {
    const ctx = makeCtx();
    const { statuses: s } = makeProject(ctx);
    const issue = createIssue(ctx, { projectKey: 'WEB', type: 'task', title: 'x' });
    updateIssue(ctx, issue.key, { statusId: s['En curso'] });
    updateIssue(ctx, issue.key, { statusId: s['Hecho'] });
    const rows = statusChanges(ctx, issue.id);
    expect(rows.map((r) => [r.from_category, r.to_category])).toEqual([
      [null, 'todo'],
      ['todo', 'in_progress'],
      ['in_progress', 'done'],
    ]);
  });

  it('fija resolved_at al entrar en "done" y lo limpia al reabrir', () => {
    const ctx = makeCtx();
    const { statuses: s } = makeProject(ctx);
    const issue = createIssue(ctx, { projectKey: 'WEB', type: 'task', title: 'x' });
    expect(updateIssue(ctx, issue.key, { statusId: s['Hecho'] }).resolvedAt).not.toBeNull();
    expect(updateIssue(ctx, issue.key, { statusId: s['En curso'] }).resolvedAt).toBeNull();
  });

  it('guarda un historial legible por campo y no registra cambios sin efecto', () => {
    const ctx = makeCtx();
    makeProject(ctx);
    const issue = createIssue(ctx, { projectKey: 'WEB', type: 'task', title: 'Antes' });
    updateIssue(ctx, issue.key, { title: 'Después', priority: 'high', assigneeId: 1, labels: ['b', 'a'], storyPoints: 3 });
    updateIssue(ctx, issue.key, { title: 'Después', labels: ['a', 'b'] }); // sin cambios
    const h = listHistory(ctx.db, issue.id);
    const byField = Object.fromEntries(h.map((e) => [e.field, [e.oldValue, e.newValue]]));
    expect(byField.title).toEqual(['Antes', 'Después']);
    expect(byField.priority).toEqual(['Media', 'Alta']);
    expect(byField.assignee).toEqual([null, 'Yo']);
    expect(byField.labels).toEqual([null, 'a, b']);
    expect(byField.storyPoints).toEqual([null, '3']);
    expect(h.filter((e) => e.field === 'title')).toHaveLength(1);
    expect(h.some((e) => e.field === 'created')).toBe(true);
  });
});

describe('orden (rank) y movimiento en el board', () => {
  it('las issues nuevas van al final y se pueden mover entre dos vecinas', () => {
    const ctx = makeCtx();
    makeProject(ctx);
    const [a, b, c] = ['a', 'b', 'c'].map((t) => createIssue(ctx, { projectKey: 'WEB', type: 'task', title: t }));
    expect(listIssues(ctx.db, a!.projectId).map((i) => i.title)).toEqual(['a', 'b', 'c']);
    moveIssue(ctx, c!.key, { prevIssueId: a!.id, nextIssueId: b!.id });
    expect(listIssues(ctx.db, a!.projectId).map((i) => i.title)).toEqual(['a', 'c', 'b']);
    moveIssue(ctx, a!.key, { prevIssueId: b!.id, nextIssueId: null });
    expect(listIssues(ctx.db, a!.projectId).map((i) => i.title)).toEqual(['c', 'b', 'a']);
    moveIssue(ctx, a!.key, { prevIssueId: null, nextIssueId: c!.id });
    expect(listIssues(ctx.db, a!.projectId).map((i) => i.title)).toEqual(['a', 'c', 'b']);
  });

  it('mover cambia el estado y la posición en una sola operación', () => {
    const ctx = makeCtx();
    const { statuses: s } = makeProject(ctx);
    const a = createIssue(ctx, { projectKey: 'WEB', type: 'task', title: 'a', statusId: s['En curso'] });
    const b = createIssue(ctx, { projectKey: 'WEB', type: 'task', title: 'b' });
    const moved = moveIssue(ctx, b.key, { statusId: s['En curso'], prevIssueId: null, nextIssueId: a.id });
    expect(moved.status.name).toBe('En curso');
    expect(moved.rank < a.rank).toBe(true);
  });

  it('se recupera si los vecinos llegan desordenados (rebalanceo)', () => {
    const ctx = makeCtx();
    makeProject(ctx);
    const [a, b, c] = ['a', 'b', 'c'].map((t) => createIssue(ctx, { projectKey: 'WEB', type: 'task', title: t }));
    // vecinos invertidos: prev=c (mayor) y next=a (menor)
    const moved = moveIssue(ctx, b!.key, { prevIssueId: c!.id, nextIssueId: a!.id });
    expect(moved.rank).toBeTruthy();
  });
});

describe('búsqueda, etiquetas, enlaces y comentarios', () => {
  it('filtra por texto, clave, tipo, etiqueta y responsable', () => {
    const ctx = makeCtx();
    const { project } = makeProject(ctx);
    createIssue(ctx, { projectKey: 'WEB', type: 'bug', title: 'Fallo en login', labels: ['frontend'], assigneeId: 1 });
    createIssue(ctx, { projectKey: 'WEB', type: 'task', title: 'Docs 100%', labels: ['docs'] });
    const titles = (f: object) => listIssues(ctx.db, project.id, f).map((i) => i.title);
    expect(titles({ q: 'login' })).toEqual(['Fallo en login']);
    expect(titles({ q: 'WEB-2' })).toEqual(['Docs 100%']);
    expect(titles({ q: '100%' })).toEqual(['Docs 100%']);
    expect(titles({ q: '%' })).toEqual(['Docs 100%']);
    expect(titles({ type: 'bug' })).toEqual(['Fallo en login']);
    expect(titles({ label: ['docs', 'nada'] })).toEqual(['Docs 100%']);
    expect(titles({ assigneeId: 0 })).toEqual(['Docs 100%']);
    expect(listLabels(ctx.db)).toEqual(['docs', 'frontend']);
  });

  it('crea enlaces en ambas direcciones, evita duplicados y los borra', () => {
    const ctx = makeCtx();
    makeProject(ctx);
    const a = createIssue(ctx, { projectKey: 'WEB', type: 'task', title: 'a' });
    const b = createIssue(ctx, { projectKey: 'WEB', type: 'task', title: 'b' });
    const links = addLink(ctx, a.key, { targetKey: b.key, type: 'blocks' });
    expect(links[0]).toMatchObject({ direction: 'outward', type: 'blocks', issue: { key: b.key } });
    expect(getIssueDetail(ctx.db, b.key).links[0]).toMatchObject({ direction: 'inward', issue: { key: a.key } });
    expect(() => addLink(ctx, a.key, { targetKey: b.key, type: 'blocks' })).toThrow(/ya existe/);
    addLink(ctx, a.key, { targetKey: b.key, type: 'relates' });
    expect(() => addLink(ctx, b.key, { targetKey: a.key, type: 'relates' })).toThrow(/ya existe/);
    expect(() => addLink(ctx, a.key, { targetKey: a.key, type: 'relates' })).toThrow();
    removeLink(ctx, links[0]!.id);
    expect(getIssueDetail(ctx.db, a.key).links).toHaveLength(1);
  });

  it('lista los enlaces «bloquea a» dentro de un conjunto de issues (Gantt)', () => {
    const ctx = makeCtx();
    makeProject(ctx);
    const [a, b, c] = ['a', 'b', 'c'].map((title) => createIssue(ctx, { projectKey: 'WEB', type: 'task', title }));
    addLink(ctx, a!.key, { targetKey: b!.key, type: 'blocks' });
    addLink(ctx, b!.key, { targetKey: c!.key, type: 'blocks' });
    addLink(ctx, a!.key, { targetKey: c!.key, type: 'relates' });
    expect(listBlockLinks(ctx.db, { issueIds: [a!.id, b!.id, c!.id] })).toMatchObject([
      { sourceId: a!.id, targetId: b!.id },
      { sourceId: b!.id, targetId: c!.id },
    ]);
    // Solo cuentan los enlaces con los dos extremos dentro del conjunto.
    expect(listBlockLinks(ctx.db, { issueIds: [a!.id, c!.id] })).toEqual([]);
    expect(listBlockLinks(ctx.db, { issueIds: [] })).toEqual([]);
  });

  it('añade comentarios con autor', () => {
    const ctx = makeCtx();
    makeProject(ctx);
    const a = createIssue(ctx, { projectKey: 'WEB', type: 'task', title: 'a' });
    const c = addComment(ctx, a.key, { bodyHtml: '<p>Hola</p>' });
    expect(c.author?.name).toBe('Yo');
    expect(() => addComment(ctx, a.key, { bodyHtml: '   ' })).toThrow();
  });
});
