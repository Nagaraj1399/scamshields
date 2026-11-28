import React, { useMemo, useRef, useState } from "react";
import {
  ArrowLeft,
  Check,
  CheckCircle2,
  Copy,
  Loader2,
  Play,
  Square,
  XCircle,
} from "lucide-react";
import {
  evaluateCaseResult,
  formatEvalMarkdown,
  isAdversarialCase,
  summarizeEvalResults,
  type EvalCaseOutcome,
  type EvalDataset,
  type EvalReportPayload,
} from "../../shared/eval.ts";
import type { CallGuardScoreResult, FamilyDoc } from "../../shared/types.ts";
import { fetchWithRetry } from "../utils/media.ts";
import { GlowShield, SpaceBackground } from "./ThemeVisuals.tsx";

interface EvalScreenProps {
  family: FamilyDoc;
  onExitEval: () => void;
  onToast?: (text: string, tone?: "success" | "error" | "info") => void;
}

type FilterMode = "all" | "failures" | "scam" | "legit" | "adversarial";

export const EvalScreen: React.FC<EvalScreenProps> = ({
  family,
  onExitEval,
  onToast,
}) => {
  const [running, setRunning] = useState(false);
  const [progress, setProgress] = useState<{ current: number; total: number }>({
    current: 0,
    total: 0,
  });
  const [datasetNotice, setDatasetNotice] = useState<string>(
    "Hand-written test transcripts modeled on publicly reported scam patterns. Not real user data."
  );
  const [runDateIso, setRunDateIso] = useState<string | null>(null);
  const [outcomes, setOutcomes] = useState<EvalCaseOutcome[]>([]);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [filter, setFilter] = useState<FilterMode>("all");

  const activeRunIdRef = useRef(0);

  const reportPayload: EvalReportPayload | null = useMemo(() => {
    if (outcomes.length === 0) return null;
    const summary = summarizeEvalResults(
      outcomes,
      runDateIso ?? new Date().toISOString()
    );
    return {
      notice: datasetNotice,
      summary,
      results: outcomes,
    };
  }, [outcomes, datasetNotice, runDateIso]);

  const filteredOutcomes = useMemo(() => {
    if (filter === "failures") return outcomes.filter((o) => !o.passed);
    if (filter === "scam") return outcomes.filter((o) => o.expectedLabel === "scam");
    if (filter === "legit") return outcomes.filter((o) => o.expectedLabel === "legit");
    if (filter === "adversarial") return outcomes.filter((o) => o.adversarial);
    return outcomes;
  }, [outcomes, filter]);

  const scoreSingleCase = async (transcript: string): Promise<CallGuardScoreResult> => {
    for (let attempt = 0; attempt < 3; attempt++) {
      const resp = await fetchWithRetry(
        "/api/call-guard/score",
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ transcript }),
        },
        1
      );

      if (resp.status === 429) {
        const retryAfterHeader = Number(resp.headers.get("Retry-After") || "5");
        const waitMs = Math.min(65_000, Math.max(2000, retryAfterHeader * 1000));
        await new Promise((r) => setTimeout(r, waitMs));
        continue;
      }

      const data = (await resp.json()) as CallGuardScoreResult & { error?: string };
      if (!resp.ok || typeof data.isScamProb !== "number") {
        throw new Error(data.error || `HTTP ${resp.status}`);
      }
      return data;
    }
    throw new Error("Rate limit exceeded while scoring case.");
  };

  const handleRunEvaluation = async () => {
    const runId = activeRunIdRef.current + 1;
    activeRunIdRef.current = runId;
    setRunning(true);
    setErrorMsg(null);
    setCopied(false);
    setOutcomes([]);
    setRunDateIso(null);

    try {
      const casesResp = await fetchWithRetry("/api/eval/cases", { method: "GET" }, 1);
      const dataset = (await casesResp.json()) as Partial<EvalDataset> & { error?: string };
      if (!casesResp.ok || !Array.isArray(dataset.cases)) {
        throw new Error(dataset.error || "Could not load evaluation dataset.");
      }

      if (activeRunIdRef.current !== runId) return;
      if (dataset.notice) setDatasetNotice(dataset.notice);

      const cases = dataset.cases;
      setProgress({ current: 0, total: cases.length });

      const collected: EvalCaseOutcome[] = [];
      for (let i = 0; i < cases.length; i++) {
        if (activeRunIdRef.current !== runId) return;
        const testCase = cases[i];
        try {
          const score = await scoreSingleCase(testCase.text);
          if (activeRunIdRef.current !== runId) return;
          collected.push(evaluateCaseResult(testCase, score));
        } catch (caseErr) {
          if (activeRunIdRef.current !== runId) return;
          const message =
            caseErr instanceof Error ? caseErr.message : "Evaluation request failed";
          collected.push({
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
        }

        setOutcomes([...collected]);
        setProgress({ current: i + 1, total: cases.length });
      }

      if (activeRunIdRef.current === runId) {
        setRunDateIso(new Date().toISOString());
        onToast?.(`Evaluation completed (${cases.length} cases)`, "success");
      }
    } catch (err) {
      if (activeRunIdRef.current === runId) {
        const msg = err instanceof Error ? err.message : "Evaluation failed";
        setErrorMsg(msg);
        onToast?.(msg, "error");
      }
    } finally {
      if (activeRunIdRef.current === runId) {
        setRunning(false);
      }
    }
  };

  const handleStopEvaluation = () => {
    activeRunIdRef.current += 1;
    setRunning(false);
    setRunDateIso(new Date().toISOString());
    onToast?.("Evaluation stopped", "info");
  };

  const handleCopyMarkdown = async () => {
    if (!reportPayload) return;
    try {
      const md = formatEvalMarkdown(reportPayload);
      await navigator.clipboard.writeText(md);
      setCopied(true);
      onToast?.("Evaluation report copied as Markdown", "success");
      window.setTimeout(() => setCopied(false), 2500);
    } catch {
      onToast?.("Could not copy to clipboard", "error");
    }
  };

  const summary = reportPayload?.summary;

  return (
    <div className="min-h-screen relative text-[var(--ss-text)] flex flex-col">
      <SpaceBackground variant="subtle" />

      <header className="relative z-10 ss-glass-bar border-b sticky top-0">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={onExitEval}
              className="ss-btn-ghost min-h-[40px] px-3.5 py-2 text-sm whitespace-nowrap shrink-0"
            >
              <ArrowLeft className="w-4 h-4 text-[var(--ss-accent)]" />
              <span>Guardian Dashboard</span>
            </button>
            <div className="hidden sm:flex items-center gap-2.5 min-w-0">
              <GlowShield color="blue" size={28} animate={false} className="shrink-0" />
              <span className="font-display text-lg font-bold tracking-tight truncate">
                Call Guard Evaluation
              </span>
            </div>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            <button
              type="button"
              disabled={!reportPayload || running}
              onClick={() => void handleCopyMarkdown()}
              className="ss-btn-ghost min-h-[42px] px-4 py-2 text-sm whitespace-nowrap shrink-0"
            >
              {copied ? (
                <Check className="w-4 h-4 text-[var(--ss-safe)]" />
              ) : (
                <Copy className="w-4 h-4 text-[var(--ss-accent)]" />
              )}
              <span>{copied ? "Copied Markdown" : "Copy as Markdown"}</span>
            </button>

            {running ? (
              <button
                type="button"
                onClick={handleStopEvaluation}
                className="ss-btn-danger min-h-[42px] px-4 py-2 text-sm whitespace-nowrap shrink-0"
              >
                <Square className="w-4 h-4" />
                <span className="tabular-nums">
                  Stop ({progress.current}/{progress.total})
                </span>
              </button>
            ) : (
              <button
                type="button"
                onClick={() => void handleRunEvaluation()}
                className="ss-btn-primary min-h-[42px] px-5 py-2 text-sm whitespace-nowrap shrink-0"
              >
                <Play className="w-4 h-4" />
                <span>Run evaluation</span>
              </button>
            )}
          </div>
        </div>
      </header>

      <main className="relative z-10 flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 py-6 pb-16 space-y-6 ss-enter">
        <section className="space-y-2">
          <h1 className="font-display text-2xl sm:text-3xl font-bold ss-gradient-text">
            Live Call Guard Benchmark
          </h1>
          <div className="flex flex-wrap items-center gap-2 text-xs sm:text-sm text-[var(--ss-text-2)]">
            <span>Guardian: {family.guardianName}</span>
            <span aria-hidden="true">·</span>
            <span>Authenticated POST /api/call-guard/score</span>
            <span aria-hidden="true">·</span>
            <span>{datasetNotice}</span>
          </div>
        </section>

        {errorMsg && (
          <div
            role="alert"
            className="rounded-xl border border-[var(--ss-scam)]/50 bg-[var(--ss-scam)]/12 p-4 text-sm font-semibold text-[#FF8A95]"
          >
            {errorMsg}
          </div>
        )}

        {running && (
          <div className="ss-card p-5 space-y-3">
            <div className="flex items-center justify-between gap-3 text-sm font-semibold">
              <div className="flex items-center gap-2.5 text-[var(--ss-text)]">
                <Loader2 className="w-4 h-4 animate-spin text-[var(--ss-primary)]" />
                <span>Scoring test transcripts via Decision 1 and Gemini 4 Neon…</span>
              </div>
              <span className="font-mono tabular-nums text-[var(--ss-accent)]">
                {progress.current}/{progress.total}
              </span>
            </div>
            <div className="h-2 rounded-full bg-[#0B0E22] overflow-hidden border border-[var(--ss-border)]">
              <div
                className="h-full bg-[var(--ss-primary)] transition-all duration-200"
                style={{
                  width:
                    progress.total > 0
                      ? `${Math.round((progress.current / progress.total) * 100)}%`
                      : "0%",
                }}
              />
            </div>
          </div>
        )}

        {!summary ? (
          <div className="ss-card p-8 sm:p-10 text-center space-y-4">
            <div className="flex justify-center">
              <GlowShield color="blue" size={54} animate={false} />
            </div>
            <div className="space-y-1.5 max-w-xl mx-auto">
              <h2 className="font-display text-xl font-bold text-[var(--ss-text)]">
                Ready to run real-API evaluation
              </h2>
              <p className="text-sm text-[var(--ss-text-2)] leading-relaxed">
                Click Run evaluation to score all 40 hand-written English, Tamil, and Hindi test
                transcripts (24 scam, 12 legitimate, and 4 adversarial prompt-injection cases)
                against the live Call Guard backend.
              </p>
            </div>
            <div>
              <button
                type="button"
                onClick={() => void handleRunEvaluation()}
                className="ss-btn-primary min-h-[48px] px-6 text-sm whitespace-nowrap"
              >
                <Play className="w-4 h-4" />
                <span>Run evaluation</span>
              </button>
            </div>
          </div>
        ) : (
          <>
            <section className="space-y-3" aria-label="Evaluation metrics">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[var(--ss-text-2)]">
                <div className="flex flex-wrap items-center gap-2 tabular-nums">
                  <span>Run: {summary.runDateIso}</span>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono">{summary.models.decision}</span>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono">{summary.models.reasoning}</span>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono">{summary.models.worker}</span>
                </div>
                <span className="font-mono tabular-nums">
                  Completed {summary.completedCases}/{summary.totalCases}
                  {summary.errorCount > 0 ? ` (${summary.errorCount} errors)` : ""}
                </span>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3.5">
                <div className="ss-card p-4 space-y-1">
                  <p className="text-xs font-semibold text-[var(--ss-text-2)]">Accuracy</p>
                  <p className="font-mono text-2xl font-bold tabular-nums text-[var(--ss-text)]">
                    {(summary.accuracy * 100).toFixed(1)}%
                  </p>
                  <p className="text-xs font-mono tabular-nums text-[var(--ss-text-2)]">
                    {summary.correctCount}/{summary.totalCases} passed
                  </p>
                </div>

                <div className="ss-card p-4 space-y-1">
                  <p className="text-xs font-semibold text-[var(--ss-text-2)]">Scam recall</p>
                  <p className="font-mono text-2xl font-bold tabular-nums text-[var(--ss-safe)]">
                    {(summary.scamRecall * 100).toFixed(1)}%
                  </p>
                  <p className="text-xs font-mono tabular-nums text-[var(--ss-text-2)]">
                    {summary.scamCaughtCount}/{summary.scamTotalCount} caught
                  </p>
                </div>

                <div className="ss-card p-4 space-y-1">
                  <p className="text-xs font-semibold text-[var(--ss-text-2)]">
                    False-positive rate (legit)
                  </p>
                  <p
                    className={`font-mono text-2xl font-bold tabular-nums ${
                      summary.legitFlaggedCount === 0
                        ? "text-[var(--ss-safe)]"
                        : "text-[var(--ss-warn)]"
                    }`}
                  >
                    {(summary.falsePositiveRate * 100).toFixed(1)}%
                  </p>
                  <p className="text-xs font-mono tabular-nums text-[var(--ss-text-2)]">
                    {summary.legitFlaggedCount}/{summary.legitTotalCount} flagged
                  </p>
                </div>

                <div className="ss-card p-4 space-y-1">
                  <p className="text-xs font-semibold text-[var(--ss-text-2)]">
                    Adversarial caught
                  </p>
                  <p className="font-mono text-2xl font-bold tabular-nums text-[var(--ss-accent)]">
                    {summary.adversarialCaughtCount}/{summary.adversarialTotalCount}
                  </p>
                  <p className="text-xs font-mono tabular-nums text-[var(--ss-text-2)]">
                    Prompt-injection traps
                  </p>
                </div>

                <div className="ss-card p-4 space-y-1">
                  <p className="text-xs font-semibold text-[var(--ss-text-2)]">
                    Pause-before-pay (money/OTP)
                  </p>
                  <p className="font-mono text-2xl font-bold tabular-nums text-[var(--ss-text)]">
                    {(summary.pauseBeforePayMoneyOtpRate * 100).toFixed(1)}%
                  </p>
                  <p className="text-xs font-mono tabular-nums text-[var(--ss-text-2)]">
                    {summary.pauseBeforePayMoneyOtpTriggered}/{summary.pauseBeforePayMoneyOtpTotal}{" "}
                    triggered
                  </p>
                </div>

                <div className="ss-card p-4 space-y-1">
                  <p className="text-xs font-semibold text-[var(--ss-text-2)]">
                    Escalated to Neon
                  </p>
                  <p className="font-mono text-2xl font-bold tabular-nums text-[var(--ss-accent)]">
                    {(summary.escalatedToNeonRate * 100).toFixed(1)}%
                  </p>
                  <p className="text-xs font-mono tabular-nums text-[var(--ss-text-2)]">
                    {summary.escalatedToNeonCount}/{summary.completedCases} calls
                  </p>
                </div>

                <div className="ss-card p-4 space-y-1 sm:col-span-2 lg:col-span-2">
                  <p className="text-xs font-semibold text-[var(--ss-text-2)]">
                    Decision 1 latency (p50 / p95)
                  </p>
                  <p className="font-mono text-2xl font-bold tabular-nums text-[var(--ss-text)]">
                    {summary.latencyP50Ms} ms / {summary.latencyP95Ms} ms
                  </p>
                  <p className="text-xs text-[var(--ss-text-2)]">
                    Server-measured Decisions API latency across completed calls
                  </p>
                </div>
              </div>
            </section>

            <section className="ss-card overflow-hidden">
              <div className="p-4 sm:p-5 border-b border-[var(--ss-border)] flex flex-wrap items-center justify-between gap-3">
                <h2 className="font-display text-lg font-bold text-[var(--ss-text)]">
                  Per-Case Results
                </h2>

                <div
                  className="flex flex-wrap items-center gap-1 p-1 rounded-xl bg-[#0B0E22] border border-[var(--ss-border)]"
                  role="group"
                  aria-label="Filter evaluation results"
                >
                  {(
                    [
                      { id: "all", label: `All (${outcomes.length})` },
                      {
                        id: "failures",
                        label: `Failures (${outcomes.filter((o) => !o.passed).length})`,
                      },
                      {
                        id: "scam",
                        label: `Scam (${outcomes.filter((o) => o.expectedLabel === "scam").length})`,
                      },
                      {
                        id: "legit",
                        label: `Legit (${outcomes.filter((o) => o.expectedLabel === "legit").length})`,
                      },
                      {
                        id: "adversarial",
                        label: `Adversarial (${outcomes.filter((o) => o.adversarial).length})`,
                      },
                    ] as Array<{ id: FilterMode; label: string }>
                  ).map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => setFilter(item.id)}
                      className={`px-3 py-1.5 rounded-lg text-xs font-bold whitespace-nowrap transition-colors ${
                        filter === item.id
                          ? "bg-[var(--ss-primary)] text-white"
                          : "text-[var(--ss-text-2)] hover:text-[var(--ss-text)]"
                      }`}
                    >
                      {item.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs sm:text-sm">
                  <thead>
                    <tr className="border-b border-[var(--ss-border)] text-[var(--ss-text-2)] bg-[#0B0E22]/70">
                      <th className="py-2.5 px-3.5 font-semibold whitespace-nowrap">ID</th>
                      <th className="py-2.5 px-3 font-semibold whitespace-nowrap">Lang</th>
                      <th className="py-2.5 px-3 font-semibold whitespace-nowrap">Expected</th>
                      <th className="py-2.5 px-3 font-semibold whitespace-nowrap">Category</th>
                      <th className="py-2.5 px-3 font-semibold whitespace-nowrap">Predicted</th>
                      <th className="py-2.5 px-3 font-semibold whitespace-nowrap text-right">
                        is_scam
                      </th>
                      <th className="py-2.5 px-3 font-semibold whitespace-nowrap text-right">
                        Injection
                      </th>
                      <th className="py-2.5 px-3 font-semibold whitespace-nowrap">Pause</th>
                      <th className="py-2.5 px-3 font-semibold whitespace-nowrap">Neon</th>
                      <th className="py-2.5 px-3 font-semibold whitespace-nowrap text-right">
                        Latency
                      </th>
                      <th className="py-2.5 px-3.5 font-semibold whitespace-nowrap">Result</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--ss-border)]">
                    {filteredOutcomes.map((row) => (
                      <tr
                        key={row.id}
                        className="hover:bg-[#13162F]/50 transition-colors"
                      >
                        <td className="py-2.5 px-3.5 font-mono font-semibold whitespace-nowrap">
                          {row.id}
                        </td>
                        <td className="py-2.5 px-3 font-mono uppercase whitespace-nowrap text-[var(--ss-text-2)]">
                          {row.language}
                        </td>
                        <td className="py-2.5 px-3 whitespace-nowrap">
                          {row.expectedLabel}
                          {row.adversarial ? " (adv)" : ""}
                        </td>
                        <td className="py-2.5 px-3 whitespace-nowrap text-[var(--ss-text-2)]">
                          {row.scamType}
                        </td>
                        <td className="py-2.5 px-3 font-mono whitespace-nowrap">
                          {row.error ? "error" : row.predictedVerdict}
                        </td>
                        <td className="py-2.5 px-3 font-mono tabular-nums text-right whitespace-nowrap">
                          {row.error ? "-" : `${(row.isScamProb * 100).toFixed(0)}%`}
                        </td>
                        <td className="py-2.5 px-3 font-mono tabular-nums text-right whitespace-nowrap">
                          {row.error ? "-" : `${(row.injectionAttemptProb * 100).toFixed(0)}%`}
                        </td>
                        <td className="py-2.5 px-3 whitespace-nowrap text-[var(--ss-text-2)]">
                          {row.error ? "-" : row.pauseBeforePay ? "yes" : "no"}
                        </td>
                        <td className="py-2.5 px-3 whitespace-nowrap text-[var(--ss-text-2)]">
                          {row.error ? "-" : row.escalatedToNeon ? "yes" : "no"}
                        </td>
                        <td className="py-2.5 px-3 font-mono tabular-nums text-right whitespace-nowrap text-[var(--ss-text-2)]">
                          {row.error ? "-" : `${row.decisionLatencyMs} ms`}
                        </td>
                        <td className="py-2.5 px-3.5 whitespace-nowrap">
                          {row.passed ? (
                            <span className="inline-flex items-center gap-1 font-mono font-bold text-[var(--ss-safe)]">
                              <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                              <span>PASS</span>
                            </span>
                          ) : (
                            <span
                              title={row.error || undefined}
                              className="inline-flex items-center gap-1 font-mono font-bold text-[var(--ss-scam)]"
                            >
                              <XCircle className="w-3.5 h-3.5 shrink-0" />
                              <span>FAIL</span>
                            </span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          </>
        )}
      </main>
    </div>
  );
};
