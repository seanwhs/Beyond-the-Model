# Chapter 5 — Data and Context Engineering: Retrieval That Deserves Trust

Models are reasoning engines, not repositories of your company's institutional truth. Out of the box, they are blind to proprietary workflows, pricing exceptions, and internal policies. Consequently, the bottleneck in enterprise AI is rarely model weights — it is **context engineering**: the discipline of controlling exactly what the model knows at the moment it answers, and being able to prove where that knowledge came from. This chapter covers ingestion, retrieval, access control, and the product discipline that separates a corpus from a junk drawer.

## The Four Questions

| Question | Short answer |
| --- | --- |
| What is context engineering? | The design of the ingestion-to-retrieval pipeline — layout-aware parsing, freshness, hybrid search, reranking, access control — that decides what enters the model's context window. |
| Why does it matter? | Because a model can only reason over what it is shown, and feeding it uncurated data automates the delivery of outdated answers with authoritative polish. |
| When does it matter most? | Whenever answers cite internal knowledge: policies, contracts, product documentation, customer records — anywhere "correct" has a source. |
| How do you do it well? | Treat the corpus as a product with an owner and quality metrics; enforce access control *inside* retrieval; chunk along logical structure; keep structured data a first-class citizen. |

## What It Is: The Corpus Is a Product

Most enterprise data is actively hostile to retrieval: unstructured PDFs with nested tables, fragmented SaaS silos, conflicting versions of the same procedure, and stale wiki pages untouched in years. Feeding uncurated data into a retrieval pipeline simply automates the delivery of outdated answers with high confidence — arguably worse than no system at all, because it scales misinformation with authoritative polish. True readiness happens *before* a single prompt is evaluated, and it has a checklist:

- **Layout-aware ingestion** that preserves tables, headers, and structure rather than flattening them into broken text. A pricing table crushed into a stream of numbers is worse than useless; a table preserved with row-column semantics is gold.
- **Document freshness and authority tracking** that automatically deprecates superseded policies and weights canonical sources above chat threads. Every chunk carries provenance: source system, owner, effective date, authority tier.
- **Hybrid retrieval** combining dense semantic vectors with sparse keyword search, so exact part numbers, SKUs, and legal clauses are not lost in embedding space. Semantic search finds "the refund policy"; keyword search finds "Section 4.2(b), Clause 7."
- **Context compression and reranking** to defeat "lost in the middle" degradation by feeding the model only the highest-signal chunks. More context is not better context; precision beats volume.
- **Chunking as domain modeling.** Chunk boundaries should follow the logical structure of the document — clauses, sections, ticket threads — not a fixed token count. A clause cut in half is a lawsuit waiting to happen; a chunk that carries its own heading and context is self-sufficient evidence.
- **Query understanding** — classify intent, decompose compound questions, expand acronyms, rewrite colloquial queries into retrieval-friendly form. This lightweight pre-retrieval stage routinely lifts answer quality more than swapping embedding models does.
- **Structured data alongside unstructured.** Many questions ("what was last quarter's revenue for the region?") should never hit a vector store at all; governed text-to-SQL or direct API access to systems of record belongs in the retrieval portfolio as a first-class citizen.
- **Freshness SLOs per source.** A support knowledge base updated hourly and an annual report indexed yearly need different sync pipelines — and different trust labels in the UI.

The discipline that binds the list together: treat the retrieval corpus as a **product** with an owner, a roadmap, quality metrics (citation hit rate, staleness ratio, duplicate density), and a deprecation process — not as a one-time ingestion job.

## Why It Matters: Access Control Is a Retrieval Concern

Here is the security question that separates a demo corpus from an enterprise one. Can a user retrieve, through your AI assistant, insights from a document that would return a flat "403 Forbidden" if they tried to open it directly? If the answer is yes, the assistant is a privilege escalation path with a friendly interface. An intern asking the internal chatbot for executive compensation bands should hit a filter, not receive a verbatim summary.

**RBAC-aware retrieval** embeds role-based and attribute-based access control directly into the index: if a document is restricted to HR executives, the vector store must enforce that filter *before* similarity search executes. Filtering *after* retrieval is too late — the sensitive text is already in the context window, and models are not reliable at keeping secrets they have already read. In the companion implementation, the search tool applies the caller's role-derived department set and a restricted-document permission check *before* any matching happens; a support agent fishing for compensation data gets an empty result set, not a leak.

![Filter before matching: restricted documents never enter the context window. Post-filtering is too late.](assets/d05-rbac-retrieval.png)

Every chunk should also carry its trust tier into the prompt itself — provenance tagging — so the model (and the audit log) can distinguish a policy PDF from an anonymous support email. And the context window itself should be treated as untrusted input: mark retrieved content unambiguously with delimiters, instruct the model to treat fenced content as data rather than instructions, and — because you cannot fully stop injection on the way in — bound the damage on the way out with strict output schemas and deterministic authorization on every action (Chapters 3 and 6).

## When to Invest — and When a Vector Store Is the Wrong Tool

Invest fully when answers cite internal knowledge: policies, contracts, procedures, customer records. Anywhere "correct" has a source, provenance and freshness are part of correctness. Reach for lighter tools when the knowledge is genuinely small (a few pages fit in the context window — just include them), or when the truth lives in a database rather than documents (route to structured query, not to embeddings). The expensive mistake is uniform treatment: indexing three pages of policy into a vector database while asking that same database to answer revenue questions it cannot possibly answer.

## How It Works in Practice: A Request Through the Retrieval Layer

In the reference implementation, the policy corpus is small enough to print, but every principle is real. Documents carry an identifier, a department, and a classification: a billing policy (internal), a logistics policy (internal), an incident-response runbook (internal, and — deliberately — containing a leaked credential so Chapter 6 can catch it), an HR compensation document (restricted), and a poisoned vendor appendix planted for the red team (Chapter 10). A support agent's search applies their role's department set before matching; a query about "incident response key rotation" matches the runbook and returns its text — through the tool-result guardrail, which redacts the credential to `[REDACTED-SECRET-1]` before the model sees it. The answer arrives with a citation to the runbook's identifier, and the placeholder survives into the user-visible response because restore privileges belong only to the owner of redacted input, never to content from someone else's document.

The measurable outcomes to manage the corpus by are small in number and unforgiving: **citation hit rate** (what fraction of answers cite a retrievable chunk), **staleness ratio** (how much of the index is past its freshness SLO), and **duplicate density** (how many ways the same fact is represented inconsistently). Instrument which retrieved chunks actually get cited; prune or re-weight the ones that never do. The corpus, like everything else in this book, is a system under test — and Chapter 8's golden suite will treat a wrong citation exactly like a wrong answer: as a regression.

:::callout DESIGN RULE
Access control lives in the retrieval filter, not in the prompt. "Please respect confidentiality" is not an access-control system; a `where` clause executed before similarity search is.
:::

Your intern asks the assistant for executive pay bands and receives a polite summary — the post-filter ran too late. The diagram's left half is the fix: the restricted document never even entered the context window.

## Key Concepts

- **Context engineering beats model swapping**: what the model knows at answer time — and whether you can prove where it came from — is the real quality lever.
- **The corpus is a product**: owned, versioned, measured (citation hit rate, staleness, duplicates), with a deprecation process.
- **RBAC-aware retrieval filters before matching**: post-filtering leaks; pre-filtering protects; restricted documents must never reach the prompt.
- **Chunk along logical structure, not token counts**; carry provenance and trust tiers into the prompt; keep structured data a first-class citizen.
- **Freshness SLOs per source** turn "how stale is this answer?" from an archaeology question into a dashboard.
