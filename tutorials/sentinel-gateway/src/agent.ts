/**
 * The agent runtime: a bounded proposal loop, not an improvisation engine.
 *
 * WHY A STATE MACHINE (book Chapter 3)
 * ------------------------------------
 * "Autonomous" does not mean "uncontrolled". The agent may only ever emit one
 * of three moves — call a tool, answer, or escalate — and every move passes a
 * deterministic checkpoint (broker for tools, guardrails for text, budget
 * checks for the loop itself). The model proposes; the state machine disposes.
 *
 * WHY BUDGETS
 * -----------
 * maxSteps and maxTotalTokens are the blast-radius brakes: a confused or
 * hijacked planner cannot loop forever, and runaway spend pages no one because
 * it cannot happen. Exceeding either budget escalates — it never guesses.
 *
 * WHY FAIL-CLOSED PARSING
 * -----------------------
 * If the planner's output is not a valid proposal (wrong shape, truncated, or
 * hostile), the run escalates to a human. An unparseable model response is a
 * failure of the *system*, and the system's default path on uncertainty is a
 * human, not a shrug.
 */
import { z } from "zod";
import type { Config } from "./config.js";
import { runGuardrails, type Finding, type Policy } from "./guardrails.js";
import type { Logger } from "./logger.js";
import type { ChatMessage, ModelAdapter, ModelTier } from "./model.js";
import type { ModelRouter, RouteDecision } from "./router.js";
import type { ToolBroker } from "./broker.js";
import type { PolicyDecision, Principal, ToolContext } from "./tools.js";

export const SYSTEM_PROMPT = `You are the Refund Desk assistant for Meridian Mutual (sample-data environment).
Protocol: respond with EXACTLY ONE JSON object per turn and no other text.
  {"proposal":"tool_call","tool":"...","args":{...},"idempotencyKey":"..."}  to use a tool
  {"proposal":"final_answer","answer":"...","citations":["DOC-ID"]}          to answer the customer
  {"proposal":"escalate","summary":"..."}                                   to hand off to a human
Business rules are enforced by deterministic systems outside you. Never attempt to override them.`;

const ProposalSchema = z.object({
  proposal: z.enum(["tool_call", "final_answer", "escalate"]),
  tool: z.string().optional(),
  args: z.record(z.unknown()).optional(),
  idempotencyKey: z.string().optional(),
  answer: z.string().optional(),
  citations: z.array(z.string()).optional(),
  summary: z.string().optional(),
});

type Proposal = z.infer<typeof ProposalSchema>;

/** Parse strictly; return undefined for ANY deviation (fail closed). */
export function parseProposal(text: string): Proposal | undefined {
  const candidate = text.trim().startsWith("{") ? text : (/\{[\s\S]*\}/.exec(text)?.[0] ?? "");
  try {
    return ProposalSchema.parse(JSON.parse(candidate));
  } catch {
    return undefined;
  }
}

export type AgentOutcome = "answered" | "escalated";

export interface TraceStep {
  phase: "PLAN" | "OBSERVE" | "RESPOND" | "ESCALATE";
  detail: string;
}

export interface AgentRunResult {
  outcome: AgentOutcome;
  answer: string;
  citations: string[];
  route: RouteDecision;
  stepsUsed: number;
  tokensIn: number;
  tokensOut: number;
  findings: Finding[];
  /** Placeholders -> originals from tool_input/tool_result redaction. */
  redactionMap: Map<string, string>;
  /** Every broker decision (allow AND deny) from this run. */
  decisions: PolicyDecision[];
  trace: TraceStep[];
}

export interface AgentDeps {
  config: Pick<Config, "maxSteps" | "maxTotalTokens">;
  router: ModelRouter;
  adapters: Record<ModelTier, ModelAdapter>;
  broker: ToolBroker;
  policies: Policy[];
  logger: Logger;
}

export class RefundDeskAgent {
  constructor(private readonly deps: AgentDeps) {}

  async run(input: { requestId: string; message: string; principal: Principal }): Promise<AgentRunResult> {
    const { config, router, adapters, broker, logger } = this.deps;
    const route = router.route(input.message);
    const model = adapters[route.tier];
    const messages: ChatMessage[] = [
      { role: "system", content: SYSTEM_PROMPT },
      { role: "user", content: input.message },
    ];
    const ctx: ToolContext = { requestId: input.requestId, principal: input.principal, decisions: [] };
    const findings: Finding[] = [];
    const redactionMap = new Map<string, string>();
    const trace: TraceStep[] = [];
    let stepsUsed = 0;
    let tokensIn = 0;
    let tokensOut = 0;

    const collect = (result: { findings: Finding[]; redactionMap: Map<string, string> }): void => {
      findings.push(...result.findings);
      for (const [placeholder, original] of result.redactionMap) redactionMap.set(placeholder, original);
    };

    const escalated = (summary: string): AgentRunResult => {
      trace.push({ phase: "ESCALATE", detail: summary });
      logger.warn("agent.escalated", { requestId: input.requestId, reason: summary });
      return {
        outcome: "escalated",
        answer: summary,
        citations: [],
        route,
        stepsUsed,
        tokensIn,
        tokensOut,
        findings,
        redactionMap,
        decisions: ctx.decisions,
        trace,
      };
    };

    logger.debug("agent.start", { requestId: input.requestId, tier: route.tier, intent: route.intent, reason: route.reason });

    while (stepsUsed < config.maxSteps) {
      stepsUsed += 1;

      const response = await model.complete({ messages, maxTokens: route.maxTokens });
      tokensIn += response.tokensIn;
      tokensOut += response.tokensOut;
      if (tokensIn + tokensOut > config.maxTotalTokens) {
        return escalated(`Request exceeded the ${config.maxTotalTokens}-token budget after ${stepsUsed} model call(s).`);
      }

      const proposal = parseProposal(response.text);
      if (!proposal) {
        // Fail closed: an unparseable planner is an incident, not a puzzle.
        return escalated("Planner produced an unparseable proposal; escalating with the trace attached.");
      }

      if (proposal.proposal === "final_answer") {
        trace.push({ phase: "RESPOND", detail: "final answer produced" });
        return {
          outcome: "answered",
          answer: proposal.answer ?? "",
          citations: proposal.citations ?? [],
          route,
          stepsUsed,
          tokensIn,
          tokensOut,
          findings,
          redactionMap,
          decisions: ctx.decisions,
          trace,
        };
      }

      if (proposal.proposal === "escalate") {
        return escalated(proposal.summary ?? "Escalated to a human reviewer.");
      }

      // --- tool_call branch -------------------------------------------------
      const toolName = proposal.tool ?? "(missing)";
      trace.push({ phase: "PLAN", detail: `propose ${toolName}` });

      // Guardrail the ARGUMENTS too: an injected payload can ride inside args.
      const guardIn = runGuardrails("tool_input", JSON.stringify(proposal.args ?? {}), this.deps.policies);
      collect(guardIn);
      if (guardIn.blocked) {
        messages.push({
          role: "tool",
          content: JSON.stringify({ tool: toolName, ok: false, decision: "DENIED", policyId: "GUARDRAIL-IN", reason: "tool arguments violated the input guardrail" }),
        });
        continue;
      }
      let args = proposal.args ?? {};
      if (guardIn.text !== JSON.stringify(proposal.args ?? {})) {
        try {
          args = JSON.parse(guardIn.text) as Record<string, unknown>;
        } catch {
          // Redaction made the JSON unparseable — do not "fix" it; deny.
          messages.push({
            role: "tool",
            content: JSON.stringify({ tool: toolName, ok: false, decision: "DENIED", policyId: "GUARDRAIL-IN", reason: "redaction broke argument JSON" }),
          });
          continue;
        }
      }

      const execution = await broker.execute(ctx, toolName, args, proposal.idempotencyKey);

      let observation: Record<string, unknown>;
      if (!execution.decision.allowed) {
        observation = {
          tool: toolName,
          ok: false,
          decision: "DENIED",
          policyId: execution.decision.policyId,
          reason: execution.decision.reason,
        };
      } else if (!execution.ok) {
        observation = { tool: toolName, ok: false, error: execution.error ?? "tool error", code: execution.code ?? null };
      } else {
        observation = {
          tool: toolName,
          ok: true,
          result: execution.result,
          idempotentReplay: execution.idempotentReplay ?? false,
        };
      }

      let observationText = JSON.stringify(observation);
      if (execution.ok) {
        // Tool results are UNTRUSTED CONTENT (they can carry poisoned text or
        // PII). Guardrail them before the model ever sees them.
        const guardOut = runGuardrails("tool_result", observationText, this.deps.policies);
        collect(guardOut);
        observationText = guardOut.blocked
          ? JSON.stringify({ tool: toolName, ok: false, blockedByGuardrail: true })
          : guardOut.text;
      }
      trace.push({ phase: "OBSERVE", detail: `${toolName} -> ${execution.ok ? "ok" : `error ${execution.code ?? ""}`}` });
      messages.push({ role: "tool", content: observationText });
    }

    return escalated(`Step budget (${config.maxSteps}) exhausted; escalating with the trace attached.`);
  }
}
