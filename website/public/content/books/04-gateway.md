# Chapter 4 — The AI Gateway: Routing, Caching, and Resilience

Models get faster, cheaper, and smarter every quarter. Hardcoding a flagship frontier model into every call path is both financially wasteful and operationally fragile: the pace of model releases makes any single-vendor dependency a strategic liability. Mature teams therefore place a lightweight **AI gateway** — a routing and abstraction layer — between application logic and model providers. This chapter covers what a production gateway does, why each responsibility earns its place, and how the companion implementation prices, routes, and caches a real request down to six decimal places of auditable cost.

## The Four Questions

| Question | Short answer |
| --- | --- |
| What is an AI gateway? | The single door between your application and model providers: routing, semantic caching, resilience, vendor decoupling, shadow evaluation, and per-call budget enforcement. |
| Why does it matter? | Because a tuned router cuts inference spend by 60–80%, caches answer a third of support traffic at zero token cost, and turns "switching models" from a quarter-long migration into a config change. |
| When do you need one? | Before your second application touches a model — and before the first one receives production traffic. |
| How does it work? | Every request carries metadata (tenant, cost center, budgets); the gateway classifies intent, picks the cheapest sufficient tier, serves repeats from a tenant-scoped cache, fails over on provider trouble, and attaches cost to every response. |

## What the Gateway Does

A production gateway carries six responsibilities, and the first four are the classic set:

1. **Cost/latency tiering.** Route simple classification, intent detection, or JSON extraction to small, fast, low-cost models, reserving expensive reasoning models for complex, multi-step synthesis. A well-tuned router can often cut inference spend by 60–80% with negligible quality loss — most enterprise traffic is simple.
2. **Semantic caching.** Serve identical or semantically equivalent high-frequency queries directly from cache at zero token cost and millisecond latency. In support and FAQ workloads, hit rates of 30–50% are common. Cache governance matters as much as the cache: entries must respect the same access controls as fresh retrieval, and must invalidate when underlying documents change.
3. **Resilience and failover.** Shift traffic to a backup provider or region when a primary endpoint suffers latency spikes or rate-limit outages — with prompt compatibility pre-validated across providers. Failover must be rehearsed: run game-days where the primary is disabled and verify the fallback passes the evaluation suite, not just the smoke test.
4. **Vendor decoupling.** Standardize prompt templates, telemetry, and tool schemas so teams can run shadow A/B tests on new models and migrate without rewriting application code. The abstraction layer turns "switching models" from a quarter-long migration into a configuration change.

Two more responsibilities separate a real gateway from a proxy with branding:

5. **Shadow evaluation and canary rollout.** Route a mirror of production traffic — or a sampled fraction — to candidate models and score it offline against the golden suite before any live cutover. New models earn production traffic through evidence.
6. **Per-call metadata and budget enforcement.** Attach cost center, user tier, and max-latency/max-token budgets to every request, so spend attribution and runaway protection are enforced at the gateway rather than hoped for in application code.

![The nine-stage gateway pipeline: auth, validate, input guard, cache, route, agent loop, output guard, restore, evidence — fail closed at every stage.](assets/d04-gateway.png)

## Why It Matters: Cost You Can Defend to a CFO

The gateway is where cost becomes an engineering quantity rather than an invoice surprise. Every request that passes through the companion implementation exits with a price computed from published per-million-token rates — $0.40 in / $1.60 out per million for the small tier, $8.00 in / $24.00 out for the frontier tier (sample figures, chosen to be realistic for their classes). A simple order-status question that consumes roughly 200 tokens costs a fraction of a cent, and the number lands in the evidence ledger alongside the answer. Multiply by a month of traffic and you have spend per feature, per team, per model; add Chapter 8's cost ceilings per golden case and you have a regression suite for unit economics.

The discipline that turns these numbers into strategy is the pair of metrics from Chapter 1: **cost per successfully resolved outcome** and **cost per fully loaded attempt**. The router's tiering decision, the cache's hit rate, and the failover policy all become arguable in business terms once every response carries its own price. And the second denominator exposes waste: the gap between cost-per-attempt and cost-per-resolution is retries, dead ends, and escalations that resolve nothing — the exact traffic a semantic cache and a better router exist to eliminate.

## When to Route — and When Not To

Route by intent whenever your traffic has a simple majority: support, search, classification, extraction — the shape of most enterprise workloads. Skip elaborate routing when every request is genuinely hard (a research assistant, a code migration tool): tier everything and keep the gateway for caching, decoupling, and budget enforcement only. And be honest about the router's own failure mode: **misrouting a hard question to a small model costs quality**, while over-routing to the frontier model costs money. When in doubt, escalate the tier — then measure with the golden suite and tune the rules with evidence. A router that is never audited against outcomes is just a coin flip with extra latency.

## How It Works in Practice: One Request, Priced and Cached

Watch the pipeline in miniature. A message arrives with an on-behalf-of token; the gateway verifies the signature and reads identity from the token, never from the request body. The text is guard-checked, then looked up in the **tenant-scoped cache** — a cache whose keys are partitioned by tenant id, so the same normalized question in a different tenant is guaranteed a miss. Isolation by construction, not by convention: there is no code path that can fetch another tenant's entry, because the key space itself cannot produce one. This is the fix for the "cross-customer context bleed" incident from the case study — a shared, long-lived conversation cache that surfaced one customer's order details in another's session is a data breach wearing a performance feature's clothing.

On a miss, the router classifies intent with transparent keyword rules — order-status, refund, policy question, or complex — and maps each intent to a tier with a *reason string* ("lookup-shaped question; small model suffices") that rides into the trace, so cost dashboards can answer "why did this request use the expensive model?" without archaeology. Ambiguity is deliberately expensive: unmatched traffic goes to the frontier tier, because misrouting hard questions costs quality while over-routing costs money. The model responds; tokens in and out are counted; cost is computed and attached; the answer is cached (pre-restore, so cached entries never embed identifiers the restore step would re-insert for whoever reads them next); and the evidence ledger records the whole trip.

```text
cost_per_request = (tokens_in × rate_in + tokens_out × rate_out) / 1_000_000
```

The demo run of the reference implementation shows the shape of the numbers: an order-status answer at a fraction of a cent, its identical twin served from cache at $0.000000 in zero milliseconds, and a deliberately ambiguous message routed to the frontier tier at roughly ten times the cost — all visible, all auditable. Resilience rounds out the picture: when a provider degrades, failover shifts traffic to a pre-validated fallback, and the game-day discipline (disable the primary; verify the fallback passes the golden suite, not just the smoke test) is what turns failover from a slide in a deck into a muscle.

:::callout FIELD NOTE
Cache governance is three rules long: the tenant (or user, for private data) is part of the key; entries invalidate when the underlying sources change; and empty or degraded answers are never cached. An outage reply that becomes cached "truth" for the next five minutes is a self-inflicted wound no team needs.
:::

## Key Concepts

- **Six responsibilities**: tiering, semantic caching, failover, vendor decoupling, shadow evaluation, and per-call budget enforcement — the last two separate real gateways from branded proxies.
- **Every response carries its own price**: published rates, per-call cost computation, and spend attribution at the gateway make unit economics arguable in business terms.
- **Tenant-scoped caching is isolation by construction**: the key space itself cannot leak across tenants; cached answers obey the same access rules as fresh retrieval.
- **Explainable routing**: intent → tier with a reason string, ambiguity escalating to the frontier tier, and the golden suite auditing the rules.
- **Failover is a rehearsed muscle**: game-days where the primary dies and the fallback must pass the evaluation suite.
