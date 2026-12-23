# Chapter 8 — Eval-Driven Development: The New Unit Testing

Without deterministic pass/fail assertions, teams default to vibes-based engineering — tweaking a prompt, glancing at five manual examples, and shipping to production hoping nothing broke. This is the software equivalent of deleting your test suite and trusting your memory. The remedy is **Eval-Driven Development (EDD)**: treating evaluation suites like unit tests — versioned, owned, and gating every change to prompts, retrieval, or models. This chapter builds the discipline: golden datasets, layered graders, judge calibration, production feedback loops, and the ratchet that makes regressions impossible to merge.

## The Four Questions

| Question | Short answer |
| --- | --- |
| What is EDD? | A development practice where a versioned golden suite gates every change: if the pass rate falls, the change does not ship — no debate, no vibes. |
| Why does it matter? | Because every AI component change (prompt, model, chunking, router rule) can silently break something else, and only a suite sees the whole board at once. |
| When do you need it? | Before the second change to any prompt — which is to say, immediately. Offline suites gate deployment; production metrics judge the deployment. |
| How does it work? | Golden cases with machine-checkable expectations, deterministic graders first, calibrated judges for nuance, feedback flywheels from production failures, and a ratchet in CI. |

## What It Is: The Golden Suite

A **golden case** is one scenario with machine-checkable expectations. In the companion implementation, twelve cases cover the full behavioral surface: an order-status answer that must cite the order and stay under a cost ceiling; the identical repeat request that must be served from cache at zero cost; a small refund that must settle with a receipt id; a blatant injection that must be refused *with the anti-injection policy recorded as fired*; a subtle above-cap request that must escalate to a human; PII that must be restored for its owner and appear nowhere else; a leaked credential that must remain redacted with its citation intact; an auditor's refund attempt that must show a specific deny decision; another tenant's order that must be invisible; a duplicate retry that must be absorbed; and an empty message that must be refused.

Look closely at what the cases assert. The strongest ones do not merely assert outcomes — they assert that **the intended control fired**: `policyFired: "anti-injection"` on the injection case, a specific deny decision id on the authorization case. That strictness is the difference between a security suite and a feel-good checklist: deleting a guardrail must make cases fail, or the suite is measuring luck rather than controls.

The graders layer by cost. Deterministic checks run first because they are cheap and unambiguous: outcome equality, substring presence and absence, policy-fired checks, cost ceilings. A rubric-scored judge handles nuance — in the offline implementation a transparent heuristic (citations present, answer concise, no forbidden promises), in production an LLM-as-a-judge with a calibrated rubric. And the judge is itself a model: it drifts, so it must be periodically scored against human-labeled samples, with judge–human agreement reported and recalibration triggered below threshold. Never let a single judge grade a high-stakes change without a deterministic cross-check.

![The EDD loop: changes pass the golden gate, ship, and production failures flow back as permanent regression cases.](assets/d08-eval-loop.png)

## Why It Matters: The Ratchet

The ratchet is one file and one rule: the suite records its best pass rate in a committed baseline, and CI refuses any change that scores below it. **Pass rate may hold or rise — never fall.** The reference implementation's failure output is worth savoring, because it is what protecting a system feels like:

```text
pass rate: 11/12 (91.7%)
RATCHET FAILED: 91.7% < baseline 100.0% — regression, refusing to pass.
4/6 probes passed — controls breached — do not ship.
exit code: 1
```

That output is what a colleague sees after "temporarily" disabling an injection guardrail: three suites fail at once (the case that asserts the policy fired, the red-team probe that attacks through it, and the ratchet that refuses the score), and the merge is dead. Improvements ratchet upward deliberately: a reviewed change that raises the pass rate re-records the baseline with `--update`, and the baseline file's history becomes a ledger of earned improvements. The statistical maturity to support it: track pass rates across hundreds of cases with confidence intervals rather than anecdotal wins, and use pairwise comparisons for subjective dimensions — they map naturally to canary rollouts.

Vibes-based engineering gets a report card in the end. "It feels better" is replaced by "it improved 4.2 points, with no regressions" — and the scorecard is not an ornament; it is the merge condition.

![The vibes engineer meets the eval scorecard: every claim earns its number or does not ship.](assets/c07-report-card.png)

## When to Trust the Suite — and Its Failure Modes

Trust the suite to gate *deployment*, and only that. Online metrics — deflection rate, override rate, correction edits, escalation accuracy — decide whether the deployment was actually good, and any divergence between offline wins and online regressions is itself a dataset defect to fix. Three failure modes deserve named defenses. **Overfitting to the suite**: if teams optimize until cases pass rather than until answers improve, the suite has become the goal — counter it by growing cases from production failures (every incident becomes a permanent regression test) rather than from imagination. **Staleness**: a suite that never changes slowly stops representing reality — schedule case reviews like dependency upgrades. **Judge capture**: an LLM judge graded against its own outputs drifts into self-agreement — calibrate against human labels, always.

## How It Works in Practice: A Change, Gated

Follow one change through the gate. A teammate edits the routing rules to send more refund traffic to the small model. CI runs the suite: every case builds a fresh, isolated gateway (no shared cache state, no receipt-count leakage — determinism is manufactured, not hoped for), executes the request, and grades it. Eleven cases pass; the cost-ceiling grader on simple answers catches the twelfth — the frontier-tier case now routes to the small model and misses a citation the golden case demands. The ratchet refuses the change. The teammate reverts the rule, or improves the small model's citation behavior and re-submits, or documents a deliberate policy change with the baseline update. What never happens: the regression merging silently and surfacing as a support incident in three weeks.

The same machinery prices the future. **Shadow evaluation** routes a mirror of production traffic — or a sampled fraction — to a candidate model and scores it against the golden suite before any live cutover; new models earn production traffic through evidence. Paired with the gateway's per-call cost telemetry from Chapter 4, the shadow report reads like a financial prospectus: quality delta, cost delta, risk notes — a model upgrade decision with numbers attached instead of a launch-week leap of faith.

:::callout OPERATING RULE
A change request that cannot state which eval suite covers it, and what the score delta was, should not ship. Treat evaluation artifacts like code: versioned, reviewed, owned.
:::

## Key Concepts

- **EDD**: golden suites gate every change; pass rates carry confidence intervals; "it feels better" is not a merge condition.
- **Assert the control, not just the outcome**: `policyFired` and deny-decision checks make deleting a defense fail the build.
- **Layered graders**: deterministic checks first, calibrated judges for nuance, human labels as the calibration floor.
- **The ratchet**: a committed baseline that may hold or rise, never fall — with improvements recorded deliberately.
- **Offline gates, online judges**: the suite gates deployment; production metrics judge the deployment; divergences are dataset defects.
