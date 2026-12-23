<!-- BTM-TUTORIAL part-07 -->

# Part 7 — Evidence: Tamper-Evident Audit and Privacy-Preserving Telemetry

> **Status:** Completed [Parts 0–6] | Active: [Part 7] | Next: [Part 8]
>
> **Series:** Beyond the Model — Engineering Tutorials · **Stack:** TypeScript 5.x on Node.js 22 LTS
> **Companion:** Main Book chapters 9 and 10 · Workbook Lab 9

When an AI system touches money, "trust me" is not an audit posture. This
part builds `src/evidence.ts` — a **hash-chained ledger** where every event
carries the hash of its predecessor, so any alteration, deletion, or
reordering is mathematically detectable — plus the privacy rules that decide
what may enter the chain in the first place.

You have already been writing evidence: Parts 5–6 appended
`policy.decision`, `hitl.*`, `tool.*`, and `request.*` events on every
decision. This part explains the chain that protects them, then runs the
forensics drill: tamper with a copy of the exported evidence, and watch
verification answer `CONTENT_TAMPERED`.

---

## 1. The Target

By the end of this part you can:

- explain, from code, why altering one event breaks the chain and why
  deleting a middle event breaks it differently (`CONTENT_TAMPERED` vs
  `CHAIN_BREAK`);
- produce a JSON-Lines export that re-verifies after a round-trip through a
  SIEM;
- run the tamper drill from the demo and predict its output before seeing it;
- state from memory what may and may not be recorded in evidence events.

## 2. The Concept

### What
An **append-only, hash-chained ledger**: event *N* contains
`hash(prevHash + canonicalJson(eventBody))`. Verification recomputes every
hash and compares prev-links. **Canonical JSON** (sorted keys, no whitespace)
guarantees "the same event" always hashes identically across processes.

### Why
Three properties fall out of one mechanism:

1. **Integrity**: alter a decision (`allowed: false → true`) and the stored
   hash no longer matches the recomputed one.
2. **Ordering/completeness**: remove or reorder events and the prev-links
   break. (Deleting the LAST event is undetectable locally — production
   anchors chain heads externally; see Deep Dive.)
3. **Replayability**: an auditor needs only the exported lines and a copy of
   `verifyEvents` — no database, no access to your systems.

And the privacy rule is the books' Chapter 9 warning applied to ourselves:
**the audit log and the debug trace are different artifacts with different
access rules.** Evidence stores *decision metadata* (who, what policy,
allowed/denied, truncated masked samples) and **hashes of prompts, never
prompts**.

### When (and when not)
Hash-chain any record whose trust you may someday need to defend: security
decisions, approvals, financial effects. Don't chain high-volume debugging
spans — chain the *evidence*, and let traces live in ordinary (access-
controlled) observability storage.

### How (analogy)
A paper ledger where each entry is signed *across* the previous entry: write
entry N's description, then draw a line through entry N−1's signature and
sign over both. To forge entry 40 you must re-sign entries 41 through the end
— and the book's last-page seal (the chain head) lives in a different
building (external anchoring), so even perfect forgery of the book fails the
seal comparison.

## 3. The Implementation

### 3.1 The ledger — `tutorials/sentinel-gateway/src/evidence.ts`

```ts
/**
 * Tamper-evident evidence ledger (hash chain).
 *
 * WHY IT EXISTS
 * -------------
 * "Trust me" is not an audit posture. Every security-relevant decision — a
 * policy verdict, a guardrail hit, a human approval — is appended to a ledger
 * where each event carries the hash of its predecessor. Alter one event and the
 * chain breaks; delete the last event and the chain head no longer matches the
 * anchored head (in production you anchor heads in external storage; see
 * Chapter 9). This mirrors the evidence-ledger pattern from the agent-security
 * reference architecture (SHA-256 chain, signed heads).
 *
 * WHAT GOES IN (and what never does)
 * ----------------------------------
 * IN: decision metadata — who, what policy, allowed/denied, redacted samples.
 * OUT: raw prompts and PII. Observability must respect the same privacy rules
 * as the product: the audit log stores message *hashes*, not message bodies.
 */
import { createHash } from "node:crypto";

export function sha256Hex(input: string): string {
  return createHash("sha256").update(input).digest("hex");
}

/**
 * Deterministic JSON: sorted keys, no whitespace. Hashing must be stable
 * across processes and runs, so "the same event" always hashes identically.
 */
export function canonicalJson(value: unknown): string {
  if (value === null || typeof value !== "object") return JSON.stringify(value) ?? "null";
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(",")}]`;
  const obj = value as Record<string, unknown>;
  const keys = Object.keys(obj).sort();
  return `{${keys.map((k) => `${JSON.stringify(k)}:${canonicalJson(obj[k])}`).join(",")}}`;
}

export interface EvidenceEvent {
  seq: number;
  ts: string;
  type: string;
  actor: string;
  data: unknown;
  prevHash: string;
  hash: string;
}

export type VerifyOutcome = { ok: true; reason: "OK" | "EMPTY_OK" } | { ok: false; reason: "CHAIN_BREAK" | "CONTENT_TAMPERED" };

function eventHash(event: Omit<EvidenceEvent, "hash">): string {
  return sha256Hex(event.prevHash + canonicalJson({ seq: event.seq, ts: event.ts, type: event.type, actor: event.actor, data: event.data }));
}

export function verifyEvents(events: EvidenceEvent[]): VerifyOutcome {
  if (events.length === 0) return { ok: true, reason: "EMPTY_OK" };
  let prevHash = "GENESIS";
  for (const event of events) {
    if (event.prevHash !== prevHash) return { ok: false, reason: "CHAIN_BREAK" };
    const { hash, ...rest } = event;
    if (eventHash(rest) !== hash) return { ok: false, reason: "CONTENT_TAMPERED" };
    prevHash = event.hash;
  }
  return { ok: true, reason: "OK" };
}

export class EvidenceLedger {
  private events: EvidenceEvent[] = [];

  append(type: string, actor: string, data: unknown, now: Date = new Date()): EvidenceEvent {
    const prevHash = this.events.length === 0 ? "GENESIS" : this.events[this.events.length - 1].hash;
    const event: Omit<EvidenceEvent, "hash"> = {
      seq: this.events.length + 1,
      ts: now.toISOString(),
      type,
      actor,
      data,
      prevHash,
    };
    const full: EvidenceEvent = { ...event, hash: eventHash(event) };
    this.events.push(full);
    return full;
  }

  get size(): number {
    return this.events.length;
  }

  headHash(): string {
    return this.events.length === 0 ? "GENESIS" : this.events[this.events.length - 1].hash;
  }

  export(): string[] {
    // JSON Lines: one event per line, the format a SIEM ingests.
    return this.events.map((e) => JSON.stringify(e));
  }

  verify(): VerifyOutcome {
    return verifyEvents(this.events);
  }

  all(): readonly EvidenceEvent[] {
    return this.events;
  }

  /** Produce a copy of the exported lines with event `seq` mutated (forensics lab). */
  static tamperExportedLine(lines: string[], seq: number, mutation: (data: unknown) => unknown): { lines: string[]; tamperedSeq: number } {
    const idx = lines.findIndex((l) => JSON.parse(l).seq === seq);
    if (idx === -1) throw new Error(`No event with seq ${seq}`);
    const event = JSON.parse(lines[idx]) as EvidenceEvent;
    event.data = mutation(event.data);
    lines[idx] = JSON.stringify(event);
    return { lines, tamperedSeq: seq };
  }
}
```

Four moves:

1. **`canonicalJson`** — the quiet hero. Sort keys recursively; serialize
   without whitespace. Without it, `{"a":1,"b":2}` and `{"b":2,"a":1}` — the
   same fact — hash differently, and verification becomes useless.
2. **`eventHash`** — `sha256(prevHash + canonicalJson(body))`. The previous
   hash INSIDE the new hash is what makes it a chain rather than a pile.
3. **`verifyEvents`** distinguishes the two failure shapes: a
   `prevHash` mismatch (`CHAIN_BREAK` = deletion/reorder) vs a recomputed
   content hash mismatch (`CONTENT_TAMPERED` = edit-in-place).
4. **`tamperExportedLine`** — a lab instrument, not a production API: it
   produces tampered copies for drills and tests. It ships in the module so
   the detection claim can be *demonstrated*, not asserted.

### 3.2 What the pipeline already records (and what it refuses to)

From Parts 5–6, one request through the gateway leaves roughly this trail:

| Event type | Actor | Payload highlights |
| --- | --- | --- |
| `request.received` | gateway | `messageHash` (sha256), `messageChars`, tenant — **never the message** |
| `guardrail.finding` | gateway | point, policy, kind, severity, masked sample |
| `policy.decision` | broker | tool, allowed, policyId, reason, actor |
| `hitl.requested / approved / denied` | broker + approver | tier, approver name, reason |
| `tool.invoked / result / error / replay` | broker | validated args (schema-clean), outcome codes |
| `refund.settled` | broker | refundId, orderId, amount |
| `cache.hit` | gateway | tenant, requestId |
| `request.completed` | gateway | outcome, model, tokens, `costUsd`, latency, steps |

Conspicuously absent: raw prompts, raw tool outputs, redacted originals (the
restore map lives in-memory for the request only), and anything secret-shaped
(the logger's redaction list applies to our own logging, and evidence payloads
are hand-built to carry metadata, not content).

## 4. The Verification

### Drill 1 — round-trip verification

```bash
npx tsx -e 'import { EvidenceLedger, verifyEvents, type EvidenceEvent } from "./src/evidence.js";
const l = new EvidenceLedger();
l.append("a", "actor", { n: 1 }); l.append("b", "actor", { n: 2 }); l.append("c", "actor", { n: 3 });
const exported = l.export();
const reimported = exported.map((line) => JSON.parse(line) as EvidenceEvent);
console.log(JSON.stringify(verifyEvents(reimported)));'
```

Expected:

```text
{"ok":true,"reason":"OK"}
```

### Drill 2 — the forensics tamper demo

Run the demo and read its EVIDENCE LEDGER section (the demo tampers with a
COPY; the live ledger stays intact):

```bash
npm run demo 2>&1 | sed -n '/EVIDENCE LEDGER/,$p'
```

Expected (seq varies only if you changed scenarios — with the shipped demo it
is deterministic):

```text
EVIDENCE LEDGER
------------------------------------------------------------------------------
events: 68  head: 9f1c…  verify (live)        : {"ok":true,"reason":"OK"}
verify (tampered seq 20: DENY->ALLOW): {"ok":false,"reason":"CONTENT_TAMPERED"}

ALL DEMO INVARIANTS PASSED
```

And the unit tests:

```bash
npm test 2>&1 | grep -E "canonical JSON|chain|tamper|CHAIN"
```

Expected (all `✔`):

```text
✔ canonical JSON is key-order independent
✔ appended events chain and verify
✔ empty ledgers verify as EMPTY_OK
✔ export/import round-trip preserves verifiability
✔ mutating one event's content is detected as CONTENT_TAMPERED
✔ deleting a middle event is detected as CHAIN_BREAK
✔ each event links to its predecessor
```

**Troubleshooting**

- `CHAIN_BREAK` on a healthy ledger → something re-serialized events without
  canonical JSON in between (e.g., your export wrote pretty-printed JSON and
  your verifier hashes strings, not objects). Hash canonical bodies, not
  lines.
- Everything verifies even after edits → your verifier compares lines instead
  of recomputing hashes; recompute, always.
- Head hash changes run-to-run → events contain a timestamp (`ts`) — that is
  correct and expected; verify with the events you have, not against a frozen
  head (that is what external anchoring is for).

---

## Deep Dive & Reference

### Failure taxonomy of the chain

| Mutation | Detected as | Why |
| --- | --- | --- |
| Edit event content | `CONTENT_TAMPERED` | recomputed hash ≠ stored hash |
| Delete/reorder a middle event | `CHAIN_BREAK` | prev-link mismatch |
| Truncate the tail | **not locally detectable** | nothing remains to contradict — anchor heads externally |
| Fork the ledger | detectable with external head | two histories, one anchor |

### Production hardening checklist (beyond this tutorial)

- [ ] Anchor every chain head into external storage (another system's
      append-only store, a public timestamping service, or your SIEM) so
      tail-truncation is detectable.
- [ ] Sign heads (Ed25519-style) with keys held where the service cannot.
- [ ] Stream events to the SIEM in real time; the ledger's JSON-Lines export
      is the ingestion format.
- [ ] Alert on `verify` failures the way you alert on 5xx — a broken chain is
      an incident, not a log quirk.
- [ ] Keep the audit log and debug traces under different access controls.

### Reference: event payloads — allowed vs forbidden

| Allowed (metadata) | Forbidden (content) |
| --- | --- |
| request id, actor ids, tenant id | raw prompt text |
| policy ids, decisions, reasons | full tool outputs |
| token counts, cost, latency | restore-map originals |
| masked, truncated samples | secrets of any shape |
| **sha256 of prompts** | personally identifying free text |

### How this maps to compliance questions you will actually get

| Auditor asks | Your answer artifact |
| --- | --- |
| "Who approved this $80 refund?" | `hitl.requested` + `hitl.approved` (approver name, reason) + `refund.settled` — one hash chain, exported |
| "Show the AI didn't decide alone" | `policy.decision` events + HITL tier + `request.completed` |
| "Could staff have edited the record?" | `verifyEvents` demo + external anchoring policy |
| "What user data do your logs contain?" | `request.received` payload: hash + length only |

## What's next

Part 8 — the capstone: a 12-case golden evaluation suite with a ratchet that
refuses regressions, and six red-team probes (T1–T6) that attack the
controls you built in Parts 3–7. When `npm run verify` goes green, you have a
system that argues for its own trustworthiness.

> **Navigation:** [← Part 6](./part-06-agent-gateway.md) ·
> [Part 8 · Evals & red team →](./part-08-evals-redteam.md)
