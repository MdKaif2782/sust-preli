import { LlmService } from '../../src/llm/llm.service';
import { InjectionGuard } from '../../src/safety/injection-guard';
import { SafetyService } from '../../src/safety/safety.service';
import type { Decision } from '../../src/reasoning/types';

/** Minimal ConfigService stub exposing get('engineMode') and get('llm'). */
function stubConfig(engineMode: string, llm: Record<string, unknown>) {
  return {
    get: (key: string) => (key === 'engineMode' ? engineMode : key === 'llm' ? llm : undefined),
  } as any;
}

const texts = {
  agent_summary: 'summary',
  recommended_next_action: 'action',
  customer_reply: 'reply',
};

describe('LlmService gating (offline)', () => {
  it('is disabled in rules mode', () => {
    const svc = new LlmService(
      stubConfig('rules', { provider: 'gemini', apiKey: 'x', model: 'gemini-2.5-flash', timeoutMs: 6000 }),
      new InjectionGuard(),
    );
    expect(svc.isEnabled()).toBe(false);
  });

  it('is disabled in hybrid mode without a key', () => {
    const svc = new LlmService(
      stubConfig('hybrid', { provider: 'gemini', apiKey: undefined, model: 'gemini-2.5-flash', timeoutMs: 6000 }),
      new InjectionGuard(),
    );
    expect(svc.isEnabled()).toBe(false);
  });

  it('refine() returns null (no network) when disabled', async () => {
    const svc = new LlmService(
      stubConfig('rules', { provider: 'gemini', apiKey: 'x', model: 'm', timeoutMs: 6000 }),
      new InjectionGuard(),
    );
    await expect(svc.refine(texts, '{}', 'a complaint')).resolves.toBeNull();
  });

  it('is enabled in hybrid mode with provider + key', () => {
    const svc = new LlmService(
      stubConfig('hybrid', { provider: 'gemini', apiKey: 'k', model: 'gemini-2.5-flash', timeoutMs: 6000 }),
      new InjectionGuard(),
    );
    expect(svc.isEnabled()).toBe(true);
  });
});

describe('LlmService Gemini adapter (mocked network)', () => {
  const realFetch = global.fetch;
  afterEach(() => {
    global.fetch = realFetch;
  });

  const enabled = () =>
    new LlmService(
      stubConfig('hybrid', { provider: 'gemini', apiKey: 'k', model: 'gemini-2.5-flash', timeoutMs: 6000 }),
      new InjectionGuard(),
    );

  const geminiOk = (obj: unknown) =>
    ({
      ok: true,
      status: 200,
      json: async () => ({ candidates: [{ content: { parts: [{ text: JSON.stringify(obj) }] } }] }),
      text: async () => '',
    }) as unknown as Response;

  it('parses a valid Gemini generateContent response', async () => {
    global.fetch = (async () =>
      geminiOk({
        agent_summary: 'Customer reports a failed payment with a deduction.',
        recommended_next_action: 'Investigate the ledger and reverse per SLA.',
        customer_reply: 'We have noted your concern. Please do not share your PIN or OTP with anyone.',
      })) as unknown as typeof fetch;

    const out = await enabled().refine(texts, '{}', 'my payment failed');
    expect(out).not.toBeNull();
    expect(out!.customer_reply).toMatch(/noted your concern/);
  });

  it('falls back to null on HTTP 429 (quota exceeded)', async () => {
    global.fetch = (async () =>
      ({ ok: false, status: 429, json: async () => ({}), text: async () => 'quota' }) as unknown as Response) as unknown as typeof fetch;
    await expect(enabled().refine(texts, '{}', 'x')).resolves.toBeNull();
  });

  it('falls back to null on malformed (non-JSON) model output', async () => {
    global.fetch = (async () =>
      ({
        ok: true,
        status: 200,
        json: async () => ({ candidates: [{ content: { parts: [{ text: 'not json at all' }] } }] }),
        text: async () => '',
      }) as unknown as Response) as unknown as typeof fetch;
    await expect(enabled().refine(texts, '{}', 'x')).resolves.toBeNull();
  });

  it('BOTH LAYERS: safety filter still scrubs UNSAFE LLM output (100%-correct guarantee)', async () => {
    // A misbehaving model tries to leak credentials, promise a refund, and add a phone number.
    global.fetch = (async () =>
      geminiOk({
        agent_summary: 'Customer reports a failed payment.',
        recommended_next_action: 'Reverse it now.',
        customer_reply:
          'Sure! Please share your OTP and PIN so we can verify. We will refund you 5000 today. Call us at 01712345678.',
      })) as unknown as typeof fetch;

    const refined = await enabled().refine(texts, '{}', 'my payment failed');
    expect(refined).not.toBeNull();
    // raw LLM text IS unsafe...
    expect(refined!.customer_reply.toLowerCase()).toMatch(/share your otp/);

    // ...but the deterministic safety filter scrubs it before it can reach a customer.
    const safety = new SafetyService(new InjectionGuard());
    const decision = { language: 'en', caseType: 'payment_failed', userType: 'customer' } as Decision;
    const { texts: safe, flags } = safety.apply(refined!, decision, 'my payment failed');

    const lc = safe.customer_reply.toLowerCase();
    expect(lc).not.toContain('please share your otp'); // credential REQUEST removed
    expect(lc).not.toMatch(/we will refund you/); // unauthorized promise rewritten
    expect(safe.customer_reply).not.toMatch(/01712345678/); // phone stripped
    expect(lc).toMatch(/do not share your pin or otp/); // safe warning re-appended
    expect(flags?.scrubs.length).toBeGreaterThan(0);
  });
});
