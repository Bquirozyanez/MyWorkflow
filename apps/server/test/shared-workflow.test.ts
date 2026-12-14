import { allowedStatusIds } from '@myworkflow/shared';
import { describe, expect, it } from 'vitest';
import { getBoardConfig, isTransitionAllowed } from '../src/modules/workflow/service';
import { makeCtx, makeProject } from './helpers';

// La web usa allowedStatusIds (shared) para deshabilitar columnas/estados; el servidor usa
// isTransitionAllowed. Ambas reglas deben coincidir siempre.
describe('allowedStatusIds (cliente) ≡ isTransitionAllowed (servidor)', () => {
  it('coinciden con y sin transiciones definidas', () => {
    const ctx = makeCtx();
    const { project, statuses: s } = makeProject(ctx);
    const ids = Object.values(s);
    const check = () => {
      const cfg = getBoardConfig(ctx.db, project.id);
      for (const from of ids) {
        const allowed = allowedStatusIds(cfg, from);
        for (const to of ids) expect(allowed.has(to)).toBe(isTransitionAllowed(ctx.db, project.id, from, to));
      }
    };
    check();
    const ins = ctx.db.prepare('INSERT INTO transitions (project_id, from_status_id, to_status_id) VALUES (?, ?, ?)');
    ins.run(project.id, s['Por hacer'], s['En curso']);
    ins.run(project.id, s['En curso'], s['En revisión']);
    ins.run(project.id, null, s['Hecho']);
    check();
  });
});
