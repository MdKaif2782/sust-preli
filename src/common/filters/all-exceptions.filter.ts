/**
 * AllExceptionsFilter — the single guarantee that the process never crashes on
 * bad input and never leaks internals (§3.1, §17.2).
 *
 * Maps HttpExceptions to their status (400/413/422/…); everything else → 500.
 * Logs the full error server-side; returns only a short, non-sensitive body:
 *   { error, message, ticket_id? }
 * NEVER stack traces, tokens, or secrets.
 */
import {
  ArgumentsHost,
  Catch,
  ExceptionFilter,
  HttpException,
  HttpStatus,
  Logger,
} from '@nestjs/common';
import type { Request, Response } from 'express';
import type { ErrorResponseDto } from '../dto/error-response.dto';

const ERROR_CODES: Record<number, string> = {
  400: 'bad_request',
  401: 'unauthorized',
  403: 'forbidden',
  404: 'not_found',
  413: 'payload_too_large',
  415: 'unsupported_media_type',
  422: 'unprocessable_entity',
  429: 'too_many_requests',
  500: 'internal_error',
  503: 'service_unavailable',
};

@Catch()
export class AllExceptionsFilter implements ExceptionFilter {
  private readonly logger = new Logger('Exceptions');

  catch(exception: unknown, host: ArgumentsHost): void {
    const ctx = host.switchToHttp();
    const res = ctx.getResponse<Response>();
    const req = ctx.getRequest<Request>();

    let status = HttpStatus.INTERNAL_SERVER_ERROR;
    let error = 'internal_error';
    let message = 'An unexpected error occurred.';

    if (exception instanceof HttpException) {
      status = exception.getStatus();
      error = ERROR_CODES[status] ?? 'error';
      const resp = exception.getResponse();
      message = this.extractMessage(resp, status);
      // A handler may already have shaped a full error body; honour its fields.
      if (resp && typeof resp === 'object') {
        const r = resp as Record<string, unknown>;
        if (typeof r.error === 'string') error = r.error;
      }
    }

    // Full detail server-side only.
    this.logger.error(
      `${req.method} ${req.originalUrl} -> ${status} :: ${error}`,
      exception instanceof Error ? exception.stack : String(exception),
    );

    const body: ErrorResponseDto = { error, message };
    const ticketId = this.ticketIdFrom(req);
    if (ticketId) body.ticket_id = ticketId;

    // Defensive: if the response was already sent, do nothing (never throw).
    if (!res.headersSent) {
      res.status(status).json(body);
    }
  }

  private extractMessage(resp: unknown, status: number): string {
    // Never expose internals on a 500.
    if (status >= 500) return 'An internal error occurred while processing the request.';

    if (typeof resp === 'string') return resp;
    if (resp && typeof resp === 'object') {
      const r = resp as Record<string, unknown>;
      if (typeof r.message === 'string') return r.message;
      if (Array.isArray(r.message)) return r.message.join('; ');
    }
    return 'Request could not be processed.';
  }

  private ticketIdFrom(req: Request): string | undefined {
    const body = req.body as unknown;
    if (body && typeof body === 'object') {
      const id = (body as Record<string, unknown>).ticket_id;
      if (typeof id === 'string' && id.length > 0 && id.length <= 256) return id;
    }
    return undefined;
  }
}
