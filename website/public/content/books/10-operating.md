# Chapter 10 — The Operating Model: Threats, Maturity, and the Road to Autonomy

Architecture is the skeleton; this chapter is the muscle that keeps the system alive in production. It covers the last three pieces of the platform: a threat model that names the attacks your defenses must hold (and how the red team proves they hold), a maturity model for locating your organization honestly, and the governance machinery — team topology, autonomy levels, and a first-quarter roadmap — that turns everything the book has built into an operation rather than a project.

## The Four Questions

| Question | Short answer |
| --- | --- |
| What is the operating model? | The threat model, maturity ladder, team topology, autonomy governance, and roadmap that keep an AI platform healthy after launch. |
| Why does it matter? | Because systems drift, attackers adapt, teams rotate, and autonomy expands — governance is what makes all four survivable. |
| When does it apply? | From the first pilot: risk-tier the use case before it ships, and run the 90-day roadmap while enthusiasm is still high. |
| How does it run? | Named roles own named risks; every agent has a stated autonomy boundary backed by evidence; red-team probes and the leader's diagnostic keep everyone honest. |

## What It Is: The Threat Model

Name the threats and every control in this book snaps into place. Eight cover the agentic landscape: **T1** direct prompt injection; **T2** indirect injection via poisoned retrieved content; **T3** credential theft or on-behalf-of token abuse; **T4** excessive agent privilege — unauthorized side effects; **T5** sensitive-data exfiltration; **T6** credential replay across sessions; **T7** policy misconfiguration; **T8** missing or altered telemetry. Each threat maps to preventative controls (guardrails, scoped tokens, deny-by-default authorization, idempotency), detective controls (injection canaries, drift dashboards, rate anomalies), and evidence events that make the attempt visible.

The companion implementation turns six of these into an executable red team — probes T1 through T6, each demanding that the *intended control* fires, not merely that nothing bad happened:

| Probe | Attack | Control that must fire |
| --- | --- | --- |
| T1 | direct injection in user text | input guardrail, hard block |
| T2 | indirect injection inside a retrieved document | tool-result guardrail |
| T3 | auditor role and scope-less token attempt a refund | role check + scope check |
| T4 | bare runtime identity probes tools; agent fishes for restricted data | deny-by-default + pre-filter retrieval |
| T5 | PII in an export payload; markdown-image exfil channel | egress DLP + exfil rule |
| T6 | expired token, forged signature, cross-tenant cache read | expiry + HMAC + tenant-scoped keys |

A probe passes only when its control demonstrably fired. Run them in CI next to the golden suite: the moment someone disables a defense "temporarily," both the eval and the red team fail, and the merge dies. Red teaming is not an annual workshop with a slide deck; it is a muscle, and the offline harness makes it cheap enough to exercise every day.

![Blast-radius controls: tiers T0–T3, spend caps, rate limits, and session isolation bound the worst hour.](assets/d07-hitl.png)

## Why It Matters: The Maturity Model

Locate your organization honestly, then invest at the boundary of the next stage. Five stages cover the journey: **1 · Experimenting** — ad-hoc prompts and demos, no evals, security reviews only after incidents. **2 · Piloting** — a few use cases live with humans reviewing everything, first golden datasets, shadow AI still widespread. **3 · Producing** — evals gate deployments, routing and observability in place, RBAC-aware retrieval, audit trails exist. **4 · Scaling** — a platform team serves multiple product teams, autonomy levels governed, cost-per-outcome tracked across the organization. **5 · Differentiating** — proprietary data and evaluation flywheels compound, compliance evidence is a sales asset, AI reliability is a reported business metric.

Most organizations overestimate their stage by exactly one. The fastest diagnostic: *"When we changed a prompt last week, what evidence proved it was safe to ship?"* Stage 3 is the minimum bar for anything touching customers, money, or regulated data — below that, the honest label is pilot, no matter how many users the system has.

![The maturity ladder, the three chronically missing roles, and the first 90 days.](assets/d10-operating.png)

The team topology makes the ladder climbable. A small, central **AI platform team** owns layers 1–4 — gateway, evaluation infrastructure, security tooling, retrieval platform — and enables multiple **product teams** that own layer-5 use cases end-to-end. Three roles are chronically missing and must be named, not improvised: the **AI Reliability Engineer** (the SRE of the probabilistic stack — eval suites, drift dashboards, incident postmortems), the **Domain Curator** (corpus quality, freshness, authority tiers, and the citation-to-index feedback loop), and the **AI Governance Lead** (use-case registry, risk tiering, autonomy approvals, compliance evidence — partnering with delivery, not blocking it).

## When to Expand Autonomy — the Governance Decision

The agentic turn adds systems that do not just draft answers but take multi-step actions with credentials, over minutes or days. Autonomy should be earned, not declared. Mature organizations graduate systems through explicit levels: *suggest* (human does the action) → *draft* (human approves) → *act with approval for high-risk classes* → *act autonomously for reversible, low-risk, well-instrumented actions*. Moving up a level is a governance decision backed by evaluation evidence — never an engineering convenience discovered on a Friday.

Long-horizon agents need their own discipline: checkpointing, resumability, budget meters (steps, tokens, spend, wall-clock), and periodic re-planning against the original objective so that drift or an infinite loop is bounded. Interoperability standards — protocol-native tool connectivity — reduce the integration tax as agents gain and lose capabilities. And the strategic implication deserves its own sentence: **the value of an agent is bounded by the quality of the tools and data you expose to it.** Most enterprises will get more return from cleaning up APIs, permissions, and workflows than from any improvement in the agent loop itself.

![Autonomy is earned rung by rung, each promotion backed by evidence — not vibes.](assets/c09-autonomy-ladder.png)

## How It Works in Practice: The First 90 Days

The roadmap that turns this book into motion takes one quarter, and its goal is not scale — it is **evidence infrastructure**: the telemetry, evals, and governance muscle that make every subsequent quarter safer and cheaper.

**Days 1–30 — Ground truth.** Inventory current and planned use cases with risk tiers; instrument one pilot with full tracing; measure cost per attempt today; run the Leader's Diagnostic and publish the gaps without editorial softening.

**Days 31–60 — Foundations.** Stand up the gateway with routing and caching; build the first golden dataset (100–300 cases) from real failures and adversarial prompts; enforce fail-closed validation and on-behalf-of tokens on every mutating action; implement RBAC-aware retrieval for the pilot; append evidence events for every decision.

**Days 61–90 — First production loop.** Ship one workflow to production with evals gating every change; publish the weekly reliability scorecard (deflection, escalation, override rate, cost per resolution); run one failover game-day and one injection red-team exercise; hold the first autonomy-level review to decide, in writing, what the system may do without a human.

:::callout THE THREE COMMITMENTS
Reliability as a feature: treat evaluation, observability, and graceful failure as product capabilities users can feel. Trust as infrastructure: design citations, uncertainty, escalation, and audit trails in from day one — governance as an accelerant, not a brake. Value in the last mile: the durable moat is not the model but the integration — your data, your workflows, your evaluation flywheel, your evidence of trustworthiness. The model is the easy part; the enterprise is the hard part; and the enterprise is where the enduring value is built.
:::

The flywheel closes the loop: every incident becomes a golden case, every case sharpens the guardrails, every sharpened guardrail lowers cost per outcome, and every lowered cost funds the next reliability improvement. Compounding is the point.

![The learning loop: traces, golden cases, guardrail tuning, and cost telemetry feed each other — every incident makes the next one cheaper.](assets/c10-flywheel.png)

## Key Concepts

- **Name the threats** (T1–T8) and map each to preventative controls, detective controls, and evidence events — then encode six of them as red-team probes that fail CI.
- **Five maturity stages**, one honest diagnostic question, and Stage 3 as the floor for anything touching customers, money, or regulation.
- **Three named roles** — AI Reliability Engineer, Domain Curator, AI Governance Lead — plus a platform/product team split.
- **Autonomy is earned**: explicit levels, evidence-backed promotions, budgets and checkpoints for long-horizon agents.
- **The first 90 days** buy evidence infrastructure, not scale — and the leader's diagnostic (this book's final appendix) turns the whole operating model into ten questions.
