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
