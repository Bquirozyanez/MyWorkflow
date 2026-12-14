import { describe, expect, it } from 'vitest';
import {
  addGadget,
  createDashboard,
  deleteDashboard,
  getDashboard,
  listDashboards,
  removeGadget,
  setGadgetLayout,
  updateDashboard,
  updateGadget,
} from '../src/modules/dashboards/service';
import { createFilter, deleteFilter } from '../src/modules/filters/service';
import { makeCtx } from './helpers';

function setup() {
  const ctx = makeCtx();
  const filter = createFilter(ctx, { name: 'Bugs', query: { types: ['bug'] } });
  const dash = createDashboard(ctx, { name: 'Mío', columns: 2 });
  return { ctx, filter, dash };
}

describe('dashboards', () => {
  it('CRUD con favoritos primero', () => {
    const { ctx, dash } = setup();
    createDashboard(ctx, { name: 'Alfa' });
    updateDashboard(ctx, dash.id, { isFavorite: true });
    expect(listDashboards(ctx).map((d) => d.name)).toEqual(['Mío', 'Alfa']);
    deleteDashboard(ctx, dash.id);
    expect(() => getDashboard(ctx, dash.id)).toThrow(/no encontrado/);
  });

  it('los widgets de filtro exigen un filtro y el burndown un proyecto', () => {
    const { ctx, dash, filter } = setup();
    expect(() => addGadget(ctx, dash.id, { type: 'counter' })).toThrow(/filtro/);
    expect(() => addGadget(ctx, dash.id, { type: 'sprintBurndown' })).toThrow(/proyecto/);
    expect(() => addGadget(ctx, dash.id, { type: 'counter', filterId: 999 })).toThrow(/no encontrado/);
    const g = addGadget(ctx, dash.id, { type: 'distribution', filterId: filter.id, config: { groupBy: 'priority' }, column: 2 });
    expect(g).toMatchObject({ column: 1, filter: { id: filter.id, name: 'Bugs', query: { types: ['bug'] } }, config: { groupBy: 'priority' } });
    expect(updateGadget(ctx, g.id, { config: { groupBy: 'type' }, title: 'Por tipo' })).toMatchObject({ title: 'Por tipo', config: { groupBy: 'type' } });
  });

  it('si se borra el filtro, el widget se queda sin filtro', () => {
    const { ctx, dash, filter } = setup();
    addGadget(ctx, dash.id, { type: 'counter', filterId: filter.id });
    deleteFilter(ctx, filter.id);
    expect(getDashboard(ctx, dash.id).gadgets[0]!.filter).toBeNull();
  });

  it('guarda la disposición y valida que estén todos los widgets', () => {
    const { ctx, dash, filter } = setup();
    const a = addGadget(ctx, dash.id, { type: 'counter', filterId: filter.id, column: 0 });
    const b = addGadget(ctx, dash.id, { type: 'counter', filterId: filter.id, column: 0 });
    const c = addGadget(ctx, dash.id, { type: 'counter', filterId: filter.id, column: 1 });
    const d = setGadgetLayout(ctx, dash.id, { columns: [[c.id], [b.id, a.id]] });
    expect(d.gadgets.map((g) => [g.id, g.column, g.position])).toEqual([
      [c.id, 0, 0],
      [b.id, 1, 0],
      [a.id, 1, 1],
    ]);
    expect(() => setGadgetLayout(ctx, dash.id, { columns: [[a.id], [b.id]] })).toThrow(/no coincide/);
    expect(() => setGadgetLayout(ctx, dash.id, { columns: [[a.id], [b.id], [c.id]] })).toThrow(/más columnas/);
    removeGadget(ctx, c.id);
    expect(getDashboard(ctx, dash.id).gadgets).toHaveLength(2);
  });

  it('al reducir columnas los widgets pasan a la última que queda', () => {
    const { ctx, dash, filter } = setup();
    addGadget(ctx, dash.id, { type: 'counter', filterId: filter.id, column: 0 });
    addGadget(ctx, dash.id, { type: 'counter', filterId: filter.id, column: 1 });
    const d = updateDashboard(ctx, dash.id, { columns: 1 });
    expect(d.gadgets.map((g) => [g.column, g.position])).toEqual([
      [0, 0],
      [0, 1],
    ]);
  });
});
