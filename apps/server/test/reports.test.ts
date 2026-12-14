import { describe, expect, it } from 'vitest';
import { createIssue, updateIssue } from '../src/modules/issues/service';
import {
  completedPerWeek,
  computeBurndown,
  computeVelocity,
  createdResolvedSeries,
  getBurndownReport,
  getVelocityReport,
  groupIssues,
  type DoneChange,
  type ScopeEvent,
} from '../src/modules/reports/service';
import { completeSprint, createSprint, setIssueSprint, startSprint } from '../src/modules/sprints/service';
import { makeCtx, makeProject } from './helpers';

const T = (day: number, hour = 12) => new Date(Date.UTC(2026, 11, day, hour)).toISOString();
const ev = (issueId: number, event: ScopeEvent['event'], at: string, after: number | null = null, before: number | null = null): ScopeEvent => ({
  issueId,
  event,
  at,
  pointsAfter: after,
  pointsBefore: before,
});
const dc = (issueId: number, at: string, done: boolean): DoneChange => ({ issueId, at, done });

describe('burndown (cálculo puro)', () => {
  const base = { startAt: T(1, 9), endAt: T(14, 18), unit: 'points' as const };

  it('baja al terminar issues y sube si se reabren', () => {
    const r = computeBurndown({
      ...base,
      events: [ev(1, 'committed', T(1, 9), 5), ev(2, 'committed', T(1, 9), 3)],
      doneChanges: [dc(1, T(3), true), dc(1, T(5), false), dc(1, T(6), true), dc(2, T(8), true)],
    });
    expect(r.startValue).toBe(8);
    expect(r.series.map((p) => p.remaining)).toEqual([8, 3, 8, 3, 0, 0]);
    expect(r.series.every((p) => p.scope === 8)).toBe(true);
  });

  it('cambios de alcance: añadir, quitar y re-estimar', () => {
    const r = computeBurndown({
      ...base,
      events: [
        ev(1, 'committed', T(1, 9), 5),
        ev(2, 'added', T(2), 2),
        ev(1, 'estimate_changed', T(3), 8, 5),
        ev(2, 'removed', T(4), null, 2),
        ev(3, 'estimate_changed', T(4), 9, 1), // fuera del alcance: se ignora
      ],
      doneChanges: [],
    });
    expect(r.series.map((p) => [p.remaining, p.scope])).toEqual([
      [5, 5],
      [7, 7],
      [10, 10],
      [8, 8],
      [8, 8],
    ]);
  });

  it('una issue hecha antes de empezar el sprint no cuenta como pendiente', () => {
    const r = computeBurndown({
      ...base,
      events: [ev(1, 'committed', T(1, 9), 5), ev(2, 'committed', T(1, 9), 3)],
      doneChanges: [dc(1, T(1, 8), true)],
    });
    expect(r.startValue).toBe(3);
  });

  it('en número de issues cada issue vale 1 (también sin estimar)', () => {
    const r = computeBurndown({
      ...base,
      unit: 'count',
      events: [ev(1, 'committed', T(1, 9), 5), ev(2, 'committed', T(1, 9), null)],
      doneChanges: [dc(2, T(2), true)],
    });
    expect(r.series.map((p) => p.remaining)).toEqual([2, 1, 1]);
  });

  it('ignora lo que pasa después del final', () => {
    const r = computeBurndown({ ...base, events: [ev(1, 'committed', T(1, 9), 5)], doneChanges: [dc(1, T(20), true)] });
    expect(r.series.at(-1)!.remaining).toBe(5);
  });
});

describe('velocidad', () => {
  it('suma lo comprometido al iniciar y lo completado al cerrar', () => {
    const events = [ev(1, 'committed', T(1), 5), ev(2, 'committed', T(1), 3), ev(3, 'added', T(2), 2), ev(1, 'completed', T(14), 8), ev(3, 'completed', T(14), 2), ev(2, 'carried_over', T(14), 3)];
    expect(computeVelocity(events, 'points')).toEqual({ committed: 8, completed: 10 });
    expect(computeVelocity(events, 'count')).toEqual({ committed: 2, completed: 2 });
  });

  it('report de los últimos sprints cerrados en orden cronológico', () => {
    const ctx = makeCtx();
    const { project, statuses } = makeProject(ctx);
    const dates = { startDate: '2026-12-01', endDate: '2026-12-14' };
    for (const n of [1, 2]) {
      const s = createSprint(ctx, project.id, {});
      const a = createIssue(ctx, { projectKey: 'WEB', type: 'task', title: `a${n}`, storyPoints: 3 * n, sprintId: s.id });
      createIssue(ctx, { projectKey: 'WEB', type: 'task', title: `b${n}`, storyPoints: 1, sprintId: s.id });
      startSprint(ctx, s.id, dates);
      updateIssue(ctx, a.key, { statusId: statuses['Hecho'] });
      completeSprint(ctx, s.id, {});
    }
    const r = getVelocityReport(ctx.db, project.id, 'points');
    expect(r.sprints.map((s) => [s.sprint.name, s.committed, s.completed])).toEqual([
      ['WEB Sprint 1', 4, 3],
      ['WEB Sprint 2', 7, 6],
    ]);
    expect(r.averageCompleted).toBe(4.5);
  });
});

describe('completadas por semana y creadas vs resueltas', () => {
  const local = (y: number, m: number, d: number, h = 12) => new Date(y, m - 1, d, h).toISOString();

  it('agrupa por semanas de lunes a domingo en hora local', () => {
    // Hoy: miércoles 16/12/2026. Semana actual: 14–20 dic.
    const r = completedPerWeek(
      [
        { resolvedAt: local(2026, 12, 14, 0), points: 3 }, // lunes a primera hora: semana actual
        { resolvedAt: local(2026, 12, 13, 23), points: 2 }, // domingo por la noche: semana anterior
        { resolvedAt: local(2026, 12, 7), points: null },
        { resolvedAt: local(2026, 9, 1), points: 5 }, // fuera de rango
      ],
      '2026-12-16',
      4
    );
    expect(r.weeks.map((w) => w.weekStart)).toEqual(['2026-11-23', '2026-11-30', '2026-12-07', '2026-12-14']);
    expect(r.weeks.map((w) => [w.count, w.points])).toEqual([
      [0, 0],
      [0, 0],
      [2, 2],
      [1, 3],
    ]);
    expect(r.averageCount).toBe(0.7); // la semana en curso no cuenta en la media
  });

  it('creadas y resueltas por día', () => {
    const s = createdResolvedSeries(
      [
        { createdAt: local(2026, 12, 15), resolvedAt: local(2026, 12, 16) },
        { createdAt: local(2026, 12, 16), resolvedAt: null },
        { createdAt: local(2026, 11, 1), resolvedAt: local(2026, 12, 15) },
      ],
      '2026-12-16',
      7
    );
    expect(s).toHaveLength(7);
    expect(s.at(-1)).toEqual({ date: '2026-12-16', created: 1, resolved: 1 });
    expect(s.at(-2)).toEqual({ date: '2026-12-15', created: 1, resolved: 1 });
  });
});

describe('burndown con datos reales', () => {
  it('refleja inicio, alcance añadido, re-estimación y terminadas', () => {
    const ctx = makeCtx();
    const { project, statuses } = makeProject(ctx);
    const s = createSprint(ctx, project.id, {});
    const a = createIssue(ctx, { projectKey: 'WEB', type: 'story', title: 'a', storyPoints: 5, sprintId: s.id });
    createIssue(ctx, { projectKey: 'WEB', type: 'subtask', title: 'sub', parentId: a.id });
    const b = createIssue(ctx, { projectKey: 'WEB', type: 'task', title: 'b', storyPoints: 3, sprintId: s.id });
    startSprint(ctx, s.id, { startDate: '2026-12-01', endDate: '2026-12-14' });
    // Todo ocurre en el mismo milisegundo: se adelanta el inicio para que el orden sea claro.
    const early = new Date(Date.now() - 3_600_000).toISOString();
    ctx.db.prepare('UPDATE sprints SET started_at = ? WHERE id = ?').run(early, s.id);
    ctx.db.prepare(`UPDATE sprint_events SET at = ? WHERE sprint_id = ? AND event = 'committed'`).run(early, s.id);
    ctx.db.prepare('UPDATE status_changes SET changed_at = ?').run(early);
    const c = createIssue(ctx, { projectKey: 'WEB', type: 'bug', title: 'c', storyPoints: 2 });
    setIssueSprint(ctx, c.id, s.id);
    updateIssue(ctx, b.key, { storyPoints: 5 });
    updateIssue(ctx, a.key, { statusId: statuses['Hecho'] });

    const r = getBurndownReport(ctx.db, s.id, 'points');
    expect(r.startValue).toBe(8);
    expect(r.series.at(-1)).toMatchObject({ remaining: 7, scope: 12 });
    expect(r.scopeChanges.map((x) => [x.issue.key, x.event])).toEqual([
      [c.key, 'added'],
      [b.key, 'estimate_changed'],
    ]);
    expect(r.completed.map((i) => i.key)).toEqual([a.key]);
    expect(r.notCompleted.map((i) => i.key).sort()).toEqual([b.key, c.key].sort());
    // Las subtareas no cuentan: en número de issues el alcance es 3.
    expect(getBurndownReport(ctx.db, s.id, 'count').series.at(-1)).toMatchObject({ remaining: 2, scope: 3 });
  });

  it('un sprint futuro no tiene serie', () => {
    const ctx = makeCtx();
    const { project } = makeProject(ctx);
    const s = createSprint(ctx, project.id, {});
    expect(getBurndownReport(ctx.db, s.id, 'points').series).toEqual([]);
  });
});

describe('distribución', () => {
  it('agrupa por estado, prioridad (en su orden) y etiqueta', () => {
    const ctx = makeCtx();
    const { statuses } = makeProject(ctx);
    const mk = (o: object) => createIssue(ctx, { projectKey: 'WEB', type: 'task', title: 't', ...o });
    const issues = [
      mk({ priority: 'low', labels: ['ui', 'api'] }),
      mk({ priority: 'highest', labels: ['ui'] }),
      mk({ priority: 'low', statusId: statuses['Hecho'] }),
    ];
    expect(groupIssues(issues, 'status').map((b) => [b.label, b.count, b.category])).toEqual([
      ['Por hacer', 2, 'todo'],
      ['Hecho', 1, 'done'],
    ]);
    expect(groupIssues(issues, 'priority').map((b) => [b.key, b.count])).toEqual([
      ['highest', 1],
      ['low', 2],
    ]);
    expect(groupIssues(issues, 'label').map((b) => [b.label, b.count])).toEqual([
      ['ui', 2],
      ['api', 1],
      ['Sin etiqueta', 1],
    ]);
  });
});
