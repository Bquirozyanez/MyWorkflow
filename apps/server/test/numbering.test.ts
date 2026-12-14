import { describe, expect, it } from 'vitest';
import { createIssue, deleteIssue, getIssueDetail } from '../src/modules/issues/service';
import { getProject, updateProject } from '../src/modules/projects/service';
import { makeCtx, makeProject } from './helpers';

describe('numeración de issues', () => {
  it('numera de forma consecutiva por proyecto: WEB-1, WEB-2…', () => {
    const ctx = makeCtx();
    makeProject(ctx, 'WEB');
    makeProject(ctx, 'APP');
    const a = createIssue(ctx, { projectKey: 'WEB', type: 'task', title: 'a' });
    const b = createIssue(ctx, { projectKey: 'WEB', type: 'task', title: 'b' });
    const c = createIssue(ctx, { projectKey: 'APP', type: 'task', title: 'c' });
    const d = createIssue(ctx, { projectKey: 'WEB', type: 'bug', title: 'd' });
    expect([a.key, b.key, c.key, d.key]).toEqual(['WEB-1', 'WEB-2', 'APP-1', 'WEB-3']);
  });

  it('no reutiliza números de issues borradas', () => {
    const ctx = makeCtx();
    makeProject(ctx, 'WEB');
    createIssue(ctx, { projectKey: 'WEB', type: 'task', title: 'a' });
    const b = createIssue(ctx, { projectKey: 'WEB', type: 'task', title: 'b' });
    deleteIssue(ctx, b.key);
    const c = createIssue(ctx, { projectKey: 'WEB', type: 'task', title: 'c' });
    expect(c.key).toBe('WEB-3');
  });

  it('acepta la clave en minúsculas y resuelve issues por clave', () => {
    const ctx = makeCtx();
    makeProject(ctx, 'WEB');
    createIssue(ctx, { projectKey: 'web', type: 'task', title: 'a' });
    expect(getIssueDetail(ctx.db, 'web-1').key).toBe('WEB-1');
  });

  it('al renombrar la clave del proyecto, las issues cambian y la clave antigua sigue resolviendo', () => {
    const ctx = makeCtx();
    makeProject(ctx, 'WEB');
    createIssue(ctx, { projectKey: 'WEB', type: 'task', title: 'a' });
    updateProject(ctx, 'WEB', { key: 'SITE' });
    expect(getIssueDetail(ctx.db, 'SITE-1').key).toBe('SITE-1');
    expect(getIssueDetail(ctx.db, 'WEB-1').key).toBe('SITE-1');
    expect(getProject(ctx.db, 'WEB').key).toBe('SITE');
    const next = createIssue(ctx, { projectKey: 'SITE', type: 'task', title: 'b' });
    expect(next.key).toBe('SITE-2');
  });

  it('no permite usar la clave (ni un alias) de otro proyecto', () => {
    const ctx = makeCtx();
    makeProject(ctx, 'WEB');
    makeProject(ctx, 'APP');
    expect(() => makeProject(ctx, 'WEB')).toThrow(/ya está en uso/);
    updateProject(ctx, 'WEB', { key: 'SITE' });
    expect(() => updateProject(ctx, 'APP', { key: 'WEB' })).toThrow(/ya está en uso/);
    // El propio proyecto sí puede recuperar su clave antigua.
    expect(updateProject(ctx, 'SITE', { key: 'WEB' }).key).toBe('WEB');
  });

  it('valida el formato de la clave del proyecto', () => {
    const ctx = makeCtx();
    expect(() => makeProject(ctx, '1AB')).toThrow();
    expect(() => makeProject(ctx, 'A')).toThrow();
    expect(() => makeProject(ctx, 'DEMASIADOLARGA')).toThrow();
  });
});
