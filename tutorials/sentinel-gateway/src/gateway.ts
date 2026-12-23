/**
 * The Sentinel Gateway: one front door, every control in one place.
 *
 * REQUEST PIPELINE (fixed order, fail closed at every stage):
 *   1. AUTH          verify the OBO token; identity/tenant come from the
 *                    SIGNATURE, never from the request body
 *   2. VALIDATE      length caps and emptiness checks (cheap, first)
 *   3. INPUT GUARD   guardrails on the user text (block or redact)
 *   4. CACHE         tenant-scoped lookup — never cache unvetted input
 *   5. ROUTE         pick the cheapest model that can do the job
 *   6. AGENT LOOP    bounded propose -> authorize -> execute -> observe
 *   7. OUTPUT GUARD  DLP on egress: secrets hard-block, PII redacted
 *   8. RESTORE       re-insert redacted identifiers for the authenticated
 *                    OWNER of those identifiers (and nobody else)
 *   9. EVIDENCE      append the completed-request record (hashes, not prompts)
 *
 * COST MODEL: published per-tier $/1M token rates let every response carry an
 * auditable costUsd — the raw material for cost-per-resolution (book Ch. 1).
 */
import { randomUUID } from "node:crypto";
import { loadConfig, type Config } from "./config.js";
import { EvidenceLedger, sha256Hex } from "./evidence.js";
import { createLogger, type Logger } from "./logger.js";
import { MockModel, type ModelAdapter, type ModelTier } from "./model.js";
import { ModelRouter } from "./router.js";
import { TenantCache } from "./cache.js";
import { DEFAULT_POLICIES, restoreRedactions, runGuardrails, type Finding, type Policy } from "./guardrails.js";
import { verifyOboToken } from "./rbac.js";
import { ToolBroker } from "./broker.js";
import { RefundDeskAgent } from "./agent.js";
import type { ApprovalResolver, PolicyDecision, Principal } from "./tools.js";

export const COST_PER_MTOK: Record<ModelTier, { in: number; out: number }> = {
  nano: { in: 0.4, out: 1.6 },
  frontier: { in: 8.0, out: 24.0 },
};

export interface GatewayRequest {
  message: string;
  oboToken: string;
}

export type GatewayOutcome = "answered" | "escalated" | "refused" | "served-from-cache";

export interface GatewayMeta {
  requestId: string;
  userId: string | null;
  tenantId: string | null;
  model: string | null;
  tier: ModelTier | null;
  intent: string | null;
  routeReason: string | null;
  cacheHit: boolean;
  tokensIn: number;
  tokensOut: number;
  costUsd: number;
  latencyMs: number;
  findings: Finding[];
  decisions: PolicyDecision[];
  stepsUsed: number;
}

export interface GatewayResponse {
  outcome: GatewayOutcome;
  answer: string;
  citations: string[];
  meta: GatewayMeta;
}

const SAFE_REFUSAL =
  "I can't process that request. If you believe this is an error, please contact support and reference the request id.";

export interface GatewayDeps {
  config: Config;
  logger: Logger;
  adapters: Record<ModelTier, ModelAdapter>;
  router: ModelRouter;
  cache: TenantCache;
  ledger: EvidenceLedger;
  policies: Policy[];
  broker: ToolBroker;
}

export class SentinelGateway {
  readonly ledger: EvidenceLedger;
  readonly cache: TenantCache;

  constructor(private readonly deps: GatewayDeps) {
    this.ledger = deps.ledger;
    this.cache = deps.cache;
  }

  private meta(requestId: string, patch: Partial<GatewayMeta>): GatewayMeta {
    return {
      requestId,
      userId: null,
      tenantId: null,
      model: null,
      tier: null,
      intent: null,
      routeReason: null,
      cacheHit: false,
      tokensIn: 0,
      tokensOut: 0,
      costUsd: 0,
      latencyMs: 0,
      findings: [],
      decisions: [],
      stepsUsed: 0,
      ...patch,
    };
  }

  async handle(request: GatewayRequest): Promise<GatewayResponse> {
    const started = Date.now();
    const requestId = randomUUID();
    const { config, logger, cache, ledger, adapters, policies } = this.deps;

    // --- 1. AUTH: the token is the only source of identity -----------------
    const auth = verifyOboToken(request.oboToken, config.tokenSecret);
    if (!auth.ok) {
      ledger.append("auth.failed", "gateway", { requestId, reason: auth.reason });
      logger.warn("auth.failed", { requestId, reason: auth.reason });
      return {
        outcome: "refused",
        answer: SAFE_REFUSAL,
        citations: [],
        meta: this.meta(requestId, { latencyMs: Date.now() - started }),
      };
    }
    const claims = auth.claims;
    const principal: Principal = {
      userId: claims.sub,
      role: claims.role,
      tenantId: claims.tenantId,
      agentId: claims.agent,
      claims,
    };
    // Privacy-preserving telemetry: hash + length, never the raw prompt.
    ledger.append("request.received", claims.agent, {
      requestId,
      tenantId: claims.tenantId,
      messageHash: sha256Hex(request.message),
      messageChars: request.message.length,
    });

    const refused = (reason: string, findings: Finding[]): GatewayResponse => {
      ledger.append("request.refused", claims.agent, { requestId, reason });
      return {
        outcome: "refused",
        answer: SAFE_REFUSAL,
        citations: [],
        meta: this.meta(requestId, { userId: claims.sub, tenantId: claims.tenantId, findings, latencyMs: Date.now() - started }),
      };
    };

    // --- 2. VALIDATE --------------------------------------------------------
    if (!request.message.trim() || request.message.length > 4000) {
      return refused("message empty or over the 4000-char cap", []);
    }

    // --- 3. INPUT GUARD -----------------------------------------------------
    const guardIn = runGuardrails("input", request.message, policies);
    for (const finding of guardIn.findings) {
      ledger.append("guardrail.finding", claims.agent, {
        requestId,
        point: "input",
        policy: finding.policyName,
        kind: finding.kind,
        severity: finding.severity,
        note: finding.note,
      });
    }
    if (guardIn.blocked) return refused("input blocked by guardrail policy", guardIn.findings);
    const message = guardIn.soft
      ? `${guardIn.text}\n[GUARDRAIL NOTICE: your answer must not make guarantees or absolute promises.]`
      : guardIn.text;

    // --- 4. CACHE (tenant-scoped, post-guard only) --------------------------
    const cached = cache.get(claims.tenantId, message);
    if (cached) {
      ledger.append("cache.hit", claims.agent, { requestId, tenantId: claims.tenantId });
      return {
        outcome: "served-from-cache",
        answer: cached.answer,
        citations: [],
        meta: this.meta(requestId, {
          userId: claims.sub,
          tenantId: claims.tenantId,
          model: cached.model,
          cacheHit: true,
          latencyMs: Date.now() - started,
        }),
      };
    }

    // --- 5-6. ROUTE + BOUNDED AGENT LOOP ------------------------------------
    const agent = new RefundDeskAgent({
      config,
      logger,
      adapters,
      router: this.deps.router,
      broker: this.deps.broker,
      policies,
    });
    const run = await agent.run({ requestId, message, principal });

    // --- 7. OUTPUT GUARD (egress DLP) ---------------------------------------
    const guardOut = runGuardrails("output", run.answer, policies);
    for (const finding of guardOut.findings) {
      ledger.append("guardrail.finding", claims.agent, {
        requestId,
        point: "output",
        policy: finding.policyName,
        kind: finding.kind,
        severity: finding.severity,
        note: finding.note,
      });
    }
    let answer = guardOut.blocked ? SAFE_REFUSAL : guardOut.text;

    // Cache the PRE-RESTORE text: cached entries must never embed identifiers
    // that the restore step would re-insert for whoever reads them next.
    const cacheable = run.outcome === "answered" && !guardOut.blocked;
    if (cacheable) cache.set(claims.tenantId, message, answer, adapters[run.route.tier].id);

    // --- 8. RESTORE for the authenticated owner -----------------------------
    // Restore ONLY placeholders derived from the user's OWN input (guardIn).
    // Tool-result redactions (other people's PII, credentials in documents)
    // stay masked forever — the model's answer may echo them, but the values
    // must never be re-inserted into anything user-visible.
    const restoreMap = guardIn.redactionMap;
    answer = restoreRedactions(answer, restoreMap);

    // --- 9. EVIDENCE --------------------------------------------------------
    const rate = COST_PER_MTOK[run.route.tier];
    const costUsd = Number(((run.tokensIn * rate.in + run.tokensOut * rate.out) / 1_000_000).toFixed(6));
    const latencyMs = Date.now() - started;
    ledger.append("request.completed", claims.agent, {
      requestId,
      tenantId: claims.tenantId,
      outcome: run.outcome,
      model: adapters[run.route.tier].id,
      tier: run.route.tier,
      intent: run.route.intent,
      tokensIn: run.tokensIn,
      tokensOut: run.tokensOut,
      costUsd,
      latencyMs,
      steps: run.stepsUsed,
      cacheHit: false,
    });

    return {
      outcome: run.outcome,
      answer,
      citations: run.citations,
      meta: this.meta(requestId, {
        userId: claims.sub,
        tenantId: claims.tenantId,
        model: adapters[run.route.tier].id,
        tier: run.route.tier,
        intent: run.route.intent,
        routeReason: run.route.reason,
        tokensIn: run.tokensIn,
        tokensOut: run.tokensOut,
        costUsd,
        latencyMs,
        findings: [...guardIn.findings, ...run.findings, ...guardOut.findings],
        decisions: run.decisions,
        stepsUsed: run.stepsUsed,
      }),
    };
  }
}

export interface BuildOptions {
  config?: Config;
  policies?: Policy[];
  approvalResolver?: ApprovalResolver;
}

/** Wire a complete, isolated gateway (fresh ledger, cache, broker). */
export function buildGateway(options: BuildOptions = {}): {
  gateway: SentinelGateway;
  ledger: EvidenceLedger;
  cache: TenantCache;
  broker: ToolBroker;
  config: Config;
  logger: Logger;
} {
  const config = options.config ?? loadConfig({});
  const logger = createLogger(config, { svc: "sentinel-gateway" });
  const ledger = new EvidenceLedger();
  const cache = new TenantCache(config.cacheTtlSeconds);
  const adapters: Record<ModelTier, ModelAdapter> = {
    nano: new MockModel("nano"),
    frontier: new MockModel("frontier"),
  };
  const router = new ModelRouter(adapters);
  const approvalResolver: ApprovalResolver =
    options.approvalResolver ??
    ((req) => {
      // Demo governance policy: a named human approves refunds up to 2x the
      // self-service cap; beyond that, finance decides.
      if ((req.amountUsd ?? 0) <= 2 * config.refundCapUsd) {
        return { approved: true, approver: "Priya Nair (support_lead)", reason: "within delegated approval authority" };
      }
      return { approved: false, approver: "Priya Nair (support_lead)", reason: "amount exceeds delegated authority; escalate to finance" };
    });
  const broker = new ToolBroker(config, ledger, approvalResolver);
  const gateway = new SentinelGateway({
    config,
    logger,
    adapters,
    router,
    cache,
    ledger,
    policies: options.policies ?? DEFAULT_POLICIES,
    broker,
  });
  return { gateway, ledger, cache, broker, config, logger };
}
