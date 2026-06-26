/**
 * AnalyzeService — the orchestrator (§1):
 *   reason (pure) → reply (templates) → safety (scrub) → build response
 *   → fire-and-forget audit write (never awaited, never fails the response).
 *
 * The HTTP response is fully computed and returned from synchronous, in-process
 * logic; the DB write happens after and cannot block or break it.
 */
import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { AppConfig } from '../config/configuration';
import { ReasoningService } from '../reasoning/reasoning.service';
import { ReplyService } from '../reply/reply.service';
import { SafetyService } from '../safety/safety.service';
import { AnalysisRepository } from '../persistence/analysis-repository';
import { AnalyzeTicketRequestDto } from './dto/analyze-ticket-request.dto';
import type { AnalyzeTicketResponseDto } from './dto/analyze-ticket-response.dto';

@Injectable()
export class AnalyzeService {
  private readonly engineMode: string;

  constructor(
    private readonly reasoning: ReasoningService,
    private readonly reply: ReplyService,
    private readonly safety: SafetyService,
    private readonly repository: AnalysisRepository,
    config: ConfigService<AppConfig, true>,
  ) {
    this.engineMode = config.get('engineMode', { infer: true });
  }

  analyze(input: AnalyzeTicketRequestDto): AnalyzeTicketResponseDto {
    const start = Date.now();

    // [2] deterministic reasoning
    const decision = this.reasoning.analyze(input);

    // [3] reply generation from templates
    const texts = this.reply.build(decision);

    // [4] safety filter on ALL text fields (always)
    const { texts: safe, flags } = this.safety.apply(texts, decision, input.complaint ?? '');

    // [5] build schema-exact response
    const response: AnalyzeTicketResponseDto = {
      ticket_id: decision.ticketId,
      relevant_transaction_id: decision.relevantTransactionId,
      evidence_verdict: decision.evidenceVerdict,
      case_type: decision.caseType,
      severity: decision.severity,
      department: decision.department,
      agent_summary: safe.agent_summary,
      recommended_next_action: safe.recommended_next_action,
      customer_reply: safe.customer_reply,
      human_review_required: decision.humanReviewRequired,
      confidence: decision.confidence,
      reason_codes: decision.reasonCodes,
    };

    // [6] best-effort audit write — fire-and-forget, never awaited.
    this.repository.writeAnalysis({
      ticketId: decision.ticketId,
      complaint: input.complaint ?? '',
      language: input.language ?? decision.language,
      channel: input.channel ?? null,
      userType: input.user_type ?? decision.userType,
      campaignContext: input.campaign_context ?? null,
      transactionHistory: input.transaction_history ?? [],
      metadata: input.metadata,

      relevantTransactionId: response.relevant_transaction_id,
      evidenceVerdict: response.evidence_verdict,
      caseType: response.case_type,
      severity: response.severity,
      department: response.department,
      agentSummary: response.agent_summary,
      recommendedNextAction: response.recommended_next_action,
      customerReply: response.customer_reply,
      humanReviewRequired: response.human_review_required,
      confidence: response.confidence ?? null,
      reasonCodes: response.reason_codes ?? [],

      safetyFlags: flags,
      engineMode: this.engineMode,
      llmUsed: false,
      processingMs: Date.now() - start,
    });

    return response;
  }
}
