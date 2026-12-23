# Sentinel Gateway — reference implementation

The runnable companion to the **Beyond the Model** tutorial series and books:
a production-shaped AI gateway for a fictional insurer's Refund Desk, built
with TypeScript 5.x on Node.js 22 LTS. It runs **100% offline** against a
deterministic scripted model, so every tutorial "expected output" block and
every golden eval stays correct forever.

## What it demonstrates

| Book chapter | Module | Control it teaches |
| --- | --- | --- |
| 3 · Deterministic boundaries | `src/agent.ts` | proposal loop, budgets, fail-closed parsing |
| 4 · Gateway, routing, cache | `src/router.ts`, `src/cache.ts` | cost tiering, tenant-scoped cache |
| 5 · Context & retrieval | `search_policies` in `src/tools.ts` | RBAC filter BEFORE matching |
| 6 · Guardrails | `src/guardrails.ts` | apply points, detectors, block/redact/detect |
| 7 · Identity & least privilege | `src/rbac.ts`, `src/broker.ts` | OBO tokens, deny-by-default, HITL tiers |
| 8 · Evals | `src/evals.ts`, `evals/golden.json` | golden suite, ratchet, CI gate |
| 9 · Observability & forensics | `src/evidence.ts` | hash-chained, tamper-evident ledger |
| 10 · Operating model | `src/redteam.ts` | T1–T6 probes as a CI gate |

## Quickstart

```bash
cd tutorials/sentinel-gateway
npm ci            # deterministic install from package-lock.json
npm run verify    # typecheck + tests + evals + red team + demo
npm run demo      # nine narrated end-to-end scenarios
```

`npm run verify` exits non-zero if anything regresses — that is the point.

> **Sample data.** All orders, documents, people, and credentials in this
> repository are synthetic. The AWS key `AKIAIOSFODNN7EXAMPLE`, card
> `4242 4242 4242 4242`, and IBAN `GB82WEST12345698765432` are public
> documentation/test examples, used deliberately so scanners match but no real
> secret exists.

## Scripts

| Command | Purpose |
| --- | --- |
| `npm run typecheck` | `tsc --noEmit` over `src/` and `tests/` |
| `npm test` | node:test suite (50 tests) |
| `npm run evals` | golden suite gated by `evals/baseline.json` ratchet |
| `npm run evals -- --update` | ratchet the baseline upward after a reviewed improvement |
| `npm run redteam` | T1–T6 control probes; non-zero exit on any breach |
| `npm run demo` | narrated S1–S8 scenario walkthrough |
| `npm run verify` | all of the above, in order |

## Configuration

Everything is environment-driven and validated at boot (`src/config.ts`):

| Variable | Default | Meaning |
| --- | --- | --- |
| `SENTINEL_TOKEN_SECRET` | dev-only value | HMAC key for OBO tokens; dev default is **refused** under `NODE_ENV=production` |
| `SENTINEL_LOG_LEVEL` | `info` | `debug` \| `info` \| `warn` \| `error` |
| `SENTINEL_MAX_STEPS` | `8` | agent step budget |
| `SENTINEL_MAX_TOTAL_TOKENS` | `6000` | per-request token budget |
| `SENTINEL_REFUND_CAP_USD` | `50` | deterministic refund cap |
| `SENTINEL_CACHE_TTL_SECONDS` | `300` | tenant-scoped cache TTL |

## Swapping in a real model

`MockModel` implements the same `ModelAdapter` interface a production adapter
would. Replace it with an OpenAI-compatible client (fetch + your provider's
endpoint), keep the scripted model for tests, and route live traffic through
the gateway unchanged — that decoupling is Chapter 4's whole point.

## Layout

```text
sentinel-gateway/
├── src/
│   ├── config.ts        # validated, immutable configuration
│   ├── logger.ts        # JSON logs with secret redaction
│   ├── model.ts         # ModelAdapter + deterministic MockModel
│   ├── router.ts        # intent classification + cost tiering
│   ├── cache.ts         # tenant-scoped answer cache
│   ├── guardrails.ts    # policies, detectors, redaction/restore
│   ├── rbac.ts          # roles, permissions, OBO tokens, HITL tiers
│   ├── tools.ts         # typed tool registry + sample data
│   ├── broker.ts        # the deterministic decision chain + idempotency
│   ├── agent.ts         # bounded proposal loop
│   ├── gateway.ts       # the front door: auth → guard → cache → route → …
│   ├── evidence.ts      # hash-chained tamper-evident ledger
│   ├── demo.ts          # nine narrated scenarios
│   ├── redteam.ts       # T1–T6 control probes
│   └── evals.ts         # golden suite + ratchet
├── tests/               # 50 node:test cases
├── evals/
│   ├── golden.json      # versioned test cases
│   └── baseline.json    # the ratchet
├── package.json
└── tsconfig.json
```

MIT licensed. See the repository root for the full license.
