import { describe, expect, it } from 'vitest';
import { createIssue, deleteIssue, getIssueDetail, moveIssue, updateIssue } from '../src/modules/issues/service';
import { getBacklog } from '../src/modules/backlog/service';
import {
  completeSprint,
  createSprint,
  deleteSprint,
  getActiveSprint,
  listSprints,
  setIssueSprint,
  startSprint,
  updateSprint,
} from '../src/modules/sprints/service';
import { makeCtx, makeProject } from './helpers';

const dates = { startDate: '2026-12-01', endDate: '2026-12-14' };

function setup() {
  const ctx = makeCtx();
  const { project, statuses } = makeProject(ctx);
  const issue = (title: string, extra: object = {}) =>
    createIssue(ctx, { projectKey: 'WEB', type: 'task', title, storyPoints: 3, ...extra });
  const events = (sprintId: number) =>
    ctx.db.prepare('SELECT issue_id, event, points_before, points_after FROM sprint_events WHERE sprint_id = ? ORDER BY id').all(sprintId) as {
      issue_id: number;
      event: string;
      points_before: number | null;
      points_after: number | null;
    }[];
  return { ctx, project, statuses, issue, events };
}

describe('sprints: ciclo de vida', () => {
  it('crea sprints con nombre automático y posición creciente', () => {
    const { ctx, project } = setup();
    const a = createSprint(ctx, project.id, {});
    const b = createSprint(ctx, project.id, { name: 'Mi sprint' });
    expect(a.name).toBe('WEB Sprint 1');
    expect(b.name).toBe('Mi sprint');
    expect(b.position).toBeGreaterThan(a.position);
    expect(a.state).toBe('future');
  });

  it('solo puede haber un sprint activo por proyecto', () => {
    const { ctx, project } = setup();
    const a = createSprint(ctx, project.id, {});
    const b = createSprint(ctx, project.id, {});
    startSprint(ctx, a.id, dates);
    expect(() => startSprint(ctx, b.id, dates)).toThrow(/Ya hay un sprint activo/);
    expect(getActiveSprint(ctx.db, project.id)?.id).toBe(a.id);
  });

  it('iniciar exige fechas válidas y un sprint futuro', () => {
    const { ctx, project } = setup();
    const a = createSprint(ctx, project.id, {});
    expect(() => startSprint(ctx, a.id, { startDate: '', endDate: '' } as never)).toThrow();
    expect(() => startSprint(ctx, a.id, { startDate: '2026-12-10', endDate: '2026-12-01' })).toThrow(/anterior/);
    startSprint(ctx, a.id, dates);
    expect(() => startSprint(ctx, a.id, dates)).toThrow(/futuro/);
  });

  it('al iniciar registra "committed" con los puntos de cada issue', () => {
    const { ctx, project, issue, events } = setup();
    const s = createSprint(ctx, project.id, {});
    const a = issue('a');
    const b = issue('b', { storyPoints: 5 });
    setIssueSprint(ctx, a.id, s.id);
    setIssueSprint(ctx, b.id, s.id);
    expect(events(s.id)).toEqual([]); // sprint futuro: sin eventos
    startSprint(ctx, s.id, dates);
    expect(events(s.id).map((e) => [e.event, e.points_after])).toEqual([
      ['committed', 3],
      ['committed', 5],
    ]);
  });

  it('registra cambios de alcance y de estimación durante el sprint activo', () => {
    const { ctx, project, issue, events } = setup();
    const s = createSprint(ctx, project.id, {});
    const a = issue('a');
    setIssueSprint(ctx, a.id, s.id);
    startSprint(ctx, s.id, dates);
    const late = issue('tardía', { sprintId: s.id });
    updateIssue(ctx, a.key, { storyPoints: 8 });
    moveIssue(ctx, a.key, { sprintId: null });
    expect(events(s.id).map((e) => [e.issue_id, e.event, e.points_before, e.points_after])).toEqual([
      [a.id, 'committed', null, 3],
      [late.id, 'added', null, 3],
      [a.id, 'estimate_changed', 3, 8],
      [a.id, 'removed', 8, null],
    ]);
  });

  it('completar: las hechas se quedan y las pendientes van al backlog', () => {
    const { ctx, project, statuses, issue, events } = setup();
    const s = createSprint(ctx, project.id, {});
    const done = issue('hecha');
    const open = issue('pendiente');
    [done, open].forEach((i) => setIssueSprint(ctx, i.id, s.id));
    startSprint(ctx, s.id, dates);
    updateIssue(ctx, done.key, { statusId: statuses['Hecho'] });
    const res = completeSprint(ctx, s.id, { moveOpenTo: 'backlog' });
    expect(res).toMatchObject({ completedCount: 1, movedCount: 1, movedTo: null, sprint: { state: 'closed' } });
    expect(getIssueDetail(ctx.db, done.key).sprint?.id).toBe(s.id);
    expect(getIssueDetail(ctx.db, open.key).sprint).toBeNull();
    const ev = events(s.id).map((e) => e.event);
    expect(ev).toContain('completed');
    expect(ev).toContain('carried_over');
    expect(ev).not.toContain('removed');
  });

  it('completar: las pendientes pueden ir al siguiente sprint futuro o a uno nuevo', () => {
    const { ctx, project, issue } = setup();
    const s1 = createSprint(ctx, project.id, {});
    const s2 = createSprint(ctx, project.id, {});
    const a = issue('a');
    setIssueSprint(ctx, a.id, s1.id);
    startSprint(ctx, s1.id, dates);
    expect(completeSprint(ctx, s1.id, { moveOpenTo: 'next' }).movedTo?.id).toBe(s2.id);
    expect(getIssueDetail(ctx.db, a.key).sprint?.id).toBe(s2.id);

    startSprint(ctx, s2.id, dates);
    const res = completeSprint(ctx, s2.id, { moveOpenTo: 'new' });
    expect(res.movedTo?.name).toBe('WEB Sprint 3');
    expect(getIssueDetail(ctx.db, a.key).sprint?.id).toBe(res.movedTo?.id);
  });

  it('"siguiente" sin sprints futuros crea uno nuevo', () => {
    const { ctx, project, issue } = setup();
    const s1 = createSprint(ctx, project.id, {});
    setIssueSprint(ctx, issue('a').id, s1.id);
    startSprint(ctx, s1.id, dates);
    expect(completeSprint(ctx, s1.id, { moveOpenTo: 'next' }).movedTo?.state).toBe('future');
  });

  it('solo se borran sprints futuros y sus issues vuelven al backlog', () => {
    const { ctx, project, issue } = setup();
    const s = createSprint(ctx, project.id, {});
    const a = issue('a');
    setIssueSprint(ctx, a.id, s.id);
    deleteSprint(ctx, s.id);
    expect(getIssueDetail(ctx.db, a.key).sprint).toBeNull();
    const active = createSprint(ctx, project.id, {});
    startSprint(ctx, active.id, dates);
    expect(() => deleteSprint(ctx, active.id)).toThrow(/no han empezado/);
  });

  it('no se pueden cambiar fechas de un sprint cerrado ni dejar sin fechas uno activo', () => {
    const { ctx, project } = setup();
    const s = createSprint(ctx, project.id, {});
    startSprint(ctx, s.id, dates);
    expect(() => updateSprint(ctx, s.id, { endDate: null })).toThrow(/necesita fechas/);
    completeSprint(ctx, s.id, {});
    expect(() => updateSprint(ctx, s.id, { endDate: '2026-12-20' })).toThrow(/cerrado/);
    expect(updateSprint(ctx, s.id, { name: 'Renombrado' }).name).toBe('Renombrado');
    expect(listSprints(ctx.db, project.id)).toHaveLength(0);
    expect(listSprints(ctx.db, project.id, { includeClosed: true })).toHaveLength(1);
  });
});

describe('sprints: reglas de pertenencia', () => {
  it('las épicas no entran en sprints y las subtareas siguen a su padre', () => {
    const { ctx, project, issue } = setup();
    const s = createSprint(ctx, project.id, {});
    const epic = createIssue(ctx, { projectKey: 'WEB', type: 'epic', title: 'E' });
    expect(() => setIssueSprint(ctx, epic.id, s.id)).toThrow(/épicas/);
    expect(() => createIssue(ctx, { projectKey: 'WEB', type: 'epic', title: 'E2', sprintId: s.id })).toThrow(/épicas/);

    const parent = issue('padre');
    const sub = createIssue(ctx, { projectKey: 'WEB', type: 'subtask', title: 'sub', parentId: parent.id });
    setIssueSprint(ctx, parent.id, s.id);
    expect(getIssueDetail(ctx.db, sub.key).sprint?.id).toBe(s.id);
    expect(() => setIssueSprint(ctx, sub.id, null)).toThrow(/padre/);
    // Una subtarea nueva hereda el sprint del padre.
    const sub2 = createIssue(ctx, { projectKey: 'WEB', type: 'subtask', title: 'sub2', parentId: parent.id });
    expect(sub2.sprint?.id).toBe(s.id);
  });

  it('una issue que pasa a épica sale del sprint', () => {
    const { ctx, project, issue } = setup();
    const s = createSprint(ctx, project.id, {});
    const a = issue('a', { sprintId: s.id });
    expect(updateIssue(ctx, a.key, { type: 'epic' }).sprint).toBeNull();
  });

  it('no se puede usar un sprint de otro proyecto ni uno cerrado', () => {
    const { ctx, project, issue } = setup();
    const other = makeProject(ctx, 'APP');
    const foreign = createSprint(ctx, other.project.id, {});
    const a = issue('a');
    expect(() => setIssueSprint(ctx, a.id, foreign.id)).toThrow(/no pertenece/);
    const closed = createSprint(ctx, project.id, {});
    startSprint(ctx, closed.id, dates);
    completeSprint(ctx, closed.id, {});
    expect(() => setIssueSprint(ctx, a.id, closed.id)).toThrow(/cerrado/);
  });

  it('el cambio de sprint queda en el historial y borrar una issue no rompe el sprint', () => {
    const { ctx, project, issue } = setup();
    const s = createSprint(ctx, project.id, {});
    const a = issue('a');
    moveIssue(ctx, a.key, { sprintId: s.id });
    const h = ctx.db.prepare(`SELECT old_value, new_value FROM issue_history WHERE issue_id = ? AND field = 'sprint'`).get(a.id);
    expect(h).toEqual({ old_value: null, new_value: 'WEB Sprint 1' });
    deleteIssue(ctx, a.key);
    expect(listSprints(ctx.db, project.id)[0]?.issueCount).toBe(0);
  });

  it('el backlog incluye sprints abiertos e issues planificables sin terminar', () => {
    const { ctx, project, statuses, issue } = setup();
    const s = createSprint(ctx, project.id, {});
    const inSprint = issue('en sprint', { sprintId: s.id });
    const todo = issue('pendiente');
    issue('hecha', { statusId: statuses['Hecho'] });
    createIssue(ctx, { projectKey: 'WEB', type: 'epic', title: 'épica' });
    createIssue(ctx, { projectKey: 'WEB', type: 'subtask', title: 'sub', parentId: todo.id });
    const data = getBacklog(ctx.db, project.id);
    expect(data.sprints.map((x) => x.id)).toEqual([s.id]);
    expect(data.issues.map((i) => i.title).sort()).toEqual([inSprint.title, todo.title].sort());
  });
});
