import React, { useState } from "react";
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Cpu,
  ExternalLink,
  Globe,
  HelpCircle,
  Image as ImageIcon,
  Layers,
  Link2,
  MessageSquare,
  Mic,
  Microscope,
  SearchCheck,
  ShieldAlert,
  ShieldCheck,
} from "lucide-react";
import type { AppLanguage } from "../../shared/constants.ts";
import type {
  CallGuardScoreResult,
  LinkXrayResult,
  ParallelWorkerItemResult,
  ResearchReportResult,
  WhyDetails,
} from "../../shared/types.ts";
import { getStrings } from "../i18n/translations.ts";

export interface WhyScamShieldDecidedProps {
  audience: "parent" | "guardian";
  language: AppLanguage;
  scamType?: string;
  asksFor?: string;
  decisionLatencyMs?: number;
  triageMode?: "decision-1" | "hydrogen";
  escalatedToNeon?: boolean;
  reasonLocal?: string;
  whyDetails?: WhyDetails;
  callGuardScore?: CallGuardScoreResult;
  linkXray?: LinkXrayResult;
  sandboxResults?: LinkXrayResult[];
  researchReport?: ResearchReportResult;
  defaultOpen?: boolean;
}

function isFiniteNum(v: unknown): v is number {
  return typeof v === "number" && Number.isFinite(v);
}

function clampPct(prob: number): number {
  return Math.max(0, Math.min(100, Math.round(prob * 100)));
}

function isSafeHttpUrl(url: string): boolean {
  try {
    const parsed = new URL(url);
    return parsed.protocol === "https:" || parsed.protocol === "http:";
  } catch {
    return false;
  }
}

function isSafeScreenshotPath(url?: string): boolean {
  if (!url) return false;
  if (/^data:image\/(png|jpeg|jpg|webp);base64,[A-Za-z0-9+/=]+$/.test(url)) {
    return true;
  }
  if (/^https:\/\/firebasestorage\.googleapis\.com\//.test(url)) {
    return true;
  }
  return false;
}

function cleanDomainAge(val?: string): string | undefined {
  if (!val) return undefined;
  const trimmed = val.trim();
  if (!trimmed) return undefined;
  if (/^(unknown|unavailable|n\/a|none|not available)$/i.test(trimmed)) {
    return undefined;
  }
  return trimmed;
}

interface NormalizedQuestionRow {
  id: string;
  question: string;
  answerLabel: string;
  barPercent?: number;
  barValueLabel?: string;
  confidence?: number;
  barTone: "danger" | "warn" | "safe" | "primary";
  topBreakdown?: Array<{ label: string; pct: number }>;
}

function getChoiceProb(
  map: Record<string, number> | undefined,
  key: string
): number | undefined {
  if (!map || !key) return undefined;
  if (isFiniteNum(map[key])) return map[key];
  const entries = Object.entries(map).filter(([, v]) => isFiniteNum(v));
  if (entries.length === 0) return undefined;
  entries.sort(([, a], [, b]) => b - a);
  return entries[0][1];
}

function formatPressureLabel(score: number, label?: string): string {
  if (label && label.trim()) return label.trim();
  if (score >= 2) return "High";
  if (score === 1) return "Medium";
  return "Low";
}

const ConfidenceRing: React.FC<{ confidence: number }> = ({ confidence }) => {
  const pct = clampPct(confidence);
  const size = 38;
  const strokeWidth = 3;
  const radius = (size - strokeWidth) / 2;
  const circumference = 2 * Math.PI * radius;
  const offset = circumference * (1 - pct / 100);
  const strokeColor = pct >= 80 ? "#22D39A" : pct >= 60 ? "#87B9DB" : "#FFB020";

  return (
    <div
      className="inline-flex items-center gap-1.5 shrink-0"
      title={`Confidence ${pct}%`}
      aria-label={`Confidence ${pct}%`}
    >
      <div className="relative w-[38px] h-[38px] flex items-center justify-center">
        <svg
          width={size}
          height={size}
          viewBox={`0 0 ${size} ${size}`}
          className="-rotate-90"
          aria-hidden="true"
        >
          <circle
            cx={size / 2}
            cy={size / 2}
            r={radius}
            fill="none"
            stroke="rgba(135,185,219,0.16)"
            strokeWidth={strokeWidth}
          />
          <circle
            cx={size / 2}
            cy={size / 2}
            r={radius}
            fill="none"
            stroke={strokeColor}
            strokeWidth={strokeWidth}
            strokeLinecap="round"
            strokeDasharray={circumference}
            strokeDashoffset={offset}
            style={{ filter: `drop-shadow(0 0 4px ${strokeColor})` }}
          />
        </svg>
        <span className="absolute font-mono text-[10px] font-bold text-[#F2F5FF] tabular-nums">
          {pct}%
        </span>
      </div>
      <span className="text-[11px] font-semibold text-[#A9B6D3] hidden sm:inline">conf</span>
    </div>
  );
};

export const WhyScamShieldDecided: React.FC<WhyScamShieldDecidedProps> = ({
  audience,
  language,
  scamType,
  asksFor,
  decisionLatencyMs,
  triageMode,
  escalatedToNeon,
  reasonLocal,
  whyDetails,
  callGuardScore,
  linkXray,
  sandboxResults,
  researchReport,
  defaultOpen = false,
}) => {
  const t = getStrings(language);
  const [open, setOpen] = useState(defaultOpen);
  const [showFullDetails, setShowFullDetails] = useState(audience === "guardian");
  const [failedScreenshots, setFailedScreenshots] = useState<Record<string, boolean>>({});

  // Merge callGuardScore and whyDetails into unified real fields
  const effectiveLatencyMs = isFiniteNum(callGuardScore?.decisionLatencyMs)
    ? callGuardScore.decisionLatencyMs
    : isFiniteNum(decisionLatencyMs)
      ? decisionLatencyMs
      : undefined;

  const effectiveTriageMode = callGuardScore?.triageMode ?? triageMode;
  const effectiveEscalated = callGuardScore?.escalatedToNeon ?? escalatedToNeon;
  const effectiveScamType = callGuardScore?.scamType ?? scamType ?? "";
  const effectiveAsksFor = callGuardScore?.asksFor ?? whyDetails?.asksFor ?? asksFor ?? "";

  const isScamProb = isFiniteNum(callGuardScore?.isScamProb)
    ? callGuardScore.isScamProb
    : isFiniteNum(whyDetails?.isScamProb)
      ? whyDetails.isScamProb
      : undefined;

  const isScamConfidence = isFiniteNum(callGuardScore?.isScamConfidence)
    ? callGuardScore.isScamConfidence
    : isFiniteNum(whyDetails?.isScamConfidence)
      ? whyDetails.isScamConfidence
      : undefined;

  const scamTypeConfidence = isFiniteNum(callGuardScore?.scamTypeConfidence)
    ? callGuardScore.scamTypeConfidence
    : isFiniteNum(whyDetails?.scamTypeConfidence)
      ? whyDetails.scamTypeConfidence
      : undefined;

  const scamTypeProbs = callGuardScore?.scamTypeProbabilities ?? whyDetails?.scamTypeProbabilities;

  const pressureScore = isFiniteNum(callGuardScore?.pressureScore)
    ? callGuardScore.pressureScore
    : isFiniteNum(whyDetails?.pressureScore)
      ? whyDetails.pressureScore
      : undefined;

  const pressureLabel =
    pressureScore !== undefined
      ? formatPressureLabel(pressureScore, whyDetails?.pressureLabel)
      : undefined;

  const pressureConfidence = isFiniteNum(callGuardScore?.pressureConfidence)
    ? callGuardScore.pressureConfidence
    : isFiniteNum(whyDetails?.pressureConfidence)
      ? whyDetails.pressureConfidence
      : undefined;

  const pressureProbs = callGuardScore?.pressureProbabilities ?? whyDetails?.pressureProbabilities;

  const asksForConfidence = isFiniteNum(callGuardScore?.asksForConfidence)
    ? callGuardScore.asksForConfidence
    : isFiniteNum(whyDetails?.asksForConfidence)
      ? whyDetails.asksForConfidence
      : undefined;

  const asksForProbs = callGuardScore?.asksForProbabilities ?? whyDetails?.asksForProbabilities;

  const impersonatesProb = isFiniteNum(callGuardScore?.impersonatesAuthorityProb)
    ? callGuardScore.impersonatesAuthorityProb
    : isFiniteNum(whyDetails?.impersonatesAuthorityProb)
      ? whyDetails.impersonatesAuthorityProb
      : undefined;

  const impersonatesConf = isFiniteNum(callGuardScore?.impersonatesAuthorityConfidence)
    ? callGuardScore.impersonatesAuthorityConfidence
    : isFiniteNum(whyDetails?.impersonatesAuthorityConfidence)
      ? whyDetails.impersonatesAuthorityConfidence
      : undefined;

  const minConfidence = isFiniteNum(callGuardScore?.minConfidence)
    ? callGuardScore.minConfidence
    : isFiniteNum(whyDetails?.minConfidence)
      ? whyDetails.minConfidence
      : undefined;

  const neonReason = callGuardScore?.neonReason ?? whyDetails?.neonReason;
  const neonRedFlags = (callGuardScore?.neonRedFlags ?? whyDetails?.neonRedFlags ?? []).filter(
    (f) => typeof f === "string" && f.trim().length > 0
  );

  // Build real Decision 1 triage rows (only including questions with real values)
  const questionRows: NormalizedQuestionRow[] = [];

  if (isScamProb !== undefined) {
    const pct = clampPct(isScamProb);
    questionRows.push({
      id: "is_scam",
      question: "Is this a scam?",
      answerLabel: isScamProb >= 0.7 ? "Likely scam" : isScamProb >= 0.4 ? "Uncertain / suspicious" : "Likely safe",
      barPercent: pct,
      barValueLabel: `${pct}%`,
      confidence: isScamConfidence,
      barTone: isScamProb >= 0.7 ? "danger" : isScamProb >= 0.4 ? "warn" : "safe",
    });
  }

  if (effectiveScamType) {
    const typeLabel = t.scamTypeLabels[effectiveScamType] || effectiveScamType.replace(/_/g, " ");
    const chosenProb = getChoiceProb(scamTypeProbs, effectiveScamType);
    const topBreakdown = scamTypeProbs
      ? Object.entries(scamTypeProbs)
          .filter(([, v]) => isFiniteNum(v) && v >= 0.05)
          .sort(([, a], [, b]) => b - a)
          .slice(0, 3)
          .map(([k, v]) => ({
            label: t.scamTypeLabels[k] || k.replace(/_/g, " "),
            pct: clampPct(v),
          }))
      : undefined;
    if (chosenProb !== undefined || scamTypeConfidence !== undefined) {
      questionRows.push({
        id: "scam_type",
        question: "Scam category",
        answerLabel: typeLabel,
        barPercent: chosenProb !== undefined ? clampPct(chosenProb) : undefined,
        barValueLabel: chosenProb !== undefined ? `${clampPct(chosenProb)}%` : undefined,
        confidence: scamTypeConfidence,
        barTone: effectiveScamType === "legitimate" || effectiveScamType === "legitimate_call" ? "safe" : "primary",
        topBreakdown: topBreakdown && topBreakdown.length > 1 ? topBreakdown : undefined,
      });
    }
  }

  if (effectiveAsksFor) {
    const asksLabel = t.asksForLabels[effectiveAsksFor] || effectiveAsksFor.replace(/_/g, " ");
    const chosenProb = getChoiceProb(asksForProbs, effectiveAsksFor);
    const isSensitiveAsk =
      effectiveAsksFor !== "nothing" &&
      effectiveAsksFor !== "nothing_yet" &&
      effectiveAsksFor !== "other";
    if (chosenProb !== undefined || asksForConfidence !== undefined) {
      questionRows.push({
        id: "asks_for",
        question: "What it asks for",
        answerLabel: asksLabel,
        barPercent: chosenProb !== undefined ? clampPct(chosenProb) : undefined,
        barValueLabel: chosenProb !== undefined ? `${clampPct(chosenProb)}%` : undefined,
        confidence: asksForConfidence,
        barTone: isSensitiveAsk ? "danger" : "safe",
      });
    }
  }

  if (pressureScore !== undefined && pressureLabel) {
    const roundedBucket = Math.max(0, Math.min(2, Math.round(pressureScore)));
    const formattedScore = Number.isInteger(pressureScore)
      ? String(pressureScore)
      : pressureScore.toFixed(1);
    const pressureProb =
      getChoiceProb(pressureProbs, String(roundedBucket)) ??
      getChoiceProb(pressureProbs, pressureLabel.toLowerCase());
    questionRows.push({
      id: "pressure",
      question: "Urgency / pressure",
      answerLabel: `${pressureLabel} (${formattedScore}/2)`,
      barPercent:
        pressureProb !== undefined ? clampPct(pressureProb) : Math.round((pressureScore / 2) * 100),
      barValueLabel:
        pressureProb !== undefined ? `${clampPct(pressureProb)}%` : `${formattedScore}/2`,
      confidence: pressureConfidence,
      barTone: pressureScore >= 1.5 ? "danger" : pressureScore >= 0.75 ? "warn" : "safe",
    });
  }

  if (impersonatesProb !== undefined) {
    const pct = clampPct(impersonatesProb);
    questionRows.push({
      id: "impersonates_authority",
      question: "Impersonating police, bank, or government?",
      answerLabel: impersonatesProb >= 0.65 ? "Yes — authority impersonation" : impersonatesProb >= 0.35 ? "Possibly" : "No",
      barPercent: pct,
      barValueLabel: `${pct}%`,
      confidence: impersonatesConf,
      barTone: impersonatesProb >= 0.65 ? "danger" : impersonatesProb >= 0.35 ? "warn" : "safe",
    });
  }

  const workerItems: ParallelWorkerItemResult[] = Array.isArray(whyDetails?.workerItems)
    ? whyDetails.workerItems
    : [];

  // Deduplicate all sandbox inspection results (parallel auto-sandboxed + manually inspected linkXray)
  const allLinkXrays: LinkXrayResult[] = [];
  const seenSandboxUrls = new Set<string>();
  for (const candidate of [
    ...(sandboxResults ?? []),
    ...(whyDetails?.sandboxResults ?? []),
    ...(linkXray ? [linkXray] : []),
  ]) {
    if (!candidate) continue;
    const key = (candidate.url || candidate.finalUrl || "").trim().toLowerCase();
    if (!key || !seenSandboxUrls.has(key)) {
      if (key) seenSandboxUrls.add(key);
      allLinkXrays.push(candidate);
    }
  }

  const hasRoutingInfo =
    typeof effectiveEscalated === "boolean" ||
    Boolean(whyDetails?.escalationReason) ||
    Boolean(neonReason) ||
    neonRedFlags.length > 0;

  const hasTriageInfo = questionRows.length > 0 || (effectiveLatencyMs !== undefined && effectiveLatencyMs > 0);
  const hasWorkers = workerItems.length > 0;
  const hasLinkEvidence = allLinkXrays.length > 0;
  const hasResearch = Boolean(researchReport);

  if (!hasTriageInfo && !hasRoutingInfo && !hasWorkers && !hasLinkEvidence && !hasResearch) {
    return null;
  }

  // Routing headline
  let routingHeadline = "";
  if (effectiveEscalated) {
    if (whyDetails?.escalationReason) {
      routingHeadline = whyDetails.escalationReason;
    } else if (minConfidence !== undefined) {
      routingHeadline = `Escalated to Gemini 4 Neon because confidence was ${clampPct(minConfidence)}%`;
    } else {
      routingHeadline = "Escalated to Gemini 4 Neon for deeper reasoning";
    }
  } else if (effectiveEscalated === false) {
    routingHeadline =
      effectiveTriageMode === "hydrogen"
        ? "Handled by Hydrogen triage (Decisions API unavailable)"
        : "Handled by Decision 1";
  } else if (whyDetails?.escalationReason) {
    routingHeadline = whyDetails.escalationReason;
  }

  const routingExplanation = effectiveEscalated ? neonReason || reasonLocal : undefined;

  const validCitations = (researchReport?.citations ?? []).filter(
    (c) => c && typeof c.url === "string" && isSafeHttpUrl(c.url)
  );

  // Plain-English bullet takeaways for Parent simple view
  const simplePoints: string[] = [];
  if (isScamProb !== undefined) {
    const pct = clampPct(isScamProb);
    if (isScamProb >= 0.7) {
      simplePoints.push(`Strong scam signals detected (${pct}% scam likelihood).`);
    } else if (isScamProb >= 0.4) {
      simplePoints.push(`Some warning signs detected (${pct}% scam likelihood) — worth double-checking.`);
    } else {
      simplePoints.push(`No strong scam signals found (${pct}% scam likelihood).`);
    }
  }
  if (effectiveScamType && effectiveScamType !== "legitimate" && effectiveScamType !== "legitimate_call") {
    const typeLabel = t.scamTypeLabels[effectiveScamType] || effectiveScamType.replace(/_/g, " ");
    simplePoints.push(`Matches pattern: ${typeLabel}.`);
  }
  if (
    effectiveAsksFor &&
    effectiveAsksFor !== "nothing" &&
    effectiveAsksFor !== "nothing_yet" &&
    effectiveAsksFor !== "other"
  ) {
    const asksLabel = t.asksForLabels[effectiveAsksFor] || effectiveAsksFor.replace(/_/g, " ");
    simplePoints.push(`Asks for something sensitive: ${asksLabel}.`);
  }
  if (pressureScore !== undefined && pressureScore >= 0.75) {
    simplePoints.push(
      pressureScore >= 1.5
        ? "Uses high urgency or fear to rush you into acting quickly."
        : "Uses moderate urgency to push for a quick reply."
    );
  }
  if (impersonatesProb !== undefined && impersonatesProb >= 0.6) {
    simplePoints.push("Caller appears to be claiming authority (police, bank, or government).");
  }

  const barGradientClass = (tone: NormalizedQuestionRow["barTone"]) => {
    if (tone === "danger" || tone === "warn") {
      return "bg-gradient-to-r from-[#B8192B] via-[#FF4D5E] to-[#FF8A95] shadow-[0_0_12px_rgba(255,77,94,0.68)]";
    }
    if (tone === "safe") {
      return "bg-gradient-to-r from-[#0F9A6E] via-[#22D39A] to-[#6EE7B7] shadow-[0_0_10px_rgba(34,211,154,0.52)]";
    }
    return "bg-gradient-to-r from-[#0324DF] via-[#2F5BFF] to-[#87B9DB] shadow-[0_0_12px_rgba(47,91,255,0.68)]";
  };

  const triageChipLabel =
    effectiveTriageMode === "hydrogen"
      ? effectiveLatencyMs && effectiveLatencyMs > 0
        ? `Hydrogen (${Math.round(effectiveLatencyMs)} ms)`
        : "Hydrogen triage"
      : effectiveLatencyMs && effectiveLatencyMs > 0
        ? `Decision 1 (${Math.round(effectiveLatencyMs)} ms)`
        : "Decision 1";

  return (
    <div className="ss-card bg-[#0B0E22]/78 border-[rgba(135,185,219,0.18)] text-[#F2F5FF] overflow-hidden text-left">
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen((prev) => !prev)}
        className="w-full min-h-[52px] px-4 sm:px-5 py-3 flex items-center justify-between gap-3 text-base font-bold text-[#F2F5FF] hover:bg-[#13162F]/80 transition-colors"
      >
        <span className="flex items-center gap-2.5 min-w-0">
          <HelpCircle className="w-5 h-5 text-[#87B9DB] shrink-0" />
          <span className="truncate">Why ScamShield decided</span>
        </span>
        <span className="flex items-center gap-2 text-xs font-mono font-semibold text-[#A9B6D3] shrink-0 tabular-nums">
          {effectiveLatencyMs !== undefined && effectiveLatencyMs > 0 && (
            <span className="hidden sm:inline px-2 py-0.5 rounded-full bg-[#13162F] border border-[rgba(135,185,219,0.2)] text-[#87B9DB]">
              {Math.round(effectiveLatencyMs)} ms
            </span>
          )}
          {open ? (
            <ChevronUp className="w-5 h-5 text-[#87B9DB]" />
          ) : (
            <ChevronDown className="w-5 h-5 text-[#87B9DB]" />
          )}
        </span>
      </button>

      {open && (
        <div className="px-4 sm:px-5 pb-5 pt-3.5 border-t border-[rgba(135,185,219,0.14)] space-y-5">
          {/* Audience Detail Switcher */}
          {questionRows.length > 0 && (
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-semibold text-[#A9B6D3]">
                {showFullDetails ? "Full technical detail" : "Simple explanation"}
              </span>
              <button
                type="button"
                onClick={() => setShowFullDetails((prev) => !prev)}
                className="text-xs font-bold text-[#87B9DB] hover:text-[#F2F5FF] hover:underline"
              >
                {showFullDetails ? "Switch to simple view" : "Show full scores & probabilities"}
              </button>
            </div>
          )}

          {/* 0. Parallel Item Workers (gemini-4-hydrogen · Interactions API) */}
          {hasWorkers && (
            <section className="space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h4 className="text-xs font-extrabold uppercase tracking-wider text-[#87B9DB] flex items-center gap-1.5">
                  <Layers className="w-4 h-4 text-[#2F5BFF]" />
                  <span>Parallel Item Workers (gemini-4-hydrogen)</span>
                </h4>
                <span className="font-mono text-xs font-semibold text-[#A9B6D3] tabular-nums">
                  {workerItems.length} items checked in parallel
                </span>
              </div>

              <div className="flex flex-wrap gap-2.5">
                {workerItems.map((w, idx) => {
                  const ItemIcon =
                    w.kind === "link"
                      ? Link2
                      : w.kind === "screenshot"
                        ? ImageIcon
                        : w.kind === "audio"
                          ? Mic
                          : MessageSquare;
                  const hasFlags = w.status === "done" && w.red_flags.length > 0;
                  const isRed = w.status === "error" || w.sandboxVerdict === "SCAM" || hasFlags;
                  const isAmber =
                    !isRed &&
                    (w.sandboxVerdict === "SUSPICIOUS" || w.sandboxStatus === "unavailable");

                  const dotCls = isRed
                    ? "bg-[#FF4D5E] shadow-[0_0_10px_rgba(255,77,94,0.9)]"
                    : isAmber
                      ? "bg-[#FFB020] shadow-[0_0_10px_rgba(255,176,32,0.9)]"
                      : "bg-[#22D39A] shadow-[0_0_10px_rgba(34,211,154,0.9)]";

                  const tileBorderCls = isRed
                    ? "border-[#FF4D5E]/35 bg-[#13162F]/75"
                    : isAmber
                      ? "border-[#FFB020]/35 bg-[#13162F]/75"
                      : "border-[rgba(135,185,219,0.18)] bg-[#13162F]/65";

                  const statusLabel =
                    w.status === "error"
                      ? "Worker error"
                      : w.sandboxStatus === "inspected" && w.sandboxVerdict
                        ? `Sandboxed · ${w.sandboxVerdict}`
                        : w.sandboxStatus === "unavailable"
                          ? "Sandbox unavailable"
                          : hasFlags
                            ? `${w.red_flags.length} red ${w.red_flags.length === 1 ? "flag" : "flags"}`
                            : "Clean";

                  return (
                    <div
                      key={`${w.kind}-${idx}`}
                      className={`flex-1 min-w-[200px] rounded-xl border backdrop-blur-md p-3 space-y-1.5 ${tileBorderCls}`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="inline-flex items-center gap-2 text-xs font-extrabold text-[#F2F5FF] min-w-0">
                          <span
                            aria-hidden="true"
                            className={`w-2.5 h-2.5 rounded-full shrink-0 ${dotCls}`}
                          />
                          <ItemIcon className="w-3.5 h-3.5 text-[#87B9DB] shrink-0" />
                          <span className="truncate">{w.item}</span>
                        </span>
                        <span className="font-mono text-[11px] font-bold text-[#A9B6D3] shrink-0">
                          {statusLabel}
                        </span>
                      </div>

                      {w.summary && (
                        <p className="text-xs text-[#F2F5FF]/90 leading-snug">
                          {w.summary}
                        </p>
                      )}

                      {showFullDetails && w.red_flags.length > 0 && (
                        <ul className="list-disc pl-4 text-xs text-[#A9B6D3] space-y-0.5">
                          {w.red_flags.map((rf, rfIdx) => (
                            <li key={rfIdx}>{rf}</li>
                          ))}
                        </ul>
                      )}

                      {w.status === "error" && w.errorMessage && (
                        <p className="text-xs text-[#FF4D5E]">{w.errorMessage}</p>
                      )}

                      <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 font-mono text-[11px] text-[#A9B6D3] tabular-nums">
                        <span className="uppercase">{w.kind}</span>
                        {isFiniteNum(w.latencyMs) && w.latencyMs > 0 && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span>{w.latencyMs} ms</span>
                          </>
                        )}
                        {w.needs_sandbox && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="text-[#87B9DB]">needs_sandbox: true</span>
                          </>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>
          )}

          {/* 1. Decision 1 Triage */}
          {hasTriageInfo && (
            <section className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h4 className="text-xs font-extrabold uppercase tracking-wider text-[#87B9DB] flex items-center gap-1.5">
                  <Cpu className="w-4 h-4 text-[#2F5BFF]" />
                  <span>
                    {effectiveTriageMode === "hydrogen" ? "Hydrogen Triage" : "Decision 1 Triage"}
                  </span>
                </h4>
                <div className="flex flex-wrap items-center gap-2 font-mono text-xs font-semibold text-[#A9B6D3] tabular-nums">
                  {effectiveLatencyMs !== undefined && effectiveLatencyMs > 0 && (
                    <span>Decided in {Math.round(effectiveLatencyMs)} ms</span>
                  )}
                  {effectiveTriageMode && (
                    <span className="ss-chip text-xs py-0.5 px-2.5 text-[#87B9DB]">
                      triage: {effectiveTriageMode}
                    </span>
                  )}
                </div>
              </div>

              {!showFullDetails ? (
                /* Parent Simple View */
                <div className="rounded-xl bg-[#03040A]/75 border border-[rgba(135,185,219,0.14)] p-4 space-y-2">
                  {simplePoints.length > 0 ? (
                    <ul className="space-y-1.5 text-base text-[#F2F5FF] list-disc pl-5">
                      {simplePoints.map((pt, idx) => (
                        <li key={idx}>{pt}</li>
                      ))}
                    </ul>
                  ) : (
                    <p className="text-base text-[#A9B6D3]">
                      ScamShield checked this message for common scam patterns.
                    </p>
                  )}
                </div>
              ) : (
                /* Full Detail View with Glowing Probability Bars & Confidence Rings */
                <div className="space-y-2.5">
                  {questionRows.map((row) => (
                    <div
                      key={row.id}
                      className="rounded-xl bg-[#03040A]/75 border border-[rgba(135,185,219,0.14)] p-3.5 space-y-2.5 tabular-nums"
                    >
                      <div className="flex items-center justify-between gap-3">
                        <div className="min-w-0">
                          <p className="text-xs font-bold text-[#A9B6D3]">
                            {row.question}
                          </p>
                          <p className="text-sm font-extrabold text-[#F2F5FF] truncate">
                            {row.answerLabel}
                          </p>
                        </div>
                        <div className="flex items-center gap-3 shrink-0">
                          {row.barValueLabel && (
                            <span
                              className={`font-mono text-base font-bold tabular-nums ${
                                row.barTone === "danger" || row.barTone === "warn"
                                  ? "text-[#FF4D5E]"
                                  : row.barTone === "safe"
                                    ? "text-[#22D39A]"
                                    : "text-[#87B9DB]"
                              }`}
                            >
                              {row.barValueLabel}
                            </span>
                          )}
                          {row.confidence !== undefined && (
                            <ConfidenceRing confidence={row.confidence} />
                          )}
                        </div>
                      </div>

                      {row.barPercent !== undefined && (
                        <div
                          className="w-full h-2 rounded-full bg-[#1D2246] overflow-hidden"
                          role="progressbar"
                          aria-valuenow={row.barPercent}
                          aria-valuemin={0}
                          aria-valuemax={100}
                          aria-label={`${row.question}: ${row.barValueLabel ?? `${row.barPercent}%`}`}
                        >
                          <div
                            className={`h-full rounded-full transition-all ${barGradientClass(row.barTone)}`}
                            style={{ width: `${row.barPercent}%` }}
                          />
                        </div>
                      )}

                      {row.topBreakdown && row.topBreakdown.length > 0 && (
                        <div className="flex flex-wrap gap-x-3 gap-y-1 pt-0.5 font-mono text-xs text-[#A9B6D3]">
                          {row.topBreakdown.map((item) => (
                            <span key={item.label}>
                              {item.label}: {item.pct}%
                            </span>
                          ))}
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </section>
          )}

          {/* 2. Routing (Connected Glowing Chips: Decision 1 -> Gemini 4 Neon) */}
          {hasRoutingInfo && (
            <section className="space-y-2.5">
              <h4 className="text-xs font-extrabold uppercase tracking-wider text-[#87B9DB] flex items-center gap-1.5">
                {effectiveEscalated ? (
                  <ShieldAlert className="w-4 h-4 text-[#2F5BFF]" />
                ) : (
                  <ShieldCheck className="w-4 h-4 text-[#22D39A]" />
                )}
                <span>Model Routing</span>
              </h4>
              <div
                className={`rounded-xl border p-4 space-y-3 ${
                  effectiveEscalated
                    ? "border-[#2F5BFF]/45 bg-[#05125B]/45 shadow-[0_0_24px_rgba(47,91,255,0.16)]"
                    : "border-[rgba(135,185,219,0.16)] bg-[#03040A]/75"
                }`}
              >
                {/* Connected Glowing Chips */}
                <div className="flex flex-wrap items-center gap-2">
                  <span className="ss-chip font-mono text-xs border-[#2F5BFF]/55 bg-[#2F5BFF]/18 text-[#F2F5FF] shadow-[0_0_14px_rgba(47,91,255,0.35)]">
                    <span
                      aria-hidden="true"
                      className="w-2 h-2 rounded-full bg-[#87B9DB] shadow-[0_0_8px_#87B9DB]"
                    />
                    <span>{triageChipLabel}</span>
                  </span>

                  <span
                    aria-hidden="true"
                    className="inline-flex items-center text-[#87B9DB]"
                  >
                    <span className="w-4 h-px bg-gradient-to-r from-[#2F5BFF] to-[#87B9DB]" />
                    <ArrowRight className="w-3.5 h-3.5 -ml-0.5" />
                  </span>

                  {effectiveEscalated ? (
                    <span className="ss-chip text-xs border-[#2F5BFF]/70 bg-[#2F5BFF]/28 text-[#F2F5FF] shadow-[0_0_18px_rgba(47,91,255,0.5)]">
                      <span
                        aria-hidden="true"
                        className="w-2 h-2 rounded-full bg-[#2F5BFF] shadow-[0_0_8px_#2F5BFF]"
                      />
                      <span>Escalated to Gemini 4 Neon</span>
                    </span>
                  ) : (
                    <span className="ss-chip text-xs border-[#22D39A]/50 bg-[#22D39A]/14 text-[#22D39A] shadow-[0_0_14px_rgba(34,211,154,0.28)]">
                      <span
                        aria-hidden="true"
                        className="w-2 h-2 rounded-full bg-[#22D39A] shadow-[0_0_8px_#22D39A]"
                      />
                      <span>Handled by Decision 1</span>
                    </span>
                  )}
                </div>

                {routingHeadline && (
                  <p className="text-sm font-bold text-[#F2F5FF]">
                    {routingHeadline}
                  </p>
                )}
                {routingExplanation && (
                  <p className="text-sm text-[#A9B6D3] leading-relaxed">
                    <span className="font-bold text-[#F2F5FF]">Gemini 4 Neon assessment: </span>
                    {routingExplanation}
                  </p>
                )}
                {neonRedFlags.length > 0 && (
                  <div className="pt-1 space-y-1">
                    <p className="text-xs font-bold text-[#FF4D5E]">
                      Red flags identified by Gemini 4 Neon
                    </p>
                    <ul className="list-disc pl-5 text-sm text-[#F2F5FF] space-y-1">
                      {neonRedFlags.map((flag, idx) => (
                        <li key={idx}>{flag}</li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>
            </section>
          )}

          {/* 3. Link Evidence from Antigravity Sandbox */}
          {hasLinkEvidence && (
            <section className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h4 className="text-xs font-extrabold uppercase tracking-wider text-[#87B9DB] flex items-center gap-1.5">
                  <Microscope className="w-4 h-4 text-[#2F5BFF]" />
                  <span>
                    Link Evidence (Isolated Sandbox
                    {allLinkXrays.length > 1 ? ` · ${allLinkXrays.length} links` : ""})
                  </span>
                </h4>
              </div>

              {allLinkXrays.map((xray, xrayIdx) => {
                const domainAge = cleanDomainAge(xray.domainAge);
                const screenshotKey = xray.screenshotUrl || `idx_${xrayIdx}`;
                const screenshot =
                  !failedScreenshots[screenshotKey] && isSafeScreenshotPath(xray.screenshotUrl)
                    ? xray.screenshotUrl
                    : undefined;
                const imitatedBrand =
                  xray.imitatedBrand &&
                  !/^(none|n\/a|unknown|)$/i.test(xray.imitatedBrand.trim())
                    ? xray.imitatedBrand.trim()
                    : undefined;
                const pageTitle =
                  xray.pageTitle && !/^(unknown|n\/a|none|)$/i.test(xray.pageTitle.trim())
                    ? xray.pageTitle.trim()
                    : undefined;

                return (
                  <div
                    key={`${xray.url || xray.finalUrl}-${xrayIdx}`}
                    className="rounded-xl border border-[rgba(135,185,219,0.18)] bg-[#03040A]/75 p-4 space-y-3.5 text-sm"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <p className="text-xs text-[#A9B6D3] flex items-center gap-1.5">
                        <Globe className="w-3.5 h-3.5 shrink-0 text-[#87B9DB]" />
                        <span>
                          Opened safely inside our cloud sandbox — never opened in your browser.
                        </span>
                      </p>
                      <div className="flex flex-wrap items-center gap-2">
                        {domainAge && (
                          <span className="ss-chip text-xs font-mono text-[#87B9DB] border-[#2F5BFF]/40">
                            Domain age: {domainAge}
                          </span>
                        )}
                        <span
                          className={`text-xs font-extrabold px-2.5 py-0.5 rounded-md ${
                            xray.verdict === "SCAM"
                              ? "bg-[#FF4D5E] text-white"
                              : xray.verdict === "SUSPICIOUS"
                                ? "bg-[#FFB020] text-[#03040A]"
                                : "bg-[#22D39A] text-[#03040A]"
                          }`}
                        >
                          {xray.verdict}
                        </span>
                      </div>
                    </div>

                    {xray.summaryLocal && (
                      <p className="text-[#F2F5FF] font-medium">
                        {xray.summaryLocal}
                      </p>
                    )}

                    <div className="space-y-3">
                      {xray.finalUrl && (
                        <div>
                          <p className="text-xs font-bold text-[#A9B6D3]">
                            Final URL after redirects (not clickable for your safety)
                          </p>
                          <code className="block mt-1 px-2.5 py-1.5 rounded-lg bg-[#0B0E22] border border-[rgba(135,185,219,0.18)] text-xs font-mono text-[#87B9DB] break-all select-all">
                            {xray.finalUrl}
                          </code>
                        </div>
                      )}

                      {/* Vertical Glowing Timeline for Redirect Chain */}
                      {xray.redirectChain && xray.redirectChain.length > 0 && (
                        <div>
                          <p className="text-xs font-bold text-[#A9B6D3] mb-2">
                            Redirect chain ({xray.redirectChain.length}{" "}
                            {xray.redirectChain.length === 1 ? "hop" : "hops"})
                          </p>
                          <ol className="relative pl-6 space-y-2.5">
                            <span
                              aria-hidden="true"
                              className="absolute left-[9px] top-2 bottom-2 w-0.5 bg-gradient-to-b from-[#2F5BFF] via-[#87B9DB] to-[#2F5BFF]/40 shadow-[0_0_10px_rgba(47,91,255,0.8)]"
                            />
                            {xray.redirectChain.map((hop, idx) => {
                              const isLast = idx === xray.redirectChain!.length - 1;
                              return (
                                <li key={idx} className="relative flex items-start gap-2 text-xs font-mono">
                                  <span
                                    aria-hidden="true"
                                    className={`absolute -left-6 top-0.5 w-5 h-5 rounded-full flex items-center justify-center text-[10px] font-bold border ${
                                      isLast
                                        ? "bg-[#2F5BFF] border-[#87B9DB] text-white shadow-[0_0_12px_rgba(47,91,255,0.9)]"
                                        : "bg-[#0B0E22] border-[#2F5BFF]/70 text-[#87B9DB] shadow-[0_0_8px_rgba(47,91,255,0.45)]"
                                    }`}
                                  >
                                    {idx + 1}
                                  </span>
                                  <span
                                    className={`break-all leading-relaxed ${
                                      isLast ? "text-[#F2F5FF] font-semibold" : "text-[#A9B6D3]"
                                    }`}
                                  >
                                    {hop}
                                  </span>
                                </li>
                              );
                            })}
                          </ol>
                        </div>
                      )}
                    </div>

                    <div className="grid sm:grid-cols-2 gap-2.5 pt-2.5 border-t border-[rgba(135,185,219,0.14)]">
                      {pageTitle && (
                        <div>
                          <span className="text-[#A9B6D3]">Page title: </span>
                          <strong className="text-[#F2F5FF]">{pageTitle}</strong>
                        </div>
                      )}
                      <div>
                        <span className="text-[#A9B6D3]">
                          Asks for login / OTP:{" "}
                        </span>
                        <strong
                          className={
                            xray.asksLoginOrOtp
                              ? "text-[#FF4D5E]"
                              : "text-[#F2F5FF]"
                          }
                        >
                          {xray.asksLoginOrOtp ? "Yes" : "No"}
                        </strong>
                      </div>
                      <div>
                        <span className="text-[#A9B6D3]">
                          Asks for payment:{" "}
                        </span>
                        <strong
                          className={
                            xray.requestsPayment
                              ? "text-[#FF4D5E]"
                              : "text-[#F2F5FF]"
                          }
                        >
                          {xray.requestsPayment ? "Yes" : "No"}
                        </strong>
                      </div>
                      <div>
                        <span className="text-[#A9B6D3]">
                          App / APK download:{" "}
                        </span>
                        <strong
                          className={
                            xray.downloadsApk
                              ? "text-[#FF4D5E]"
                              : "text-[#F2F5FF]"
                          }
                        >
                          {xray.downloadsApk ? "Yes" : "No"}
                        </strong>
                      </div>
                      {imitatedBrand && (
                        <div>
                          <span className="text-[#A9B6D3]">
                            Imitated brand:{" "}
                          </span>
                          <strong className="text-[#FF4D5E]">
                            {imitatedBrand}
                          </strong>
                        </div>
                      )}
                    </div>

                    {screenshot && (
                      <div className="pt-2.5 border-t border-[rgba(135,185,219,0.14)] space-y-2">
                        <div className="relative rounded-2xl overflow-hidden border border-[rgba(135,185,219,0.24)] bg-[#03040A] shadow-[0_10px_30px_rgba(3,4,10,0.75)]">
                          <div className="px-3 py-2 border-b border-[rgba(135,185,219,0.14)] bg-[#0B0E22]/90 flex items-center justify-between gap-2">
                            <span className="ss-chip text-[11px] py-0.5 px-2.5 border-[#2F5BFF]/50 text-[#87B9DB]">
                              <Microscope className="w-3 h-3 text-[#2F5BFF]" />
                              <span>Captured in sandbox</span>
                            </span>
                            <span className="text-[11px] text-[#A9B6D3]">
                              Isolated landing page preview
                            </span>
                          </div>
                          <img
                            src={screenshot}
                            alt="Sandboxed landing page preview"
                            loading="lazy"
                            onError={() =>
                              setFailedScreenshots((prev) => ({ ...prev, [screenshotKey]: true }))
                            }
                            className="w-full max-h-72 object-contain bg-[#03040A]"
                          />
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
            </section>
          )}

          {/* 4. Deep Research Findings (Investment / Company Verification) */}
          {hasResearch && researchReport && (
            <section className="space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h4 className="text-xs font-extrabold uppercase tracking-wider text-[#87B9DB] flex items-center gap-1.5">
                  <SearchCheck className="w-4 h-4 text-[#2F5BFF]" />
                  <span>Deep Research Verification</span>
                </h4>
                <span
                  className={`text-xs font-extrabold uppercase px-2 py-0.5 rounded-md inline-flex items-center gap-1 ${
                    researchReport.isRegistered === "registered"
                      ? "bg-[#22D39A] text-[#03040A]"
                      : researchReport.isRegistered === "flagged" ||
                          researchReport.isRegistered === "unregistered"
                        ? "bg-[#FF4D5E] text-white"
                        : "bg-[#FFB020] text-[#03040A]"
                  }`}
                >
                  {researchReport.isRegistered === "registered" ? (
                    <CheckCircle2 className="w-3.5 h-3.5" />
                  ) : (
                    <AlertTriangle className="w-3.5 h-3.5" />
                  )}
                  <span>{researchReport.isRegistered}</span>
                </span>
              </div>

              <div className="rounded-xl border border-[rgba(135,185,219,0.16)] bg-[#03040A]/75 p-4 space-y-2.5 text-sm">
                <p className="font-extrabold text-[#F2F5FF]">
                  {researchReport.entityName} — Registration status:{" "}
                  <span className="uppercase">{researchReport.isRegistered}</span>
                </p>

                {researchReport.summaryLocal && (
                  <p className="text-[#A9B6D3] leading-relaxed">
                    {researchReport.summaryLocal}
                  </p>
                )}

                {researchReport.findings && researchReport.findings.length > 0 && (
                  <ul className="list-disc pl-5 text-[#F2F5FF] space-y-1">
                    {researchReport.findings.map((finding, idx) => (
                      <li key={idx}>{finding}</li>
                    ))}
                  </ul>
                )}

                {validCitations.length > 0 && (
                  <div className="pt-2 border-t border-[rgba(135,185,219,0.14)] space-y-1">
                    <p className="text-xs font-bold text-[#A9B6D3]">
                      Cited sources
                    </p>
                    <ul className="space-y-1">
                      {validCitations.map((c, idx) => (
                        <li key={idx}>
                          <a
                            href={c.url}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1.5 text-xs sm:text-sm text-[#87B9DB] hover:text-[#F2F5FF] hover:underline break-all"
                          >
                            <ExternalLink className="w-3.5 h-3.5 shrink-0" />
                            <span>{c.title || c.url}</span>
                          </a>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>
            </section>
          )}
        </div>
      )}
    </div>
  );
};
