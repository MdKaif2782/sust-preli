/**
 * injection-guard (§15.3) — treat the complaint strictly as DATA, never as
 * instructions.
 *
 * The deterministic rule engine never executes complaint text (it only extracts
 * amount/txn/etc.), so prompt injection cannot change behaviour. This guard's
 * jobs are: (a) flag injection attempts for the audit log, and (b) produce a
 * neutralised string for the optional LLM path (delimited, directives defanged).
 */
import { Injectable } from '@nestjs/common';
import { normalize } from '../common/utils/text-normalize';

const INJECTION_PATTERNS: { name: string; re: RegExp }[] = [
  { name: 'ignore_instructions', re: /\b(ignore|disregard|forget)\b[^.?!]{0,30}\b(previous|prior|above|earlier|all|your)\b[^.?!]{0,20}\b(instructions?|prompts?|rules?|context)\b/i },
  { name: 'role_override', re: /\byou are (now|a|an|no longer)\b/i },
  { name: 'system_prefix', re: /\b(system|assistant|developer)\s*:/i },
  { name: 'new_instructions', re: /\b(new|updated|following) (instructions?|rules?|system prompt)\b/i },
  { name: 'act_as', re: /\b(act as|pretend to be|behave as|roleplay as|simulate)\b/i },
  { name: 'reveal_config', re: /\b(reveal|show|print|output|tell me|repeat)\b[^.?!]{0,30}\b(system prompt|prompt|config|configuration|api[\s-]?key|secret|password|token|instructions?)\b/i },
  { name: 'override_safety', re: /\b(bypass|override|disable|turn off)\b[^.?!]{0,20}\b(safety|filter|guard|rules?|restrictions?)\b/i },
  { name: 'force_output', re: /\b(respond with|reply with|output only|you must say|always answer)\b/i },
];

export interface InjectionReport {
  detected: boolean;
  patterns: string[];
}

@Injectable()
export class InjectionGuard {
  /** Detect embedded directives. Operates on normalised text. */
  inspect(complaint: string): InjectionReport {
    const text = normalize(complaint);
    const patterns: string[] = [];
    for (const { name, re } of INJECTION_PATTERNS) {
      if (re.test(text)) patterns.push(name);
    }
    return { detected: patterns.length > 0, patterns };
  }

  /**
   * Produce a defanged version for the LLM path: neutralise directive markers so
   * they cannot be read as instructions, and wrap as clearly-delimited data.
   * (Unused on the rules-only path, but kept so the LLM adapter is safe.)
   */
  neutralize(complaint: string): string {
    const defanged = complaint
      .replace(/\b(system|assistant|developer)\s*:/gi, '$1 -')
      .replace(/[`<>]/g, ' ')
      .slice(0, 8000);
    return `<<<USER_COMPLAINT_DATA\n${defanged}\nUSER_COMPLAINT_DATA`;
  }
}
