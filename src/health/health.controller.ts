import { Controller, Get, HttpCode } from '@nestjs/common';

/**
 * GET /health → {"status":"ok"} (§3). No DB, no auth, no reasoning.
 * Answers in <10ms; must be reachable within 60s of process start.
 */
@Controller()
export class HealthController {
  @Get('health')
  @HttpCode(200)
  health(): { status: 'ok' } {
    return { status: 'ok' };
  }
}
