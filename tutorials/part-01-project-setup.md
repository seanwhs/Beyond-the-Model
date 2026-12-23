<!-- BTM-TUTORIAL part-01 -->

# Part 1 — Project Setup: Config, Secrets, and Structured Logging

> **Status:** Completed [Part 0] | Active: [Part 1] | Next: [Part 2]
>
> **Series:** Beyond the Model — Engineering Tutorials · **Stack:** TypeScript 5.x on Node.js 22 LTS
> **Companion:** Main Book chapters 2–3 · Workbook Lab 0

An AI gateway is still software, and software dies at its edges: unvalidated
configuration, secrets pasted into logs, `any` types hiding bugs until 3 a.m.
Before we touch a single AI concept, we build the three boring modules that
every later part stands on:

1. **`package.json` + `tsconfig.json`** — the contract with Node and TypeScript.
2. **`src/config.ts`** — one validated, immutable configuration object; the
   first *deterministic boundary* of the system.
3. **`src/logger.ts`** — structured JSON logging that makes secret leakage the
   hard path instead of the easy one.

Everything here is plain engineering — no model calls yet. That is the point.
Demos start with the model; production starts with the edges.

---

## 1. The Target

By the end of this part you have a project that:

- installs with `npm ci` and typechecks with `tsc --noEmit` (strict mode);
- **boots only with valid configuration**, listing every bad field at once;
- **refuses to run in production** with the dev-only signing secret;
- emits one-JSON-object-per-line logs with `requestId` child bindings and
  automatic redaction of secret-looking fields;
- has a `verify` script that will grow into the project's CI gate.

## 2. The Concept

### What
Configuration is the set of values that change between environments (secrets,
budgets, caps, TTLs). Logging is the system's observable memory. Type
configuration is the promise the compiler makes to the runtime.

### Why
Three failure patterns kill small AI services long before models misbehave:

- **Stringly-typed config**: `process.env.SENTINEL_MAX_STEPS` is `string |
  undefined` everywhere it is used; someone eventually does arithmetic on it.
  A zod schema at boot converts all of that into one typed, frozen object and
  a single, readable boot error.
- **Secret leakage**: any field whose *name* smells like a credential
  (`token`, `password`, `authorization`, `apiKey`, `secret`) gets masked by
  the logger before serialization, so writing `logger.info("auth", { token })`
  is safe by construction.
- **Correlated debugging**: without a request id, five JSON lines from five
  concurrent requests are five strangers. `logger.child({ requestId })` makes
  every later line carry the id automatically.

### When (and when not)
Use a schema-validated config in anything that runs longer than a script.
Skip it in throwaway prototypes — but notice how much of Part 8's evaluation
story depends on determinism that validated config enables.

### How (analogy)
Think of `config.ts` as airport security for values: nothing enters the
country (your runtime) without a passport (schema), suspicious names get
flagged (redaction), and once admitted, nobody can change their identity
(`Object.freeze`). The logger is the customs ledger — it records what crossed,
with the dangerous bits inked out.

## 3. The Implementation

### 3.1 Project manifest — `tutorials/sentinel-gateway/package.json`

Three dependencies only: `zod` at runtime; `typescript` and `tsx` (plus Node
types) at build/test time. The `verify` script composes every gate we add in
later parts, so CI has exactly one command to call.

```json
{
  "name": "sentinel-gateway",
  "version": "1.0.0",
  "description": "Reference implementation for the Beyond the Model tutorial series: a production-grade AI gateway with guardrails, RBAC, an agent runtime, tamper-evident evidence, evals, and a red-team harness. Runs fully offline against a deterministic mock model.",
  "type": "module",
  "engines": {
    "node": ">=22"
  },
  "scripts": {
    "typecheck": "tsc --noEmit",
    "test": "tsx --test tests/*.test.ts",
    "demo": "tsx src/demo.ts",
    "redteam": "tsx src/redteam.ts",
    "evals": "tsx src/evals.ts",
    "verify": "npm run typecheck && npm run test && npm run evals && npm run redteam && npm run demo"
  },
  "dependencies": {
    "zod": "^3.25.76"
  },
  "devDependencies": {
    "@types/node": "^22.15.0",
    "tsx": "^4.20.3",
    "typescript": "^5.9.2"
  }
}
```

Why each script exists:

| Script | Why it exists |
| --- | --- |
| `typecheck` | `tsc --noEmit` is the cheapest bug filter; it runs before tests so type errors never waste test cycles |
| `test` | `tsx --test` runs Node's built-in test runner — no Jest, no config tax |
| `demo` | the narrated scenario runner you met in Part 0 |
| `evals` | Part 8's golden suite + ratchet |
| `redteam` | Part 8's T1–T6 control probes |
| `verify` | the single CI entry point; exits non-zero if ANY stage fails |
| `engines.node` | documents the 22 LTS floor; plus `ci` in the repo workflow enforces it |

### 3.2 TypeScript contract — `tutorials/sentinel-gateway/tsconfig.json`

```json
{
  "compilerOptions": {
    "target": "ES2022",
    "module": "NodeNext",
    "moduleResolution": "NodeNext",
    "lib": ["ES2022"],
    "types": ["node"],
    "strict": true,
    "skipLibCheck": true,
    "esModuleInterop": true,
    "forceConsistentCasingInFileNames": true,
    "resolveJsonModule": true,
    "noEmit": true
  },
  "include": ["src/**/*.ts", "tests/**/*.ts"]
}
```

The flags that actually matter, in plain words:

| Flag | Plain words |
| --- | --- |
| `"module": "NodeNext"` + `"moduleResolution": "NodeNext"` | "resolve imports the way Node ESM actually does" — which is why every import in this project ends in `.js` |
| `"strict": true` | enables the whole family of null/any checks; non-negotiable for new code |
| `"skipLibCheck": true` | don't re-lint dependency type definitions; keeps boot fast and noise low |
| `"noEmit": true` | tsc is a checker here; `tsx` does the running |
| `"types": ["node"]` | makes `process`, `Buffer`, `node:crypto` typed |

### 3.3 The first deterministic boundary — `tutorials/sentinel-gateway/src/config.ts`

```ts
/**
 * Configuration loading and validation.
 *
 * WHY A DEDICATED MODULE
 * ----------------------
 * Every other module needs knobs: token budgets, the refund cap, cache TTL,
 * signing material. Centralising them in one validated, frozen object means a
 * typo surfaces at boot with a precise error message instead of surfacing at
 * 2 a.m. as undefined behaviour in production. This is the first "deterministic
 * boundary" of the whole system: nothing runs until configuration parses.
 *
 * SECRET HYGIENE
 * --------------
 * Secrets enter only through environment variables, never source code. The
 * logger (see logger.ts) redacts any field whose name looks secret-bearing, and
 * the evidence ledger stores message *hashes*, never raw prompts. In
 * production you would inject this value from a secret manager; the dev default
 * below is loudly named and hard-refused when NODE_ENV is "production".
 */
import { z } from "zod";

const DEV_ONLY_SECRET = "dev-only-secret-change-me-in-production";

const EnvSchema = z.object({
  SENTINEL_TOKEN_SECRET: z.string().min(16).default(DEV_ONLY_SECRET),
  SENTINEL_LOG_LEVEL: z.enum(["debug", "info", "warn", "error"]).default("info"),
  /** Maximum planner/tool steps before the agent must escalate. */
  SENTINEL_MAX_STEPS: z.coerce.number().int().positive().default(8),
  /** Maximum total tokens (in + out) for one request across all model calls. */
  SENTINEL_MAX_TOTAL_TOKENS: z.coerce.number().int().positive().default(6000),
  /** Deterministic business rule: refunds above this cap require human approval. */
  SENTINEL_REFUND_CAP_USD: z.coerce.number().positive().default(50),
  /** Tenant-scoped answer cache TTL. */
  SENTINEL_CACHE_TTL_SECONDS: z.coerce.number().int().positive().default(300),
});

export type Config = Readonly<{
  tokenSecret: string;
  logLevel: "debug" | "info" | "warn" | "error";
  maxSteps: number;
  maxTotalTokens: number;
  refundCapUsd: number;
  cacheTtlSeconds: number;
  isProduction: boolean;
}>;

/**
 * Parse and validate the environment. Throws a readable error listing every
 * invalid field (zod aggregates them), which is exactly what you want at boot.
 */
export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  const parsed = EnvSchema.parse(env);
  const isProduction = env.NODE_ENV === "production";
  if (isProduction && parsed.SENTINEL_TOKEN_SECRET === DEV_ONLY_SECRET) {
    // Fail closed: an insecure signing key in production is not a warning, it
    // is a stop-the-line error. Everything downstream depends on this secret.
    throw new Error(
      "Refusing to start: SENTINEL_TOKEN_SECRET is the dev default while NODE_ENV=production.",
    );
  }
  return Object.freeze({
    tokenSecret: parsed.SENTINEL_TOKEN_SECRET,
    logLevel: parsed.SENTINEL_LOG_LEVEL,
    maxSteps: parsed.SENTINEL_MAX_STEPS,
    maxTotalTokens: parsed.SENTINEL_MAX_TOTAL_TOKENS,
    refundCapUsd: parsed.SENTINEL_REFUND_CAP_USD,
    cacheTtlSeconds: parsed.SENTINEL_CACHE_TTL_SECONDS,
    isProduction,
  });
}

/**
 * The "current time" used by business rules (refund window checks).
 *
 * WHY FIXED: deterministic tests and evals must not flake because a sample
 * order's delivery date drifted out of a 30-day window overnight. Production
 * code injects a real clock; samples stay frozen. This date is marked as
 * SAMPLE DATA throughout the repository.
 */
export const SAMPLE_NOW = new Date("2026-12-23T09:00:00Z");
```

Three details deserve your attention:

- **`z.coerce.number()`** turns `"8"` (env values are always strings) into the
  number `8` — and rejects `"eight"` at boot with a named error.
- **The production guard is load-bearing**: if `NODE_ENV=production` and the
  token secret is still the dev default, boot throws. This is a *fail-closed*
  default, the same posture we will demand of the gateway in Part 6.
- **`SAMPLE_NOW`** pins business-rule time (the 30-day refund window). Tests
  and evals must not flake because a sample order drifted out of its window
  overnight; production injects a real clock instead.

### 3.4 Observable memory — `tutorials/sentinel-gateway/src/logger.ts`

```ts
/**
 * Structured JSON logging with secret redaction.
 *
 * WHY NOT console.log EVERYWHERE
 * ------------------------------
 * Logs are the first place secrets leak. A single helper that (a) emits
 * machine-parseable JSON lines, (b) filters by level, and (c) redacts any
 * field whose *name* looks secret-bearing makes leak-free logging the path of
 * least resistance. Correlated requests pass a `requestId` binding so traces
 * can be stitched back together (book Chapter 9).
 */
import type { Config } from "./config.js";

export type LogLevel = "debug" | "info" | "warn" | "error";

const LEVEL_SCORE: Record<LogLevel, number> = {
  debug: 10,
  info: 20,
  warn: 30,
  error: 40,
};

const SECRET_KEY_PATTERN = /(secret|token|password|passwd|authorization|api[-_]?key|credential)/i;

/** Recursively replace secret-looking values with a marker (objects in, objects out). */
export function redactRecord(record: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(record)) {
    out[k] = SECRET_KEY_PATTERN.test(k) ? "[REDACTED]" : redactForLog(v);
  }
  return out;
}

/** Recursively replace secret-looking values with a marker. */
export function redactForLog(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(redactForLog);
  if (value && typeof value === "object") {
    return redactRecord(value as Record<string, unknown>);
  }
  return value;
}

export class Logger {
  constructor(
    private readonly minLevel: LogLevel,
    private readonly bindings: Record<string, unknown> = {},
  ) {}

  child(extra: Record<string, unknown>): Logger {
    return new Logger(this.minLevel, { ...this.bindings, ...extra });
  }

  log(level: LogLevel, message: string, data?: Record<string, unknown>): void {
    if (LEVEL_SCORE[level] < LEVEL_SCORE[this.minLevel]) return;
    const line = {
      ts: new Date().toISOString(),
      level,
      msg: message,
      ...redactRecord({ ...this.bindings, ...(data ?? {}) }),
    };
    // One JSON object per line: grep-able, pipeline-able, and stable to test.
    process.stdout.write(JSON.stringify(line) + "\n");
  }

  debug(message: string, data?: Record<string, unknown>): void {
    this.log("debug", message, data);
  }
  info(message: string, data?: Record<string, unknown>): void {
    this.log("info", message, data);
  }
  warn(message: string, data?: Record<string, unknown>): void {
    this.log("warn", message, data);
  }
  error(message: string, data?: Record<string, unknown>): void {
    this.log("error", message, data);
  }
}

export function createLogger(config?: Pick<Config, "logLevel">, bindings?: Record<string, unknown>): Logger {
  return new Logger(config?.logLevel ?? "info", bindings);
}
```

The redaction list is a *deny-by-default pattern match*: any key matching
`/(secret|token|password|passwd|authorization|api[-_]?key|credential)/i` is
masked wherever it appears in a log payload. False positives (masking a field
named `tokenizer_version`) are cheap; false negatives are incidents.

## 4. The Verification

Run from `tutorials/sentinel-gateway/`:

```bash
npm ci && npm run typecheck
```

Expected:

```text
added 33 packages, and audited 33 packages in 2s

> sentinel-gateway@1.0.0 typecheck
> tsc --noEmit
```

Then prove the config boundary actually bites. Create
`src/config-lab.ts` (a scratch file; delete it after the lab):

```ts
import { loadConfig } from "./config.js";

// Lab A · invalid values must fail loudly, listing every problem at once.
try {
  loadConfig({ SENTINEL_MAX_STEPS: "eight", SENTINEL_LOG_LEVEL: "chatty" });
} catch (error) {
  console.log("REJECTED:", (error as Error).message.split("\n").slice(0, 4));
}

// Lab B · production with the dev secret must be refused outright.
try {
  loadConfig({ NODE_ENV: "production" });
  console.log("ACCEPTED (this is the bug)");
} catch (error) {
  console.log("REJECTED:", (error as Error).message);
}

// Lab C · the happy path returns a frozen, typed object.
const config = loadConfig({ SENTINEL_MAX_STEPS: "4" });
console.log("maxSteps:", config.maxSteps, "type:", typeof config.maxSteps);
config.maxSteps = 99 as never; // Runtime tries to mutate…
console.log("still:", config.maxSteps);
```

Run it:

```bash
npx tsx src/config-lab.ts
```

Expected (abridged):

```text
REJECTED: [
  '[
    {
      "received": "eight",
      "code": "invalid_type",
      "expected": "number",
      "path": [ "SENTINEL_MAX_STEPS" ],'
  …
REJECTED: Refusing to start: SENTINEL_TOKEN_SECRET is the dev default while NODE_ENV=production.
maxSteps: 4 type: number
still: 4
```

And logging:

```bash
npx tsx -e 'import { createLogger } from "./src/logger.js";
const log = createLogger(undefined, { svc: "lab" }).child({ requestId: "r-1" });
log.info("auth check", { userId: "alice", token: "super-secret-value" });'
```

Expected:

```json
{"ts":"…","level":"info","msg":"auth check","svc":"lab","requestId":"r-1","userId":"alice","token":"[REDACTED]"}
```

**Troubleshooting**

- `ERR_MODULE_NOT_FOUND` on a `.js` import → you wrote `./config` without the
  extension; NodeNext requires the compiled extension.
- `Unknown keyword: coerce` → zod v3 vs v4 import mismatch; this project
  pins zod ^3.25, where `z.coerce.number()` is standard.
- Test runner can't find files → run `npx tsx --test tests` instead of the
  glob (Windows shell quirk).

---

## Deep Dive & Reference

### Environment knobs this project recognizes

| Variable | Default | Validation | Used by |
| --- | --- | --- | --- |
| `SENTINEL_TOKEN_SECRET` | dev-only value | string ≥ 16 chars; dev default refused in production | `rbac.ts` (Part 4), `gateway.ts` (Part 6) |
| `SENTINEL_LOG_LEVEL` | `info` | enum | `logger.ts` |
| `SENTINEL_MAX_STEPS` | `8` | positive int | `agent.ts` (Part 6) |
| `SENTINEL_MAX_TOTAL_TOKENS` | `6000` | positive int | `agent.ts` (Part 6) |
| `SENTINEL_REFUND_CAP_USD` | `50` | positive number | `tools.ts`/`broker.ts` (Part 5) |
| `SENTINEL_CACHE_TTL_SECONDS` | `300` | positive int | `cache.ts` (Part 2) |

### Trade-off table: env validation strategies

| Strategy | Boot cost | Failure mode | Use when |
| --- | --- | --- | --- |
| Raw `process.env.X!` | none | `undefined` surfaces as a confusing crash days later | never, in services |
| Ad-hoc `if (!x) throw` | tiny | one error per boot; secrets untyped | single-script tools |
| **Schema (zod) + freeze** | milliseconds | all bad fields named at once; typed everywhere | anything long-running (this series) |
| Config service (etcd/Consul) | network hop | another dependency to operate | fleet-scale config, not app defaults |

### Secret hygiene checklist (fits on a sticker)

1. Secrets live in the environment or a secret manager — never in source.
2. A loud dev default is fine **only** with a production boot guard.
3. Log lines redact by key-name pattern, and the pattern is tested.
4. Telemetry stores hashes of user content, not content (Part 7).
5. Rotation is a feature: tokens expire in minutes (Part 4), so a leaked key
   has a short shelf life.

## What's next

Part 2 gives the project its pulse: a `ModelAdapter` interface, a scripted
deterministic mock model, an intent router that saves 60–80% of inference
cost, and a tenant-scoped cache that answers repeat questions in a
millisecond.

> **Navigation:** [← Part 0](./part-00-introduction.md) ·
> [Part 2 · Model adapters →](./part-02-model-adapters.md)
