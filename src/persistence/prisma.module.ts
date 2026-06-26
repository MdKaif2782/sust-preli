import { Global, Module } from '@nestjs/common';
import { PrismaService } from './prisma.service';
import { AnalysisRepository } from './analysis-repository';

/**
 * Global persistence module. Provides the lazy Prisma client and the best-effort
 * audit repository. Marked @Global so the repository is injectable anywhere
 * without re-importing.
 */
@Global()
@Module({
  providers: [PrismaService, AnalysisRepository],
  exports: [PrismaService, AnalysisRepository],
})
export class PrismaModule {}
