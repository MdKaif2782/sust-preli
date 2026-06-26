import { Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { AppModule } from './app.module';
import { configureApp } from './bootstrap';
import type { AppConfig } from './config/configuration';

async function bootstrap(): Promise<void> {
  const logger = new Logger('Bootstrap');

  // bodyParser:false → configureApp registers parsers with the configured cap.
  const app = await NestFactory.create<NestExpressApplication>(AppModule, {
    bodyParser: false,
  });

  const config = app.get(ConfigService<AppConfig, true>);
  configureApp(app, config);

  const port = config.get('port', { infer: true });
  // Binding to 0.0.0.0 is mandatory for the judge to reach the service.
  await app.listen(port, '0.0.0.0');
  logger.log(
    `QueueStorm Investigator listening on 0.0.0.0:${port} (engine=${config.get('engineMode', { infer: true })})`,
  );
}

void bootstrap();
