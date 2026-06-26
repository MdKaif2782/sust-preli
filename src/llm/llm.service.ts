/**
 * LlmService — OPTIONAL refinement layer (hybrid mode).
 *
 * Design contract (this is what makes hybrid "100% correct"):
 *  - The deterministic rule engine is ALWAYS authoritative for the decision
 *    (case_type, verdict, severity, department, escalation, txn id) and is the
 *    fallback. The LLM never sees or changes those output fields.
 *  - The LLM only RE-WORDS the three text fields. Its output is then run through
 *    the same deterministic safety filter as the rules text.
 *  - On disabled / timeout / HTTP error / malformed output, `refine()` returns
 *    null and the caller keeps the rules-generated text. So a bad/expired key or
 *    a slow API degrades silently to the guaranteed-correct rules path.
 *
 * Provider: Google Gemini (generativelanguage REST API). openai/anthropic are
 * intentionally not implemented here.
 */
import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { AppConfig } from '../config/configuration';
import { InjectionGuard } from '../safety/injection-guard';
import { SYSTEM_PROMPT, buildUserPrompt } from './prompts';

export interface RefinableTexts {
  agent_summary: string;
  recommended_next_action: string;
  customer_reply: string;
}

const GEMINI_BASE = 'https://generativelanguage.googleapis.com/v1beta/models';

const isNonEmptyString = (v: unknown): v is string =>
  typeof v === 'string' && v.trim().length > 0;

@Injectable()
export class LlmService {
  private readonly logger = new Logger(LlmService.name);

  constructor(
    private readonly config: ConfigService<AppConfig, true>,
    private readonly injectionGuard: InjectionGuard,
  ) {}

  /** Active only in hybrid mode with a configured provider + key. */
  isEnabled(): boolean {
    const mode = this.config.get('engineMode', { infer: true });
    const llm = this.config.get('llm', { infer: true });
    return mode === 'hybrid' && !!llm.provider && !!llm.apiKey;
  }

  /**
   * Refine wording for the three text fields. Returns null on any failure —
   * the caller MUST treat null as "keep the rules text".
   */
  async refine(
    texts: RefinableTexts,
    decisionJson: string,
    complaint: string,
  ): Promise<RefinableTexts | null> {
    if (!this.isEnabled()) return null;
    const provider = (this.config.get('llm', { infer: true }).provider ?? '').toLowerCase();
    try {
      if (provider === 'gemini') {
        return await this.refineWithGemini(texts, decisionJson, complaint);
      }
      this.logger.warn(`LLM provider "${provider}" has no adapter; using rules text.`);
      return null;
    } catch (err) {
      this.logger.warn(`LLM refine failed (${this.brief(err)}); falling back to rules text.`);
      return null;
    }
  }

  private async refineWithGemini(
    texts: RefinableTexts,
    decisionJson: string,
    complaint: string,
  ): Promise<RefinableTexts | null> {
    const llm = this.config.get('llm', { infer: true });
    const model = llm.model || 'gemini-2.5-flash';
    const url = `${GEMINI_BASE}/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(llm.apiKey!)}`;

    const delimited = this.injectionGuard.neutralize(complaint);
    const userPrompt = buildUserPrompt(decisionJson, JSON.stringify(texts), delimited);

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), llm.timeoutMs);

    let res: Response;
    try {
      res = await fetch(url, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: SYSTEM_PROMPT }] },
          contents: [{ role: 'user', parts: [{ text: userPrompt }] }],
          generationConfig: {
            responseMimeType: 'application/json',
            temperature: 0.2,
            maxOutputTokens: 1024,
          },
        }),
        signal: controller.signal,
      });
    } finally {
      clearTimeout(timer);
    }

    if (!res.ok) {
      const detail = (await res.text().catch(() => '')).slice(0, 200);
      this.logger.warn(`Gemini HTTP ${res.status}; falling back to rules. ${detail}`);
      return null;
    }

    const data = (await res.json()) as GeminiResponse;
    const raw = data?.candidates?.[0]?.content?.parts?.map((p) => p.text ?? '').join('') ?? '';
    if (!raw) return null;

    const parsed = JSON.parse(this.stripFences(raw)) as Partial<RefinableTexts>;
    if (
      !isNonEmptyString(parsed.agent_summary) ||
      !isNonEmptyString(parsed.recommended_next_action) ||
      !isNonEmptyString(parsed.customer_reply)
    ) {
      this.logger.warn('Gemini returned incomplete fields; falling back to rules.');
      return null;
    }

    this.logger.log(`LLM (${model}) refined the response text.`);
    return {
      agent_summary: parsed.agent_summary.trim(),
      recommended_next_action: parsed.recommended_next_action.trim(),
      customer_reply: parsed.customer_reply.trim(),
    };
  }

  /** Defensive: strip ```json fences if the model adds them despite JSON mode. */
  private stripFences(text: string): string {
    return text
      .replace(/^\s*```(?:json)?\s*/i, '')
      .replace(/\s*```\s*$/i, '')
      .trim();
  }

  private brief(err: unknown): string {
    if (err && typeof err === 'object') {
      const e = err as { name?: string; message?: string };
      if (e.name === 'AbortError') return 'timeout';
      return e.message ? e.message.split('\n')[0] : 'unknown';
    }
    return String(err);
  }
}

interface GeminiResponse {
  candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
}
