import type { WhiteboardContentInput } from '@myworkflow/shared';
import { describe, expect, it } from 'vitest';
import { buildApp } from '../src/app';
import {
  buildPreview,
  createWhiteboard,
  deleteWhiteboard,
  duplicateWhiteboard,
  getWhiteboard,
  listWhiteboards,
  saveWhiteboardContent,
  updateWhiteboard,
} from '../src/modules/whiteboards/service';
import { makeCtx } from './helpers';

const sample = (): WhiteboardContentInput => ({
  version: 1,
  nodes: [
    { id: 'f1', type: 'frame', position: { x: 100, y: 100 }, width: 600, height: 400, data: { title: 'Zona' } },
    { id: 'a', type: 'shape', position: { x: 20, y: 40 }, parentId: 'f1', data: { shape: 'process', label: 'Inicio', color: 'blue' } },
    { id: 'b', type: 'shape', position: { x: 300, y: 40 }, data: { shape: 'decision', label: '¿Ok?' } },
    { id: 'n', type: 'sticky', position: { x: -50, y: 600 }, data: { text: 'Idea', color: 'yellow' } },
  ],
  edges: [{ id: 'e1', source: 'a', target: 'b', sourceHandle: 'r', targetHandle: 'l', data: { label: 'sí' } }],
  viewport: { x: 0, y: 0, zoom: 1 },
});

describe('pizarras', () => {
  it('crea, lista, renombra, duplica y borra', () => {
    const ctx = makeCtx();
    const empty = createWhiteboard(ctx, { name: 'Vacía' });
    expect(empty.content).toEqual({ version: 1, nodes: [], edges: [] });
    expect(empty.revision).toBe(0);

    const wb = createWhiteboard(ctx, { name: 'Flujo de alta', content: sample() });
    expect(wb.nodeCount).toBe(4);
    expect(wb.content.edges[0]!.data).toEqual({ label: 'sí' });

    updateWhiteboard(ctx, empty.id, { isFavorite: true, name: 'Favorita' });
    const list = listWhiteboards(ctx);
    expect(list.map((w) => w.name)).toEqual(['Favorita', 'Flujo de alta']);
    expect(list[0]!.revision).toBe(0); // renombrar no cambia la revisión del lienzo

    const copy = duplicateWhiteboard(ctx, wb.id);
    expect(copy.name).toBe('Flujo de alta (copia)');
    expect(copy.content).toEqual(wb.content);

    deleteWhiteboard(ctx, wb.id);
    expect(() => getWhiteboard(ctx, wb.id)).toThrow(/no encontrad/);
    expect(listWhiteboards(ctx)).toHaveLength(2);
  });

  it('guarda el lienzo con control de revisión', () => {
    const ctx = makeCtx();
    const wb = createWhiteboard(ctx, { name: 'P' });
    const first = saveWhiteboardContent(ctx, wb.id, { content: sample(), revision: 0 });
    expect(first.revision).toBe(1);
    expect(getWhiteboard(ctx, wb.id).content.nodes).toHaveLength(4);

    // Otra pestaña con la revisión antigua: conflicto.
    expect(() => saveWhiteboardContent(ctx, wb.id, { content: { version: 1, nodes: [], edges: [] }, revision: 0 })).toThrow(
      /otra ventana/
    );
    expect(getWhiteboard(ctx, wb.id).content.nodes).toHaveLength(4);

    // Sobrescribir a propósito.
    const forced = saveWhiteboardContent(ctx, wb.id, { content: { version: 1, nodes: [], edges: [] }, revision: 0, force: true });
    expect(forced.revision).toBe(2);
    expect(getWhiteboard(ctx, wb.id).content.nodes).toHaveLength(0);
  });

  it('valida el contenido', () => {
    const ctx = makeCtx();
    const wb = createWhiteboard(ctx, { name: 'V' });
    const bad = (content: unknown) => () => saveWhiteboardContent(ctx, wb.id, { content: content as never, revision: 0 });
    const s = sample();
    expect(bad({ ...s, nodes: [...s.nodes, s.nodes[0]] })).toThrow(/repetido/);
    expect(bad({ ...s, edges: [{ id: 'x', source: 'a', target: 'zz' }] })).toThrow(/sin extremo/);
    expect(bad({ ...s, nodes: [{ id: 'q', type: 'shape', position: { x: 0, y: 0 }, parentId: 'nope' }] })).toThrow(/Marco inexistente/);
    expect(bad({ ...s, nodes: [{ id: 'q', type: 'video', position: { x: 0, y: 0 } }] })).toThrow();
    expect(bad({ ...s, version: 2 })).toThrow();
  });

  it('la miniatura usa coordenadas absolutas y pone los marcos primero', () => {
    const preview = buildPreview(createWhiteboard(makeCtx(), { name: 'M', content: sample() }).content);
    expect(preview[0]).toMatchObject({ type: 'frame', x: 100, y: 100, w: 600, h: 400 });
    expect(preview.find((p) => p.type === 'shape' && p.x === 120)).toMatchObject({ y: 140, w: 160, h: 72, color: 'blue' });
  });

  it('API: 409 en conflicto, 404 en pizarra ajena o inexistente, 413 si es enorme', async () => {
    const ctx = makeCtx();
    const app = await buildApp({ db: ctx.db });
    try {
      const created = (await app.inject({ method: 'POST', url: '/api/whiteboards', payload: { name: 'API' } })).json();
      const ok = await app.inject({ method: 'PUT', url: `/api/whiteboards/${created.id}/content`, payload: { content: sample(), revision: 0 } });
      expect(ok.statusCode).toBe(200);
      expect(ok.json().revision).toBe(1);
      const stale = await app.inject({ method: 'PUT', url: `/api/whiteboards/${created.id}/content`, payload: { content: sample(), revision: 0 } });
      expect(stale.statusCode).toBe(409);
      expect(stale.json().error).toBe('REVISION_CONFLICT');
      expect((await app.inject({ method: 'GET', url: '/api/whiteboards/999' })).statusCode).toBe(404);

      const huge = { version: 1, nodes: [{ id: 'big', type: 'text', position: { x: 0, y: 0 }, data: { text: 'x'.repeat(6 * 1024 * 1024) } }], edges: [] };
      const tooBig = await app.inject({ method: 'PUT', url: `/api/whiteboards/${created.id}/content`, payload: { content: huge, revision: 1 } });
      expect(tooBig.statusCode).toBe(413);
    } finally {
      await app.close();
    }
  });
});
