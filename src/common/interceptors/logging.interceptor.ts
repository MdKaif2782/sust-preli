/**
 * LoggingInterceptor — attaches a correlation id and logs request lifecycle
 * with PII-free fields only (method, path, status, latency, ticket_id).
 * The complaint text is NEVER logged.
 */
import {
  CallHandler,
  ExecutionContext,
  Injectable,
  Logger,
  NestInterceptor,
} from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import type { Request, Response } from 'express';
import { Observable } from 'rxjs';
import { tap } from 'rxjs/operators';

@Injectable()
export class LoggingInterceptor implements NestInterceptor {
  private readonly logger = new Logger('Request');

  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    const http = context.switchToHttp();
    const req = http.getRequest<Request & { correlationId?: string }>();
    const res = http.getResponse<Response>();

    const correlationId = randomUUID();
    req.correlationId = correlationId;
    res.setHeader('x-correlation-id', correlationId);

    const start = Date.now();
    const ticketId = this.safeTicketId(req);

    return next.handle().pipe(
      tap({
        next: () => this.log(req, res.statusCode, Date.now() - start, correlationId, ticketId),
        error: () => this.log(req, res.statusCode || 500, Date.now() - start, correlationId, ticketId),
      }),
    );
  }

  private log(
    req: Request,
    status: number,
    ms: number,
    cid: string,
    ticketId?: string,
  ): void {
    const idPart = ticketId ? ` ticket=${ticketId}` : '';
    this.logger.log(`${req.method} ${req.originalUrl} ${status} ${ms}ms cid=${cid}${idPart}`);
  }

  private safeTicketId(req: Request): string | undefined {
    const body = req.body as unknown;
    if (body && typeof body === 'object') {
      const id = (body as Record<string, unknown>).ticket_id;
      if (typeof id === 'string' && id.length <= 256) return id;
    }
    return undefined;
  }
}
