/**
 * PrismaService — lazy, failure-tolerant DB client.
 *
 * Hard guarantees (§16.2):
 *  - Constructing the client never needs a live DB.
 *  - A DB outage (or missing/disabled config) at boot does NOT crash the process;
 *    we log and continue with `connected = false`.
 *  - `/health` and the analyze path never depend on this being connected.
 */
import {
  Injectable,
  Logger,
  OnModuleDestroy,
  OnModuleInit,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PrismaClient } from '@prisma/client';
import type { AppConfig } from '../config/configuration';

const PLACEHOLDER_URL =
  'postgresql://disabled:disabled@127.0.0.1:5432/disabled?schema=public';

@Injectable()
export class PrismaService extends PrismaClient implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(PrismaService.name);
  private _connected = false;

  constructor(private readonly config: ConfigService<AppConfig, true>) {
    super({
      datasources: { db: { url: process.env.DATABASE_URL || PLACEHOLDER_URL } },
      log: ['warn', 'error'],
    });
  }

  /** Whether a live connection was established. Read by the repository. */
  get connected(): boolean {
    return this._connected;
  }

  async onModuleInit(): Promise<void> {
    if (!this.config.get('persistenceEnabled', { infer: true })) {
      this.logger.log('Persistence disabled (PERSISTENCE_ENABLED=false) — running with no database.');
      return;
    }
    try {
      await this.$connect();
      this._connected = true;
      this.logger.log('Database connected; audit persistence is active.');
    } catch (err) {
      this._connected = false;
      this.logger.warn(
        `Database unreachable at boot — continuing WITHOUT persistence. (${this.brief(err)})`,
      );
    }
  }

  async onModuleDestroy(): Promise<void> {
    try {
      await this.$disconnect();
    } catch {
      /* ignore disconnect errors on shutdown */
    }
  }

  private brief(err: unknown): string {
    if (err && typeof err === 'object') {
      const e = err as { code?: string; message?: string };
      return e.code ?? (e.message ? e.message.split('\n')[0] : 'unknown error');
    }
    return 'unknown error';
  }
}
