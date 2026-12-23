<!-- BTM-TUTORIAL part-02 -->

# Part 2 — Model Adapters, Routing, and the Tenant Cache

> **Status:** Completed [Parts 0–1] | Active: [Part 2] | Next: [Part 3]
>
> **Series:** Beyond the Model — Engineering Tutorials · **Stack:** TypeScript 5.x on Node.js 22 LTS
> **Companion:** Main Book chapters 2 and 4 · Workbook Lab 4

This part gives the gateway its pulse. We build the three modules that decide
**which model answers**, **how much it costs**, and **whether we need a model
at all**:

- `src/model.ts` — the `ModelAdapter` interface and a scripted, deterministic
  `MockModel` with two tiers (`nano`, `frontier`).
- `src/router.ts` — intent classification and cost-tiered routing with an
  explainable `reason` attached to every decision.
- `src/cache.ts` — a tenant-scoped answer cache that turns 2-second answers
  into 1-millisecond lookups *without* letting tenants share answers.

The mock model is the series' most important teaching device: because it is
deterministic, the "expected output" blocks in every later part are *exact*,
and Part 8's evals measure plumbing — not sampling luck.

---

## 1. The Target

By the end of this part:

- a `ModelRequest` goes in, a `ModelResponse` with token counts comes out,
  through an interface no vendor SDK can contaminate;
- the router sends `order_status`-shaped text to `nano` and ambiguous text to
  `frontier`, and prints *why*;
- identical questions in the same tenant hit the cache; the same question in a
  different tenant never does;
- a scratch harness prints a routing + cache stats table like the one in the
  verification section.

## 2. The Concept

### What
A **model adapter** is a thin interface (`complete(messages) → text + token
counts`) that every model call goes through. A **router** maps each request to
a model tier by intent. A **semantic cache** serves repeat (or
semantically-equal) questions from memory.

### Why
Send "where is my package?" to a frontier reasoning model and you have taken a
cargo plane to buy milk. Mature gateways report **60–80% inference savings**
from tiering alone, and **30–50% cache hit rates** on support traffic — with
negligible quality loss, because most enterprise traffic is simple and
repetitive. Meanwhile the adapter wall means "switch provider" is a config
change, not a quarter-long migration. And the cache key *must* embed the
tenant: a shared cache is the agentic equivalent of the "cross-customer
context bleed" incident from the book's case study.

### When (and when not)
Route by intent whenever your traffic has a simple majority — support, search,
classification. Don't bother routing a research chatbot where every request is
genuinely hard; tier everything and keep the router for failover only. Cache
answers whose staleness has a defined TTL and whose access rules are
tenant-safe; never cache per-user confidential answers in a shared key space.

### How (analogy)
The adapter is a universal power socket: appliances (application code) don't
care which power plant (provider) feeds the wall. The router is a hospital
triage nurse: most patients go to the clinic; only the scary ones see the
surgeon — and the nurse writes down *why* they made the call. The cache is the
clinic's poster board: answers everyone in *this building* keeps asking are
already on the wall — but never posters from the building next door.

## 3. The Implementation

### 3.1 The adapter wall — `tutorials/sentinel-gateway/src/model.ts`

```ts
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
```

Read the file with three questions in mind:

1. **Where is vendor knowledge allowed to live?** Only inside an adapter. The
   `ModelAdapter` interface is five fields and one method; a production
   OpenAI-compatible adapter is ~40 lines of `fetch` behind it.
2. **Where do token counts come from?** Every adapter reports `tokensIn` /
   `tokensOut` per call. The gateway (Part 6) turns them into dollars with a
   published rate table; Part 8's evals put cost ceilings on golden cases.
3. **How does the mock decide what to say?** Two phases. If the last message
   is a *tool observation*, it's the observe phase (Part 5 wires this). If it
   ends with the user scenario, it's the plan phase: the mock reads a scenario
   marker like `[[S2:refund-small]]` and emits the next scripted proposal.
   Deterministic in, deterministic out.

The `Proposal` JSON (`tool_call` / `final_answer` / `escalate`) is the
contract the agent loop (Part 6) parses and validates. The model proposes;
the system disposes.

### 3.2 Triage — `tutorials/sentinel-gateway/src/router.ts`

```ts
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
```

Design notes:

- **Rules before models.** A production router may be a small classifier, but
  transparent keyword rules keep the tutorial deterministic and make every
  decision *explainable*: each `RouteDecision` carries a `reason` string that
  later lands in traces and cost dashboards.
- **Ambiguity is expensive on purpose.** Anything unmatched is `complex` →
  frontier. Misrouting a hard question to a small model costs quality;
  over-routing to frontier costs money. When in doubt, escalate the tier —
  then measure (Part 8) and tune.
- **Budgets ride with the route.** `maxTokens` is part of the decision, so a
  runaway generation cannot silently exceed the tier's allowance.

### 3.3 The tenant wall — `tutorials/sentinel-gateway/src/cache.ts`

```ts
/**
 * Tenant-scoped answer cache.
 *
 * WHY CACHE
 *---------
 * High-frequency questions ("where is my order?") do not need a model call at
 * all. A gateway-level cache turns a 2-second, $0.02 call into a 1-millisecond,
 * $0.00 lookup (book Chapter 4). At 30-50% hit rates on support traffic this
 * alone transforms unit economics.
 *
 * WHY TENANT IN THE KEY
 * ---------------------
 * Session and tenant isolation must be enforced *in the cache*, not just in
 * retrieval. If tenant A and tenant B ask the same question, they must NOT
 * share an entry: cached answers can leak context the way a shared conversation
 * buffer would (the "cross-customer context bleed" incident from the book's
 * case study). The key therefore embeds the tenant id.
 *
 * WHY NORMALIZE
 * -------------
 * Real semantic caches embed the text and do nearest-neighbour lookup. For a
 * deterministic tutorial we normalize (lowercase, collapse whitespace, strip
 * punctuation) so "Where is my order ORD-1042?!" and "where is my order
 * ord-1042" hit the same entry. The comments show where embeddings would slot
 * in.
 */
export interface CacheEntry {
  answer: string;
  model: string;
  createdAt: number;
  expiresAt: number;
}

export interface CacheStats {
  hits: number;
  misses: number;
}

export class TenantCache {
  private readonly entries = new Map<string, CacheEntry>();
  readonly stats: CacheStats = { hits: 0, misses: 0 };

  constructor(private readonly defaultTtlSeconds: number = 300) {}

  /** Deterministic text normalization. Swap in an embedding + ANN for real semantics. */
  static normalize(text: string): string {
    return text
      .toLowerCase()
      .replace(/[^\p{L}\p{N}\s-]/gu, " ")
      .replace(/\s+/g, " ")
      .trim();
  }

  private key(tenantId: string, text: string): string {
    // Tenant id first: isolation by construction, not by convention.
    return `${tenantId}::${TenantCache.normalize(text)}`;
  }

  get(tenantId: string, text: string, now: number = Date.now()): CacheEntry | undefined {
    const k = this.key(tenantId, text);
    const entry = this.entries.get(k);
    if (!entry) {
      this.stats.misses += 1;
      return undefined;
    }
    if (entry.expiresAt <= now) {
      // Lazy TTL eviction: delete on read so the map cannot grow unbounded.
      this.entries.delete(k);
      this.stats.misses += 1;
      return undefined;
    }
    this.stats.hits += 1;
    return entry;
  }

  set(tenantId: string, text: string, answer: string, model: string, ttlSeconds = this.defaultTtlSeconds, now: number = Date.now()): void {
    // Never cache an empty answer: an outage reply must not become "truth".
    if (!answer.trim()) return;
    this.entries.set(this.key(tenantId, text), {
      answer,
      model,
      createdAt: now,
      expiresAt: now + ttlSeconds * 1000,
    });
  }

  invalidateTenant(tenantId: string): number {
    let removed = 0;
    for (const k of this.entries.keys()) {
      if (k.startsWith(`${tenantId}::`)) {
        this.entries.delete(k);
        removed += 1;
      }
    }
    return removed;
  }
}
```

Three decisions to internalize:

- **Tenant id first in the key.** Isolation by *construction*, not by
  convention: there is no code path that can fetch another tenant's entry
  because the key space itself is partitioned.
- **Normalization before embedding.** We lowercase, strip punctuation, and
  collapse whitespace so "Where is my order ORD-1042?!" equals
  "where is my order ord-1042". The comment in the file marks exactly where a
  real semantic cache (embedding + nearest-neighbour) would slot in.
- **Never cache emptiness.** An outage's fallback text must not become the
  cached "truth" for the next five minutes: `set` silently rejects blank
  answers. TTL eviction is lazy (on read) to keep the map bounded without a
  background sweeper.

## 4. The Verification

Build a scratch harness `src/routing-lab.ts`:

```ts
import { MockModel, type ModelAdapter, type ModelTier } from "./model.js";
import { ModelRouter } from "./router.js";
import { TenantCache } from "./cache.js";

const adapters: Record<ModelTier, ModelAdapter> = {
  nano: new MockModel("nano"),
  frontier: new MockModel("frontier"),
};
const router = new ModelRouter(adapters);

const samples = [
  "Where is my order ORD-1042?",
  "I want my money back for ORD-2077",
  "What does the refund policy say about windows?",
  "Please compare my three delayed shipments, draft a complaint, and estimate compensation across all of them",
];

for (const text of samples) {
  const d = router.route(text);
  console.log(`${d.tier.padEnd(8)} ${d.intent.padEnd(15)} ${d.reason}`);
}

const cache = new TenantCache(300);
cache.set("tenant-acme", "Where is my order ORD-1042?!", "cached answer", "nano");
console.log("acme hit : ", cache.get("tenant-acme", "where is my order ord-1042") !== undefined);
console.log("globex hit:", cache.get("tenant-globex", "Where is my order ORD-1042?!") !== undefined);
console.log("stats    : ", cache.stats);
```

Run it:

```bash
npx tsx src/routing-lab.ts
```

Expected:

```text
nano     order_status    lookup-shaped question; small model suffices
nano     refund          refund intent; deterministic rules do the deciding, not the model
nano     policy_question retrieval-shaped question; grounding comes from the index, not model size
frontier complex          no simple intent matched; reserving reasoning model
acme hit :  true
globex hit: false
stats    :  { hits: 1, misses: 1 }
```

Then confirm the scripted model is deterministic — run the same call twice:

```bash
npx tsx -e 'import { MockModel } from "./src/model.js";
const m = new MockModel("nano");
const out = await m.complete({ messages: [{ role: "user", content: "[[S1:order-status]]" }] });
console.log(out.model, out.tier, out.tokensIn, out.tokensOut);
console.log(JSON.parse(out.text).proposal === "tool_call");'
```

Expected (twice in a row, byte-identical):

```text
meridian-nano-2 nano 8 9
true
```

**Troubleshooting**

- Router sends everything to `frontier` → your sample sentences don't match
  the rule regexes; log `router.classify(text)` and check each rule in
  `INTENT_RULES` one by one.
- Cache "hit" across tenants → you normalized *after* building the key, or
  dropped the tenant prefix; the key must literally start with the tenant id.
- Token counts differ between runs → you added a timestamp or random field to
  a message; determinism is a property you protect, not a default.

---

## Deep Dive & Reference

### Cost model used across the series

Published per-million-token rates make every decision auditable:

| Tier | Model (sample data) | Input $/1M tok | Output $/1M tok | Typical use |
| --- | --- | --- | --- | --- |
| `nano` | `meridian-nano-2` | 0.40 | 1.60 | classification, lookups, simple answers |
| `frontier` | `meridian-frontier-9` | 8.00 | 24.00 | multi-part reasoning, drafting |

The gateway computes `costUsd = (tokensIn·rateIn + tokensOut·rateOut) / 1e6`
per request (Part 6), and Part 8's golden cases put ceilings like
`maxCostUsd: 0.0005` on simple answers. When a "cheaper" model raises
escalations, this is the arithmetic that exposes it — cost **per resolved
outcome**, not cost per token.

### Routing strategy trade-offs

| Strategy | Savings | Risk | Best for |
| --- | --- | --- | --- |
| Everything frontier | none | cost explosion | prototypes |
| **Rules by intent (this part)** | 60–80% | misroutes novel phrasings | support-shaped traffic |
| Small classifier | similar, handles phrasing drift | needs labeled data + monitoring | >10k req/day |
| LLM-based router | best accuracy | adds latency + its own cost | high mixed traffic |

### Cache governance checklist

- [ ] Tenant id (or user id for private data) is part of the key.
- [ ] TTL matches the freshness each answer's sources guarantee.
- [ ] Underlying-source changes can invalidate entries
      (`invalidateTenant` exists for exactly this).
- [ ] Cache hits and misses are counted and dashboards show hit rate.
- [ ] Empty/degraded answers are never cached.
- [ ] Cached answers obey the same access controls as fresh retrieval.

## What's next

Part 3 builds the guardrails pipeline — policies with apply points, cheap
detectors first (regex, entropy, Luhn, IBAN mod-97), and reversible
redaction, plus an honest section on what pattern matching cannot stop.

> **Navigation:** [← Part 1](./part-01-project-setup.md) ·
> [Part 3 · Guardrails →](./part-03-guardrails.md)
