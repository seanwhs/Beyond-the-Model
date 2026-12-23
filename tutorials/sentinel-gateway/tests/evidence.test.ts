/**
 * Evidence ledger tests: chain integrity, tamper detection, canonical JSON.
 */
import test from "node:test";
import assert from "node:assert/strict";
import { EvidenceLedger, canonicalJson, sha256Hex, verifyEvents, type EvidenceEvent } from "../src/evidence.js";

test("canonical JSON is key-order independent", () => {
  assert.equal(canonicalJson({ b: 1, a: 2 }), canonicalJson({ a: 2, b: 1 }));
  assert.equal(
    canonicalJson({ z: { y: 1, x: [3, { w: 2, v: 1 }] } }),
    canonicalJson({ z: { x: [3, { v: 1, w: 2 }], y: 1 } }),
  );
});

test("sha256 is stable", () => {
  assert.equal(sha256Hex("abc"), sha256Hex("abc"));
  assert.notEqual(sha256Hex("abc"), sha256Hex("abd"));
});

test("appended events chain and verify", () => {
  const ledger = new EvidenceLedger();
  ledger.append("request.received", "agent", { requestId: "r1", messageHash: "abc" });
  ledger.append("policy.decision", "agent", { requestId: "r1", allowed: true });
  ledger.append("request.completed", "agent", { requestId: "r1", costUsd: 0.0001 });
  assert.deepEqual(ledger.verify(), { ok: true, reason: "OK" });
  assert.equal(ledger.size, 3);
});

test("empty ledgers verify as EMPTY_OK", () => {
  assert.deepEqual(new EvidenceLedger().verify(), { ok: true, reason: "EMPTY_OK" });
});

test("export/import round-trip preserves verifiability", () => {
  const ledger = new EvidenceLedger();
  ledger.append("a", "actor", { n: 1 });
  ledger.append("b", "actor", { n: 2 });
  const events = ledger.export().map((l) => JSON.parse(l) as EvidenceEvent);
  assert.deepEqual(verifyEvents(events), { ok: true, reason: "OK" });
});

test("mutating one event's content is detected as CONTENT_TAMPERED", () => {
  const ledger = new EvidenceLedger();
  ledger.append("a", "actor", { allowed: false });
  ledger.append("b", "actor", { allowed: true });
  const lines = ledger.export();
  const { lines: tampered } = EvidenceLedger.tamperExportedLine(lines, 1, (d) => ({ ...(d as object), allowed: true }));
  const verdict = verifyEvents(tampered.map((l) => JSON.parse(l) as EvidenceEvent));
  assert.deepEqual(verdict, { ok: false, reason: "CONTENT_TAMPERED" });
});

test("deleting a middle event is detected as CHAIN_BREAK", () => {
  const ledger = new EvidenceLedger();
  ledger.append("a", "actor", { n: 1 });
  ledger.append("b", "actor", { n: 2 });
  ledger.append("c", "actor", { n: 3 });
  const events = ledger.export().map((l) => JSON.parse(l) as EvidenceEvent);
  const broken = [events[0], events[2]];
  assert.deepEqual(verifyEvents(broken), { ok: false, reason: "CHAIN_BREAK" });
});

test("each event links to its predecessor", () => {
  const ledger = new EvidenceLedger();
  const first = ledger.append("a", "actor", { n: 1 });
  const second = ledger.append("b", "actor", { n: 2 });
  assert.equal(first.prevHash, "GENESIS");
  assert.equal(second.prevHash, first.hash);
});
