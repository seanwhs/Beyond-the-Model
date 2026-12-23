# Chapter 3 — Deterministic Boundaries: The Model as Proposal Engine

The central tension of AI engineering is that traditional software operates on a deterministic contract — input A produces output B, every time — whereas large language models are inherently probabilistic: input A yields a distribution of plausible outputs. You cannot eliminate non-determinism inside the model. You *can* constrain it at the edges, and that is the whole discipline of this chapter: wrapping a probabilistic engine inside deterministic boundaries. The design slogan that organizes everything: **the model is a proposal engine.** Everything it emits — text, tool calls, plans, classifications — is a proposal until a deterministic component accepts it.

## The Four Questions

| Question | Short answer |
| --- | --- |
| What is a deterministic boundary? | A layer of ordinary code — schemas, state machines, typed tool contracts, rules engines — that validates, authorizes, and executes whatever the model proposes, failing closed on any deviation. |
| Why does it matter? | Because it converts "the model usually behaves" into "the system always behaves," which is the only standard production, money, and regulators recognize. |
| When do you need one? | Wherever a model output feeds another system: every tool call, every structured extraction, every automated action. Nowhere is it optional. |
| How does it work? | Schema-validate every output, govern transitions with a state machine, authorize every action through an independent chain, enforce idempotency on mutation, and never let the model be the sole custodian of a rule that matters. |

## What It Is

A deterministic boundary is not one component; it is a family of them, each answering a different way a proposal can go wrong:

- **Schema-enforced structured outputs.** Constrained decoding and strict validation before downstream code executes. If the model returns malformed JSON, the system fails closed — it does not "mostly parse."
- **State machines and directed workflows.** Explicitly governing which transitions are legally allowed next, rather than letting an autonomous agent improvise its own control flow. The model proposes; the state machine disposes.
- **Typed tool-calling contracts.** Strict parameter validation, idempotency keys, circuit breakers, explicit retry budgets. Every tool call is a contract with blast-radius limits.
- **Externalized business logic.** Hard rules — pricing caps, eligibility thresholds, compliance checks — live in testable code or policy engines, never buried inside a system prompt where they can be argued around.
- **Fail-closed defaults.** When validation, authorization, or confidence checks fail, the system abstains and escalates rather than guessing. The default path on uncertainty is always toward a human.
- **Separation of planning from execution.** Let the model propose a plan (a typed list of steps and calls), validate and authorize the plan deterministically, then execute it with a separate, auditable executor. Planning can be probabilistic; authorization and execution cannot.

![The model proposes; deterministic boundaries — schema, state machine, typed contracts, rules, approvals, idempotency — accept or reject.](assets/d03-proposal-engine.png)

The companion implementation embodies all six in one loop. The model is constrained by its protocol to emit exactly one JSON proposal per turn — a tool call, a final answer, or an escalation — and the runtime validates that proposal with a schema before doing anything with it. An unparseable proposal is not a puzzle to solve; it is an automatic escalation with the trace attached. That single design choice — fail closed on parse failure — quietly eliminates an entire category of "the agent did something weird" incidents.

```ts
// From the reference implementation: the proposal protocol, validated.
const ProposalSchema = z.object({
  proposal: z.enum(["tool_call", "final_answer", "escalate"]),
  tool: z.string().optional(),
  args: z.record(z.unknown()).optional(),
  idempotencyKey: z.string().optional(),
  answer: z.string().optional(),
  citations: z.array(z.string()).optional(),
  summary: z.string().optional(),
});
// An unparseable planner is an incident, not a puzzle: escalate, always.
```

## Why It Matters: Budgets Are Blast-Radius Brakes

Autonomy without budgets is not autonomy; it is abdication with extra steps. The reference implementation gives every agent run two hard limits — a maximum number of steps and a maximum total token spend — and treats exceeding either as a terminal event that escalates to a human with the full trace. These budgets are the reason a confused or hijacked planner cannot loop forever, burn money invisibly, or grind the API quota of an entire team into paste. The same logic extends to every mutating tool: rate limits per agent per tool bound the worst minute; spend caps bound the worst hour; scoped tokens bound everything (Chapter 7). When you later read the case study's question — "what is the maximum financial damage the most privileged agent could do in one hour before a human would notice?" — the answer is supposed to be a number you chose, not a number an attacker discovers.

The second reason is testing. Deterministic boundaries are exactly the parts of the system you can unit-test without a model in the loop. The reference implementation ships fifty tests and a twelve-case golden evaluation that run offline against a scripted model — possible only because authorization, idempotency, tiering, and budget logic live outside the probabilistic component. "Vibes-based engineering" is, operationally, the absence of this layer: if your only safety mechanism is a prompt, your only test strategy is hoping.

## When to Use It — and the Abstraction Tax

Use deterministic boundaries wherever a model output crosses a trust boundary: into a tool, into a database, into an email, into another model. There is one honest cost to name: **abstraction has a tax.** Over-constraining outputs to the lowest common denominator strips access to model-specific strengths — native structured-output modes, reasoning controls, tool-use formats. Keep the common path standard, allow escape hatches per model, and cover those hatches with the same evaluation suite as everything else (Chapter 8). The boundary should be a firewall, not a straightjacket: strict where money and data flow, generous where only text flows.

## How It Works in Practice: One Loop, Three Moves

The full loop is small enough to hold in your head. The model turn arrives and is parsed against the proposal schema — anything malformed escalates immediately. A `final_answer` proposal becomes the response, passing through the egress guardrails you will meet in Chapter 6. An `escalate` proposal ends the run with a pre-digested summary for a human queue. A `tool_call` proposal takes the scenic route: its arguments are guardrailed (payloads can hide inside arguments too), then the broker runs the full authorization chain from Chapter 5 — schema, rate limit, role permission, token scope, idempotency key, human-in-the-loop tier — before the tool executes and its result is guardrailed *again* on the way back, because retrieved content is untrusted even when your own system fetched it. The loop continues until an answer, an escalation, or a budget terminal state; at every iteration, tokens spent are accumulated against the budget, and at every decision, evidence is recorded (Chapter 9).

:::callout DESIGN SLOGAN
The model is a proposal engine. Everything it emits is a proposal until a deterministic component accepts it. Say it in design reviews until it stops sounding repetitive and starts sounding obvious.
:::

Your eager intern wants to refund the angry VIP five hundred dollars, no cap checks needed. The wall behind the intern — schemas, permissions, approval gates — is what actually holds. Interns mean well; walls help more.

![Your agent is an eager intern with a company card; the tool broker is the manager who checks the slip before any money moves.](assets/c03-intern.png)

## Key Concepts

- **The model proposes; the system disposes**: schema validation, state machines, typed contracts, externalized rules, fail-closed defaults, and planning/execution separation are the six boundaries that make probabilistic output production-safe.
- **Fail closed on uncertainty**: unparseable proposals, failed validations, and exhausted budgets escalate — they never guess.
- **Budgets are blast-radius brakes**: step limits, token limits, rate limits, and spend caps turn "what could the agent do?" into a number you chose.
- **Abstraction has a tax**: keep the standard path strict but allow per-model escape hatches, covered by the same evaluation suite.
- **Boundaries are what make the system testable offline** — the entire eval story of Chapter 8 stands on this chapter's foundations.
