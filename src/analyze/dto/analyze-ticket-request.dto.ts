import { Type } from 'class-transformer';
import {
  IsArray,
  IsObject,
  IsOptional,
  IsString,
  ValidateNested,
} from 'class-validator';
import { TransactionHistoryEntryDto } from './transaction-history-entry.dto';

/**
 * Request body for `POST /analyze-ticket` (§4).
 *
 * Strictness policy (§3.1 + §4.18):
 *  - `ticket_id` and `complaint` are REQUIRED strings → missing/wrong-type = 400.
 *  - The semantic "empty complaint → 422" check is enforced in the service,
 *    not here (so we can return 422 rather than 400 for whitespace).
 *  - Optional enum-ish fields (`language`, `channel`, `user_type`) are accepted
 *    as free strings; an unexpected value degrades gracefully instead of 400.
 *  - Unknown top-level fields are stripped by ValidationPipe `whitelist: true`.
 */
export class AnalyzeTicketRequestDto {
  @IsString()
  ticket_id!: string;

  @IsString()
  complaint!: string;

  @IsOptional()
  @IsString()
  language?: string;

  @IsOptional()
  @IsString()
  channel?: string;

  @IsOptional()
  @IsString()
  user_type?: string;

  @IsOptional()
  @IsString()
  campaign_context?: string;

  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => TransactionHistoryEntryDto)
  transaction_history?: TransactionHistoryEntryDto[];

  @IsOptional()
  @IsObject()
  metadata?: Record<string, unknown>;
}
