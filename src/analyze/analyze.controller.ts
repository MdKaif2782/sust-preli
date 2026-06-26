import {
  Body,
  Controller,
  HttpCode,
  Post,
  UnprocessableEntityException,
} from '@nestjs/common';
import { isBlank } from '../common/utils/text-normalize';
import { AnalyzeService } from './analyze.service';
import { AnalyzeTicketRequestDto } from './dto/analyze-ticket-request.dto';
import type { AnalyzeTicketResponseDto } from './dto/analyze-ticket-response.dto';

/**
 * POST /analyze-ticket (§3, §4, §5).
 *
 * DTO validation (ValidationPipe) handles 400 for malformed/missing-required.
 * The one semantic check kept here is the 422 for an empty/whitespace complaint
 * (a string that passes @IsString but carries no content).
 */
@Controller()
export class AnalyzeController {
  constructor(private readonly analyzeService: AnalyzeService) {}

  @Post('analyze-ticket')
  @HttpCode(200)
  async analyze(@Body() body: AnalyzeTicketRequestDto): Promise<AnalyzeTicketResponseDto> {
    if (isBlank(body.complaint)) {
      throw new UnprocessableEntityException({
        error: 'unprocessable_entity',
        message: 'The "complaint" field must not be empty.',
        ticket_id: typeof body.ticket_id === 'string' ? body.ticket_id : undefined,
      });
    }
    return this.analyzeService.analyze(body);
  }
}
