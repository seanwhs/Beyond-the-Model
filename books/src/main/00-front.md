# About This Draft Edition

This book is labeled **Draft Edition** on its cover, in its running headers, and on every page footer — deliberately. The ideas inside are complete and production-grade; the label exists because enterprise AI architecture is a moving target and this text is designed to be revised against live deployments, not enshrined. Wherever this draft makes a judgment call, it says so; wherever it uses numbers that depend on your context, it marks them as illustrative sample data.

Draft does not mean unfinished. It means honest.

## How to Read This Book

This book teaches the architecture of enterprise AI systems — the discipline that sits between a compelling demo and a dependable production platform. It is written for readers who are smart and curious but who should not be expected to read minds. Every term of art is defined on first use. Every major concept is examined through the same four-question frame: **what** it is, **why** it matters, **when** to use it (and when not to), and **how** it works in practice, step by step.

Three reading paths work equally well:

- **The architect's path** — read Chapters 1 through 10 in order. Each chapter builds on the vocabulary of the previous one, and the running case study (a refunds agent at a fictional insurer, Meridian Mutual) grows from a naive prototype into a fully governed system.
- **The leader's path** — read Chapter 1 for the economics, Chapter 2 for the stack, Chapter 8 for evaluation, and Chapter 10 for the operating model. The Leader's Diagnostic at the end of the book then tells you which questions to take into your next review.
- **The builder's path** — read each chapter, then run the matching tutorial part in `tutorials/`, where every control described here is implemented in TypeScript you can execute on your laptop, offline, in minutes.

Throughout the book, worked examples come from a single runnable reference implementation — the **Sentinel Gateway** — so that diagrams, code, test outputs, and evaluation numbers all describe the same system. Sample data (orders, customers, policy documents, dollar amounts) is synthetic and marked as such; the AWS key, payment card, and IBAN used in examples are public documentation examples chosen so that scanners match but no real secret exists.

## The Case Study That Runs Through Everything

Meridian Mutual (SAMPLE DATA) is a mid-sized insurer. Its customer operations team handles order-status questions, delivery disputes, and refunds. Leadership wants an AI assistant — the **Refund Desk Agent** — to absorb repetitive volume. Compliance wants evidence, not assurances. Finance wants unit economics, not invoices shaped like mystery novels.

One system, three constituencies, and every chapter of this book. By Chapter 10, the same agent that began as a system prompt and an API key will carry guardrails, scoped identity, human approval tiers, a tamper-evident evidence ledger, an evaluation ratchet, and a red-team harness. The destination is not a smarter model. It is a trustworthy system — which is a different thing entirely.
