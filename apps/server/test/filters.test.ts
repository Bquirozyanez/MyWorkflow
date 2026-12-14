import { describe, expect, it } from 'vitest';
import { createFilter, deleteFilter, getFilter, listFilters, listRecent, recordView, updateFilter } from '../src/modules/filters/service';
import { createIssue } from '../src/modules/issues/service';
import { makeCtx, makeProject } from './helpers';

describe('filtros guardados', () => {
  it('CRUD con favoritos primero y consulta validada', () => {
    const ctx = makeCtx();
    const a = createFilter(ctx, { name: 'Zeta', query: { types: ['bug'] } });
    createFilter(ctx, { name: 'Alfa', query: {} });
    updateFilter(ctx, a.id, { isFavorite: true });
    expect(listFilters(ctx).map((f) => f.name)).toEqual(['Zeta', 'Alfa']);
    expect(getFilter(ctx, a.id).query).toEqual({ types: ['bug'] });
    expect(() => createFilter(ctx, { name: 'x', query: { types: ['nope'] } } as never)).toThrow();
    expect(() => createFilter(ctx, { name: ' ', query: {} })).toThrow();
    deleteFilter(ctx, a.id);
    expect(() => getFilter(ctx, a.id)).toThrow(/no encontrado/);
  });
});

describe('vistos recientemente', () => {
  it('actualiza sin duplicar, ordena por fecha y respeta el límite', () => {
    const ctx = makeCtx();
    makeProject(ctx);
    const issues = Array.from({ length: 55 }, (_, i) => createIssue(ctx, { projectKey: 'WEB', type: 'task', title: `i${i}` }));
    issues.forEach((it, i) => recordView(ctx, it.id, new Date(Date.UTC(2026, 0, 1, 0, i)).toISOString()));
    recordView(ctx, issues[0]!.id, '2026-02-01T00:00:00.000Z');
    const recent = listRecent(ctx, 50);
    expect(recent).toHaveLength(50);
    expect(recent[0]!.title).toBe('i0');
    expect(Number.isFinite(Date.parse(recent[0]!.viewedAt))).toBe(true);
    expect(new Set(recent.map((r) => r.id)).size).toBe(50);
    expect(listRecent(ctx, 5).map((r) => r.title)).toEqual(['i0', 'i54', 'i53', 'i52', 'i51']);
    const total = ctx.db.prepare('SELECT count(*) FROM recent_views').pluck().get();
    expect(total).toBe(50);
  });
});
