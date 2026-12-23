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
