/**
 * Typed config factory derived from process.env.
 * Centralises every tunable so the rest of the app reads strongly-typed values,
 * never `process.env` directly.
 */
export type EngineMode = 'rules' | 'hybrid';

export interface AppConfig {
  port: number;
  nodeEnv: string;
  persistenceEnabled: boolean;
  databaseUrl?: string;
  engineMode: EngineMode;
  llm: {
    provider?: string;
    apiKey?: string;
    model?: string;
    timeoutMs: number;
  };
  limits: {
    maxBodyBytes: number;
    requestTimeoutMs: number;
  };
  rateLimit: {
    enabled: boolean;
    ttl: number;
    max: number;
  };
}

const toBool = (v: string | undefined, fallback: boolean): boolean => {
  if (v === undefined || v === '') return fallback;
  return v.toLowerCase() === 'true' || v === '1';
};

const toInt = (v: string | undefined, fallback: number): number => {
  const n = Number.parseInt(v ?? '', 10);
  return Number.isFinite(n) ? n : fallback;
};

export default (): AppConfig => ({
  port: toInt(process.env.PORT, 8000),
  nodeEnv: process.env.NODE_ENV ?? 'production',
  persistenceEnabled: toBool(process.env.PERSISTENCE_ENABLED, false),
  databaseUrl: process.env.DATABASE_URL,
  engineMode: (process.env.ENGINE_MODE as EngineMode) === 'hybrid' ? 'hybrid' : 'rules',
  llm: {
    provider: process.env.LLM_PROVIDER || undefined,
    apiKey: process.env.LLM_API_KEY || undefined,
    model: process.env.LLM_MODEL || undefined,
    timeoutMs: toInt(process.env.LLM_TIMEOUT_MS, 6000),
  },
  limits: {
    maxBodyBytes: toInt(process.env.MAX_BODY_BYTES, 262144),
    requestTimeoutMs: toInt(process.env.REQUEST_TIMEOUT_MS, 25000),
  },
  rateLimit: {
    enabled: toBool(process.env.RATE_LIMIT_ENABLED, false),
    ttl: toInt(process.env.RATE_LIMIT_TTL, 60),
    max: toInt(process.env.RATE_LIMIT_MAX, 600),
  },
});
