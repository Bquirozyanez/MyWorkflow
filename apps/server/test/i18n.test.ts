import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { FastifyInstance } from 'fastify';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { buildApp } from '../src/app';
import { EN_MESSAGES, langOf, translateMessage } from '../src/lib/i18n';
import { createProject } from '../src/modules/projects/service';
import { importIssuesCsv } from '../src/modules/transfer/csv';
import { listStatuses } from '../src/modules/workflow/service';
import { seedDemo } from '../src/seed/demo';
import { makeCtx } from './helpers';

const here = path.dirname(fileURLToPath(import.meta.url));
const serverSrc = path.resolve(here, '../src');
const sharedSchemas = path.resolve(here, '../../../packages/shared/src/schemas.ts');

const EN = { 'x-mw-lang': 'en' };

describe('i18n · API', () => {
  let app: FastifyInstance;
  beforeEach(async () => {
    const ctx = makeCtx();
    seedDemo(ctx);
    app = await buildApp({ db: ctx.db });
  });
  afterEach(() => app.close());

  it('traduce un 404 solo con x-mw-lang: en', async () => {
    const es = await app.inject({ method: 'GET', url: '/api/issues/DEMO-999' });
    expect(es.statusCode).toBe(404);
    expect(es.json()).toMatchObject({ error: 'NOT_FOUND', message: 'Issue DEMO-999 no encontrado' });

    const en = await app.inject({ method: 'GET', url: '/api/issues/DEMO-999', headers: EN });
    expect(en.statusCode).toBe(404);
    expect(en.json()).toMatchObject({ error: 'NOT_FOUND', message: 'Issue DEMO-999 not found' });

    const other = await app.inject({ method: 'GET', url: '/api/projects/NOPE', headers: { 'x-mw-lang': 'fr' } });
    expect(other.json().message).toBe('Proyecto no encontrado');
    const enProject = await app.inject({ method: 'GET', url: '/api/projects/NOPE', headers: EN });
    expect(enProject.json().message).toBe('Project not found');

    const route = await app.inject({ method: 'GET', url: '/api/nope', headers: EN });
    expect(route.json()).toEqual({ error: 'NOT_FOUND', message: 'Route not found' });
  });

  it('traduce los mensajes de validación zod (mensaje y details)', async () => {
    const payload = { projectKey: 'DEMO', type: 'task', title: '' };
    const es = await app.inject({ method: 'POST', url: '/api/issues', payload });
    expect(es.statusCode).toBe(400);
    expect(es.json()).toMatchObject({ error: 'VALIDATION_ERROR', message: 'title: El resumen es obligatorio' });

    const en = await app.inject({ method: 'POST', url: '/api/issues', payload, headers: EN });
    expect(en.statusCode).toBe(400);
    const body = en.json();
    expect(body).toMatchObject({ error: 'VALIDATION_ERROR', message: 'title: Summary is required' });
    expect(body.details[0]).toMatchObject({ path: ['title'], message: 'Summary is required' });
  });

  it('traduce mensajes con partes variables', async () => {
    const dup = await app.inject({ method: 'POST', url: '/api/projects', payload: { key: 'DEMO', name: 'x' }, headers: EN });
    expect(dup.statusCode).toBe(409);
    expect(dup.json()).toMatchObject({ error: 'PROJECT_KEY_TAKEN', message: 'Key DEMO is already in use' });

    const es = await app.inject({ method: 'POST', url: '/api/projects', payload: { key: 'DEMO', name: 'x' } });
    expect(es.json().message).toBe('La clave DEMO ya está en uso');
  });

  it('crea los estados y columnas por defecto en inglés con x-mw-lang: en', async () => {
    const res = await app.inject({ method: 'POST', url: '/api/projects', payload: { key: 'ENG', name: 'English' }, headers: EN });
    expect(res.statusCode).toBe(201);
    const cfg = (await app.inject({ method: 'GET', url: '/api/projects/ENG/board-config' })).json();
    const names = ['To Do', 'In Progress', 'In Review', 'Done'];
    expect(cfg.statuses.map((s: { name: string }) => s.name)).toEqual(names);
    expect(cfg.columns.map((c: { name: string }) => c.name)).toEqual(names);

    await app.inject({ method: 'POST', url: '/api/projects', payload: { key: 'ESP', name: 'Español' } });
    const cfgEs = (await app.inject({ method: 'GET', url: '/api/projects/ESP/board-config' })).json();
    expect(cfgEs.statuses.map((s: { name: string }) => s.name)).toEqual(['Por hacer', 'En curso', 'En revisión', 'Hecho']);
  });
});

describe('i18n · servicios', () => {
  it('createProject con lang en usa nombres en inglés; sin lang o es, en español', () => {
    const ctx = makeCtx();
    const en = createProject({ ...ctx, lang: 'en' }, { key: 'EN', name: 'English' });
    expect(listStatuses(ctx.db, en.id).map((s) => [s.name, s.category])).toEqual([
      ['To Do', 'todo'],
      ['In Progress', 'in_progress'],
      ['In Review', 'in_progress'],
      ['Done', 'done'],
    ]);
    expect(ctx.db.prepare('SELECT name FROM board_columns WHERE project_id = ? ORDER BY position').pluck().all(en.id)).toEqual(['To Do', 'In Progress', 'In Review', 'Done']);
    for (const lang of [undefined, 'default', 'es'] as const) {
      const p = createProject({ ...ctx, lang }, { key: `ES${lang?.toUpperCase() ?? 'X'}`.slice(0, 10), name: 'x' });
      expect(listStatuses(ctx.db, p.id).map((s) => s.name)).toEqual(['Por hacer', 'En curso', 'En revisión', 'Hecho']);
    }
  });

  it('traduce los errores de fila de la importación CSV', () => {
    const ctx = makeCtx();
    createProject(ctx, { key: 'WEB', name: 'Web' });
    const rows: Record<string, string>[] = [
      { title: 'Uno', type: 'Cosa' },
      { title: '', type: 'task' },
      { title: 'Tres', dueDate: '2026-02-31' },
      { title: 'Cuatro', type: 'subtask' },
    ];
    const es = importIssuesCsv(ctx, 'WEB', { rows, dryRun: true });
    expect(es.errors.map((e) => e.message)).toEqual([
      'Tipo desconocido: "Cosa"',
      'Falta el resumen',
      'Fecha no válida: "2026-02-31"',
      'Una subtarea necesita una issue padre',
    ]);
    const en = importIssuesCsv({ ...ctx, lang: 'en' }, 'WEB', { rows, dryRun: true });
    expect(en.errors.map((e) => e.message)).toEqual([
      'Unknown issue type: "Cosa"',
      'Summary is missing',
      'Invalid date: "2026-02-31"',
      'A subtask needs a parent issue',
    ]);
  });
});

describe('i18n · diccionario', () => {
  it('langOf solo acepta default, es y en', () => {
    expect(langOf({ headers: { 'x-mw-lang': 'en' } })).toBe('en');
    expect(langOf({ headers: { 'x-mw-lang': 'ES' } })).toBe('es');
    expect(langOf({ headers: { 'x-mw-lang': 'fr' } })).toBe('default');
    expect(langOf({ headers: {} })).toBe('default');
  });

  it('solo traduce con lang en y deja intacto lo desconocido', () => {
    expect(translateMessage('Ese enlace ya existe', 'en')).toBe('That link already exists');
    expect(translateMessage('Ese enlace ya existe', 'es')).toBe('Ese enlace ya existe');
    expect(translateMessage('Ese enlace ya existe', 'default')).toBe('Ese enlace ya existe');
    expect(translateMessage('Ese enlace ya existe', undefined)).toBe('Ese enlace ya existe');
    expect(translateMessage('Something else', 'en')).toBe('Something else');
    expect(translateMessage('Ya hay un sprint activo: Sprint 3. Complétalo antes de iniciar otro.', 'en')).toBe(
      'There is already an active sprint: Sprint 3. Complete it before starting another one.'
    );
    expect(translateMessage('No se permite pasar de "Por hacer" a "Hecho"', 'en')).toBe(
      'Transition from "Por hacer" to "Hecho" is not allowed'
    );
    expect(translateMessage('Hay 3 issues en este estado: elige a qué estado moverlas', 'en')).toBe(
      'There are 3 issues in this status: choose a status to move them to'
    );
    expect(translateMessage('El archivo JSON no es válido: content.nodes Elemento repetido: n1', 'en')).toBe(
      'Invalid JSON file: content.nodes Duplicate element: n1'
    );
    expect(translateMessage('labels.0: Las etiquetas no llevan espacios', 'en')).toBe('labels.0: Labels cannot contain spaces');
  });

  it('ninguna traducción conserva el texto en español', () => {
    for (const [es, en] of Object.entries(EN_MESSAGES)) expect(en, es).not.toBe(es);
  });

  /**
   * Todo mensaje literal que llega al cliente (errores de los servicios, errores de fila del CSV y
   * mensajes propios de los esquemas zod) debe tener traducción exacta o encajar en un patrón.
   * Las partes `${…}` se sustituyen por un valor de ejemplo.
   */
  it('todos los mensajes del servidor y de los esquemas tienen traducción al inglés', () => {
    const files: string[] = [];
    const walk = (dir: string) => {
      for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
        const p = path.join(dir, e.name);
        if (e.isDirectory()) walk(p);
        else if (e.name.endsWith('.ts')) files.push(p);
      }
    };
    walk(serverSrc);

    const Q = "(['`])((?:\\\\.|(?!\\1)[^\\n])*)\\1";
    const callPatterns: [RegExp, (lit: string) => string][] = [
      [new RegExp(`\\bnotFound\\(\\s*${Q}`, 'g'), (lit) => `${lit} no encontrado`],
      [new RegExp(`\\bbadRequest\\(\\s*${Q}`, 'g'), (lit) => lit],
      [new RegExp(`\\bconflict\\(\\s*'[A-Z_]+',\\s*${Q}`, 'g'), (lit) => lit],
      [new RegExp(`\\bnew AppError\\(\\s*\\d+,\\s*'[A-Z_]+',\\s*${Q}`, 'g'), (lit) => lit],
      [new RegExp(`\\bnew Error\\(\\s*${Q}`, 'g'), (lit) => lit],
    ];
    // Mensajes que no llegan al cliente por la API (p. ej. errores internos o del escritorio).
    const whitelist = new Set<string>([]);

    const messages: { where: string; msg: string }[] = [];
    const sample = (lit: string) => lit.replace(/\$\{[^}]*\}/g, '1');
    for (const file of files) {
      if (file.endsWith(path.join('lib', 'i18n.ts')) || file.endsWith(path.join('lib', 'errors.ts'))) continue;
      const src = fs.readFileSync(file, 'utf8');
      for (const [re, build] of callPatterns) {
        for (const m of src.matchAll(re)) messages.push({ where: path.relative(serverSrc, file), msg: build(sample(m[2]!)) });
      }
    }
    const schemas = fs.readFileSync(sharedSchemas, 'utf8');
    for (const m of schemas.matchAll(/,\s*(['`])([^'`\n]*\s[^'`\n]*)\1\s*\)|message:\s*(['`])(.*?)\3/g)) {
      messages.push({ where: 'shared/schemas.ts', msg: sample(m[2] ?? m[4]!) });
    }

    // Comprobación de que el escáner encuentra algo (si cambia el estilo del código, que falle).
    expect(messages.length).toBeGreaterThan(90);

    const missing = messages
      .filter(({ msg }) => !whitelist.has(msg) && translateMessage(msg, 'en') === msg)
      .map(({ where, msg }) => `${where}: ${msg}`);
    expect(missing).toEqual([]);
  });
});
