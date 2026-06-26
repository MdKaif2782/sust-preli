import { Module } from '@nestjs/common';
import { SafetyModule } from '../safety/safety.module';
import { LlmService } from './llm.service';

/**
 * Optional LLM refinement module. Imports SafetyModule to reuse the
 * InjectionGuard (the complaint is defanged before it reaches the model).
 * Wired into AnalyzeModule; only active when ENGINE_MODE=hybrid with a key.
 */
@Module({
  imports: [SafetyModule],
  providers: [LlmService],
  exports: [LlmService],
})
export class LlmModule {}
