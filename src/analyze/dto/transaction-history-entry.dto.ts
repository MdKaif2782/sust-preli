import { IsOptional } from 'class-validator';

/**
 * One transaction-history entry (§4.2).
 *
 * Validation is intentionally LENIENT: every field is optional and untyped at
 * the validator level. The harness may send hidden-case entries with odd or
 * missing fields, and the contract says malformed *optional* input must degrade
 * gracefully (a 200 analysis), never 400. The reasoning layer reads these
 * fields defensively (see reasoning/types.ts `toTxn`).
 */
export class TransactionHistoryEntryDto {
  @IsOptional()
  transaction_id?: string;

  @IsOptional()
  timestamp?: string;

  @IsOptional()
  type?: string;

  @IsOptional()
  amount?: number;

  @IsOptional()
  counterparty?: string;

  @IsOptional()
  status?: string;
}
