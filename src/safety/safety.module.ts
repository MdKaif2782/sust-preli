import { Module } from '@nestjs/common';
import { SafetyService } from './safety.service';
import { InjectionGuard } from './injection-guard';

@Module({
  providers: [SafetyService, InjectionGuard],
  exports: [SafetyService, InjectionGuard],
})
export class SafetyModule {}
