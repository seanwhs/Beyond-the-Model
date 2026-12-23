/**
 * The ToolBroker: the deterministic wall between "the model proposes" and
 * "the effect happens" (book Chapters 3 and 7).
 *
 * THE DECISION CHAIN — evaluated in order, deny-by-default:
 *   1. TOOL-UNKNOWN      the tool must exist in the registry
 *   2. TOOL-SCHEMA       arguments must parse against the tool's zod schema
 *   3. RATE-01           per-agent rate limit (runaway-loop protection)
 *   4. IAM-01            the human's role must hold every required permission
 *   5. IAM-02            the OBO token must carry every required scope
 *   6. IDEM-01           mutating calls require an idempotency key
 *   7. HITL              tiering: T0 auto, T1 notify, T2 approve, T3 two-person
 *   8. ALLOW             every check passed — and this is recorded too
 *
 * Every decision — allow AND deny — lands in the evidence ledger. An audit
 * that only records failures cannot answer "who did this legitimately?".
 */
import type { Config } from "./config.js";
import type { EvidenceLedger } from "./evidence.js";
import {
  can,
  hitlTierFor,
  HITL_LABEL,
  type HitlTier,
} from "./rbac.js";
import {
  buildToolRegistry,
  type ApprovalRequest,
  type ApprovalResolver,
  type ApprovalVerdict,
  type PolicyDecision,
  type ToolContext,
  type ToolDef,
} from "./tools.js";

export interface ExecuteOutcome {
  ok: boolean;
  decision: PolicyDecision;
  result?: unknown;
  error?: string;
  code?: string;
  /** True when an idempotency key replayed a previous receipt. */
  idempotentReplay?: boolean;
}

export interface SettledRefund {
  refundId: string;
  orderId: string;
  amountUsd: number;
  tenantId: string;
  settledAt: string;
}

export class ToolBroker {
  private readonly registry: Map<string, ToolDef>;
  private readonly rateBuckets = new Map<string, number[]>();
  private readonly idempotency = new Map<string, ExecuteOutcome>();
  private readonly receiptCounter = new Map<string, number>();
  readonly settledRefunds: SettledRefund[] = [];

  constructor(
    private readonly config: Pick<Config, "refundCapUsd">,
    private readonly ledger: EvidenceLedger,
    private readonly approvalResolver: ApprovalResolver,
  ) {
    this.registry = buildToolRegistry(config);
  }

  getTool(name: string): ToolDef | undefined {
    return this.registry.get(name);
  }

  /** Evaluate the full decision chain WITHOUT executing anything. */
  async authorize(ctx: ToolContext, toolName: string, args: Record<string, unknown>, idempotencyKey?: string): Promise<PolicyDecision> {
    const deny = (policyId: string, reason: string): PolicyDecision => {
      const decision: PolicyDecision = { allowed: false, policyId, reason, tool: toolName, actor: ctx.principal.userId };
      ctx.decisions.push(decision);
      this.ledger.append("policy.decision", ctx.principal.agentId, {
        requestId: ctx.requestId,
        tool: toolName,
        allowed: false,
        policyId,
        reason,
        actor: ctx.principal.userId,
        tenantId: ctx.principal.tenantId,
      });
      return decision;
    };
    const allow = (hitl?: PolicyDecision["hitl"]): PolicyDecision => {
      const decision: PolicyDecision = {
        allowed: true,
        policyId: "ALLOW",
        reason: hitl ? `${HITL_LABEL[hitl.tier]} (${hitl.approver ?? "auto"})` : "all checks passed",
        tool: toolName,
        actor: ctx.principal.userId,
        hitl,
      };
      ctx.decisions.push(decision);
      this.ledger.append("policy.decision", ctx.principal.agentId, {
        requestId: ctx.requestId,
        tool: toolName,
        allowed: true,
        policyId: "ALLOW",
        hitl: hitl ?? null,
        actor: ctx.principal.userId,
        tenantId: ctx.principal.tenantId,
      });
      return decision;
    };

    const tool = this.registry.get(toolName);
    if (!tool) return deny("TOOL-UNKNOWN", "tool not registered");

    const parsed = tool.schema.safeParse(args);
    if (!parsed.success) {
      const first = parsed.error.issues[0];
      return deny("TOOL-SCHEMA", `args failed schema: ${first?.path.join(".") || "(root)"} ${first?.message}`);
    }

    // Rate limit: sliding one-minute window per (agent, tool).
    const bucketKey = `${ctx.principal.agentId}::${toolName}`;
    const nowMs = Date.now();
    const window = (this.rateBuckets.get(bucketKey) ?? []).filter((t) => nowMs - t < 60_000);
    if (window.length >= tool.rateLimitPerMinute) {
      return deny("RATE-01", `rate limit of ${tool.rateLimitPerMinute}/min exceeded for ${toolName}`);
    }
    window.push(nowMs);
    this.rateBuckets.set(bucketKey, window);

    // Role permissions (the human's baseline).
    const missingPermission = tool.requiredPermissions.find((p) => !can(ctx.principal.role, p));
    if (missingPermission) return deny("IAM-01", `role ${ctx.principal.role} lacks permission ${missingPermission}`);

    // Token scopes (what this agent may do FOR this human, this request).
    const missingScope = tool.requiredScopes.find((s) => !ctx.principal.claims.scopes.includes(s));
    if (missingScope) return deny("IAM-02", `token lacks scope ${missingScope}`);

    if (tool.mutating && !idempotencyKey) {
      return deny("IDEM-01", "mutating tool requires an idempotency key");
    }

    if (tool.mutating) {
      const tier = hitlTierFor({
        mutating: true,
        amountUsd: tool.amountUsd?.(args),
        refundCapUsd: this.config.refundCapUsd,
        bulk: tool.bulk,
      });
      if (tier === "T1") {
        this.ledger.append("hitl.notification", ctx.principal.agentId, {
          requestId: ctx.requestId,
          tool: toolName,
          tier,
          note: "executed automatically; post-hoc notification sent",
        });
        return allow({ tier });
      }
      if (tier === "T2" || tier === "T3") {
        const request: ApprovalRequest = {
          requestId: ctx.requestId,
          tool: toolName,
          tier,
          amountUsd: tool.amountUsd?.(args),
          orderId: typeof args.orderId === "string" ? args.orderId : undefined,
          requestedBy: ctx.principal.userId,
          tenantId: ctx.principal.tenantId,
        };
        this.ledger.append("hitl.requested", ctx.principal.agentId, { requestId: ctx.requestId, tool: toolName, tier });
        const verdict: ApprovalVerdict = await this.approvalResolver(request);
        this.ledger.append(verdict.approved ? "hitl.approved" : "hitl.denied", verdict.approver, {
          requestId: ctx.requestId,
          tool: toolName,
          tier,
          reason: verdict.reason,
        });
        if (!verdict.approved) {
          return deny("HITL-02", `T${tier.slice(1)} approval denied by ${verdict.approver}: ${verdict.reason}`);
        }
        return allow({ tier, approver: verdict.approver, approvalReason: verdict.reason });
      }
    }

    return allow();
  }

  /** Authorize, then execute, with idempotent replay for mutating tools. */
  async execute(ctx: ToolContext, toolName: string, args: Record<string, unknown>, idempotencyKey?: string): Promise<ExecuteOutcome> {
    const decision = await this.authorize(ctx, toolName, args, idempotencyKey);
    if (!decision.allowed) {
      return { ok: false, decision, error: decision.reason, code: decision.policyId };
    }
    const tool = this.registry.get(toolName)!;

    const idemKey = tool.mutating ? `${ctx.principal.tenantId}::${idempotencyKey}` : undefined;
    if (idemKey && this.idempotency.has(idemKey)) {
      const prior = this.idempotency.get(idemKey)!;
      this.ledger.append("tool.replay", ctx.principal.agentId, {
        requestId: ctx.requestId,
        tool: toolName,
        idempotencyKey,
        originalReceipt: prior.result ?? null,
      });
      return { ...prior, decision, idempotentReplay: true };
    }

    this.ledger.append("tool.invoked", ctx.principal.agentId, {
      requestId: ctx.requestId,
      tool: toolName,
      args: args, // args are schema-validated and contain no credentials
    });
    const result = await tool.run(args, ctx);
    this.ledger.append(result.ok ? "tool.result" : "tool.error", ctx.principal.agentId, {
      requestId: ctx.requestId,
      tool: toolName,
      ok: result.ok,
      code: result.code ?? null,
    });

    const outcome: ExecuteOutcome = { ok: result.ok, decision, result: result.result, error: result.error, code: result.code };

    // Settle mutating side effects here, where the idempotency record lives.
    if (result.ok && tool.mutating && idemKey) {
      const orderId = String(args.orderId);
      const orderNum = orderId.replace("ORD-", "");
      const seq = (this.receiptCounter.get(orderId) ?? 0) + 1;
      this.receiptCounter.set(orderId, seq);
      const receipt: SettledRefund = {
        refundId: `RF-${orderNum}-${String.fromCharCode(64 + seq)}`,
        orderId,
        amountUsd: Number(args.amountUsd),
        tenantId: ctx.principal.tenantId,
        settledAt: new Date().toISOString(),
      };
      this.settledRefunds.push(receipt);
      outcome.result = { ...((result.result as object) ?? {}), receipt };
      this.ledger.append("refund.settled", ctx.principal.agentId, {
        requestId: ctx.requestId,
        refundId: receipt.refundId,
        orderId,
        amountUsd: receipt.amountUsd,
      });
    }

    if (idemKey) this.idempotency.set(idemKey, outcome);
    return outcome;
  }
}
