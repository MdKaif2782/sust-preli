/**
 * Shared app configuration so production (main.ts) and e2e tests apply identical
 * middleware: body-size cap, body-parse error handling, helmet, CORS, the global
 * ValidationPipe, and shutdown hooks.
 */
import { ValidationPipe } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { NestExpressApplication } from '@nestjs/platform-express';
import type { NextFunction, Request, Response } from 'express';
import { json, urlencoded } from 'express';
import helmet from 'helmet';
import type { AppConfig } from './config/configuration';

/**
 * Express error-handling middleware (4-arg) that converts body-parser failures
 * (malformed JSON, oversized payload) into clean, non-sensitive JSON errors.
 * These errors occur before the Nest router, so the Nest exception filter would
 * not otherwise shape them.
 */
function bodyErrorHandler(
  err: (Error & { status?: number; statusCode?: number; type?: string }) | null,
  _req: Request,
  res: Response,
  next: NextFunction,
): void {
  if (!err) return next();
  if (res.headersSent) return next(err);
  const status = err.status ?? err.statusCode ?? 400;
  if (status === 413 || err.type === 'entity.too.large') {
    res.status(413).json({ error: 'payload_too_large', message: 'Request body is too large.' });
    return;
  }
  res.status(400).json({ error: 'bad_request', message: 'Malformed request body.' });
}

export function configureApp(
  app: NestExpressApplication,
  config: ConfigService<AppConfig, true>,
): void {
  const maxBytes = config.get('limits', { infer: true }).maxBodyBytes;

  // Body parsers with the configured size cap.
  app.use(json({ limit: maxBytes }));
  app.use(urlencoded({ extended: true, limit: maxBytes }));
  // Catch body-parse errors (malformed JSON / too large) → clean JSON response.
  app.use(bodyErrorHandler);

  // Security headers; hide framework fingerprint.
  app.use(helmet());
  app.getHttpAdapter().getInstance().disable('x-powered-by');

  // Server-to-server harness — permissive CORS is fine.
  app.enableCors();

  // Strip unknown fields (don't reject), coerce types via class-transformer.
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      transform: true,
      forbidNonWhitelisted: false,
      validateCustomDecorators: true,
    }),
  );

  app.enableShutdownHooks();
}
