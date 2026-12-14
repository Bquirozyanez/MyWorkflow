import fs from 'node:fs';
import path from 'node:path';
import fastifyStatic from '@fastify/static';
import Fastify, { type FastifyInstance } from 'fastify';
import { ZodError } from 'zod';
import type { DB } from './db/connection';
import { AppError } from './lib/errors';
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
    if (err instanceof ZodError) {
      const first = err.issues[0];
      return reply.code(400).send({
        error: 'VALIDATION_ERROR',
        message: first ? `${first.path.join('.') || 'datos'}: ${first.message}` : 'Datos no válidos',
        details: err.issues,
      });
    }
    if (err instanceof AppError) {
      return reply.code(err.statusCode).send({ error: err.code, message: err.message, details: err.details });
    }
    const status = (err as { statusCode?: number }).statusCode;
    if (status && status < 500) {
      return reply.code(status).send({ error: 'BAD_REQUEST', message: (err as Error).message });
    }
    req.log.error(err);
    return reply.code(500).send({ error: 'INTERNAL', message: 'Error interno del servidor' });
  });

  registerRoutes(app, db);

  if (webDist && fs.existsSync(path.join(webDist, 'index.html'))) {
    await app.register(fastifyStatic, { root: webDist, wildcard: false });
    // SPA: cualquier ruta que no sea /api devuelve index.html.
    app.setNotFoundHandler((req, reply) => {
      if (req.method === 'GET' && !req.url.startsWith('/api/')) {
        return reply.sendFile('index.html');
      }
      return reply.code(404).send({ error: 'NOT_FOUND', message: 'Ruta no encontrada' });
    });
  } else {
    app.setNotFoundHandler((_req, reply) => reply.code(404).send({ error: 'NOT_FOUND', message: 'Ruta no encontrada' }));
  }

  return app;
}
