<!-- BTM-TUTORIAL part-00 -->

# Part 0 — Introduction: The Gateway We Are Going to Build

> **Status:** Completed [—] | Active: [Part 0] | Next: [Part 1]
>
> **Series:** Beyond the Model — Engineering Tutorials · **Stack:** TypeScript 5.x on Node.js 22 LTS
> **Companion:** Main Book chapters 1–2 · Workbook Lab 0–1

Welcome to the builder track of **Beyond the Model**. The books explain *why*
enterprise AI systems are architected the way they are; this series has you
*build* one. By the final part you will have a small but genuine production
pattern: an AI gateway with guardrails, least-privilege agents, human approval
gates, tamper-evident audit evidence, an evaluation harness, and a red-team
harness — all of it runnable on your laptop, all of it deterministic, none of
it requiring an API key, a GPU, or a credit card.

Everything you build serves one fictional but realistic customer:

> **Meridian Mutual** (SAMPLE DATA) is a mid-sized insurer. Its customer
> operations team answers order-status questions, resolves delivery problems,
> and issues refunds. Management wants an AI assistant — the *Refund Desk
> Agent* — to absorb the repetitive volume. The compliance team wants to sleep
> at night. You are the engineer who makes both true.

If the name of the series is "Beyond the Model," the lesson of Part 0 is the
reason: **the model is the easy part**. A scripted 40-line mock model powers
this entire series, and every interesting engineering decision — routing,
guardrails, authorization, idempotency, evidence, evaluation — lives *around*
it. That is not a limitation of the exercise; it is the actual shape of the job.

---

## 1. Product & Learning Outcomes

### 1.1 What we are building: the Sentinel Gateway

The Sentinel Gateway sits between users (support agents, eventually customers)
and the AI stack. Every request flows through one pipeline, and every stage is
a *control* you will implement yourself:

```mermaid
flowchart LR
    U[Support agent] -->|message + OBO token| GW[Sentinel Gateway]
    GW --> AUTH["1 · Authenticate<br/>verify token, fail closed"]
    AUTH --> VAL["2 · Validate<br/>length, emptiness"]
    VAL --> GIN["3 · Input guardrails<br/>block injection, redact PII/secrets"]
    GIN --> C["4 · Tenant cache<br/>$0, 1 ms on hit"]
    C -->|miss| R["5 · Route<br/>nano vs frontier by intent"]
    R --> A["6 · Agent loop<br/>bounded: propose → authorize → execute → observe"]
    A -->|tool calls| B[Tool broker<br/>schema → rate → role → scope → HITL]
    B -->|effects| DB[(Orders · policies<br/>tenant-scoped)]
    A --> GOUT["7 · Output guardrails<br/>DLP on egress"]
    GOUT --> RES["8 · Restore<br/>owner-only redaction reversal"]
    RES --> EV["9 · Evidence<br/>hash-chained event ledger"]
    EV --> ANS[Answer + trace + cost]
```

If some of those words are new — *OBO token*, *DLP*, *HITL*, *evidence ledger*
— perfect. They are defined on first use in the part that builds them, and the
books' glossary has you covered.

### 1.2 Learning outcomes

By the end of Part 8 you will be able to:

1. **Explain and implement** the five-layer enterprise AI stack from the Main
   Book as working TypeScript modules with contracts between them.
2. **Wrap a probabilistic engine in deterministic boundaries**: typed tool
   schemas, a state-machine agent loop, step/token budgets, and fail-closed
   behavior on every uncertainty.
3. **Build a guardrails pipeline** with policies (apply point + detector +
   action), regex/entropy/checksum detectors, reversible redaction, and an
   honest account of what pattern matching cannot do.
4. **Enforce least privilege for agents**: on-behalf-of tokens, role →
   permission checks, deny-by-default authorization, human-in-the-loop tiers,
   idempotency keys, and blast-radius limits.
5. **Produce and protect evidence**: structured traces, privacy-preserving
   telemetry (hashes, not raw prompts), and a hash-chained ledger whose
   tampering is detectable.
6. **Gate changes with evals**: a golden dataset, deterministic graders, a
   rubric-scored judge, and a ratchet that refuses regressions in CI.
7. **Attack your own system**: six red-team probes (T1–T6) that fail the build
   when a control stops holding.

### 1.3 What this is not

- It is **not** a course on transformer internals. We treat the model as a
  component with an interface, because that is how production code must treat
  it.
- It is **not** a framework tour. We write every control by hand, in ~1,500
  lines, so you own the concepts. Frameworks make sense once the concepts do.
- It is **not** a toy that only works in the README. `npm run verify` runs
  50 unit tests, a 12-case golden suite, and 6 red-team probes; if any of them
  fail, the command exits non-zero. You will see this output yourself.

---

## 2. Target Audience & Prerequisites

### 2.1 Who this is for

- **Backend/full-stack engineers** who are new to AI systems and want the
  production-shaped view rather than a prompt-collection.
- **ML/AI engineers** who have built demos and now need guardrails, auth,
  audit trails, and evals — the parts demos never had.
- **Security & platform engineers** who must review or operate AI systems and
  want to understand the moving parts from the inside.
- **Technical leaders** who learn best from code and want to know exactly what
  to ask their teams for.

### 2.2 Prerequisites (honest list)

| Prerequisite | Level needed | Refresher |
| --- | --- | --- |
| JavaScript/TypeScript | Comfortable reading functions, classes, generics; no wizardry | Part 1 walks through every tsconfig flag we use |
| Node.js | Can run `npm install` and `node file.js` | We target Node 22 LTS exactly; install instructions below |
| HTTP + JSON | Know what a request/response and a schema are | — |
| Git | Clone, branch, commit | — |
| Async JS | Know what a `Promise` is | Every `async` in the series is explained in place |
| Cryptography | **None** | Part 4 explains HMAC from first principles |
| Machine learning | **None** | The model is a mock; the concepts are architectural |

### 2.3 Tooling checklist

```bash
node -v   # must print v22.x.y (LTS). v20 works; v24 works.
npm -v    # 10.x or later
git --version
```

If you need Node 22 exactly:

```bash
# nvm (macOS/Linux)
nvm install 22 && nvm use 22
# Windows: use the official installer or `winget install OpenJS.NodeJS.LTS`
```

No databases, no Docker, no API keys. The series is deliberately zero-service.

---

## 3. End-to-End System Architecture

### 3.1 The layered view (matches Main Book Chapter 2)

```mermaid
flowchart TB
    subgraph L5["Layer 5 · Workflow & UX"]
        CLI["demo.ts scenarios"] --- ANS["answers with citations, escalations"]
    end
    subgraph L4["Layer 4 · Security & Observability"]
        GUARD[guardrails.ts] --- RBAC[rbac.ts] --- EV[evidence.ts]
    end
    subgraph L3["Layer 3 · Orchestration"]
        AGENT[agent.ts] --- BROKER[broker.ts] --- ROUTER[router.ts] --- CACHE[cache.ts]
    end
    subgraph L2["Layer 2 · Data & Context"]
        TOOLS[tools.ts registry] --- DOCS[("policy docs + orders<br/>tenant-tagged sample data")]
    end
    subgraph L1["Layer 1 · Infrastructure & Models"]
        MODEL[model.ts adapters<br/>nano / frontier mocks]
    end
    L5 --> L4 --> L3 --> L2 --> L1
```

Two properties matter more than the boxes:

1. **Dependencies point one way** (downward). A change at Layer 1 — swap the
   mock for a real provider — cannot force rewrites at Layer 5.
2. **Cross-cutting threads** (evaluation, identity, cost) touch every layer
   and are owned explicitly: evals live in their own module; identity rides
   every request as a token; cost is attached per call, not computed later.

### 3.2 ASCII architecture (the same picture, terminal-safe)

```text
                         ┌──────────────────────────────────────────────────────┐
 user (agent@tenant) ───▶ │ SENTINEL GATEWAY                                     │
                          │                                                      │
  message + OBO token     │ 1 AUTH        verify HMAC token (rbac.ts)            │
                          │ 2 VALIDATE    length/emptiness caps                  │
                          │ 3 INPUT GUARD runGuardrails("input", …)              │
                          │ 4 CACHE       tenant-scoped lookup (cache.ts)        │
                          │ 5 ROUTE       intent → nano|frontier   (router.ts)   │
                          │ 6 AGENT LOOP  propose → authorize → execute (agent.ts) │
                          │                 │                                   │
                          │                 ▼                                   │
                          │               BROKER decision chain    (broker.ts)  │
                          │                 schema → rate → role → scope →      │
                          │                 IDEM → HITL(T0..T3) → ALLOW/DENY    │
                          │                 │                                   │
                          │                 ▼                                   │
                          │               TOOLS registry           (tools.ts)   │
                          │                 lookup · eligibility · refund ·     │
                          │                 search(RBAC-filtered) · export      │
                          │ 7 OUTPUT GUARD DLP on egress                        │
                          │ 8 RESTORE     owner-only placeholder reversal       │
                          │ 9 EVIDENCE    hash-chained ledger     (evidence.ts) │
                          └──────────────────────────────────────────────────────┘
                                              │
                                              ▼
                        answer + citations + decisions + findings + cost
```

### 3.3 Why a *gateway* and not an "AI feature" in the app

Because the whole point of the series is that controls must be non-bypassable.
If guardrails live in the chat UI, the next integration (a webhook, a batch
job, a colleague's script) silently skips them. A gateway is the one door; the
books' Chapter 2 calls this "deterministic boundaries around probabilistic
engines." Every scenario in the demo (`npm run demo`) is an attack or an edge
case aimed at one of those boundaries.

---

## 4. Series Roadmap & Milestones

Each part is a checkpoint: it ends with something that **runs** and a
verification command whose output you can compare against the tutorial.

| Part | Title | You add | Milestone (verified by) |
| --- | --- | --- | --- |
| 0 | Introduction | workspace + repo | tooling checklist green |
| 1 | Project setup, config, logging | `package.json`, `tsconfig.json`, `config.ts`, `logger.ts` | `npm run typecheck` passes; boot throws on bad config |
| 2 | Model adapters, routing, cache | `model.ts`, `router.ts`, `cache.ts` | first scripted answer; intent→tier table; cache stats |
| 3 | Guardrails | `guardrails.ts` | detectors catch keys/PII/injection; redaction restores |
| 4 | Identity, RBAC, OBO tokens | `rbac.ts` | tokens verify/expire/tamper-check; HITL tier table |
| 5 | Tool broker & idempotency | `tools.ts`, `broker.ts` | deny-by-default chain; double-refund absorbed |
| 6 | Agent runtime + gateway | `agent.ts`, `gateway.ts` | full S1 pipeline end-to-end |
| 7 | Evidence & forensics | `evidence.ts` | tampered copy detected (`CONTENT_TAMPERED`) |
| 8 | Evals, red team, capstone | `evals.ts`, `redteam.ts`, golden.json | `npm run verify` fully green — release candidate |

**Milestone rule:** do not advance until the current part's verification
command passes on your machine. The parts are sequenced so each one's tests
protect the previous parts' behavior — that ratchet is itself a lesson from
the books (Chapter 8) applied to your own learning.

---

## 5. Workspace Directory Tree & Setup

### 5.1 Where things live

This series assumes you are working inside the **Beyond the Model**
repository:

```text
beyond-the-model/                  ← repository root
├── books/                         ← the two books (docx + pdf) and their sources
├── tutorials/                     ← this series (you are here)
│   ├── part-00-introduction.md
│   ├── part-01-project-setup.md
│   ├── …
│   └── sentinel-gateway/          ← the reference implementation you will build
│       ├── src/                   ← one module per part, in dependency order
│       ├── tests/                 ← the safety net that keeps you honest
│       ├── evals/                 ← golden.json + the ratchet baseline
│       ├── package.json
│       └── tsconfig.json
├── website/                       ← the interactive learning site
└── tools/                         ← small build utilities (expand_code.py, …)
```

**Two ways to follow along:**

1. **Type everything yourself** (recommended for learning): create
   `tutorials/sentinel-gateway/` fresh and build it file by file with the
   tutorials.
2. **Compare as you go**: the finished reference implementation ships in the
   repository. Run it, break it, and diff against your version.

### 5.2 Setup, step by step

#### The Target

A workspace where `node -v` prints 22.x, the repository is cloned, the
gateway's dependencies are installed from the lockfile, and the full
verification pipeline runs green — before you write a line of code.

#### The Concept

**What:** a reproducible workspace means anyone (including future-you) gets
identical behavior from the same commands. **Why:** the #1 cause of "works on
my machine" in AI engineering is undeclared environment drift — different
Node versions, different dependency resolutions, stray `.env` files. We pin
Node, install with `npm ci` (which refuses to run if `package.json` and
`package-lock.json` disagree), and treat the verification script as the single
definition of "done." **When:** always; a team that skips this pays it back
with interest during their first incident. **How:** three commands, below.

Analogy: `npm ci` is to `npm install` what a checked boarding pass is to
"there's probably a seat": it refuses ambiguity instead of improvising.

#### The Implementation

```bash
# 1 · get the repository
git clone <your-fork-url> beyond-the-model
cd beyond-the-model/tutorials/sentinel-gateway

# 2 · install EXACTLY what the lockfile records
npm ci
```

Expected output (versions may differ slightly):

```text
added 33 packages, and audited 33 packages in 2s

found 0 vulnerabilities
```

```bash
# 3 · run the whole verification pipeline
npm run verify
```

Expected output (abridged; latency numbers vary by machine):

```text
> sentinel-gateway@1.0.0 verify
> npm run typecheck && npm run test && npm run evals && npm run redteam && npm run demo

… ℹ tests 50
… ℹ pass 50
… ℹ fail 0
GOLDEN SUITE: sentinel-gateway-golden — 12 cases
…
pass rate: 12/12 (100.0%)
RATCHET: holds at 100.0%.
6/6 probes passed — controls held.
…
ALL DEMO INVARIANTS PASSED
```

If you are rebuilding from scratch instead, start with an empty folder and
follow Part 1 — by the end of Part 8 your tree will match this one.

#### The Verification

| Check | Command | Expected |
| --- | --- | --- |
| Node version | `node -v` | `v22.x` |
| Clean install | `npm ci` | exits 0, no lockfile complaints |
| Full pipeline | `npm run verify` | exits 0; all suites print pass lines |
| Demo | `npm run demo` | nine scenarios; `ALL DEMO INVARIANTS PASSED` |

**Troubleshooting:**

- `npm ci` error `EUSAGE: `package.json` and `package-lock.json` are not in
  sync` → someone changed `package.json` without relocking. Run
  `npm install` once to re-lock, then commit both files together.
- `node:command not found` → install Node 22 LTS (section 2.3).
- Tests fail on a fresh clone → check `node -v`; features like
  `node:test` and `structuredClone` need modern Node.
- On Windows, if glob `tests/*.test.ts` fails under `tsx --test`, run tests
  via `npx tsx --test tests` or use Git Bash.

---

## What's next

Part 1 turns an empty folder into a booting, logging, config-validating
project — and explains every line of `tsconfig.json` you would otherwise copy
blindly. Bring your editor.

> **Navigation:** [Part 0 · Introduction](./part-00-introduction.md) ·
> [Part 1 · Project setup](./part-01-project-setup.md) ·
> [Part 2 · Model adapters](./part-02-model-adapters.md) ·
> [Part 3 · Guardrails](./part-03-guardrails.md) ·
> [Part 4 · Identity & RBAC](./part-04-identity-rbac.md) ·
> [Part 5 · Tool broker](./part-05-tool-broker.md) ·
> [Part 6 · Agent runtime](./part-06-agent-gateway.md) ·
> [Part 7 · Evidence](./part-07-evidence.md) ·
> [Part 8 · Evals & red team](./part-08-evals-redteam.md)
