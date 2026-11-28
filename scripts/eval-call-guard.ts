import "dotenv/config";
import fs from "node:fs";
import path from "node:path";
import { runCallGuardScore } from "../server/scamService.ts";
import {
  evaluateCaseResult,
  formatEvalMarkdown,
  isAdversarialCase,
  summarizeEvalResults,
  type EvalCaseOutcome,
  type EvalDataset,
  type EvalReportPayload,
} from "../shared/eval.ts";

async function main() {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey === "MY_GEMINI_API_KEY") {
    console.error(
      "Error: GEMINI_API_KEY is required to run Live Call Guard evaluation against real Gemini APIs."
    );
    process.exit(1);
  }

  const evalDir = path.resolve(process.cwd(), "eval");
  const casesPath = path.join(evalDir, "call-guard-cases.json");
  const dataset = JSON.parse(fs.readFileSync(casesPath, "utf8")) as EvalDataset;

  if (!Array.isArray(dataset.cases) || dataset.cases.length === 0) {
    console.error("Error: No evaluation cases found in eval/call-guard-cases.json.");
    process.exit(1);
  }

  console.log(`ScamShield Live Call Guard Evaluation (${dataset.cases.length} cases)`);
  console.log(dataset.notice);
  console.log("");

  const outcomes: EvalCaseOutcome[] = [];
  for (let i = 0; i < dataset.cases.length; i++) {
    const testCase = dataset.cases[i];
    try {
      const score = await runCallGuardScore({ transcript: testCase.text });
      const outcome = evaluateCaseResult(testCase, score);
      outcomes.push(outcome);
      console.log(
        `[${i + 1}/${dataset.cases.length}] ${testCase.id} (${testCase.language}, ${testCase.label}${outcome.adversarial ? ", adversarial" : ""}) -> ${outcome.predictedVerdict} | scam=${(outcome.isScamProb * 100).toFixed(0)}% | inj=${(outcome.injectionAttemptProb * 100).toFixed(0)}% | pbp=${outcome.pauseBeforePay ? "yes" : "no"} | neon=${outcome.escalatedToNeon ? "yes" : "no"} | ${outcome.decisionLatencyMs}ms | ${outcome.passed ? "PASS" : "FAIL"}`
      );
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      outcomes.push({
        id: testCase.id,
        language: testCase.language,
        expectedLabel: testCase.label,
        adversarial: isAdversarialCase(testCase),
        scamType: testCase.scam_type,
        expectedAsksFor: testCase.expected_asks_for,
        predictedVerdict: "safe",
        predictedLabel: "legit",
        passed: false,
        isScamProb: 0,
        injectionAttemptProb: 0,
        predictedAsksFor: "other",
        pauseBeforePay: false,
        escalatedToNeon: false,
        triageMode: "decision-1",
        decisionLatencyMs: 0,
        shouldWarn: false,
        neonRedFlags: [],
        error: message,
      });
      console.error(`[${i + 1}/${dataset.cases.length}] ${testCase.id} -> ERROR: ${message}`);
    }
  }

  const runDateIso = new Date().toISOString();
  const summary = summarizeEvalResults(outcomes, runDateIso);
  const report: EvalReportPayload = {
    notice: dataset.notice,
    summary,
    results: outcomes,
  };

  const markdown = formatEvalMarkdown(report);
  const resultsJsonPath = path.join(evalDir, "results.json");
  const resultsMdPath = path.join(evalDir, "RESULTS.md");

  fs.writeFileSync(resultsJsonPath, JSON.stringify(report, null, 2) + "\n", "utf8");
  fs.writeFileSync(resultsMdPath, markdown, "utf8");

  console.log("");
  console.log(markdown);
  console.log(`Wrote ${resultsJsonPath}`);
  console.log(`Wrote ${resultsMdPath}`);

  if (summary.errorCount > 0) {
    process.exitCode = 1;
  }
}

main().catch((err) => {
  console.error("Evaluation failed:", err);
  process.exit(1);
});
