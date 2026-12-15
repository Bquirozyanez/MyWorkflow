import { detectDelimiter, parseCsv, toCsv } from '@myworkflow/shared';
import { describe, expect, it } from 'vitest';
import { addComment, addLink, createIssue, getIssueDetail, listComments, updateIssue } from '../src/modules/issues/service';
import { createFilter, listFilters } from '../src/modules/filters/service';
import { addGadget, createDashboard, listDashboards, getDashboard } from '../src/modules/dashboards/service';
import { listProjects } from '../src/modules/projects/service';
import { searchIssues } from '../src/modules/search/service';
import { completeSprint, createSprint, listSprints, startSprint } from '../src/modules/sprints/service';
import { exportIssuesCsv, importIssuesCsv, parseDateField, parsePoints } from '../src/modules/transfer/csv';
import { exportJson, importJson, inspectJson } from '../src/modules/transfer/json';
import { createVersion, listVersions } from '../src/modules/versions/service';
import { createWhiteboard, getWhiteboard, listWhiteboards } from '../src/modules/whiteboards/service';
import { makeCtx, makeProject } from './helpers';

describe('CSV: parser', () => {
  it('comillas, comillas escapadas, saltos de línea dentro de un campo, CRLF y BOM', () => {
    const text = '﻿a;b;c\r\n"uno; dos";"di ""hola""";"línea 1\nlínea 2"\r\n\r\nx;;z';
    expect(parseCsv(text)).toEqual([
      ['a', 'b', 'c'],
      ['uno; dos', 'di "hola"', 'línea 1\nlínea 2'],
      ['x', '', 'z'],
    ]);
  });

  it('detecta el separador por la primera línea', () => {
    expect(detectDelimiter('a;b;c\n1,5;2;3')).toBe(';');
    expect(detectDelimiter('"x;y",b,c')).toBe(',');
    expect(detectDelimiter('a\tb')).toBe('\t');
    expect(detectDelimiter('solo')).toBe(',');
  });

  it('toCsv y parseCsv son inversos', () => {
    const rows = [
      ['Clave', 'Resumen'],
      ['WEB-1', 'Con "comillas"; y separador'],
      ['WEB-2', ' espacios \n y salto'],
    ];
    const csv = toCsv(rows, ';');
    expect(csv.startsWith('﻿')).toBe(true);
    expect(parseCsv(csv)).toEqual(rows);
  });

  it('fechas y story points en formatos habituales', () => {
    expect(parseDateField('2026-12-01')).toBe('2026-12-01');
    expect(parseDateField('1/2/2027')).toBe('2027-02-01');
    expect(parseDateField('31-12-2026')).toBe('2026-12-31');
    expect(parseDateField('')).toBeNull();
    expect(() => parseDateField('31/02/2026')).toThrow();
    expect(() => parseDateField('mañana')).toThrow();
    expect(parsePoints('3,5')).toBe(3.5);
    expect(parsePoints('')).toBeNull();
    expect(() => parsePoints('mucho')).toThrow();
  });
});

describe('CSV: exportar e importar issues', () => {
  it('exporta con BOM, `;` y decimales con coma', () => {
    const ctx = makeCtx();
    makeProject(ctx);
    createIssue(ctx, { projectKey: 'WEB', type: 'story', title: 'Login; rápido', storyPoints: 2.5, labels: ['ui', 'api'], descriptionHtml: '<p>Hola &amp; adiós</p><p>Otra</p>' });
    const csv = exportIssuesCsv(ctx.db, { query: { projectKeys: ['WEB'] } }, 1);
    const rows = parseCsv(csv);
    expect(rows[0]![0]).toBe('Clave');
    expect(rows[1]).toEqual(expect.arrayContaining(['WEB-1', 'Login; rápido', 'Historia', 'Por hacer', '2,5', 'api ui', 'Hola & adiós\nOtra']));
    expect(parseCsv(exportIssuesCsv(ctx.db, { query: {}, delimiter: ',' }, 1), ',')[1]).toContain('2.5');
  });

  it('importa con padres del propio archivo, versiones nuevas y estados por nombre', () => {
    const ctx = makeCtx();
    const { project } = makeProject(ctx);
    const s = createSprint(ctx, project.id, { name: 'Sprint A' });
    const rows: Record<string, string>[] = [
      { key: 'OLD-2', title: 'Subtarea', type: 'Subtarea', parent: 'OLD-1' },
      { key: 'OLD-1', title: 'Historia', type: 'historia', status: 'en curso', priority: 'Alta', storyPoints: '3,5', labels: 'ui, api', sprint: 'sprint a', version: 'v2' },
      { key: 'OLD-0', title: 'Épica', type: 'Epic', dueDate: '31/12/2026', description: 'Línea 1\nLínea 2', assignee: 'Yo' },
    ];
    const dry = importIssuesCsv(ctx, 'WEB', { rows, dryRun: true });
    expect(dry).toMatchObject({ valid: 3, errors: [], created: [], createdVersions: ['v2'] });
    expect(searchIssues(ctx.db, {}, { userId: 1 })).toHaveLength(0);
    expect(listVersions(ctx.db, project.id)).toHaveLength(0);

    const r = importIssuesCsv(ctx, 'WEB', { rows });
    expect(r.errors).toEqual([]);
    expect(r.created).toEqual(['WEB-1', 'WEB-2', 'WEB-3']); // épica primero, subtarea al final
    const story = getIssueDetail(ctx.db, 'WEB-2');
    expect(story).toMatchObject({ type: 'story', priority: 'high', storyPoints: 3.5, labels: ['api', 'ui'], status: { name: 'En curso' } });
    expect(story.sprint?.id).toBe(s.id);
    expect(story.fixVersion?.name).toBe('v2');
    expect(getIssueDetail(ctx.db, 'WEB-3')).toMatchObject({ type: 'subtask', parent: { key: 'WEB-2' }, sprint: { id: s.id } });
    expect(getIssueDetail(ctx.db, 'WEB-1')).toMatchObject({ dueDate: '2026-12-31', descriptionHtml: '<p>Línea 1<br>Línea 2</p>', assignee: { id: 1 } });
  });

  it('todo o nada: si una fila falla no se importa ninguna', () => {
    const ctx = makeCtx();
    makeProject(ctx);
    const r = importIssuesCsv(ctx, 'WEB', {
      rows: [
        { title: 'Bien' },
        { title: '', type: 'task' },
        { title: 'Tipo raro', type: 'cosa' },
        { title: 'Estado raro', status: 'Congelado' },
        { title: 'Padre que no existe', type: 'subtarea', parent: 'WEB-99' },
        { title: 'Fecha mala', dueDate: '2026/31/12' },
      ],
    });
    expect(r.valid).toBe(1);
    expect(r.errors.map((e) => e.row)).toEqual([3, 4, 5, 6, 7]);
    expect(r.errors[1]!.message).toMatch(/Tipo desconocido/);
    expect(r.created).toEqual([]);
    expect(searchIssues(ctx.db, {}, { userId: 1 })).toHaveLength(0);
  });
});

describe('JSON: exportar e importar proyectos', () => {
  function populated() {
    const ctx = makeCtx();
    const { project, statuses } = makeProject(ctx);
    const v = createVersion(ctx, project.id, { name: 'v1' });
    const s = createSprint(ctx, project.id, {});
    const epic = createIssue(ctx, { projectKey: 'WEB', type: 'epic', title: 'Épica' });
    const a = createIssue(ctx, { projectKey: 'WEB', type: 'story', title: 'A', parentId: epic.id, labels: ['ui'], storyPoints: 3, sprintId: s.id, fixVersionId: v.id });
    const b = createIssue(ctx, { projectKey: 'WEB', type: 'task', title: 'B', sprintId: s.id });
    createIssue(ctx, { projectKey: 'WEB', type: 'subtask', title: 'Sub', parentId: a.id });
    startSprint(ctx, s.id, { startDate: '2026-12-01', endDate: '2026-12-14' });
    updateIssue(ctx, a.key, { statusId: statuses['Hecho'] });
    completeSprint(ctx, s.id, {});
    addLink(ctx, a.key, { targetKey: b.key, type: 'blocks' });
    addComment(ctx, a.key, { bodyHtml: '<p>Hola</p>' });
    const f = createFilter(ctx, { name: 'De WEB', query: { projectKeys: ['WEB'], sprint: [s.id], versions: [v.id] } });
    const d = createDashboard(ctx, { name: 'Panel' });
    addGadget(ctx, d.id, { type: 'counter', filterId: f.id });
    addGadget(ctx, d.id, { type: 'sprintBurndown', config: { projectKey: 'WEB' } });
    return { ctx, project };
  }

  it('ida y vuelta en otra base de datos conserva todo', () => {
    const { ctx } = populated();
    const data = JSON.parse(JSON.stringify(exportJson(ctx)));
    const target = makeCtx();
    const r = importJson(target, { data });
    expect(r).toMatchObject({ projects: [{ key: 'WEB', issues: 4 }], filters: 1, dashboards: 1 });
    const a = getIssueDetail(target.db, 'WEB-2');
    expect(a).toMatchObject({ title: 'A', parent: { key: 'WEB-1' }, labels: ['ui'], storyPoints: 3, status: { name: 'Hecho' }, fixVersion: { name: 'v1' } });
    expect(a.links.map((l) => l.issue.key)).toEqual(['WEB-3']);
    expect(listComments(target.db, a.id).map((c) => c.bodyHtml)).toEqual(['<p>Hola</p>']);
    expect(listSprints(target.db, a.projectId, { includeClosed: true })[0]).toMatchObject({ state: 'closed', issueCount: 1 }); // B pasó al backlog
    const events = target.db.prepare('SELECT count(*) FROM sprint_events').pluck().get();
    expect(events).toBe(ctx.db.prepare('SELECT count(*) FROM sprint_events').pluck().get());
    // La numeración continúa donde estaba.
    expect(createIssue(target, { projectKey: 'WEB', type: 'task', title: 'nueva' }).key).toBe('WEB-5');
  });

  it('pide otra clave si ya existe y traduce filtros y widgets', () => {
    const { ctx } = populated();
    const data = exportJson(ctx);
    expect(inspectJson(ctx.db, data).projects).toEqual([{ key: 'WEB', name: 'Proyecto WEB', issues: 4, exists: true }]);
    expect(() => importJson(ctx, { data })).toThrow(/Ya existen proyectos con la clave WEB/);
    const r = importJson(ctx, { data, keyMap: { WEB: 'COPIA' } });
    expect(r.projects[0]!.key).toBe('COPIA');
    expect(listProjects(ctx.db).map((p) => p.key).sort()).toEqual(['COPIA', 'WEB']);
    const copyFilter = listFilters(ctx).find((f) => f.query.projectKeys?.includes('COPIA'))!;
    expect(copyFilter.query.sprint).toHaveLength(1);
    expect(copyFilter.query.sprint![0]).not.toBe((data.filters[0]!.query as { sprint: number[] }).sprint[0]);
    expect(searchIssues(ctx.db, copyFilter.query, { userId: 1 }).map((i) => i.key)).toEqual(['COPIA-2']);
    const dash = listDashboards(ctx).find((d) => d.name === 'Panel' && d.id !== 1)!;
    const gadgets = getDashboard(ctx, dash.id).gadgets;
    expect(gadgets.find((g) => g.type === 'sprintBurndown')!.config.projectKey).toBe('COPIA');
    expect(gadgets.find((g) => g.type === 'counter')!.filter!.id).toBe(copyFilter.id);
  });

  it('exporta e importa pizarras traduciendo issues, claves y filtros', () => {
    const { ctx } = populated();
    const filter = listFilters(ctx)[0]!;
    createWhiteboard(ctx, {
      name: 'Plan',
      content: {
        version: 1,
        nodes: [
          { id: 'c', type: 'issueCard', position: { x: 0, y: 0 }, data: { issueId: 2, issueKey: 'WEB-2' } },
          { id: 'x', type: 'issueCard', position: { x: 0, y: 0 }, data: { issueId: 999, issueKey: 'OTRO-1' } },
          {
            id: 'g',
            type: 'gantt',
            position: { x: 0, y: 300 },
            width: 900,
            height: 400,
            data: {
              title: 'Gantt',
              scale: 'weeks',
              rows: [
                { id: 'r1', kind: 'issue', issueId: 3, issueKey: 'WEB-3' },
                { id: 'r2', kind: 'task', name: 'Libre', start: '2027-01-04', end: '2027-01-08', progress: 0 },
              ],
              deps: [{ id: 'd', from: 'r1', to: 'r2' }],
              sync: { filterId: filter.id, excluded: [2] },
              calendarProject: 'WEB',
            },
          },
        ],
        edges: [],
      },
    });
    const data = JSON.parse(JSON.stringify(exportJson(ctx)));
    expect(data.whiteboards).toHaveLength(1);
    expect(inspectJson(ctx.db, data).whiteboards).toBe(1);

    const r = importJson(ctx, { data, keyMap: { WEB: 'COPIA' } });
    expect(r.whiteboards).toBe(1);
    const copy = listWhiteboards(ctx).find((w) => w.name === 'Plan' && w.id !== 1)!;
    const nodes = getWhiteboard(ctx, copy.id).content.nodes;
    const card = nodes.find((n) => n.id === 'c')!.data as { issueId: number; issueKey: string };
    expect(card.issueKey).toBe('COPIA-2');
    expect(getIssueDetail(ctx.db, 'COPIA-2').id).toBe(card.issueId);
    expect((nodes.find((n) => n.id === 'x')!.data as { issueId: number }).issueId).toBe(0); // no venía en el archivo
    const g = nodes.find((n) => n.id === 'g')!.data as {
      rows: { issueId?: number; issueKey?: string }[];
      sync: { filterId: number; excluded: number[] };
      calendarProject: string;
    };
    expect(g.rows[0]).toMatchObject({ issueId: getIssueDetail(ctx.db, 'COPIA-3').id, issueKey: 'COPIA-3' });
    expect(g.calendarProject).toBe('COPIA');
    expect(g.sync.filterId).not.toBe(filter.id);
    expect(listFilters(ctx).find((f) => f.id === g.sync.filterId)!.query.projectKeys).toEqual(['COPIA']);
    expect(g.sync.excluded).toEqual([getIssueDetail(ctx.db, 'COPIA-2').id]);
  });

  it('rechaza archivos que no son exportaciones de MyWorkflow', () => {
    const ctx = makeCtx();
    expect(() => importJson(ctx, { data: { hola: 1 } })).toThrow(/no es una exportación/);
    expect(() => importJson(ctx, { data: { format: 'myworkflow-export', version: 1, exportedAt: 'x', projects: [{ key: 'X' }] } })).toThrow(/no es válido/);
  });

  it('exportar un solo proyecto no incluye filtros ni dashboards', () => {
    const { ctx } = populated();
    const data = exportJson(ctx, 'WEB');
    expect(data.projects).toHaveLength(1);
    expect(data.filters).toEqual([]);
    expect(data.dashboards).toEqual([]);
    expect(data.whiteboards).toEqual([]);
  });
});
