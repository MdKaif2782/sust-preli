/**
 * LlmService — OPTIONAL, ISOLATED, OFF BY DEFAULT (§ design philosophy #1).
 *
 * This module is intentionally NOT wired into AppModule. The rules engine is the
 * product and the fallback; the LLM only ever *refines wording* on top of an
 * already-decided, already-safe response — never the decision itself — and its
 * output must still pass the deterministic safety filter.
 *
 * It is enabled only when ENGINE_MODE=hybrid AND a provider + key are set. With
 * no key (the default), `refine()` returns null and the caller keeps the
 * rules-generated text. A real provider call would be wrapped in a hard timeout
 * with a fallback→rules on any error. We do not add an HTTP/SDK dependency here
 * to keep the shipped image self-contained.
 */
import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { AppConfig } from '../config/configuration';

export interface RefinableTexts {
  agent_summary: string;
  recommended_next_action: string;
  customer_reply: string;
}

@Injectable()
export class LlmService {
  private readonly logger = new Logger(LlmService.name);

  constructor(private readonly config: ConfigService<AppConfig, true>) {}

  /** True only in hybrid mode with a configured provider + key. */
  isEnabled(): boolean {
    const mode = this.config.get('engineMode', { infer: true });
    const llm = this.config.get('llm', { infer: true });
    return mode === 'hybrid' && !!llm.provider && !!llm.apiKey;
  }

  /**
   * Refine wording for the three text fields. Returns null when disabled or on
   * any failure — the caller MUST treat null as "keep the rules text".
   */
  async refine(_texts: RefinableTexts, _decisionJson: string, _complaint: string): Promise<RefinableTexts | null> {
    if (!this.isEnabled()) return null;
    // A provider adapter would go here, guarded by `llm.timeoutMs`. Until one is
    // wired, we deliberately fall back to the deterministic text.
    this.logger.warn('LLM hybrid mode requested but no provider adapter is compiled in; using rules text.');
    return null;
  }
}
