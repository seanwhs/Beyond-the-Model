# Appendix A — The Leader's Diagnostic Checklist

Take these ten questions into your next engineering, product, or architecture review. They compress the operating model of Chapter 10 into a checklist a leader can hold without a whiteboard. A "no" is not a failure — it is the next quarter's backlog, discovered before an incident discovers it for you.

1. **Vendor resilience.** If our primary model provider goes down or doubles pricing tomorrow, how many lines of code must change — and how long does failover actually take? (Chapter 4)
2. **Deterministic boundaries.** Where are our critical business rules enforced — inside prompt text that can be talked around, or inside deterministic code outside the model? (Chapter 3)
3. **Evaluation maturity.** When we change a prompt, a chunking strategy, or a model version, do we have an automated regression score proving it improved — or are we relying on manual spot-checks? (Chapter 8)
4. **Access control at retrieval.** Can a user retrieve insights from a document via our AI assistant that would trigger a 403 Forbidden error if they tried to open it directly? (Chapter 5)
5. **Failure and fallback design.** When the system is not confident — or an upstream tool times out — does it fail gracefully into a human-in-the-loop workflow, or does it guess? (Chapters 3 and 7)
6. **True TCO visibility.** Do we know our fully loaded cost per successfully resolved business outcome — including retries, human escalations, and evaluation — not just our cost per million tokens? (Chapter 1)
7. **Autonomy boundaries.** For each agent in production, can we state precisely which actions it may take without a human — and was that boundary a governance decision with evidence behind it? (Chapter 10)
8. **Blast radius.** What is the maximum financial, data, or reputational damage our most privileged agent could do in one hour before a human would notice — and are there hard caps enforcing it? (Chapter 7)
9. **Traceability.** Given any AI-influenced decision from last month, can we reconstruct the inputs, evidence, model version, rules, and human approvals behind it in under an hour? (Chapter 9)
10. **Observability SLOs.** Do we monitor AI *quality* — faithfulness, override rate, abstention rate — with the same rigor as uptime and latency, or only the infrastructure beneath it? (Chapter 9)

# Appendix B — Glossary

| Term | Definition |
| --- | --- |
| ABAC / RBAC | Attribute- and role-based access control; permission models that must be enforced inside retrieval, before results enter the context window. |
| Abstention | A deliberate "I can't answer this reliably" outcome that escalates to a human; a healthy system abstains visibly rather than guessing silently. |
| Apply point | Where a guardrail policy inspects traffic: input, output, tool arguments, or tool results. |
| Autonomy level | A governed tier defining which actions a system may take without human approval; graduating levels requires evaluation evidence. |
| Blast radius | The maximum damage a compromised or confused agent can cause before detection, bounded by spend caps, transaction limits, and scoped tokens. |
| Canonical JSON | Deterministic serialization (sorted keys, no whitespace) that lets the same event hash identically everywhere. |
| Context engineering | The discipline of controlling exactly what the model knows at answer time: retrieval, freshness, authority, compression, provenance. |
| Cost per resolution | Fully loaded spend divided by successfully resolved business outcomes — the only cost metric that tells the truth to leadership. |
| EDD | Eval-Driven Development: treating evaluation suites like unit tests — versioned, owned, and gating every change. |
| Evidence ledger | An append-only, hash-chained record of security-relevant decisions whose tampering is mathematically detectable. |
| Fail-closed | Defaulting to abstain/escalate when validation, authorization, or confidence checks fail; the opposite of a best-effort guess. |
| HITL | Human-in-the-loop; graded tiers (T0–T3) from fully automated to two-person approval, assigned per action by risk. |
| Idempotency key | A stable per-action identifier ensuring retries never double-apply a mutating operation such as a refund. |
| LLM-as-a-judge | Using a model with a calibrated rubric to grade outputs at scale; the judge itself must be periodically checked against human labels. |
| OBO token | On-behalf-of credential: short-lived, scoped, signed proof that an agent may act for a specific user within specific limits. |
| Prompt injection | The structural vulnerability of instructions and data sharing one token channel; mitigated by defense in depth, never by a clever prompt alone. |
| Ratchet | The committed evaluation baseline that may hold or rise, never fall — regressions refuse to merge. |
| Shadow evaluation | Routing sampled or mirrored traffic to a candidate model and scoring it against the golden suite before live cutover. |
| TTFT | Time-to-first-token; the perceived responsiveness of a streaming answer, often more important to UX than total generation time. |
| ZDR | Zero-data-retention: a contractual guarantee that a provider stores no customer prompts or outputs after a request completes. |

# Appendix C — Where to Go Next

The learning system around this book is designed to be finished, not admired. The **Companion Workbook** turns every chapter into a hands-on lab with complete worked answer keys — reliability arithmetic to forensic drills. The **tutorial series** in `tutorials/` builds the entire Sentinel Gateway from an empty folder in nine parts, each ending in a verification you can run offline. The **interactive site** renders the full curriculum, hosts a 3D simulation of the gateway defending itself, and accepts your own uploads into a library that persists locally. About the author: Sean Wong is an Enterprise Architect, AI-Native Full-Stack Developer, and ACTA-certified Technical Trainer based in Singapore, working at the intersection of agentic AI engineering and cybersecurity operations — designing secure, AI-augmented systems for high-stakes environments and helping engineers and technical leaders in Singapore and regulated industries move from experimental AI pilots to resilient production systems.
