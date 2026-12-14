import { describe, expect, it } from 'vitest';
import { createIssue, getIssueDetail, moveIssuesToStatus, updateIssue } from '../src/modules/issues/service';
import {
  createStatus,
  deleteColumn,
  deleteStatus,
  getBoardConfig,
  isTransitionAllowed,
  reorderColumns,
} from '../src/modules/workflow/service';
import { makeCtx, makeProject } from './helpers';

describe('workflows', () => {
  it('un proyecto nuevo trae 4 estados, cada uno en su columna', () => {
    const ctx = makeCtx();
    const { project } = makeProject(ctx);
    const cfg = getBoardConfig(ctx.db, project.id);
    expect(cfg.columns.map((c) => c.name)).toEqual(['Por hacer', 'En curso', 'En revisión', 'Hecho']);
    expect(cfg.statuses.map((s) => s.category)).toEqual(['todo', 'in_progress', 'in_progress', 'done']);
    expect(cfg.statuses.every((s) => s.columnId != null)).toBe(true);
    expect(cfg.transitions).toEqual([]);
  });

  it('sin transiciones definidas se permite cualquier cambio', () => {
    const ctx = makeCtx();
    const { project, statuses } = makeProject(ctx);
    expect(isTransitionAllowed(ctx.db, project.id, statuses['Por hacer'], statuses['Hecho'])).toBe(true);
  });

  it('con transiciones definidas solo se permiten esas (from NULL = desde cualquiera)', () => {
    const ctx = makeCtx();
    const { project, statuses: s } = makeProject(ctx);
    const ins = ctx.db.prepare('INSERT INTO transitions (project_id, from_status_id, to_status_id) VALUES (?, ?, ?)');
    ins.run(project.id, s['Por hacer'], s['En curso']);
    ins.run(project.id, s['En curso'], s['Hecho']);
    ins.run(project.id, null, s['Por hacer']);
    expect(isTransitionAllowed(ctx.db, project.id, s['Por hacer'], s['En curso'])).toBe(true);
    expect(isTransitionAllowed(ctx.db, project.id, s['Por hacer'], s['Hecho'])).toBe(false);
    expect(isTransitionAllowed(ctx.db, project.id, s['Hecho'], s['Por hacer'])).toBe(true);
    expect(isTransitionAllowed(ctx.db, project.id, s['Hecho'], s['Hecho'])).toBe(true);

    const issue = createIssue(ctx, { projectKey: 'WEB', type: 'task', title: 'x' });
    expect(() => updateIssue(ctx, issue.key, { statusId: s['Hecho'] })).toThrow(/No se permite/);
    expect(updateIssue(ctx, issue.key, { statusId: s['En curso'] }).status.name).toBe('En curso');
  });

  it('no permite usar un estado de otro proyecto', () => {
    const ctx = makeCtx();
    makeProject(ctx, 'WEB');
    const other = makeProject(ctx, 'APP');
    const issue = createIssue(ctx, { projectKey: 'WEB', type: 'task', title: 'x' });
    expect(() => updateIssue(ctx, issue.key, { statusId: other.statuses['Hecho'] })).toThrow(/no pertenece/);
  });

  it('crea estados con nombre único y los asigna a columnas', () => {
    const ctx = makeCtx();
    const { project } = makeProject(ctx);
    const cfg = getBoardConfig(ctx.db, project.id);
    const st = createStatus(ctx.db, project.id, { name: 'Bloqueado', category: 'in_progress', columnId: cfg.columns[1]!.id });
    expect(st.columnId).toBe(cfg.columns[1]!.id);
    expect(() => createStatus(ctx.db, project.id, { name: 'bloqueado', category: 'todo' })).toThrow(/Ya existe/);
  });

  it('al borrar un estado con issues exige destino y registra el movimiento', () => {
    const ctx = makeCtx();
    const { project, statuses: s } = makeProject(ctx);
    const issue = createIssue(ctx, { projectKey: 'WEB', type: 'task', title: 'x', statusId: s['En revisión'] });
    const move = (ids: number[], to: number) => moveIssuesToStatus(ctx, ids, to);
    expect(() => deleteStatus(ctx.db, s['En revisión'], undefined, move)).toThrow(/elige a qué estado/);
    deleteStatus(ctx.db, s['En revisión'], s['En curso'], move);
    expect(getIssueDetail(ctx.db, issue.key).status.name).toBe('En curso');
    expect(getBoardConfig(ctx.db, project.id).statuses).toHaveLength(3);
  });

  it('reordena columnas y no deja borrar la última', () => {
    const ctx = makeCtx();
    const { project } = makeProject(ctx);
    const ids = getBoardConfig(ctx.db, project.id).columns.map((c) => c.id);
    reorderColumns(ctx.db, project.id, { ids: [...ids].reverse() });
    expect(getBoardConfig(ctx.db, project.id).columns.map((c) => c.id)).toEqual([...ids].reverse());
    expect(() => reorderColumns(ctx.db, project.id, { ids: ids.slice(1) })).toThrow();
    ids.slice(1).forEach((id) => deleteColumn(ctx.db, id));
    expect(() => deleteColumn(ctx.db, ids[0]!)).toThrow(/al menos una columna/);
  });
});

describe('editor de transiciones', () => {
  it('reemplaza el conjunto, ignora duplicados y bucles, y vacío = sin restricciones', async () => {
    const { setTransitions } = await import('../src/modules/workflow/service');
    const ctx = makeCtx();
    const { project, statuses: s } = makeProject(ctx);
    const cfg = setTransitions(ctx.db, project.id, {
      transitions: [
        { fromStatusId: s['Por hacer'], toStatusId: s['En curso'] },
        { fromStatusId: s['Por hacer'], toStatusId: s['En curso'] },
        { fromStatusId: s['En curso'], toStatusId: s['En curso'] },
        { fromStatusId: null, toStatusId: s['Hecho'] },
      ],
    });
    expect(cfg.transitions).toHaveLength(2);
    expect(isTransitionAllowed(ctx.db, project.id, s['Por hacer'], s['En revisión'])).toBe(false);
    expect(isTransitionAllowed(ctx.db, project.id, s['En revisión'], s['Hecho'])).toBe(true);
    expect(setTransitions(ctx.db, project.id, { transitions: [] }).transitions).toEqual([]);
    expect(isTransitionAllowed(ctx.db, project.id, s['Por hacer'], s['En revisión'])).toBe(true);
  });

  it('rechaza estados de otro proyecto', async () => {
    const { setTransitions } = await import('../src/modules/workflow/service');
    const ctx = makeCtx();
    const { project, statuses: s } = makeProject(ctx);
    const other = makeProject(ctx, 'APP');
    expect(() =>
      setTransitions(ctx.db, project.id, { transitions: [{ fromStatusId: s['Por hacer'], toStatusId: other.statuses['Hecho'] }] })
    ).toThrow(/estados del proyecto/);
  });
});
