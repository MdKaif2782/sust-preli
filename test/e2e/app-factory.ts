import { ConfigService } from '@nestjs/config';
import { Test } from '@nestjs/testing';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { AppModule } from '../../src/app.module';
import { configureApp } from '../../src/bootstrap';
import type { AppConfig } from '../../src/config/configuration';

/**
 * Build the full Nest app exactly as production does (same middleware, pipe,
 * filter), with persistence disabled so e2e runs need no database.
 */
export async function createTestApp(): Promise<NestExpressApplication> {
  process.env.PERSISTENCE_ENABLED = 'false';

  const moduleRef = await Test.createTestingModule({
    imports: [AppModule],
  }).compile();

  const app = moduleRef.createNestApplication<NestExpressApplication>({
    bodyParser: false,
  });
  const config = app.get(ConfigService<AppConfig, true>);
  configureApp(app, config);
  await app.init();
  return app;
}
