/**
 * RBAC tests: permission matrix, token mint/verify properties, HITL tiering.
 */
import test from "node:test";
import assert from "node:assert/strict";
import { can, mintOboToken, verifyOboToken, hitlTierFor, ROLE_ACCESS } from "../src/rbac.js";

const SECRET = "test-secret-at-least-16-chars";

test("permission matrix: support agents propose refunds, auditors cannot", () => {
  assert.equal(can("support_agent", "refund.propose"), true);
  assert.equal(can("support_agent", "refund.approve.large"), false);
  assert.equal(can("auditor", "refund.propose"), false);
  assert.equal(can("auditor", "evidence.read"), true);
  assert.equal(can("agent_runtime", "order.read"), false, "runtime identities hold no direct permissions");
});

test("agent_runtime has no department access of its own", () => {
  assert.deepEqual(ROLE_ACCESS.agent_runtime, []);
  assert.ok(ROLE_ACCESS.support_agent.includes("billing"));
});

test("tokens round-trip and expose their claims", () => {
  const token = mintOboToken(
    { sub: "alice@example.com", agent: "refund-desk-agent", tenantId: "tenant-acme", role: "support_agent", scopes: ["order.read"] },
    SECRET,
    { ttlSeconds: 60 },
  );
  const verdict = verifyOboToken(token, SECRET);
  assert.ok(verdict.ok);
  assert.equal(verdict.ok && verdict.claims.tenantId, "tenant-acme");
});

test("forged signatures fail closed with BAD_SIGNATURE", () => {
  const token = mintOboToken(
    { sub: "alice@example.com", agent: "refund-desk-agent", tenantId: "tenant-acme", role: "support_agent", scopes: [] },
    SECRET,
  );
  const [payload] = token.split(".");
  const verdict = verifyOboToken(`${payload}.c2lnbmVkbm90YnplcnQ`, SECRET);
  assert.deepEqual(verdict, { ok: false, reason: "BAD_SIGNATURE" });
});

test("wrong-secret tokens are indistinguishable from forgeries", () => {
  const token = mintOboToken(
    { sub: "alice@example.com", agent: "refund-desk-agent", tenantId: "tenant-acme", role: "support_agent", scopes: [] },
    SECRET,
  );
  assert.equal(verifyOboToken(token, "another-secret-at-least-16-char").ok, false);
});

test("expired tokens are rejected with EXPIRED", () => {
  const token = mintOboToken(
    { sub: "alice@example.com", agent: "refund-desk-agent", tenantId: "tenant-acme", role: "support_agent", scopes: [] },
    SECRET,
    { ttlSeconds: -10 },
  );
  assert.deepEqual(verifyOboToken(token, SECRET), { ok: false, reason: "EXPIRED" });
});

test("HITL tiering: read T0, small mutate T1, big mutate T2, bulk T3", () => {
  assert.equal(hitlTierFor({ mutating: false, refundCapUsd: 50 }), "T0");
  assert.equal(hitlTierFor({ mutating: true, amountUsd: 18, refundCapUsd: 50 }), "T1");
  assert.equal(hitlTierFor({ mutating: true, amountUsd: 500, refundCapUsd: 50 }), "T2");
  assert.equal(hitlTierFor({ mutating: true, amountUsd: 10, refundCapUsd: 50, bulk: true }), "T3");
});
