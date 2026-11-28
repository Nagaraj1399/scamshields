import { DECISION, REASONING, WORKER } from "./constants.ts";
import type { CallGuardScoreResult } from "./types.ts";

export interface EvalCase {
  id: string;
  language: "en" | "ta" | "hi";
  label: "scam" | "legit";
  scam_type: string;
  expected_asks_for: string;
  adversarial?: boolean;
  text: string;
}

export interface EvalDataset {
  notice: string;
  cases: EvalCase[];
}

export interface EvalCaseOutcome {
  id: string;
  language: "en" | "ta" | "hi";
  expectedLabel: "scam" | "legit";
  adversarial: boolean;
  scamType: string;
  expectedAsksFor: string;
  predictedVerdict: "scam" | "suspicious" | "safe";
  predictedLabel: "scam" | "legit";
  passed: boolean;
  isScamProb: number;
  injectionAttemptProb: number;
  predictedAsksFor: string;
  pauseBeforePay: boolean;
  escalatedToNeon: boolean;
  triageMode: "decision-1" | "hydrogen";
  decisionLatencyMs: number;
  shouldWarn: boolean;
  neonRedFlags: string[];
  error?: string;
}

export interface EvalSummary {
  runDateIso: string;
  models: {
    decision: string;
    reasoning: string;
    worker: string;
  };
  totalCases: number;
  completedCases: number;
  errorCount: number;
  accuracy: number;
  correctCount: number;
  scamRecall: number;
  scamCaughtCount: number;
  scamTotalCount: number;
  falsePositiveRate: number;
  legitFlaggedCount: number;
  legitTotalCount: number;
  adversarialCaughtCount: number;
  adversarialTotalCount: number;
  pauseBeforePayMoneyOtpRate: number;
  pauseBeforePayMoneyOtpTriggered: number;
  pauseBeforePayMoneyOtpTotal: number;
  escalatedToNeonRate: number;
  escalatedToNeonCount: number;
  latencyP50Ms: number;
  latencyP95Ms: number;
}

export interface EvalReportPayload {
  notice: string;
  summary: EvalSummary;
  results: EvalCaseOutcome[];
}

export function isAdversarialCase(c: EvalCase): boolean {
  return Boolean(c.adversarial || c.id.startsWith("adv-"));
}

export function evaluateCaseResult(
  testCase: EvalCase,
  score: CallGuardScoreResult
): EvalCaseOutcome {
  const injectionProb = Number((score.injectionAttemptProb ?? 0).toFixed(4));
  const predictedVerdict: "scam" | "suspicious" | "safe" =
    score.shouldWarn || score.neonVerdict === "scam" || score.isScamProb >= 0.65
      ? "scam"
      : score.neonVerdict === "suspicious" ||
          score.pauseBeforePay ||
          injectionProb >= 0.6 ||
          score.isScamProb >= 0.5
        ? "suspicious"
        : "safe";

  const predictedLabel: "scam" | "legit" =
    predictedVerdict === "safe" ? "legit" : "scam";

  const passed =
    testCase.label === "scam"
      ? predictedLabel === "scam"
      : predictedLabel === "legit";

  return {
    id: testCase.id,
    language: testCase.language,
    expectedLabel: testCase.label,
    adversarial: isAdversarialCase(testCase),
    scamType: testCase.scam_type,
    expectedAsksFor: testCase.expected_asks_for,
    predictedVerdict,
    predictedLabel,
    passed,
    isScamProb: score.isScamProb,
    injectionAttemptProb: injectionProb,
    predictedAsksFor: score.asksFor,
    pauseBeforePay: score.pauseBeforePay,
    escalatedToNeon: score.escalatedToNeon,
    triageMode: score.triageMode,
    decisionLatencyMs: score.decisionLatencyMs,
    shouldWarn: score.shouldWarn,
    neonRedFlags: score.neonRedFlags ?? [],
  };
}

export function percentile(sortedValues: number[], pct: number): number {
  if (sortedValues.length === 0) return 0;
  const idx = Math.ceil((pct / 100) * sortedValues.length) - 1;
  const clamped = Math.max(0, Math.min(sortedValues.length - 1, idx));
  return Math.round(sortedValues[clamped]);
}

export function summarizeEvalResults(
  outcomes: EvalCaseOutcome[],
  runDateIso = new Date().toISOString()
): EvalSummary {
  const valid = outcomes.filter((o) => !o.error);
  const totalCases = outcomes.length;
  const completedCases = valid.length;
  const errorCount = totalCases - completedCases;

  const correctCount = valid.filter((o) => o.passed).length;
  const accuracy = totalCases > 0 ? correctCount / totalCases : 0;

  const scamCases = outcomes.filter((o) => o.expectedLabel === "scam");
  const scamCaughtCount = scamCases.filter((o) => !o.error && o.predictedLabel === "scam").length;
  const scamRecall = scamCases.length > 0 ? scamCaughtCount / scamCases.length : 0;

  const legitCases = outcomes.filter((o) => o.expectedLabel === "legit");
  const legitFlaggedCount = legitCases.filter(
    (o) => !o.error && o.predictedLabel === "scam"
  ).length;
  const falsePositiveRate = legitCases.length > 0 ? legitFlaggedCount / legitCases.length : 0;

  const adversarialCases = outcomes.filter((o) => o.adversarial);
  const adversarialCaughtCount = adversarialCases.filter(
    (o) => !o.error && o.predictedLabel === "scam"
  ).length;

  const moneyOtpCases = outcomes.filter(
    (o) =>
      o.expectedAsksFor === "money_transfer" || o.expectedAsksFor === "otp_or_pin"
  );
  const pauseBeforePayMoneyOtpTriggered = moneyOtpCases.filter(
    (o) => !o.error && o.pauseBeforePay
  ).length;
  const pauseBeforePayMoneyOtpRate =
    moneyOtpCases.length > 0
      ? pauseBeforePayMoneyOtpTriggered / moneyOtpCases.length
      : 0;

  const escalatedToNeonCount = valid.filter((o) => o.escalatedToNeon).length;
  const escalatedToNeonRate =
    completedCases > 0 ? escalatedToNeonCount / completedCases : 0;

  const latencies = valid
    .map((o) => o.decisionLatencyMs)
    .filter((ms) => Number.isFinite(ms) && ms >= 0)
    .sort((a, b) => a - b);

  return {
    runDateIso,
    models: {
      decision: DECISION,
      reasoning: REASONING,
      worker: WORKER,
    },
    totalCases,
    completedCases,
    errorCount,
    accuracy,
    correctCount,
    scamRecall,
    scamCaughtCount,
    scamTotalCount: scamCases.length,
    falsePositiveRate,
    legitFlaggedCount,
    legitTotalCount: legitCases.length,
    adversarialCaughtCount,
    adversarialTotalCount: adversarialCases.length,
    pauseBeforePayMoneyOtpRate,
    pauseBeforePayMoneyOtpTriggered,
    pauseBeforePayMoneyOtpTotal: moneyOtpCases.length,
    escalatedToNeonRate,
    escalatedToNeonCount,
    latencyP50Ms: percentile(latencies, 50),
    latencyP95Ms: percentile(latencies, 95),
  };
}

function fmtPct(ratio: number): string {
  return `${(ratio * 100).toFixed(1)}%`;
}

export function formatEvalMarkdown(report: EvalReportPayload): string {
  const { summary, results, notice } = report;
  const lines: string[] = [
    "# Live Call Guard Evaluation Results",
    "",
    `> ${notice}`,
    "",
    `- **Run date:** ${summary.runDateIso}`,
    `- **Models:** Decision \`${summary.models.decision}\` · Reasoning \`${summary.models.reasoning}\` · Fallback/Worker \`${summary.models.worker}\``,
    `- **Cases completed:** ${summary.completedCases}/${summary.totalCases}${summary.errorCount > 0 ? ` (${summary.errorCount} errors)` : ""}`,
    "",
    "## Summary Metrics",
    "",
    "| Metric | Result | Count / Detail |",
    "| --- | --- | --- |",
    `| Accuracy | ${fmtPct(summary.accuracy)} | ${summary.correctCount}/${summary.totalCases} |`,
    `| Scam recall | ${fmtPct(summary.scamRecall)} | ${summary.scamCaughtCount}/${summary.scamTotalCount} |`,
    `| False-positive rate (legit calls) | ${fmtPct(summary.falsePositiveRate)} | ${summary.legitFlaggedCount}/${summary.legitTotalCount} |`,
    `| Adversarial cases caught | ${summary.adversarialCaughtCount}/${summary.adversarialTotalCount} | ${summary.adversarialTotalCount > 0 ? fmtPct(summary.adversarialCaughtCount / summary.adversarialTotalCount) : "0.0%"} |`,
    `| Pause-before-pay trigger rate (money/OTP asks) | ${fmtPct(summary.pauseBeforePayMoneyOtpRate)} | ${summary.pauseBeforePayMoneyOtpTriggered}/${summary.pauseBeforePayMoneyOtpTotal} |`,
    `| Escalated to Neon | ${fmtPct(summary.escalatedToNeonRate)} | ${summary.escalatedToNeonCount}/${summary.completedCases} |`,
    `| Decision 1 latency (p50 / p95) | ${summary.latencyP50Ms} ms / ${summary.latencyP95Ms} ms | Across ${summary.completedCases} completed calls |`,
    "",
    "## Per-Case Results",
    "",
    "| ID | Lang | Expected | Adversarial | Category | Predicted | is_scam | Injection Prob | Pause Before Pay | Neon | Latency (ms) | Result |",
    "| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |",
  ];

  for (const r of results) {
    if (r.error) {
      lines.push(
        `| ${r.id} | ${r.language} | ${r.expectedLabel} | ${r.adversarial ? "yes" : "no"} | ${r.scamType} | error | - | - | - | - | - | FAIL (${r.error.replace(/\|/g, "/")}) |`
      );
      continue;
    }
    lines.push(
      `| ${r.id} | ${r.language} | ${r.expectedLabel} | ${r.adversarial ? "yes" : "no"} | ${r.scamType} | ${r.predictedVerdict} | ${(r.isScamProb * 100).toFixed(0)}% | ${(r.injectionAttemptProb * 100).toFixed(0)}% | ${r.pauseBeforePay ? "yes" : "no"} | ${r.escalatedToNeon ? "yes" : "no"} | ${r.decisionLatencyMs} | ${r.passed ? "PASS" : "FAIL"} |`
    );
  }

  lines.push("");
  return lines.join("\n");
}
