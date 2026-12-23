# Chapter 7 — Identity and Least Privilege: Scoped Tokens and the Broker

The risk profile shifts dramatically when AI evolves from a read-only chatbot into a read-write agent capable of calling APIs, issuing refunds, or modifying records. The single greatest threat in agentic systems is **excessive agency** — granting an autonomous system broader permissions than the task requires. This chapter builds the identity model that makes excessive agency structurally impossible: on-behalf-of tokens, a two-grant permission model, a deny-by-default broker, human-in-the-loop tiers, and blast-radius budgets.

## The Four Questions

| Question | Short answer |
| --- | --- |
| What is least-privilege agent identity? | Agents act with short-lived, scoped credentials derived from the invoking user's identity — never with their own broad powers, and never with a shared over-privileged service account. |
| Why does it matter? | Because "what is the maximum damage the most privileged agent could do in one hour before a human notices?" must be a number you chose, enforced by caps — not a number an attacker discovers. |
| When does it matter? | The instant an agent can trigger side effects: writes, refunds, sends, exports. Read-only over public data can travel lighter — but retrieval itself is a permission (Chapter 5). |
| How is it implemented? | Two grants (role permissions + token scopes) checked by a deny-by-default broker, graded by human-in-the-loop tiers, bounded by idempotency and spend caps, and recorded as evidence. |

## What It Is: Two Grants, One Idea

The identity model separates two questions that naive designs blur into one:

1. **Role → what the human may do.** Permissions come from the invoking user's role: a support agent may propose refunds and read orders; an auditor may read evidence but not issue refunds; a runtime identity — the agent itself — holds *nothing* directly.
2. **Scope → what the agent may do for you, this request.** The agent presents a short-lived token minted for one request: signed, expiring in minutes, carrying the human's identity, the tenant, the role, and a narrow scope list. The token is the *backstage wristband*: it expires quickly, it carries your name, and it only opens doors you could open yourself.

![The on-behalf-of token is a backstage wristband: expiring, named, and never wider than the human's own access.](assets/c05-wristband.png)

Both grants are checked, independently, on every tool call — and the agent is a *deputy*, not a privilege escalation path. When an agent relays instructions between systems, authorization is verified at the resource, against the originating user: if the agent could not have done it *as you*, it cannot do it at all. This is the confused-deputy defense, and it is why the two grants exist: a token proves delegation, the role proves capacity, and neither alone is sufficient.

The token mechanics are deliberately teachable. The companion implementation signs tokens with an HMAC — a hash keyed with a secret — so attackers without the secret cannot produce or alter valid credentials, and verification compares signatures in constant time so they cannot even measure *where* a check failed. Production systems swap the mint-and-verify functions for a real identity provider's token exchange; every downstream check — claims shape, scope verification, tiering, evidence — is deliberately identical, which is why the pattern can be learned offline and shipped unchanged.

```text
verifyOboToken(token, secret):
  BAD_FORMAT    → the token is not two dot-separated segments
  BAD_SIGNATURE → HMAC mismatch (forged or wrong secret)
  EXPIRED       → exp ≤ now (minutes, not days)
  ok            → claims: sub, agent, tenantId, role, scopes, exp, jti
```

## Why It Matters: The Decision Chain and the Tiers

Authorization lives in a **broker** — the deterministic wall between "the model proposes" and "the effect happens." A decision not made there is not made at all: if authorization lives in a prompt, a single injection talks it away. The chain is evaluated in a fixed order, deny by default, with every decision — allow *and* deny — recorded as evidence:

| # | Check | Fails when |
| --- | --- | --- |
| 1 | Tool exists | unregistered name |
| 2 | Schema | arguments fail validation |
| 3 | Rate limit | more than N calls per minute per agent and tool |
| 4 | Role permission | the human's role lacks the permission |
| 5 | Token scope | the token's grant lacks the scope |
| 6 | Idempotency key | mutating call without a stable key |
| 7 | Human-in-the-loop tier | approver denies a T2/T3 action |
| → | ALLOW | every check passed — and this is recorded too |

The tiers deserve their own attention, because they turn "who approves what?" from a hallway argument into a table. **T0** — read-only, fully automated. **T1** — small mutations within the cap, executed automatically with post-hoc notification. **T2** — large mutations, blocked until a *named* human approves, with the approver's identity recorded as evidence. **T3** — bulk or irreversible actions, requiring two-person approval and session recording. The cap is the pivot: in the running case study, self-service refunds top out at fifty dollars; eighty dollars needs a named human; a scripted governance policy approves what is within delegated authority and denies the rest. Moving an action *down* a tier is a governance decision backed by evaluation evidence — never an engineering convenience discovered on a Friday.

Blast-radius budgets complete the picture: hard caps on transactions, spend, and data volume per agent session, so a compromised or confused agent cannot cause unbounded damage before a human notices. Session isolation is the quieter sibling: one customer's session must never read another's context — enforced in the retrieval layer, the cache, and the agent's working memory alike. Cross-session leakage is the agentic equivalent of a data breach, and it is prevented by construction (tenant-partitioned keys) rather than by convention.

## When to Lighten Up — and When Not To

Least privilege has a usability cost, and pretending otherwise produces security theater that teams route around. Read-only tools over public documents can share a simple service identity; internal analytics over non-sensitive aggregates can run tierless. But the moment a tool writes, spends, sends, or exports, the full model applies — and the adjacent failure mode deserves equal billing: **shadow AI**, employees pasting sensitive records into unsanctioned consumer tools because the approved path is slow. Shadow AI is a UX symptom, not just a policy violation; the cure is a fast, sanctioned workspace, not a stronger firewall. Similarly, the approval queue must be fast: an approval gate that takes two days teaches humans to prefer the agent that bypasses it.

## How It Works in Practice: The $80 Refund, End to End

One walk-through shows every mechanism cooperating. Alice, a support agent, asks for an eighty-dollar refund on a delayed order — above the fifty-dollar self-service cap. The planner (scripted, in the reference implementation) proposes the refund tool call with a stable idempotency key. The broker evaluates the chain: the tool exists; arguments parse; the rate limit is far away; Alice's role holds `refund.propose`; her token carries the matching scope; the key is present. The mutating flag routes the call through tiering: eighty dollars exceeds the cap, so the tier is T2. The scripted human approver — Priya Nair, a support lead whose delegated authority covers up to twice the cap — approves, and the approval is recorded as evidence with her name and reason. The tool re-verifies eligibility itself (never trusting the planner to have checked), the settlement happens exactly once under the idempotency key, and the receipt `RF-2077-A` lands in the ledger beside the approval.

Now replay the same moment as an attack. An auditor's token attempts the same refund: denied at the role check (`IAM-01`), logged, and answered with a polite refusal. A token whose scopes omit refunds: denied at the scope check (`IAM-02`). A duplicate retry after a network timeout: the broker returns the original receipt with `idempotentReplay: true` and settles nothing further. Every branch is visible in the evidence ledger — which is the point of recording allows as well as denials: an audit that only records failures cannot answer "who did this legitimately?"

![Idempotency at work: the retry that tried twice settles once — attempt two returns the original receipt, and the audit trail shows both.](assets/c06-double-refund.png)

:::callout GOVERNANCE RULE
Autonomy is earned, not declared. Graduating an action to a lower oversight tier requires evaluation evidence and a named approver. The tier table is a product the governance team owns — engineering proposes, evidence decides.
:::

## Key Concepts

- **Two grants**: role permissions (what the human may do) and token scopes (what the agent may do for them, this request); both checked on every call.
- **OBO tokens**: signed, expiring, tenant-bound, narrowly scoped — the agent rides the user's identity and never holds its own broad powers; runtime identities hold nothing at all.
- **Deny-by-default broker**: schema → rate → role → scope → idempotency → tier, with named policy ids and evidence recorded for allows and denials alike.
- **HITL tiers T0–T3** grade actions by risk; moving down a tier is a governance decision backed by evidence.
- **Blast-radius budgets and session isolation** bound the worst hour and prevent cross-session bleed — by construction, not convention.
