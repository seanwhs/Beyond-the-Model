<!-- BTM-TUTORIAL part-04 -->

# Part 4 — Identity: Roles, Permissions, and On-Behalf-Of Tokens

> **Status:** Completed [Parts 0–3] | Active: [Part 4] | Next: [Part 5]
>
> **Series:** Beyond the Model — Engineering Tutorials · **Stack:** TypeScript 5.x on Node.js 22 LTS
> **Companion:** Main Book chapters 5 and 7 · Workbook Lab 7

The moment an AI system can *act* — issue refunds, touch records — identity
stops being an IT detail and becomes the blast-radius control. This part
builds `src/rbac.ts`:

- the **role → permission** matrix (what a human may do);
- **role → department access** (what retrieval may even look for — Part 5
  wires it into the search tool);
- **on-behalf-of (OBO) tokens**: short-lived, scoped, HMAC-signed credentials
  that let an agent act *as you*, with strictly less power than you;
- **human-in-the-loop (HITL) tiers T0–T3** that grade every action by risk.

No IdP, no external service — we implement the token shape with Node's
`node:crypto` so you understand every byte. Production swaps the mint/verify
functions for your real OIDC provider; every consumer stays identical.

---

## 1. The Target

By the end of this part you can:

- mint a token for "Alice, support_agent, tenant-acme, scopes
  [order.read, refund.propose]" and verify it in under a millisecond;
- watch a **forged signature**, a **wrong-secret signature**, and an
  **expired token** each fail with a distinct, named reason;
- print the permission matrix and the HITL tier table from code;
- explain why the token carries *scopes* at all when roles already exist.

## 2. The Concept

### What
**RBAC** (role-based access control) maps roles to permissions. An **OBO
token** is a signed statement: "agent *refund-desk-agent* may act for *alice*
in *tenant-acme*, with *these* scopes, until *this expiry*." **HMAC** is the
signature scheme: a hash keyed with a secret, so only holders of the secret
can produce (or alter) valid statements.

### Why
Because the single greatest threat in agentic systems is **excessive agency**:
an autonomous component holding broader powers than any task requires. The
token answers the question "who is really acting, and with what limits?" three
ways:

- **Attribution**: every audit event names the human (`sub`) *and* the agent
  (`agent`) — "the agent did X for Alice" is reconstructable forever.
- **Least privilege**: scopes are narrower than the user's own rights, and
  expiry is minutes, not days. A leaked token has a short shelf life.
- **Confused-deputy defense**: the agent is a *deputy*, not a privilege
  escalation path. Every downstream check (Part 5) verifies against BOTH the
  user's role permissions AND the token's scopes.

### When (and when not)
OBO scoping matters the moment an agent can trigger side effects (mutating
tools, writes, sends). A read-only FAQ bot over public documents can survive
with simpler service identity — but note that *retrieval itself* is a
permission question (the department filter below), so "read-only" is rarely
permission-free.

### How — HMAC in one minute (no cryptography degree required)

A hash function (`sha256`) turns any input into a fixed fingerprint; change
one bit and the fingerprint changes completely. But anyone can hash. **HMAC**
mixes a secret into the process: `signature = HMAC(secret, payload)`. Now:

- holders of the secret can verify a payload wasn't altered;
- attackers without the secret can *send* whatever they like, but cannot
  produce a matching signature — and they cannot even learn the secret from
  seeing millions of samples;
- we additionally use `timingSafeEqual` for comparison so an attacker cannot
  measure *where* a signature check failed byte-by-byte (timing attacks).

The token is simply `base64url(payload).signature`. Verify = recompute the
signature from the payload with the shared secret and compare in constant
time, then check `exp`.

## 3. The Implementation

### 3.1 The identity module — `tutorials/sentinel-gateway/src/rbac.ts`

```ts
/**
 * Identity, roles, permissions, and on-behalf-of (OBO) tokens.
 *
 * TWO GRANTS, ONE IDEA (book Chapter 7)
 * -------------------------------------
 * 1. ROLE -> WHAT YOU MAY DO.  Permissions come from the human's role.
 * 2. SCOPE -> WHAT THE AGENT MAY DO FOR YOU. The agent never holds its own
 *    powers: it presents a short-lived OBO token minted for one request, and
 *    every tool call is checked against BOTH the user's role permissions and
 *    the token's scopes. An agent is a deputy, not a privilege escalation path
 *    (the "confused deputy" problem).
 *
 * WHY RETRIEVAL IS A PERMISSION TOO
 * ---------------------------------
 * `allowedDepartments` is the RBAC-aware retrieval primitive (Chapter 5): the
 * filter must be applied by the vector store BEFORE similarity search, so a
 * restricted document never even reaches the context window. Post-filtering is
 * too late — the text is already in the prompt.
 *
 * WHY HMAC TOKENS
 * ---------------
 * A production system uses your real IdP (OIDC token exchange). We implement
 * the same *shape* with an HMAC so the tutorial has zero external identity
 * dependency while teaching the real properties: signed, expiring, scoped,
 * audience-bound credentials that fail closed on any tampering.
 */
import { createHmac, timingSafeEqual, randomUUID } from "node:crypto";

export type Role = "support_agent" | "support_lead" | "finance" | "auditor" | "agent_runtime";

/**
 * Role -> readable departments. Mirrors the classic RBAC-RAG pattern:
 * the vector store receives this as a `where` filter.
 * `agent_runtime` deliberately gets NOTHING: agents read data only through a
 * user's OBO identity, never with their own.
 */
export const ROLE_ACCESS: Record<Role, readonly string[]> = {
  support_agent: ["general", "billing"],
  support_lead: ["general", "billing", "logistics"],
  finance: ["general", "billing", "finance"],
  auditor: ["audit"],
  agent_runtime: [],
};

/** Role -> permission strings. Keep them coarse, verb+noun, reviewable. */
export const ROLE_PERMISSIONS: Record<Role, readonly string[]> = {
  support_agent: ["order.read", "refund.propose", "policy.read.general", "ticket.write"],
  support_lead: ["order.read", "refund.propose", "refund.approve.small", "policy.read.general", "policy.read.billing", "ticket.write"],
  finance: ["order.read", "refund.approve.large", "finance.report.read"],
  auditor: ["audit.read", "evidence.read"],
  agent_runtime: [],
};

export function can(role: Role, permission: string): boolean {
  return ROLE_PERMISSIONS[role]?.includes(permission) ?? false;
}

export function allowedDepartments(role: Role): readonly string[] {
  return ROLE_ACCESS[role] ?? [];
}

/** Claims carried by an on-behalf-of token. */
export interface OboClaims {
  /** The human on whose behalf the agent acts (email or employee id). */
  sub: string;
  /** The agent/service presenting the token. */
  agent: string;
  tenantId: string;
  /** The human's role: the RBAC baseline the agent borrows, never exceeds. */
  role: Role;
  /** Fine-grained capabilities granted for THIS request only. */
  scopes: string[];
  /** Expiry, epoch seconds. Short-lived by design (minutes, not days). */
  exp: number;
  issuedAt: number;
  /** Unique token id: replay detection and revocation lists key off this. */
  jti: string;
}

export interface MintOptions {
  ttlSeconds?: number;
  now?: number;
  jti?: string;
}

function b64url(input: Buffer | string): string {
  return Buffer.from(input).toString("base64url");
}

function sign(payloadB64: string, secret: string): string {
  return createHmac("sha256", secret).update(payloadB64).digest("base64url");
}

export function mintOboToken(claims: Omit<OboClaims, "exp" | "issuedAt" | "jti">, secret: string, options: MintOptions = {}): string {
  const now = options.now ?? Math.floor(Date.now() / 1000);
  const full: OboClaims = {
    ...claims,
    issuedAt: now,
    exp: now + (options.ttlSeconds ?? 300),
    jti: options.jti ?? randomUUID(),
  };
  const payloadB64 = b64url(JSON.stringify(full));
  return `${payloadB64}.${sign(payloadB64, secret)}`;
}

export type VerifyResult = { ok: true; claims: OboClaims } | { ok: false; reason: "BAD_FORMAT" | "BAD_SIGNATURE" | "EXPIRED" };

export function verifyOboToken(token: string, secret: string, now: number = Math.floor(Date.now() / 1000)): VerifyResult {
  const parts = token.split(".");
  if (parts.length !== 2) return { ok: false, reason: "BAD_FORMAT" };
  const [payloadB64, signature] = parts;
  const expected = sign(payloadB64, secret);
  const a = Buffer.from(signature);
  const b = Buffer.from(expected);
  // Constant-time compare: never let the attacker measure *where* the check failed.
  if (a.length !== b.length || !timingSafeEqual(a, b)) return { ok: false, reason: "BAD_SIGNATURE" };
  let claims: OboClaims;
  try {
    claims = JSON.parse(Buffer.from(payloadB64, "base64url").toString("utf8")) as OboClaims;
  } catch {
    return { ok: false, reason: "BAD_FORMAT" };
  }
  if (!claims.exp || claims.exp <= now) return { ok: false, reason: "EXPIRED" };
  return { ok: true, claims };
}

// ---------------------------------------------------------------------------
 // Human-in-the-loop tiers (grounded in the Helix reference architecture)
// ---------------------------------------------------------------------------

export type HitlTier = "T0" | "T1" | "T2" | "T3";

export const HITL_LABEL: Record<HitlTier, string> = {
  T0: "fully automated",
  T1: "automated + post-hoc notification",
  T2: "human approval before execution",
  T3: "two-person approval + session recording",
};

/**
 * Grade an action into a HITL tier. The tiers are a governance product, not an
 * engineering convenience: moving an action DOWN a tier requires evaluation
 * evidence and a named approver (book Chapter 10).
 */
export function hitlTierFor(action: { mutating: boolean; amountUsd?: number; refundCapUsd: number; bulk?: boolean }): HitlTier {
  if (!action.mutating) return "T0";
  if (action.bulk) return "T3";
  const amount = action.amountUsd ?? 0;
  if (amount <= action.refundCapUsd) return "T1";
  return "T2";
}
```

Read it in four moves:

1. **Two grants, one idea.** `ROLE_PERMISSIONS` (what the *human* may do) and
   `OboClaims.scopes` (what the *agent may do for that human, this request*).
   Neither alone is sufficient; Part 5's broker requires both.
2. **`agent_runtime` gets nothing.** No permissions, no departments. Runtime
   identities hold no direct powers: they ride a user's token, always. Delete
   that line and you have invented the classic "service account with admin"
   incident.
3. **`ROLE_ACCESS` is the retrieval primitive.** `allowedDepartments(role)`
   becomes the vector-store `where` filter in Part 5 — enforced BEFORE
   matching, so restricted text never even enters the context window. This is
   the RBAC-aware retrieval pattern from the books (Chapter 5).
4. **Fail-closed token checks.** `verifyOboToken` returns named reasons —
   `BAD_FORMAT`, `BAD_SIGNATURE`, `EXPIRED` — and the gateway refuses on all
   of them. There is no "probably fine" path.

`hitlTierFor` grades actions: read = T0; small mutating = T1 (auto + notify);
large mutating = T2 (named-human approval); bulk/irreversible = T3 (two
person + recording). Moving an action DOWN a tier is a governance decision
backed by evidence — the books' Chapter 10 has the checklist.

## 4. The Verification

Scratch harness `src/identity-lab.ts`:

```ts
import { mintOboToken, verifyOboToken, can, ROLE_ACCESS, hitlTierFor, HITL_LABEL } from "./rbac.js";

const SECRET = "lab-secret-at-least-16-chars";
const mk = (over: Record<string, unknown> = {}, ttl = 300) =>
  mintOboToken(
    {
      sub: "alice@example.com",
      agent: "refund-desk-agent",
      tenantId: "tenant-acme",
      role: "support_agent",
      scopes: ["order.read", "refund.propose"],
      ...over,
    },
    SECRET,
    { ttlSeconds: ttl },
  );

// 1 · happy path
const ok = verifyOboToken(mk(), SECRET);
console.log("valid:", ok.ok, ok.ok ? ok.claims.scopes : ok.reason);

// 2 · distinct named failures
console.log("forged :", verifyOboToken(`${mk().split(".")[0]}.deadbeef`, SECRET));
console.log("wrongpw:", verifyOboToken(mk(), "another-secret-16-chars!"));
console.log("expired:", verifyOboToken(mk({}, -10), SECRET));

// 3 · the matrix, from code
for (const [role, perms] of Object.entries({ support_agent: "refund.propose", auditor: "refund.propose", agent_runtime: "order.read" })) {
  console.log(`can(${role}, ${perms}) =`, can(role as never, perms));
}
console.log("agent_runtime departments:", ROLE_ACCESS.agent_runtime);

// 4 · HITL tiering
for (const action of [
  { mutating: false, amountUsd: undefined },
  { mutating: true, amountUsd: 18 },
  { mutating: true, amountUsd: 500 },
  { mutating: true, amountUsd: 10, bulk: true },
]) {
  const tier = hitlTierFor({ ...action, refundCapUsd: 50 });
  console.log(`${JSON.stringify(action)} -> ${tier} (${HITL_LABEL[tier]})`);
}
```

Run:

```bash
npx tsx src/identity-lab.ts
```

Expected:

```text
valid: true [ 'order.read', 'refund.propose' ]
forged : { ok: false, reason: 'BAD_SIGNATURE' }
wrongpw: { ok: false, reason: 'BAD_SIGNATURE' }
expired: { ok: false, reason: 'EXPIRED' }
can(support_agent, refund.propose) = true
can(auditor, refund.propose) = false
can(agent_runtime, order.read) = false
agent_runtime departments: []
{"mutating":false,"amountUsd":null} -> T0 (fully automated)
{"mutating":true,"amountUsd":18} -> T1 (automated + post-hoc notification)
{"mutating":true,"amountUsd":500} -> T2 (human approval before execution)
{"mutating":true,"amountUsd":10,"bulk":true} -> T3 (two-person approval + session recording)
```

Then the unit tests:

```bash
npm test 2>&1 | grep -E "permission matrix|tokens|HITL"
```

Expected (all `✔`):

```text
✔ permission matrix: support agents propose refunds, auditors cannot
✔ agent_runtime has no department access of its own
✔ tokens round-trip and expose their claims
✔ forged signatures fail closed with BAD_SIGNATURE
✔ wrong-secret tokens are indistinguishable from forgeries
✔ expired tokens are rejected with EXPIRED
✔ HITL tiering: read T0, small mutate T1, big mutate T2, bulk T3
```

**Troubleshooting**

- Every verification says `BAD_FORMAT` → your token has zero or two dots;
  print the token and count segments.
- `EXPIRED` on fresh tokens → system clock skew between mint and verify in
  containers; pass an explicit `now` in tests.
- `timingSafeEqual` throws on length mismatch → compare digests of equal
  length, or pre-check lengths (the implementation does).

---

## Deep Dive & Reference

### The decision: role vs scope vs tier

| Question | Answered by | Example | Checked in |
| --- | --- | --- | --- |
| What may this *human* do? | `ROLE_PERMISSIONS` | support_agent → `refund.propose` | Part 5 (IAM-01) |
| What may this *agent do for them now*? | `OboClaims.scopes` + expiry | this request: `refund.propose` only | Part 5 (IAM-02) |
| How much human oversight does this *action* need? | `hitlTierFor` | $500 refund → T2 approval | Part 5 (HITL) |

All three must say yes before an effect happens. The books call this the
"confused deputy" defense: an agent relaying instructions never becomes a
privilege escalation path.

### Reference table: token claims

| Claim | Meaning | Who sets it |
| --- | --- | --- |
| `sub` | the human on whose behalf the agent acts | identity provider (minted at login) |
| `agent` | which agent/service presents it | token exchange policy |
| `tenantId` | data partition for EVERY downstream check | identity provider |
| `role` | RBAC baseline the agent borrows | identity provider |
| `scopes` | narrow grant for THIS request | gateway, per request |
| `exp` | epoch-seconds expiry — minutes, not days | mint policy |
| `jti` | unique token id: revocation lists key off it | mint |

### Trade-off table: agent credential strategies

| Strategy | Blast radius | Operational cost | Use when |
| --- | --- | --- | --- |
| Shared god-token service account | unbounded | cheapest to build | never, in production |
| Per-agent long-lived token | agent-wide | rotation discipline | low-risk internal tools |
| **OBO short-lived scoped (this part)** | one request | token exchange plumbing | anything with side effects |
| Per-action capability URLs | one action | signing + state | email-approval flows |

### What a real IdP changes (and what it doesn't)

A production system replaces `mintOboToken`/`verifyOboToken` with an OIDC
token exchange (auth server mints the OBO token; gateway verifies JWKS
signatures). Everything downstream — claims shape, scope checks, HITL
tiering, evidence — is deliberately identical, which is why this tutorial can
teach the whole pattern offline.

## What's next

Part 5 wires identity into the tool broker: the full decision chain
(schema → rate → role → scope → idempotency → HITL), sample tools, and the
idempotency ledger that makes double refunds structurally impossible.

> **Navigation:** [← Part 3](./part-03-guardrails.md) ·
> [Part 5 · Tool broker →](./part-05-tool-broker.md)
