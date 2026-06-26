/**
 * AnalysisRepository — best-effort, NON-BLOCKING audit writer (§16.2).
 *
 * The contract that protects the reliability score:
 *  - `writeAnalysis` returns `void` and is fire-and-forget — the caller never awaits it.
 *  - Any DB error is caught, logged, and dropped. It NEVER throws into the request.
 *  - When persistence is disabled or the DB is down, it is a silent no-op.
 */
import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PrismaService } from './prisma.service';
import type { AppConfig } from '../config/configuration';
import type { SafetyFlags } from '../safety/safety.service';

export interface AnalysisRecord {
  ticketId: string;
  complaint: string;
  language?: string | null;
  channel?: string | null;
  userType?: string | null;
  campaignContext?: string | null;
  transactionHistory: unknown;
  metadata?: unknown;

  relevantTransactionId: string | null;
  evidenceVerdict: string;
  caseType: string;
  severity: string;
  department: string;
  agentSummary: string;
  recommendedNextAction: string;
  customerReply: string;
  humanReviewRequired: boolean;
  confidence?: number | null;
  reasonCodes: string[];

  safetyFlags?: SafetyFlags | null;
  engineMode: string;
  llmUsed: boolean;
  processingMs?: number | null;
}

@Injectable()
export class AnalysisRepository {
  private readonly logger = new Logger(AnalysisRepository.name);
  private readonly enabled: boolean;

  constructor(
    private readonly prisma: PrismaService,
    config: ConfigService<AppConfig, true>,
  ) {
    this.enabled = config.get('persistenceEnabled', { infer: true });
  }

  /**
   * Fire-and-forget audit write. Returns immediately; the actual insert runs on
   * the microtask queue and its failure is swallowed (logged at warn).
   */
  writeAnalysis(record: AnalysisRecord): void {
    if (!this.enabled || !this.prisma.connected) return;

    void this.prisma.ticketAnalysis
      .create({
        data: {
          ticketId: record.ticketId,
          complaint: record.complaint,
          language: record.language ?? null,
          channel: record.channel ?? null,
          userType: record.userType ?? null,
          campaignContext: record.campaignContext ?? null,
          transactionHistory: (record.transactionHistory ?? []) as object,
          metadata: (record.metadata ?? undefined) as object | undefined,

          relevantTransactionId: record.relevantTransactionId,
          evidenceVerdict: record.evidenceVerdict,
          caseType: record.caseType,
          severity: record.severity,
          department: record.department,
          agentSummary: record.agentSummary,
          recommendedNextAction: record.recommendedNextAction,
          customerReply: record.customerReply,
          humanReviewRequired: record.humanReviewRequired,
          confidence: record.confidence ?? null,
          reasonCodes: record.reasonCodes,

          safetyFlags: (record.safetyFlags ?? undefined) as object | undefined,
          engineMode: record.engineMode,
          llmUsed: record.llmUsed,
          processingMs: record.processingMs ?? null,
        },
      })
      .catch((err: unknown) => {
        const msg =
          err && typeof err === 'object'
            ? ((err as { code?: string; message?: string }).code ??
              (err as { message?: string }).message ??
              'unknown')
            : 'unknown';
        this.logger.warn(`Audit write failed (dropped, non-blocking): ${msg}`);
      });
  }
}
