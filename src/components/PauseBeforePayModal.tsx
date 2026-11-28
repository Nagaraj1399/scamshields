import React, { useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  Copy,
  ExternalLink,
  FileText,
  Hand,
  Loader2,
  PhoneCall,
  ShieldAlert,
  ShieldCheck,
} from "lucide-react";
import {
  formatRegionAmount,
  getRegionConfig,
  type AppLanguage,
} from "../../shared/constants.ts";
import type {
  CybercrimeDraft,
  FamilyDoc,
  GuardianAlertDoc,
  ScamCheckDoc,
} from "../../shared/types.ts";
import { getStrings } from "../i18n/translations.ts";
import {
  recordParentContinueAnyway,
  saveAlertCybercrimeDraft,
  updateParentLiveState,
} from "../services/firestoreService.ts";
import { fetchWithRetry } from "../utils/media.ts";
import { GlowShield, PulseRings } from "./ThemeVisuals.tsx";
import { WhyScamShieldDecided } from "./WhyScamShieldDecided.tsx";

interface PauseBeforePayModalProps {
  family: FamilyDoc;
  language: AppLanguage;
  alert: GuardianAlertDoc;
  linkedCheck?: ScamCheckDoc;
  openedAtMs: number;
  onClose: () => void;
  onToast?: (text: string, tone?: "success" | "error" | "info") => void;
}

const TEN_MINUTES_SEC = 10 * 60;

function extractTimestampMs(ts: unknown, fallbackMs: number): number {
  if (
    ts &&
    typeof ts === "object" &&
    "toMillis" in ts &&
    typeof (ts as { toMillis: () => number }).toMillis === "function"
  ) {
    return (ts as { toMillis: () => number }).toMillis();
  }
  return fallbackMs;
}

function formatMinSec(totalSeconds: number): string {
  const clamped = Math.max(0, Math.floor(totalSeconds));
  const mins = Math.floor(clamped / 60);
  const secs = clamped % 60;
  return `${mins}:${String(secs).padStart(2, "0")}`;
}

export const PauseBeforePayModal: React.FC<PauseBeforePayModalProps> = ({
  family,
  language,
  alert,
  linkedCheck,
  openedAtMs,
  onClose,
  onToast,
}) => {
  const t = getStrings(language);
  const regionCfg = getRegionConfig(family.region);
  const [nowMs, setNowMs] = useState<number>(() => Date.now());
  const [confirmContinueStep, setConfirmContinueStep] = useState(false);
  const [continuingAnyway, setContinuingAnyway] = useState(false);

  const [draftLoading, setDraftLoading] = useState(false);
  const [draftError, setDraftError] = useState<string | null>(null);
  const [localDraft, setLocalDraft] = useState<CybercrimeDraft | undefined>(
    alert.cybercrimeDraft
  );

  useEffect(() => {
    if (alert.cybercrimeDraft) {
      setLocalDraft(alert.cybercrimeDraft);
    }
  }, [alert.cybercrimeDraft]);

  const startedAtMs = useMemo(
    () => extractTimestampMs(alert.createdAt, openedAtMs),
    [alert.createdAt, openedAtMs]
  );

  const decision =
    alert.guardianDecision === "hold_scam" || alert.status === "confirmed_scam"
      ? "hold_scam"
      : alert.guardianDecision === "safe" || alert.status === "false_alarm"
        ? "safe"
        : "waiting";

  // Mirror paused state to Firestore so Guardian /stage Presenter View stays live
  useEffect(() => {
    if (decision === "waiting") {
      void updateParentLiveState(family.id, {
        phase: "paused",
        alertId: alert.id,
        scamType: alert.scamType,
        asksFor: alert.asksFor || "",
        caption: alert.evidenceQuote,
      });
    }
  }, [family.id, alert.id, alert.scamType, alert.asksFor, alert.evidenceQuote, decision]);

  useEffect(() => {
    if (decision !== "waiting") return;
    const id = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, [decision]);

  const elapsedSec = Math.max(0, Math.floor((nowMs - startedAtMs) / 1000));
  const remainingSec = Math.max(0, TEN_MINUTES_SEC - elapsedSec);
  const canContinueAnyway = decision === "waiting" && elapsedSec >= TEN_MINUTES_SEC;

  const scamLabel = t.scamTypeLabels[alert.scamType] || alert.scamType.replace(/_/g, " ");
  const asksLabel = alert.asksFor
    ? t.asksForLabels[alert.asksFor] || alert.asksFor.replace(/_/g, " ")
    : "Money or sensitive details";

  const handleGenerateReportDraft = async () => {
    setDraftLoading(true);
    setDraftError(null);
    try {
      const resp = await fetchWithRetry(
        "/api/cybercrime-report",
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            alert,
            check: linkedCheck,
            parentName: family.parentName,
            region: regionCfg.code,
          }),
        },
        1
      );
      const draft = (await resp.json()) as CybercrimeDraft & { error?: string };
      if (!resp.ok || !draft.incidentSummary) {
        throw new Error(draft.error || "Could not create report draft.");
      }
      setLocalDraft(draft);
      await saveAlertCybercrimeDraft(family.id, alert.id, draft);
      onToast?.(`${regionCfg.draftHeading} ready for review`, "success");
    } catch (err) {
      setDraftError(err instanceof Error ? err.message : "Could not create report draft.");
    } finally {
      setDraftLoading(false);
    }
  };

  const handleCopyDraft = async () => {
    if (!localDraft) return;
    const fullText = [
      localDraft.title,
      `[${localDraft.disclaimer}]`,
      "",
      localDraft.incidentSummary,
      "",
      "Timeline:",
      ...localDraft.timeline.map((line) => `- ${line}`),
      "",
      `Suspected entities: ${localDraft.suspectedEntities}`,
      localDraft.amountInr > 0
        ? `Amount: ${formatRegionAmount(localDraft.amountInr, family.region)}`
        : "",
    ]
      .filter(Boolean)
      .join("\n");
    try {
      await navigator.clipboard.writeText(fullText);
      onToast?.("Report draft copied to clipboard", "success");
    } catch {
      onToast?.("Could not copy automatically — please select and copy the text", "info");
    }
  };

  const handleDismissPause = () => {
    void updateParentLiveState(family.id, { phase: "idle" });
    onClose();
  };

  const handleConfirmContinueAnyway = async () => {
    setContinuingAnyway(true);
    try {
      await recordParentContinueAnyway({
        familyId: family.id,
        parentName: family.parentName,
        alert,
      });
      await updateParentLiveState(family.id, { phase: "idle" });
      onToast?.("Pause dismissed — please stay cautious", "info");
      onClose();
    } catch {
      onClose();
    } finally {
      setContinuingAnyway(false);
    }
  };

  const activeDraft = localDraft || alert.cybercrimeDraft;

  // Second confirmation screen after 10-minute wait when parent taps "Continue anyway"
  if (confirmContinueStep && decision === "waiting") {
    return (
      <div
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="pause-confirm-title"
        className="fixed inset-x-0 top-16 bottom-0 z-40 bg-[#03040A]/96 backdrop-blur-xl text-[var(--ss-text)] overflow-y-auto"
      >
        <div className="max-w-2xl mx-auto px-5 py-8 sm:py-12 min-h-full flex flex-col justify-between gap-6 ss-enter">
          <div className="space-y-6">
            <div className="w-16 h-16 rounded-2xl bg-[var(--ss-warn)]/20 border border-[var(--ss-warn)]/50 text-[var(--ss-warn)] flex items-center justify-center shadow-[0_0_24px_rgba(255,176,32,0.3)]">
              <AlertTriangle className="w-9 h-9" />
            </div>

            <div className="space-y-3">
              <p className="text-sm font-bold uppercase tracking-wider text-[var(--ss-warn)]">
                Second Confirmation Required
              </p>
              <h1
                id="pause-confirm-title"
                className="font-display text-3xl sm:text-4xl font-bold ss-gradient-text leading-tight"
              >
                Are you sure you want to continue without speaking to {family.guardianName}?
              </h1>
              <p className="text-xl text-[var(--ss-text-2)] leading-relaxed">
                This request appears to ask for{" "}
                <strong className="text-[var(--ss-warn)]">{asksLabel}</strong> ({scamLabel}). Scammers
                pressure people to act quickly before family can check.
              </p>
            </div>

            <div className="ss-card p-5 space-y-2 text-lg text-[var(--ss-text-2)]">
              <p className="font-bold text-[var(--ss-text)]">Before you continue:</p>
              <p>• Never share an OTP, UPI PIN, or remote-access code with any caller.</p>
              <p>• Real police, banks, and couriers never demand instant payment to avoid arrest.</p>
            </div>
          </div>

          <div className="space-y-3 pb-4">
            <button
              type="button"
              onClick={() => setConfirmContinueStep(false)}
              className="w-full min-h-[68px] ss-btn-primary text-2xl"
            >
              <PhoneCall className="w-7 h-7" />
              <span>Go back and call {family.guardianName}</span>
            </button>

            <button
              type="button"
              disabled={continuingAnyway}
              onClick={() => void handleConfirmContinueAnyway()}
              className="w-full min-h-[60px] ss-btn-ghost text-xl"
            >
              {continuingAnyway && <Loader2 className="w-5 h-5 animate-spin" />}
              <span>Yes, I understand the risk — continue anyway</span>
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div
      role="alertdialog"
      aria-modal="true"
      aria-labelledby="pause-before-pay-heading"
      className={`fixed inset-x-0 top-16 bottom-0 z-40 overflow-y-auto transition-colors text-[var(--ss-text)] ${
        decision === "hold_scam"
          ? "bg-gradient-to-b from-[#3A0913] via-[#21050B] to-[#03040A]"
          : decision === "safe"
            ? "bg-gradient-to-b from-[#082E22] via-[#061C16] to-[#03040A]"
            : "bg-gradient-to-b from-[#17120A] via-[#0B0E22] to-[#03040A]"
      }`}
    >
      <div className="max-w-2xl mx-auto px-5 py-7 sm:py-10 min-h-full flex flex-col justify-between gap-6 ss-enter">
        <div className="space-y-6">
          {/* Calm-but-firm top status icon + headline */}
          <div className="flex items-start gap-4">
            <div className="relative flex items-center justify-center w-20 h-20 shrink-0">
              <PulseRings
                color={
                  decision === "hold_scam" ? "red" : decision === "safe" ? "green" : "amber"
                }
                size={84}
              />
              <GlowShield
                color={
                  decision === "hold_scam" ? "red" : decision === "safe" ? "green" : "amber"
                }
                size={64}
                className="relative z-10"
              />
            </div>

            <div className="space-y-2">
              <p
                className={`text-sm font-bold uppercase tracking-wider ${
                  decision === "hold_scam"
                    ? "text-[#FF7A87]"
                    : decision === "safe"
                      ? "text-[var(--ss-safe)]"
                      : "text-[var(--ss-warn)]"
                }`}
              >
                {decision === "hold_scam"
                  ? "Guardian Confirmed Scam"
                  : decision === "safe"
                    ? "Guardian Verified Safe"
                    : "Pause Before Pay Safety Check"}
              </p>
              <h1
                id="pause-before-pay-heading"
                className="font-display text-3xl sm:text-4xl font-bold text-[#F2F5FF] leading-tight"
              >
                {decision === "hold_scam"
                  ? `Do not pay. ${family.guardianName} confirmed this is a scam.`
                  : decision === "safe"
                    ? `${family.guardianName} says this is safe.`
                    : `Stop. Call ${family.guardianName} before you pay or share anything.`}
              </h1>
            </div>
          </div>

          {/* Live Status Line */}
          {decision === "waiting" && (
            <div
              role="status"
              aria-live="polite"
              className="ss-card border-[var(--ss-warn)]/50 bg-[var(--ss-warn)]/12 px-5 py-4 flex flex-wrap items-center justify-between gap-3"
            >
              <div className="flex items-center gap-3">
                <span
                  aria-hidden="true"
                  className="w-3.5 h-3.5 rounded-full bg-[var(--ss-warn)] animate-pulse shrink-0 shadow-[0_0_12px_#FFB020]"
                />
                <span className="text-xl font-bold text-[#FFE3A3]">
                  Waiting for {family.guardianName}…
                </span>
              </div>
              <span className="font-mono text-base font-bold text-[var(--ss-warn)] tabular-nums flex items-center gap-1.5">
                <Clock className="w-4 h-4" />
                <span>{formatMinSec(elapsedSec)}</span>
              </span>
            </div>
          )}

          {/* Key Detection Summary */}
          <div
            className={`ss-card p-5 space-y-3 ${
              decision === "hold_scam"
                ? "border-[var(--ss-scam)]/45"
                : decision === "safe"
                  ? "border-[var(--ss-safe)]/45"
                  : "border-[var(--ss-border)]"
            }`}
          >
            <div className="grid sm:grid-cols-2 gap-3 text-lg">
              <div>
                <p className="text-xs font-bold uppercase tracking-wider text-[var(--ss-text-2)]">
                  Detected risk
                </p>
                <p className="font-bold text-[var(--ss-text)]">{scamLabel}</p>
              </div>
              <div>
                <p className="text-xs font-bold uppercase tracking-wider text-[var(--ss-text-2)]">
                  What was asked for
                </p>
                <p className="font-bold text-[var(--ss-text)]">{asksLabel}</p>
              </div>
              {alert.amountInr > 0 && (
                <div>
                  <p className="text-xs font-bold uppercase tracking-wider text-[var(--ss-text-2)]">
                    Amount mentioned
                  </p>
                  <p className="font-mono font-bold text-[#FF7A87] tabular-nums">
                    {formatRegionAmount(alert.amountInr, family.region)}
                  </p>
                </div>
              )}
            </div>

            {alert.evidenceQuote && (
              <p className="text-base text-[var(--ss-text-2)] pt-2 border-t border-[var(--ss-border)] leading-relaxed">
                “{alert.evidenceQuote}”
              </p>
            )}
          </div>

          {/* Expandable "Why ScamShield decided" Panel */}
          <WhyScamShieldDecided
            audience="parent"
            language={language}
            scamType={linkedCheck?.scamType || alert.scamType}
            asksFor={linkedCheck?.asksFor || alert.asksFor}
            decisionLatencyMs={
              linkedCheck?.decisionLatencyMs ?? alert.decisionDetails?.decisionLatencyMs
            }
            triageMode={linkedCheck?.triageMode ?? alert.decisionDetails?.triageMode}
            escalatedToNeon={linkedCheck?.escalatedToNeon ?? alert.decisionDetails?.escalatedToNeon}
            reasonLocal={linkedCheck?.reasonLocal ?? alert.decisionDetails?.reasonLocal}
            whyDetails={linkedCheck?.whyDetails ?? alert.decisionDetails?.whyDetails}
            linkXray={linkedCheck?.linkXray}
            researchReport={linkedCheck?.researchReport}
          />

          {/* Cybercrime Report Draft Panel when Guardian confirms HOLD — scam */}
          {decision === "hold_scam" && (
            <div className="ss-card p-5 sm:p-6 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="font-display text-xl font-bold text-[var(--ss-text)] flex items-center gap-2">
                  <FileText className="w-5 h-5 text-[var(--ss-accent)]" />
                  <span>{regionCfg.draftHeading}</span>
                </h2>
                <span className="ss-chip text-xs text-[#FF7A87] border-[var(--ss-scam)]/40 uppercase">
                  Draft — review before filing
                </span>
              </div>

              {draftError && (
                <p className="text-sm font-bold text-[#FF7A87]">{draftError}</p>
              )}

              {activeDraft ? (
                <div className="space-y-3">
                  <p className="text-base font-bold text-[var(--ss-text)]">{activeDraft.title}</p>
                  <p className="text-base text-[var(--ss-text-2)] leading-relaxed">
                    {activeDraft.incidentSummary}
                  </p>
                  {activeDraft.timeline.length > 0 && (
                    <ul className="list-disc pl-5 text-sm text-[var(--ss-text-2)] space-y-1">
                      {activeDraft.timeline.map((item, idx) => (
                        <li key={idx}>{item}</li>
                      ))}
                    </ul>
                  )}
                  <p className="text-sm text-[var(--ss-text-2)]">
                    <strong className="text-[var(--ss-text)]">Suspected details:</strong>{" "}
                    {activeDraft.suspectedEntities}
                  </p>
                  <div className="flex flex-wrap gap-3 pt-1">
                    <button
                      type="button"
                      onClick={() => void handleCopyDraft()}
                      className="ss-btn-ghost min-h-[48px] px-4 text-base"
                    >
                      <Copy className="w-4 h-4" />
                      <span>Copy draft</span>
                    </button>
                    <a
                      href={regionCfg.reportPortalUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="ss-btn-primary min-h-[48px] px-4 text-base"
                    >
                      <ExternalLink className="w-4 h-4" />
                      <span>{regionCfg.reportButtonLabel}</span>
                    </a>
                  </div>
                </div>
              ) : (
                <div className="space-y-3">
                  <p className="text-base text-[var(--ss-text-2)]">
                    Prepare a ready-to-review report draft for your family ({regionCfg.reportPortalName}). ScamShield never files
                    any report automatically.
                  </p>
                  <button
                    type="button"
                    disabled={draftLoading}
                    onClick={() => void handleGenerateReportDraft()}
                    className="w-full min-h-[56px] ss-btn-primary text-lg"
                  >
                    {draftLoading ? (
                      <Loader2 className="w-5 h-5 animate-spin" />
                    ) : (
                      <FileText className="w-5 h-5" />
                    )}
                    <span>{regionCfg.draftButtonLabel}</span>
                  </button>
                </div>
              )}
            </div>
          )}
        </div>

        {/* Big Elder-Friendly Action Buttons */}
        <div className="space-y-3 pb-4">
          {decision !== "safe" && (
            <>
              <a
                href={`tel:${family.guardianPhone}`}
                className="w-full min-h-[72px] ss-btn-primary text-2xl"
              >
                <PhoneCall className="w-7 h-7 shrink-0" />
                <span>Call {family.guardianName}</span>
              </a>

              <a
                href={regionCfg.helplineHref}
                target={regionCfg.helplineIsExternal ? "_blank" : undefined}
                rel={regionCfg.helplineIsExternal ? "noopener noreferrer" : undefined}
                className="w-full min-h-[68px] ss-btn-danger text-2xl"
              >
                {regionCfg.helplineIsExternal ? (
                  <ExternalLink className="w-7 h-7 shrink-0" />
                ) : (
                  <PhoneCall className="w-7 h-7 shrink-0" />
                )}
                <span>{regionCfg.helplineLabel}</span>
              </a>
            </>
          )}

          {decision === "safe" && (
            <button
              type="button"
              onClick={handleDismissPause}
              className="w-full min-h-[72px] ss-btn-safe text-2xl"
            >
              <CheckCircle2 className="w-7 h-7 shrink-0" />
              <span>Continue</span>
            </button>
          )}

          {decision === "hold_scam" && (
            <button
              type="button"
              onClick={handleDismissPause}
              className="w-full min-h-[56px] ss-btn-ghost text-xl"
            >
              I won't pay — close screen
            </button>
          )}

          {decision === "waiting" && (
            <div className="pt-2 space-y-2 text-center">
              {canContinueAnyway ? (
                <button
                  type="button"
                  onClick={() => setConfirmContinueStep(true)}
                  className="w-full min-h-[56px] ss-btn-ghost text-xl"
                >
                  Continue anyway
                </button>
              ) : (
                <p className="text-sm text-[var(--ss-text-2)] font-mono tabular-nums">
                  No response yet? “Continue anyway” unlocks in {formatMinSec(remainingSec)} (after
                  10 minutes) so you are never trapped.
                </p>
              )}
            </div>
          )}

          <p className="text-xs text-center text-[var(--ss-text-2)] pt-1">
            ScamShield never sends money, never contacts callers, and never files reports
            automatically.
          </p>
        </div>
      </div>
    </div>
  );
};
