# Chapter 9 — Observability and Evidence: X-Raying the Probabilistic Stack

You cannot operate what you cannot see. Traditional application monitoring — latency, error rate, throughput — is necessary but radically insufficient for AI systems, which add new observability dimensions: retrieval quality, faithfulness, abstention rates, override rates, and cost distributions that can swing on a single routing change. This chapter builds the two artifacts that make an AI system operable and auditable: **traces** that let you replay any interaction, and an **evidence ledger** that lets you prove, months later, exactly who decided what and why. It also draws the privacy line between the two — because the audit log and the debug trace are different artifacts with different access rules.

## The Four Questions

| Question | Short answer |
| --- | --- |
| What is AI observability? | Trace-level transparency plus quality telemetry: every interaction replayable, and quality SLOs (faithfulness, citation coverage, abstention, override) monitored beside uptime. |
| What is the evidence ledger? | A hash-chained, append-only record of security-relevant decisions — policy verdicts, guardrail hits, approvals, effects — whose tampering is mathematically detectable. |
| Why do both matter? | Because "replay the trace in minutes" is the difference between debugging and archaeology, and "trust me" is not an audit posture. |
| How do they stay honest? | Canonical hashing, chained integrity, external head anchoring, privacy rules that keep content out and hashes in. |

## What Traces Are

Every production interaction should produce a complete, replayable trace: the query, the rewritten query, retrieved chunks with scores, prompt assembly, model output, tool calls, validation results, and the final response. When something goes wrong, "replay the trace" must take minutes, not archaeology. In the companion implementation, a single request leaves a trail of structured events — request received, guardrail findings, policy decisions, tool invocations, escalations, completion with cost — all bound together by a request id that the logger's child-bindings carry automatically into every line. The trace is the *why did it do that?* artifact: the support agent's one-click "why did it say that?" view from Chapter 2 is this chapter's machinery wearing a user interface.

Quality telemetry is the half that traditional APM never imagined. Track faithfulness scores on a sampled basis, citation coverage, abstention rate, escalation rate, and override rate as first-class SLOs alongside latency and error rate — because a system can be 99.99% available and quietly failing customers. Drift dashboards watch input distributions (query length, language mix, topic clusters), output distributions, and confidence distributions over time: sudden shifts mean either a user population change (product information) or a silent upstream change (an incident). Cost telemetry lands at every granularity — per feature, per team, per model — with anomaly alerts on burn-rate spikes, so runaway loops and cache stampedes page someone within minutes rather than appearing on an invoice.

Privacy-preserving observability is the third leg, and it is a design constraint, not a compliance afterthought. Traces contain prompts and possibly user data; apply redaction and retention policies to telemetry itself, scope trace access like any other sensitive log, and store hashes where content would do. The reference implementation's gateway records the SHA-256 hash and character count of every incoming message — never the message itself — which is enough to correlate events and reconstruct flows without retaining a single raw prompt.

## What the Evidence Ledger Is

Where traces serve debugging, the evidence ledger serves accountability. Every security-relevant decision is appended to an **append-only, hash-chained ledger**: each event contains the hash of its predecessor, computed as a SHA-256 digest over the previous hash plus a canonical serialization of the event body. Canonical JSON — sorted keys, no whitespace — guarantees that "the same event" always hashes identically across processes and languages. The chain yields three properties from one mechanism: **integrity** (alter one event and its stored hash no longer matches the recomputation), **ordering and completeness** (remove or reorder events and the predecessor links break), and **replayability** (an auditor needs only the exported JSON-Lines file and a copy of the verification function — no access to your systems).

The failure taxonomy is worth memorizing because each shape tells a different forensic story. Editing an event's content in place fails verification as `CONTENT_TAMPERED`. Deleting or reordering a middle event fails as `CHAIN_BREAK`. Truncating the tail — deleting the most recent events — is the one attack a locally verified chain cannot see, which is why production systems **anchor chain heads externally**: the running head hash is pushed to another system's append-only storage (or signed and timestamped), so even perfect local forgery fails the external comparison.

```text
verify(events):
  EMPTY_OK            → nothing to verify (a fresh chain)
  OK                  → every hash recomputes, every link matches
  CONTENT_TAMPERED    → an event body was edited after the fact
  CHAIN_BREAK         → events deleted or reordered
```

What enters the ledger is as important as the chain itself. Decision metadata only: who acted, which policy decided, allowed or denied and why, approval identities, truncated masked samples, prompt hashes and character counts. What never enters: raw prompts, full tool outputs, redacted originals, and anything secret-shaped. The ledger respects the same privacy rules as the product — a rule the demo makes vivid by tampering with a *copy* of the exported evidence (flipping a denied decision to allowed) and showing verification answer `CONTENT_TAMPERED` while the live ledger still verifies clean.

![Hash-chained evidence: each event seals its predecessor; external anchoring makes even tail truncation detectable.](assets/d09-evidence-chain.png)

## Why It Matters: The Questions You Will Actually Be Asked

The ledger exists to answer specific questions, on deadline, to people with authority. "Who approved this eighty-dollar refund?" — `hitl.requested`, `hitl.approved` with the approver's name and reason, and the settlement receipt, on one chain. "Show the AI didn't decide alone" — the policy decisions and tier events beside every automated action. "Could staff have edited the record?" — a verification demo plus the anchoring policy. "What user data do your logs contain?" — the request-received payload: hash and length only. Organizations that can answer these in hours rather than quarters turn compliance from a department of no into a sales asset — verifiable trust as a differentiator in regulated markets — and the same evidence accelerates incident response, because "what did the system do between 14:00 and 14:20?" is a query, not an investigation.

![Quiet edits do not survive the wax seal: recomputed hashes expose the change to anyone holding the verification function.](assets/c08-seal.png)

## When to Chain — and When Not To

Hash-chain any record whose trust you may someday need to defend: security decisions, approvals, financial effects, access reviews. Do not chain high-volume debugging spans — chain the evidence, and let traces live in ordinary, access-controlled observability storage. Chaining everything is its own failure mode: a ledger that costs as much to operate as the system it protects gets quietly disabled, and an unchained audit trail was never really there.

## How It Works in Practice: The Forensics Drill

The drill from the companion implementation takes one minute and teaches the whole chapter. Export the ledger to JSON-Lines. Make a copy. In the copy, find a denied authorization decision and flip it to allowed. Run verification over the copy: `CONTENT_TAMPERED`, with the failing event's sequence number. Run verification over the original: `OK`. Nothing about the detection required access to production systems, cooperation from the application, or trust in the operator — the record defends itself, and the finder needs nothing but the exported lines and the public verification algorithm. That is the standard to hold every audit artifact to, in every system you ship.

:::callout OPERATING RULE
Evidence stores decision metadata and prompt hashes — never raw prompts or PII. If your audit trail would fail your own privacy review, it will also fail someone else's.
:::

## Key Concepts

- **Trace-level transparency**: every interaction replayable in minutes; quality telemetry (faithfulness, abstention, override) as first-class SLOs beside uptime.
- **Hash-chained evidence**: canonical JSON + SHA-256 chaining gives integrity, ordering, and replayability from one mechanism.
- **External head anchoring** closes the one gap a local chain cannot see — tail truncation.
- **Privacy by construction**: hashes in, content out; the audit log and the debug trace are different artifacts with different access rules.
- **Evidence-as-code**: verification is a public function over exported lines — an audit is a query, not a fire drill.
