# Chapter 2 — The Five-Layer Enterprise AI Stack

Good architecture is not bureaucratic overhead; it is the risk-management foundation that gives an AI product longevity, scalability, and defensibility. Teams that rush to production without it end up with brittle "prompt-and-API" spaghetti — thousands of lines of glue code tightly coupled to one vendor's model quirks. This chapter lays out the five-layer reference stack that the rest of the book (and the companion tutorials) will populate with concrete, running code. The stack is vendor-neutral on purpose: you should be able to swap the model provider, the vector database, or the orchestration framework without rewriting the layers above.

## The Four Questions

| Question | Short answer |
| --- | --- |
| What is the five-layer stack? | A reference architecture that separates workflow/UX, security/observability, orchestration, data/context, and infrastructure/models into decoupled layers with contracts between them. |
| Why does it matter? | Because decoupling is what makes the stack survivable across model generations: a change at one layer must not force rewrites at the layers above it. |
| When should you adopt it? | From the first pilot that anyone besides its author has touched; retrofitting layer boundaries onto a deployed system is dramatically more expensive. |
| How does it work in practice? | Each layer exposes typed interfaces, carries its own acceptance tests, and hosts the cross-cutting threads — evaluation, identity, cost — with named owners. |

## What the Stack Is

Think of the enterprise AI system as five decoupled layers, each with a single responsibility, plus three threads woven through all of them. The table below is the map for the whole book: every subsequent chapter is either a layer deep-dive or a cross-cutting thread.

| Layer | Core responsibility | Key components |
| --- | --- | --- |
| 5 · Workflow & UX | Human interaction, trust signals, exception handling | inline citations, confidence indicators, feedback loops, human-in-the-loop approval queues |
| 4 · Security & Observability | Runtime protection, governance, cost/quality visibility | guardrails, PII redaction, RBAC enforcement, distributed tracing, immutable audit logs, token/latency budgets |
| 3 · Orchestration & Guardrails | Control flow, reliability, deterministic boundaries | state machines, typed tool-calling contracts, schema validators, model router/gateway, semantic cache, fallback logic |
| 2 · Data & Context | Proprietary knowledge, retrieval accuracy | layout-aware ingestion, freshness sync, hybrid search, rerankers, metadata and RBAC tagging |
| 1 · Infrastructure & Models | Compute, probabilistic reasoning engines | frontier APIs, open-weight self-hosted models, embedding models, zero-data-retention endpoints |

![The five-layer stack with three cross-cutting threads: evaluation, identity, and cost — each with a named owner.](assets/d02-stack.png)

### The layers are decoupled by contract

The layering is deliberately decoupled: a change in Layer 1 (a new model) should not force rewrites in Layer 5 (workflow UX), and a policy change in Layer 3 (a new refund cap) should not require re-indexing Layer 2. Decoupling is what makes the stack survivable across model generations. In the companion reference implementation, the contract between Layer 1 and everything above it is a five-field interface — model adapters expose `complete(messages) → text + token counts` and nothing else. When the mock model is swapped for a real provider, no other file changes. That is what "decoupled by contract" means in practice: not a diagram adjective, but an import statement that stays stable.

### The threads are not layers

Three concerns run through every layer and must never be assigned to a single one. **Evaluation** touches ingestion quality, routing quality, answer quality, and UX trust signals — Chapter 8 gives it a dedicated harness precisely so it does not fall between layers. **Identity** rides every request from the first token of authentication to the last line of the audit log — Chapter 7 follows it the whole way. **Cost** is attached per call at the gateway, not computed retroactively from a monthly invoice — Chapter 4 makes every response carry its own price tag. The most common organizational failure is the "whose problem is prompt injection?" conversation, where the question bounces between the orchestration team (Layer 3) and the security team (Layer 4) until it dies of embarrassment. Assign each thread an owner, in writing, on day one.

## Why It Matters: Layer-Level Acceptance Tests

Interfaces between layers are contracts, and contracts have tests. Each layer should ship with its own definition of done:

- **Layer 2** ships with freshness SLOs (how stale may the index be before it is degraded?) and citation-quality metrics.
- **Layer 3** ships with schema-validation coverage and retry budgets — every tool call is a contract with blast-radius limits.
- **Layer 4** ships with injection-canary results and audit-completeness checks.
- **Layer 5** ships with a trust-UX review: citations visible, uncertainty communicated, escalation obvious.

This is also where trust-zone thinking enters the picture. Mature reference architectures divide the deployment into zones — public edge, identity, AI gateway, orchestration, tools, models, retrieval, data, egress, observability, management — connected by named conduits with explicit controls. The zones matter because they let you reason about **trust boundaries**: which components may talk to which, with what credentials, and what happens when one zone is assumed compromised. The companion implementation keeps this idea in miniature: retrieved content is *untrusted* even though your own system fetched it, and the agent runtime is *semi-trusted* even though you wrote it. Those assumptions drive half the security design in Chapters 6 and 7.

### Build, buy, or extend — per layer

Engineering capacity is finite, and the stack gives you a rubric for spending it. **Build** what is your moat: proprietary data pipelines, domain workflows, evaluation suites, core UX. **Extend** (configure) what preserves flexibility without reinventing plumbing: orchestration frameworks, agent runtimes, enterprise retrieval connectors. **Buy** commodities: base models, observability platforms, vector databases, PII-redaction gateways. The default failure mode is inverted — teams build commodity infrastructure while under-investing in the evaluation suites and domain logic that are actually defensible. Two refinements: the eval suite is the single most under-rated build item (it is the only artifact that makes every future model upgrade safe), and the boundary migrates over time, so re-run the build/buy review every two quarters rather than letting yesterday's architecture fossilize.

## When to Use the Stack — and When Not To

Use the full stack for any system that touches customers, money, or regulated data — which is to say, for anything that wants to stay deployed. A weekend prototype can compress all five layers into one script, and should; the stack earns its keep the moment a second engineer, a second use case, or a first auditor arrives. The anti-pattern to avoid is the opposite error as well: do not let the stack become a religion. If a layer adds no contract you can test and no boundary you can defend, merge it. The stack is a tool for reasoning about change and trust, not a taxonomy to enforce for its own sake.

## How It Works in Practice: Mapping Meridian Mutual to the Stack

The running case study makes the stack concrete. **Layer 1** holds two model tiers — a small, fast, inexpensive model for classification and lookups and a frontier model for complex synthesis — behind one adapter interface. **Layer 2** holds the order database and the policy document corpus, each record tagged with department and classification so retrieval can enforce role access before matching. **Layer 3** is the gateway proper: intent routing, the tenant-scoped cache, the state-machine agent loop, and the tool broker with its decision chain. **Layer 4** is the guardrails pipeline, the on-behalf-of identity model, and the hash-chained evidence ledger. **Layer 5** is the support agent's console: answers with citations, escalation queues with pre-filled summaries, and one-click "why did it say that?" views.

Walk a single request through the stack — "Where is my order ORD-1042?" — and watch the layers cooperate. The gateway authenticates the support agent's token (Layer 4), checks the tenant-scoped cache (Layer 3), classifies the intent as an order-status lookup and routes it to the small model (Layers 3 and 1), authorizes the order-lookup tool call through role, scope, and tenant checks (Layer 3 broker over Layer 2 data), redacts the personal email embedded in the order record before the model sees it (Layer 4 over Layer 2), and returns a cited answer whose cost, latency, and decision trail were recorded at every step (Layer 5 over Layer 4). One question, five layers, zero drama — and when the injection attempts arrive, the same layering is what turns them into logged, refused, evidenced non-events. The chapters that follow now descend the stack one layer at a time, starting with the one that makes everything above it safe: deterministic boundaries around a probabilistic engine.

## Key Concepts

- **Five layers, five contracts**: workflow/UX, security/observability, orchestration, data/context, infrastructure/models — decoupled so a change below never forces rewrites above.
- **Three threads, named owners**: evaluation, identity, and cost cut across every layer; unowned threads die in org-chart ping-pong.
- **Layer-level acceptance tests** make "done" objective per layer, from freshness SLOs to injection canaries to trust-UX review.
- **Build the moat, buy the commodity** — and re-visit the boundary every two quarters as markets mature.
- **Trust zones** turn "is this component safe?" into "what may it talk to, with what credentials, and what if it is compromised?"
