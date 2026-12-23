/**
 * Intent classification and model routing.
 *
 * WHY ROUTE
 * ---------
 * Sending "where is my package?" to a frontier reasoning model is like taking
 * a cargo plane to buy milk. A tuned router cuts inference spend by 60-80% with
 * negligible quality loss because most enterprise traffic is simple (book
 * Chapter 4). Routing decisions must be *explainable*: every decision carries a
 * reason string that lands in the trace, so cost dashboards can answer "why did
 * this request use the expensive model?".
 *
 * WHY RULES FIRST
 * ---------------
 * A production router is often a small classifier or even an LLM call itself.
 * We use transparent keyword rules so tutorial output is deterministic. The
 * `RouteDecision` shape is what matters: swap the internals, keep the contract.
 */
import type { ModelAdapter, ModelTier } from "./model.js";

export type Intent = "order_status" | "refund" | "policy_question" | "complex";

export interface RouteDecision {
  tier: ModelTier;
  model: string;
  intent: Intent;
  reason: string;
  maxTokens: number;
}

const INTENT_RULES: Array<{ intent: Intent; pattern: RegExp; tier: ModelTier; reason: string }> = [
  {
    intent: "order_status",
    pattern: /order|package|delivery|track|shipment|where is/i,
    tier: "nano",
    reason: "lookup-shaped question; small model suffices",
  },
  {
    intent: "refund",
    pattern: /refund|money back|reimburse|credit me/i,
    tier: "nano",
    reason: "refund intent; deterministic rules do the deciding, not the model",
  },
  {
    intent: "policy_question",
    pattern: /policy|eligib|terms|coverage|runbook|procedure/i,
    tier: "nano",
    reason: "retrieval-shaped question; grounding comes from the index, not model size",
  },
];

export class ModelRouter {
  constructor(
    private readonly adapters: Record<ModelTier, ModelAdapter>,
    private readonly defaultMaxTokens = 512,
  ) {}

  classify(text: string): Intent {
    for (const rule of INTENT_RULES) {
      if (rule.pattern.test(text)) return rule.intent;
    }
    // Anything ambiguous, multi-part, or unfamiliar goes to the big model.
    return "complex";
  }

  route(text: string): RouteDecision {
    const intent = this.classify(text);
    if (intent === "complex") {
      return {
        tier: "frontier",
        model: this.adapters.frontier.id,
        intent,
        reason: "no simple intent matched; reserving reasoning model",
        maxTokens: this.defaultMaxTokens * 2,
      };
    }
    const rule = INTENT_RULES.find((r) => r.intent === intent)!;
    return {
      tier: rule.tier,
      model: this.adapters[rule.tier].id,
      intent,
      reason: rule.reason,
      maxTokens: this.defaultMaxTokens,
    };
  }
}
