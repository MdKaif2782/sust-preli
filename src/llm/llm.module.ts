import { Module } from '@nestjs/common';
import { LlmService } from './llm.service';

/**
 * OPTIONAL LLM module — provided here for completeness but intentionally NOT
 * imported by AppModule. Wire it into AnalyzeModule only if you enable
 * ENGINE_MODE=hybrid with a funded key; the rules path ships self-contained.
 */
@Module({
  providers: [LlmService],
  exports: [LlmService],
})
export class LlmModule {}
