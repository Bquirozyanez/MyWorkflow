import fs from 'node:fs';
import path from 'node:path';
import fastifyStatic from '@fastify/static';
import Fastify, { type FastifyInstance } from 'fastify';
import { ZodError } from 'zod';
import type { DB } from './db/connection';
import { AppError } from './lib/errors';
import { langOf, translateMessage } from './lib/i18n';
import { registerRoutes } from './routes';

export interface BuildAppOptions {
  db: DB;
  /** Carpeta con el build de la web para servirla (producción). */
  webDist?: string;
  logger?: boolean;
}

export async function buildApp({ db, webDist, logger = false }: BuildAppOptions): Promise<FastifyInstance> {
  // 50 MB: las importaciones JSON de proyectos grandes superan el límite por defecto (1 MB).
  const app = Fastify({ logger: logger ? { level: 'info' } : false, bodyLimit: 50 * 1024 * 1024 });

  app.setErrorHandler((err, req, reply) => {
    const lang = langOf(req);
    const t = (msg: string) => translateMessage(msg, lang);
    if (err instanceof ZodError) {
      const first = err.issues[0];
      const issues = lang === 'en' ? err.issues.map((i) => ({ ...i, message: t(i.message) })) : err.issues;
      return reply.code(400).send({
        error: 'VALIDATION_ERROR',
        message: first
          ? `${first.path.join('.') || (lang === 'en' ? 'data' : 'datos')}: ${t(first.message)}`
          : t('Datos no válidos'),
        details: issues,
      });
    }
    if (err instanceof AppError) {
      return reply.code(err.statusCode).send({ error: err.code, message: t(err.message), details: err.details });
    }
    const status = (err as { statusCode?: number }).statusCode;
    if (status && status < 500) {
      return reply.code(status).send({ error: 'BAD_REQUEST', message: t((err as Error).message) });
    }
    req.log.error(err);
    return reply.code(500).send({ error: 'INTERNAL', message: t('Error interno del servidor') });
  });

  registerRoutes(app, db);

  if (webDist && fs.existsSync(path.join(webDist, 'index.html'))) {
    await app.register(fastifyStatic, { root: webDist, wildcard: false });
    // SPA: cualquier ruta que no sea /api devuelve index.html.
    app.setNotFoundHandler((req, reply) => {
      if (req.method === 'GET' && !req.url.startsWith('/api/')) {
        return reply.sendFile('index.html');
      }
      return reply.code(404).send({ error: 'NOT_FOUND', message: translateMessage('Ruta no encontrada', langOf(req)) });
    });
  } else {
    app.setNotFoundHandler((req, reply) =>
      reply.code(404).send({ error: 'NOT_FOUND', message: translateMessage('Ruta no encontrada', langOf(req)) })
    );
  }

  return app;
}
