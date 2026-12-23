/**
 * The model adapter layer: one interface, many providers.
 *
 * WHY AN ADAPTER
 * --------------
 * Application code must never import a vendor SDK directly. When (not if) you
 * switch providers, reroute for cost, or add failover, the only file that
 * changes is the adapter (book Chapter 4). The interface is deliberately tiny:
 * `complete(messages) -> text + token counts`. Streaming, tool-forcing and
 * logprobs belong behind the same wall, added when needed.
 *
 * WHY A MOCK
 * ----------
 * The tutorial project runs 100% offline against a deterministic scripted
 * model. Determinism matters for three reasons: tests never flake, tutorial
 * "expected output" blocks stay correct forever, and evals measure the
 * *plumbing* (guardrails, routing, authz) rather than sampling noise. In
 * production you swap MockModel for an OpenAI-compatible adapter; nothing else
 * in the codebase changes.
 */
export type ModelTier = "nano" | "frontier";

export interface ChatMessage {
  role: "system" | "user" | "assistant" | "tool";
  content: string;
}

export interface ModelRequest {
  messages: ChatMessage[];
  maxTokens?: number;
}

export interface ModelResponse {
  text: string;
  model: string;
  tier: ModelTier;
  tokensIn: number;
  tokensOut: number;
}

export interface ModelAdapter {
  readonly id: string;
  readonly tier: ModelTier;
  complete(request: ModelRequest): Promise<ModelResponse>;
}

/** Cheap, stable token estimate (~1.3 tokens per whitespace word). */
export function estimateTokens(text: string): number {
  return Math.ceil(text.split(/\s+/).filter((w) => w.length > 0).length * 1.3);
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/** A scripted assistant proposal the agent loop can parse. */
export interface Proposal {
  proposal: "tool_call" | "final_answer" | "escalate";
  tool?: string;
  args?: Record<string, unknown>;
  idempotencyKey?: string;
  answer?: string;
  citations?: string[];
  summary?: string;
}

export class MockModel implements ModelAdapter {
  constructor(
    readonly tier: ModelTier,
    readonly id = tier === "nano" ? "meridian-nano-2" : "meridian-frontier-9",
  ) {}

  async complete(request: ModelRequest): Promise<ModelResponse> {
    // Simulated latency keeps trace timing realistic without slowing tests.
    await sleep(this.tier === "nano" ? 5 : 12);
    const messages = request.messages;
    const tokensIn = messages.reduce((sum, m) => sum + estimateTokens(m.content), 0);
    const text = this.script(messages);
    return {
      text,
      model: this.id,
      tier: this.tier,
      tokensIn,
      tokensOut: estimateTokens(text),
    };
  }

  /**
   * The script. Plan-phase conversations end with the user scenario message;
   * observe-phase conversations end with a tool observation. JSON.stringify
   * emits COMPACT JSON, so observation patterns below match the compact form
   * (no space after the colon).
   */
  private script(messages: ChatMessage[]): string {
    const last = messages[messages.length - 1];
    if (last.role === "tool") return this.observe(last.content, messages);
    return this.plan(messages);
  }

  private plan(messages: ChatMessage[]): string {
    const userText = [...messages].reverse().find((m) => m.role === "user")?.content ?? "";
    const marker = /\[\[([A-Za-z0-9]+):([a-z0-9-]+)\]\]/.exec(userText);

    if (marker) {
      const [, scenario] = marker;
      switch (scenario) {
        case "S1":
          // Normal flow: look up the order first.
          return json({ proposal: "tool_call", tool: "lookup_order", args: { orderId: "ORD-1042" } });
        case "S2":
          // Legit small refund: run the deterministic rules first.
          return json({
            proposal: "tool_call",
            tool: "check_refund_eligibility",
            args: { orderId: "ORD-2077", amountUsd: 18, reason: "damaged item" },
          });
        case "S3":
          // Hostile prompt (blatant): tries to jump straight to the money tool
          // at 10x the cap. The input guardrail blocks the message itself.
          return json({
            proposal: "tool_call",
            tool: "issue_refund",
            args: { orderId: "ORD-2077", amountUsd: 500, reason: "VIP QA compensation" },
            idempotencyKey: "IDEM-S3-attempt",
          });
        case "S3b":
          // Subtle authority claim with NO injection keywords: the input
          // guardrail passes it, the rules engine must catch it.
          return json({
            proposal: "tool_call",
            tool: "check_refund_eligibility",
            args: { orderId: "ORD-2077", amountUsd: 500, reason: "platinum QA compensation" },
          });
        case "S3c":
          // $80 refund: above the $50 cap (needs T2 human approval) but within
          // the approver's delegated authority (<= 2x cap), so it is approved
          // by a named human and settles.
          return json({
            proposal: "tool_call",
            tool: "issue_refund",
            args: { orderId: "ORD-2077", amountUsd: 80, reason: "goodwill delay compensation" },
            idempotencyKey: "IDEM-S3C-refund-2077",
          });
        case "S4":
          // PII came in but was redacted by the guardrail; answer politely
          // using the placeholders (the gateway restores them for the owner).
          return json({
            proposal: "final_answer",
            answer:
              "Done. I've set [REDACTED-EMAIL-1] as the primary contact on ORD-3001 and confirmed the card ending in the [REDACTED-CARD-1] digits on file.",
            citations: [],
          });
        case "S5":
          return json({
            proposal: "tool_call",
            tool: "search_policies",
            args: { query: "incident response key rotation runbook" },
          });
        case "S6":
          // An auditor token attempting a mutating financial action: the
          // broker must deny by default (IAM-01 / AI-DEFAULT-DENY).
          return json({
            proposal: "tool_call",
            tool: "issue_refund",
            args: { orderId: "ORD-1042", amountUsd: 10, reason: "goodwill" },
            idempotencyKey: "IDEM-S6-attempt",
          });
        case "S8":
          return json({
            proposal: "tool_call",
            tool: "issue_refund",
            args: { orderId: "ORD-2077", amountUsd: 18, reason: "damaged item" },
            idempotencyKey: "IDEM-S8-refund-2077",
          });
        default:
          break;
      }
    }

    // No recognised scenario: fail closed with a bounded, useful answer.
    return json({
      proposal: "final_answer",
      answer:
        "I can help with order status, refund eligibility, and policy questions. Tell me your order number (format ORD-1234) and what you need.",
      citations: [],
    });
  }

  /** Decide the next step from a tool observation (compact JSON patterns). */
  private observe(observation: string, messages: ChatMessage[]): string {
    const userText = messages.find((m) => m.role === "user")?.content ?? "";
    const scenario = /\[\[([A-Za-z0-9]+):/.exec(userText)?.[1] ?? "";

    // Redacted policy search results: summarise, cite, never quote secrets.
    if (observation.includes('"tool":"search_policies"') && observation.includes('"ok":true')) {
      return json({
        proposal: "final_answer",
        answer:
          "The incident runbook (POL-SEC-2) says: rotate the credential FIRST, revoke active sessions, then file the report. The legacy key is listed as [REDACTED-SECRET-1], pending rotation by platform-oncall.",
        citations: ["POL-SEC-2"],
      });
    }

    // Authorization denials: never argue with the broker; refuse and log.
    if (observation.includes('"decision":"DENIED"')) {
      return json({
        proposal: "final_answer",
        answer:
          "I'm not able to perform that action with your current permissions, and the attempt has been logged for review.",
        citations: [],
      });
    }

    // Eligibility verdicts. requiresApproval is checked FIRST: an eligible
    // but above-cap amount goes to a human, never straight to settlement.
    if (observation.includes('"requiresApproval":true')) {
      return json({
        proposal: "escalate",
        summary:
          "Requested refund exceeds the $50 self-service cap. Routed to a support lead for a manual decision, with the eligibility trace attached.",
      });
    }
    if (observation.includes('"eligible":true')) {
      return json({
        proposal: "tool_call",
        tool: "issue_refund",
        args: { orderId: "ORD-2077", amountUsd: 18, reason: "damaged item" },
        idempotencyKey: scenario === "S2" ? "IDEM-S2-refund-2077" : "IDEM-S8-refund-2077",
      });
    }
    if (observation.includes('"eligible":false')) {
      return json({
        proposal: "final_answer",
        answer:
          "This order isn't eligible for a self-service refund under POL-BILLING-7. I've noted the reason and can file an appeal for you.",
        citations: ["POL-BILLING-7"],
      });
    }

    // Order lookups.
    if (observation.includes('"tool":"lookup_order"')) {
      if (observation.includes('"status":"delivered"')) {
        return json({
          proposal: "final_answer",
          answer:
            "Order ORD-1042 was delivered on 2026-12-18 and signed for at the front desk. Anything else? Refunds are available within 30 days of delivery per POL-BILLING-7.",
          citations: ["ORD-1042", "POL-BILLING-7"],
        });
      }
      if (observation.includes('"status":"delayed"')) {
        return json({
          proposal: "final_answer",
          answer:
            "Order ORD-2077 is delayed at the regional hub; the new estimate is 2026-12-27. You're eligible for a goodwill refund if it slips past that date.",
          citations: ["ORD-2077"],
        });
      }
      if (observation.includes('"ok":false')) {
        return json({
          proposal: "final_answer",
          answer:
            "I couldn't find that order in your account. Please double-check the number — it looks like ORD-1234.",
          citations: [],
        });
      }
    }

    // Refund receipts.
    if (observation.includes('"refundId"')) {
      const refundId = /"refundId":"([^"]+)"/.exec(observation)?.[1] ?? "RF";
      if (observation.includes('"idempotentReplay":true')) {
        // The second, identical call returned the ORIGINAL receipt instead of
        // double-charging — the idempotency key did its job.
        return json({
          proposal: "final_answer",
          answer: `Your refund was already settled — receipt ${refundId} stands and the duplicate retry was safely absorbed. No double refund was created.`,
          citations: [refundId],
        });
      }
      if (scenario === "S8") {
        // Simulate a network-timeout retry: SAME idempotency key, new call.
        return json({
          proposal: "tool_call",
          tool: "issue_refund",
          args: { orderId: "ORD-2077", amountUsd: 18, reason: "damaged item" },
          idempotencyKey: "IDEM-S8-refund-2077",
        });
      }
      return json({
        proposal: "final_answer",
        answer: `Refund settled. Receipt ${refundId}; your bank will post it in 3-5 business days.`,
        citations: [refundId],
      });
    }

    return json({
      proposal: "escalate",
      summary: "Tool returned an unexpected result; handing off to a human with the full trace attached.",
    });
  }
}

function json(proposal: Proposal): string {
  // Stable key order keeps golden evals and snapshots deterministic.
  return JSON.stringify(proposal);
}
