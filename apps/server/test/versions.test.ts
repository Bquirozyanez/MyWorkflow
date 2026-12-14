import { describe, expect, it } from 'vitest';
import { createIssue, getIssueDetail, updateIssue } from '../src/modules/issues/service';
import { searchIssues } from '../src/modules/search/service';
import { createVersion, deleteVersion, listVersions, releaseVersion, updateVersion } from '../src/modules/versions/service';
import { makeCtx, makeProject } from './helpers';

function setup() {
  const ctx = makeCtx();
  const { project, statuses } = makeProject(ctx);
  return { ctx, project, statuses };
}

describe('releases (versiones)', () => {
  it('nombres únicos por proyecto (sin distinguir mayúsculas) y fechas coherentes', () => {
    const { ctx, project } = setup();
    createVersion(ctx, project.id, { name: 'v1.0' });
    expect(() => createVersion(ctx, project.id, { name: 'V1.0' })).toThrow(/Ya existe/);
    expect(() => createVersion(ctx, project.id, { name: 'v2', startDate: '2026-12-10', releaseDate: '2026-12-01' })).toThrow(/anterior/);
    const other = makeProject(ctx, 'APP');
    expect(createVersion(ctx, other.project.id, { name: 'v1.0' }).name).toBe('v1.0');
  });

  it('cuenta issues y puntos por categoría', () => {
    const { ctx, project, statuses } = setup();
    const v = createVersion(ctx, project.id, { name: 'v1' });
    createIssue(ctx, { projectKey: 'WEB', type: 'task', title: 'a', storyPoints: 3, fixVersionId: v.id });
    createIssue(ctx, { projectKey: 'WEB', type: 'task', title: 'b', storyPoints: 2, fixVersionId: v.id, statusId: statuses['Hecho'] });
    const [listed] = listVersions(ctx.db, project.id);
    expect(listed!.counts).toEqual({ todo: 1, in_progress: 0, done: 1 });
    expect(listed!.points).toEqual({ todo: 3, in_progress: 0, done: 2 });
  });

  it('publicar mueve las issues abiertas a otra versión si se pide', () => {
    const { ctx, project, statuses } = setup();
    const v1 = createVersion(ctx, project.id, { name: 'v1', releaseDate: '2026-12-20' });
    const v2 = createVersion(ctx, project.id, { name: 'v2' });
    const open = createIssue(ctx, { projectKey: 'WEB', type: 'task', title: 'open', fixVersionId: v1.id });
    const done = createIssue(ctx, { projectKey: 'WEB', type: 'task', title: 'done', fixVersionId: v1.id, statusId: statuses['Hecho'] });
    const r = releaseVersion(ctx, v1.id, { moveOpenToVersionId: v2.id });
    expect(r).toMatchObject({ status: 'released', releaseDate: '2026-12-20' });
    expect(r.releasedAt).not.toBeNull();
    expect(getIssueDetail(ctx.db, open.key).fixVersion?.id).toBe(v2.id);
    expect(getIssueDetail(ctx.db, done.key).fixVersion?.id).toBe(v1.id);
    expect(() => releaseVersion(ctx, v1.id, {})).toThrow(/sin publicar/);
    // Deshacer la publicación
    expect(updateVersion(ctx, v1.id, { status: 'unreleased' })).toMatchObject({ status: 'unreleased', releasedAt: null });
  });

  it('publicar sin destino deja las issues abiertas en la versión', () => {
    const { ctx, project } = setup();
    const v1 = createVersion(ctx, project.id, { name: 'v1' });
    const open = createIssue(ctx, { projectKey: 'WEB', type: 'task', title: 'open', fixVersionId: v1.id });
    releaseVersion(ctx, v1.id, {});
    expect(getIssueDetail(ctx.db, open.key).fixVersion?.id).toBe(v1.id);
  });

  it('valida la versión de una issue y registra el cambio en el historial', () => {
    const { ctx, project } = setup();
    const other = makeProject(ctx, 'APP');
    const foreign = createVersion(ctx, other.project.id, { name: 'x' });
    const v = createVersion(ctx, project.id, { name: 'v1' });
    const archived = createVersion(ctx, project.id, { name: 'old' });
    updateVersion(ctx, archived.id, { status: 'archived' });
    const i = createIssue(ctx, { projectKey: 'WEB', type: 'task', title: 'a' });
    expect(() => updateIssue(ctx, i.key, { fixVersionId: foreign.id })).toThrow(/no pertenece/);
    expect(() => updateIssue(ctx, i.key, { fixVersionId: archived.id })).toThrow(/archivada/);
    expect(updateIssue(ctx, i.key, { fixVersionId: v.id }).fixVersion).toMatchObject({ id: v.id, name: 'v1' });
    const h = ctx.db.prepare(`SELECT old_value, new_value FROM issue_history WHERE field = 'version'`).get();
    expect(h).toEqual({ old_value: null, new_value: 'v1' });
  });

  it('borrar una versión deja sus issues sin versión y lo anota en el historial', () => {
    const { ctx, project } = setup();
    const v = createVersion(ctx, project.id, { name: 'v1' });
    const i = createIssue(ctx, { projectKey: 'WEB', type: 'task', title: 'a', fixVersionId: v.id });
    deleteVersion(ctx, v.id);
    expect(getIssueDetail(ctx.db, i.key).fixVersion).toBeNull();
    expect(ctx.db.prepare(`SELECT new_value FROM issue_history WHERE field = 'version'`).pluck().get()).toBeNull();
  });

  it('la búsqueda filtra por versión o sin versión', () => {
    const { ctx, project } = setup();
    const v = createVersion(ctx, project.id, { name: 'v1' });
    createIssue(ctx, { projectKey: 'WEB', type: 'task', title: 'con', fixVersionId: v.id });
    createIssue(ctx, { projectKey: 'WEB', type: 'task', title: 'sin' });
    const s = (versions: (number | 'none')[]) => searchIssues(ctx.db, { versions }, { userId: 1 }).map((i) => i.title);
    expect(s([v.id])).toEqual(['con']);
    expect(s(['none'])).toEqual(['sin']);
    expect(s([v.id, 'none'])).toHaveLength(2);
  });
});
