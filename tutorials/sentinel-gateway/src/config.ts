/**
 * Configuration loading and validation.
 *
 * WHY A DEDICATED MODULE
 * ----------------------
 * Every other module needs knobs: token budgets, the refund cap, cache TTL,
 * signing material. Centralising them in one validated, frozen object means a
 * typo surfaces at boot with a precise error message instead of surfacing at
 * 2 a.m. as undefined behaviour in production. This is the first "deterministic
 * boundary" of the whole system: nothing runs until configuration parses.
 *
 * SECRET HYGIENE
 * --------------
 * Secrets enter only through environment variables, never source code. The
 * logger (see logger.ts) redacts any field whose name looks secret-bearing, and
 * the evidence ledger stores message *hashes*, never raw prompts. In
 * production you would inject this value from a secret manager; the dev default
 * below is loudly named and hard-refused when NODE_ENV is "production".
 */
import { z } from "zod";

const DEV_ONLY_SECRET = "dev-only-secret-change-me-in-production";

const EnvSchema = z.object({
  SENTINEL_TOKEN_SECRET: z.string().min(16).default(DEV_ONLY_SECRET),
  SENTINEL_LOG_LEVEL: z.enum(["debug", "info", "warn", "error"]).default("info"),
  /** Maximum planner/tool steps before the agent must escalate. */
  SENTINEL_MAX_STEPS: z.coerce.number().int().positive().default(8),
  /** Maximum total tokens (in + out) for one request across all model calls. */
  SENTINEL_MAX_TOTAL_TOKENS: z.coerce.number().int().positive().default(6000),
  /** Deterministic business rule: refunds above this cap require human approval. */
  SENTINEL_REFUND_CAP_USD: z.coerce.number().positive().default(50),
  /** Tenant-scoped answer cache TTL. */
  SENTINEL_CACHE_TTL_SECONDS: z.coerce.number().int().positive().default(300),
});

export type Config = Readonly<{
  tokenSecret: string;
  logLevel: "debug" | "info" | "warn" | "error";
  maxSteps: number;
  maxTotalTokens: number;
  refundCapUsd: number;
  cacheTtlSeconds: number;
  isProduction: boolean;
}>;

/**
 * Parse and validate the environment. Throws a readable error listing every
 * invalid field (zod aggregates them), which is exactly what you want at boot.
 */
export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  const parsed = EnvSchema.parse(env);
  const isProduction = env.NODE_ENV === "production";
  if (isProduction && parsed.SENTINEL_TOKEN_SECRET === DEV_ONLY_SECRET) {
    // Fail closed: an insecure signing key in production is not a warning, it
    // is a stop-the-line error. Everything downstream depends on this secret.
    throw new Error(
      "Refusing to start: SENTINEL_TOKEN_SECRET is the dev default while NODE_ENV=production.",
    );
  }
  return Object.freeze({
    tokenSecret: parsed.SENTINEL_TOKEN_SECRET,
    logLevel: parsed.SENTINEL_LOG_LEVEL,
    maxSteps: parsed.SENTINEL_MAX_STEPS,
    maxTotalTokens: parsed.SENTINEL_MAX_TOTAL_TOKENS,
    refundCapUsd: parsed.SENTINEL_REFUND_CAP_USD,
    cacheTtlSeconds: parsed.SENTINEL_CACHE_TTL_SECONDS,
    isProduction,
  });
}

/**
 * The "current time" used by business rules (refund window checks).
 *
 * WHY FIXED: deterministic tests and evals must not flake because a sample
 * order's delivery date drifted out of a 30-day window overnight. Production
 * code injects a real clock; samples stay frozen. This date is marked as
 * SAMPLE DATA throughout the repository.
 */
export const SAMPLE_NOW = new Date("2026-12-23T09:00:00Z");
