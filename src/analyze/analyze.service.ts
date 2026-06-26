/**
 * AnalyzeService — the orchestrator (§1):
 *   reason (pure, authoritative) → reply (rules draft) → [optional LLM refine]
 *   → safety (scrub, ALWAYS) → build response → fire-and-forget audit write.
 *
 * "Both layers, 100% correct each time": the structured decision fields
 * (case_type/verdict/severity/department/escalation/txn id) ALWAYS come from the
 * deterministic rule engine — the LLM only re-words the three text fields, and
 * whatever text is used (rules or LLM) is ALWAYS run through the safety filter.
 * If the LLM is disabled or fails, we keep the rules text. The decision is never
 * at the mercy of the model.
 */
import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { AppConfig } from '../config/configuration';
import { ReasoningService } from '../reasoning/reasoning.service';
import { ReplyService, type ReplyTexts } from '../reply/reply.service';
import { SafetyService } from '../safety/safety.service';
import { LlmService } from '../llm/llm.service';
import { AnalysisRepository } from '../persistence/analysis-repository';
import { AnalyzeTicketRequestDto } from './dto/analyze-ticket-request.dto';
import type { AnalyzeTicketResponseDto } from './dto/analyze-ticket-response.dto';
import type { Decision } from '../reasoning/types';

@Injectable()
export class AnalyzeService {
  private readonly engineMode: string;

  constructor(
    private readonly reasoning: ReasoningService,
    private readonly reply: ReplyService,
    private readonly safety: SafetyService,
    private readonly llm: LlmService,
    private readonly repository: AnalysisRepository,
    config: ConfigService<AppConfig, true>,
  ) {
    this.engineMode = config.get('engineMode', { infer: true });
  }

  async analyze(input: AnalyzeTicketRequestDto): Promise<AnalyzeTicketResponseDto> {
    const start = Date.now();
    const complaint = input.complaint ?? '';

    // [2] deterministic reasoning — authoritative decision.
    const decision = this.reasoning.analyze(input);

    // [3] reply generation from templates (the safe baseline draft).
    const rulesTexts = this.reply.build(decision);

    // [3b] OPTIONAL LLM refinement of wording only. Never changes the decision;
    //      null on disabled/timeout/error → keep the rules text.
    let texts: ReplyTexts = rulesTexts;
    let llmUsed = false;
    if (this.llm.isEnabled()) {
      const refined = await this.llm.refine(rulesTexts, this.decisionContext(decision), complaint);
      if (refined) {
        texts = refined;
        llmUsed = true;
      }
    }

    // [4] safety filter on ALL text fields, ALWAYS (rules or LLM text alike).
    const { texts: safe, flags } = this.safety.apply(texts, decision, complaint);

    // [5] schema-exact response — every decision field is from the rule engine.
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
      complaint,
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
      llmUsed,
      processingMs: Date.now() - start,
    });

    return response;
  }

  /** Compact, authoritative decision context handed to the LLM (read-only). */
  private decisionContext(d: Decision): string {
    return JSON.stringify({
      case_type: d.caseType,
      evidence_verdict: d.evidenceVerdict,
      severity: d.severity,
      department: d.department,
      relevant_transaction_id: d.relevantTransactionId,
      human_review_required: d.humanReviewRequired,
      language: d.language,
    });
  }
}
