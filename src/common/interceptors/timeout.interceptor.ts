/**
 * TimeoutInterceptor — a soft request budget (< the 30s hard limit, §3).
 * The rules path completes in well under a second, so this only ever fires as a
 * safety net (e.g. a hung LLM call). On timeout we emit a clean 408 rather than
 * letting a request hang.
 */
import {
  CallHandler,
  ExecutionContext,
  Injectable,
  NestInterceptor,
  RequestTimeoutException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Observable, throwError, TimeoutError } from 'rxjs';
import { catchError, timeout } from 'rxjs/operators';
import type { AppConfig } from '../../config/configuration';

@Injectable()
export class TimeoutInterceptor implements NestInterceptor {
  private readonly budgetMs: number;

  constructor(config: ConfigService<AppConfig, true>) {
    this.budgetMs = config.get('limits.requestTimeoutMs', { infer: true }) ?? 25000;
  }

  intercept(_context: ExecutionContext, next: CallHandler): Observable<unknown> {
    return next.handle().pipe(
      timeout(this.budgetMs),
      catchError((err) =>
        err instanceof TimeoutError
          ? throwError(() => new RequestTimeoutException('Request exceeded the processing budget.'))
          : throwError(() => err),
      ),
    );
  }
}
