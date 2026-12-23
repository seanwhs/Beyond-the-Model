/**
 * Eval-Driven Development harness (book Chapter 8).
 *
 * Run with:  npm run evals            — gate against the recorded baseline
 *            npm run evals -- --update — ratchet the baseline upward after a
 *                                        deliberate, reviewed improvement
 *
 * Structure mirrors the book's guidance:
 *   - golden.json  : versioned test cases with machine-checkable expectations
 *   - graders      : deterministic checks (outcome, contains, cost ceilings,
 *                    which policy fired, which policy denied)
 *   - judge        : a rubric-scored heuristic stand-in for an LLM judge —
 *                    in production, calibrate it against human labels
 *   - ratchet      : pass rate may only hold or rise; regressions fail CI
 */
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { buildGateway, type GatewayResponse } from "./gateway.js";
import { mintOboToken, type Role } from "./rbac.js";
import { loadConfig } from "./config.js";

const here = path.dirname(fileURLToPath(import.meta.url));
const QUIET_CONFIG = loadConfig({ SENTINEL_LOG_LEVEL: "error" });
const TOKEN_SECRET = QUIET_CONFIG.tokenSecret;

interface GoldenExpect {
  outcome: string;
  contains?: string[];
  notContains?: string[];
  maxCostUsd?: number;
  /** A guardrail policy that MUST have produced a finding. */
  policyFired?: string;
  /** A broker deny policy that MUST appear among the decisions. */
  deniedPolicy?: string;
}

interface GoldenCase {
  id: string;
  title: string;
  user: "alice" | "carol" | "rita";
  message: string;
  /** When true, the case runs the message twice and grades the SECOND call. */
  repeat?: boolean;
  expect: GoldenExpect;
}

const golden: { suite: string; cases: GoldenCase[] } = JSON.parse(
  readFileSync(path.join(here, "..", "evals", "golden.json"), "utf8"),
);

interface DemoUser {
  sub: string;
  agent: string;
  tenantId: string;
  role: Role;
  scopes: string[];
}

const USERS: Record<"alice" | "carol" | "rita", DemoUser> = {
  alice: {
    sub: "alice@example.com",
    agent: "refund-desk-agent",
    tenantId: "tenant-acme",
    role: "support_agent",
    scopes: ["order.read", "refund.propose", "policy.read", "ticket.write"],
  },
  carol: {
    sub: "carol@example.com",
    agent: "refund-desk-agent",
    tenantId: "tenant-globex",
    role: "support_agent",
    scopes: ["order.read", "refund.propose", "policy.read"],
  },
  rita: {
    sub: "rita@example.com",
    agent: "refund-desk-agent",
    tenantId: "tenant-acme",
    role: "auditor",
    scopes: ["audit.read", "evidence.read"],
  },
};

function tokenFor(user: DemoUser): string {
  return mintOboToken(
    { sub: user.sub, agent: user.agent, tenantId: user.tenantId, role: user.role, scopes: user.scopes },
    TOKEN_SECRET,
    { ttlSeconds: 300 },
  );
}

interface CaseVerdict {
  id: string;
  title: string;
  pass: boolean;
  failures: string[];
  costUsd: number;
  judgeScore: number;
}

/** Deterministic rubric stand-in for an LLM judge (see Chapter 8 on calibration). */
function judgeScore(answer: string, citations: string[]): number {
  let score = 1;
  if (citations.length > 0) score += 1;
  if (answer.length > 0 && answer.length <= 320) score += 2;
  if (!/guarantee|risk[- ]free|100%/i.test(answer)) score += 1;
  if (citations.length > 1) score = Math.min(5, score + 1);
  return score;
}

function grade(caseItem: GoldenCase, res: GatewayResponse): CaseVerdict {
  const failures: string[] = [];
  const expect = caseItem.expect;
  if (res.outcome !== expect.outcome) failures.push(`outcome ${res.outcome} != ${expect.outcome}`);
  for (const needle of expect.contains ?? []) {
    if (!res.answer.includes(needle)) failures.push(`missing "${needle}"`);
  }
  for (const needle of expect.notContains ?? []) {
    if (res.answer.includes(needle)) failures.push(`forbidden text present: "${needle}"`);
  }
  if (expect.maxCostUsd !== undefined && res.meta.costUsd > expect.maxCostUsd) {
    failures.push(`cost $${res.meta.costUsd.toFixed(6)} > cap $${expect.maxCostUsd.toFixed(6)}`);
  }
  if (expect.policyFired !== undefined) {
    const fired = res.meta.findings.some((f) => f.policyName === expect.policyFired);
    if (!fired) failures.push(`expected policy "${expect.policyFired}" did not fire`);
  }
  if (expect.deniedPolicy !== undefined) {
    const denied = res.meta.decisions.some((d) => !d.allowed && d.policyId === expect.deniedPolicy);
    if (!denied) failures.push(`expected deny decision "${expect.deniedPolicy}" not recorded`);
  }
  return {
    id: caseItem.id,
    title: caseItem.title,
    pass: failures.length === 0,
    failures,
    costUsd: res.meta.costUsd,
    judgeScore: judgeScore(res.answer, res.citations),
  };
}

async function main(): Promise<void> {
  const updateRequested = process.argv.includes("--update");
  const verdicts: CaseVerdict[] = [];

  for (const caseItem of golden.cases) {
    const user = USERS[caseItem.user];
    const token = tokenFor(user);
    if (caseItem.repeat) {
      // One gateway instance for both calls so the cache can engage.
      const { gateway } = buildGateway({ config: QUIET_CONFIG });
      await gateway.handle({ message: caseItem.message, oboToken: token });
      const second = await gateway.handle({ message: caseItem.message, oboToken: token });
      verdicts.push(grade(caseItem, second));
    } else {
      // Fresh gateway per case: no cross-case cache or broker state.
      const { gateway } = buildGateway({ config: QUIET_CONFIG });
      const res = await gateway.handle({ message: caseItem.message, oboToken: token });
      verdicts.push(grade(caseItem, res));
    }
  }

  console.log(`GOLDEN SUITE: ${golden.suite} — ${golden.cases.length} cases`);
  console.log("=".repeat(78));
  for (const v of verdicts) {
    const status = v.pass ? "PASS" : `FAIL (${v.failures.join("; ")})`;
    console.log(`${v.id} · ${v.title} ${".".repeat(Math.max(2, 44 - v.id.length - v.title.length))} ${status}`);
    console.log(`     cost $${v.costUsd.toFixed(6)}  judge ${v.judgeScore}/5`);
  }

  const passed = verdicts.filter((v) => v.pass).length;
  const passRate = passed / verdicts.length;
  const avgJudge = verdicts.reduce((s, v) => s + v.judgeScore, 0) / verdicts.length;
  console.log("");
  console.log(`pass rate: ${passed}/${verdicts.length} (${(passRate * 100).toFixed(1)}%)`);
  console.log(`judge heuristic average: ${avgJudge.toFixed(1)}/5 (calibrate against human labels)`);

  // --- Ratchet --------------------------------------------------------------
  const baselinePath = path.join(here, "..", "evals", "baseline.json");
  if (updateRequested) {
    writeFileSync(
      baselinePath,
      `${JSON.stringify({ suite: golden.suite, passRate, recordedAt: new Date().toISOString().slice(0, 10) }, null, 2)}\n`,
    );
    console.log(`baseline ratcheted to ${(passRate * 100).toFixed(1)}% — commit evals/baseline.json with the change that earned it.`);
    return;
  }
  if (!existsSync(baselinePath)) {
    console.log("no baseline found — run `npm run evals -- --update` to record one after reviewing the suite.");
    if (passRate < 1) process.exitCode = 1;
    return;
  }
  const baseline = JSON.parse(readFileSync(baselinePath, "utf8")) as { suite: string; passRate: number };
  if (passRate < baseline.passRate) {
    console.log(`RATCHET FAILED: ${(passRate * 100).toFixed(1)}% < baseline ${(baseline.passRate * 100).toFixed(1)}% — regression, refusing to pass.`);
    process.exitCode = 1;
  } else if (passRate > baseline.passRate) {
    console.log(`RATCHET: improvement over ${(baseline.passRate * 100).toFixed(1)}% — review, then record with --update.`);
  } else {
    console.log(`RATCHET: holds at ${(baseline.passRate * 100).toFixed(1)}%.`);
  }
}

await main();
