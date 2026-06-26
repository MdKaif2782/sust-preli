import { Module } from '@nestjs/common';
import { ReasoningModule } from '../reasoning/reasoning.module';
import { ReplyModule } from '../reply/reply.module';
import { SafetyModule } from '../safety/safety.module';
import { LlmModule } from '../llm/llm.module';
import { AnalyzeController } from './analyze.controller';
import { AnalyzeService } from './analyze.service';

@Module({
  imports: [ReasoningModule, ReplyModule, SafetyModule, LlmModule],
  controllers: [AnalyzeController],
  providers: [AnalyzeService],
})
export class AnalyzeModule {}
