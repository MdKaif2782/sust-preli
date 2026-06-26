/**
 * Boot-time env validation. Fail fast on genuinely broken config, but stay
 * permissive: a missing DATABASE_URL is fine when persistence is disabled, and
 * the LLM block is only meaningful in hybrid mode. We never abort the process
 * for an optional, unset value — that would defeat the "always-reachable" goal.
 */
export function validateEnv(env: NodeJS.ProcessEnv): NodeJS.ProcessEnv {
  const errors: string[] = [];

  const port = Number.parseInt(env.PORT ?? '8000', 10);
  if (!Number.isFinite(port) || port <= 0 || port > 65535) {
    errors.push(`PORT must be a valid TCP port (got "${env.PORT}")`);
  }

  const engineMode = env.ENGINE_MODE ?? 'rules';
  if (!['rules', 'hybrid'].includes(engineMode)) {
    errors.push(`ENGINE_MODE must be "rules" or "hybrid" (got "${engineMode}")`);
  }

  const persistenceEnabled =
    (env.PERSISTENCE_ENABLED ?? 'false').toLowerCase() === 'true';
  if (persistenceEnabled && !env.DATABASE_URL) {
    // Warn, do not fail: the app degrades to no-persistence rather than refusing to boot.
    // eslint-disable-next-line no-console
    console.warn(
      'WARN: PERSISTENCE_ENABLED=true but DATABASE_URL is unset; persistence will be a no-op.',
    );
  }

  const maxBody = Number.parseInt(env.MAX_BODY_BYTES ?? '262144', 10);
  if (!Number.isFinite(maxBody) || maxBody <= 0) {
    errors.push(`MAX_BODY_BYTES must be a positive integer (got "${env.MAX_BODY_BYTES}")`);
  }

  if (errors.length > 0) {
    throw new Error(`Invalid environment configuration:\n - ${errors.join('\n - ')}`);
  }

  return env;
}
