import React, { useState } from "react";
import {
  AlertOctagon,
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  Bell,
  CheckCircle2,
  Clock,
  Cpu,
  ExternalLink,
  FileText,
  Globe,
  Hand,
  Loader2,
  Mic,
  Microscope,
  PhoneCall,
  ShieldAlert,
  ShieldCheck,
  Smartphone,
  Sparkles,
  XCircle,
} from "lucide-react";
import {
  formatRegionAmount,
  getRegionConfig,
  type AppLanguage,
  type AppRegion,
} from "../../shared/constants.ts";
import type {
  CybercrimeDraft,
  FamilyDoc,
  GuardianAlertDoc,
  ParentLivePhase,
  ScamCheckDoc,
} from "../../shared/types.ts";
import { getStrings } from "../i18n/translations.ts";
import {
  saveAlertCybercrimeDraft,
  submitGuardianPauseDecision,
  updateFamilyRegion,
} from "../services/firestoreService.ts";
import { fetchWithRetry } from "../utils/media.ts";
import { WhyScamShieldDecided } from "./WhyScamShieldDecided.tsx";
import { GlowShield, PulseRings, SpaceBackground, type ShieldColor } from "./ThemeVisuals.tsx";

const LANG_NAME: Record<AppLanguage, string> = {
  ta: "Tamil",
  hi: "Hindi",
  en: "English",
};

interface StagePresenterViewProps {
  family: FamilyDoc;
  language: AppLanguage;
  alerts: GuardianAlertDoc[];
  checks: ScamCheckDoc[];
  onExitStage: () => void;
  onToast?: (text: string, tone?: "success" | "error" | "info") => void;
}

function formatClock(iso?: string): string {
  if (!iso) return "";
  try {
    return new Date(iso).toLocaleTimeString([], {
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
    });
  } catch {
    return "";
  }
}

export const StagePresenterView: React.FC<StagePresenterViewProps> = ({
  family,
  language,
  alerts,
  checks,
  onExitStage,
  onToast,
}) => {
  const t = getStrings(language);
  const regionCfg = getRegionConfig(family.region);
  const [decidingAlertId, setDecidingAlertId] = useState<string | null>(null);
  const [draftLoadingId, setDraftLoadingId] = useState<string | null>(null);
  const [draftError, setDraftError] = useState<string | null>(null);
  const [updatingRegion, setUpdatingRegion] = useState(false);

  const checkById = new Map(checks.map((c) => [c.id, c]));

  const sortedAlerts = [...alerts].sort((a, b) => {
    const aPending =
      Boolean(a.pauseBeforePay) &&
      !a.guardianDecision &&
      a.status !== "confirmed_scam" &&
      a.status !== "false_alarm";
    const bPending =
      Boolean(b.pauseBeforePay) &&
      !b.guardianDecision &&
      b.status !== "confirmed_scam" &&
      b.status !== "false_alarm";
    if (aPending !== bPending) return aPending ? -1 : 1;
    if (a.urgent !== b.urgent) return a.urgent ? -1 : 1;
    return 0;
  });

  const pendingAlertsCount = alerts.filter(
    (a) =>
      a.status === "new" ||
      (Boolean(a.pauseBeforePay) && !a.guardianDecision && a.status !== "false_alarm")
  ).length;

  // Derive live parent mirror state from Firestore family.parentLiveState + matching alert
  const liveState = family.parentLiveState;
  const linkedLiveAlert = liveState?.alertId
    ? alerts.find((a) => a.id === liveState.alertId)
    : undefined;

  let phase: ParentLivePhase = liveState?.phase || "idle";
  let mirrorDecision = liveState?.guardianDecision || linkedLiveAlert?.guardianDecision;
  if (phase === "paused" && linkedLiveAlert?.guardianDecision) {
    phase = "guardian_decision";
    mirrorDecision = linkedLiveAlert.guardianDecision;
  }

  const mirrorScamType = liveState?.scamType || linkedLiveAlert?.scamType;
  const mirrorAsksFor = liveState?.asksFor || linkedLiveAlert?.asksFor;
  const mirrorCaption = liveState?.caption || linkedLiveAlert?.evidenceQuote || "";
  const mirrorUpdated = formatClock(liveState?.updatedAtIso);

  // Real live model pipeline telemetry from the active/latest check or alert
  const primaryAlert = linkedLiveAlert || sortedAlerts[0];
  const primaryCheck =
    (primaryAlert?.checkId ? checkById.get(primaryAlert.checkId) : undefined) || checks[0];
  const pipelineLatencyMs =
    primaryCheck?.decisionLatencyMs ?? primaryAlert?.decisionDetails?.decisionLatencyMs;
  const pipelineDecisionActive =
    (typeof pipelineLatencyMs === "number" && pipelineLatencyMs > 0) ||
    Boolean(primaryCheck) ||
    phase === "listening" ||
    phase === "warning" ||
    phase === "paused";
  const pipelineNeonActive = Boolean(
    primaryCheck?.escalatedToNeon ?? primaryAlert?.decisionDetails?.escalatedToNeon
  );
  const pipelineSandboxActive = Boolean(
    primaryCheck?.linkXray ||
      (primaryCheck?.whyDetails?.sandboxResults &&
        primaryCheck.whyDetails.sandboxResults.length > 0)
  );

  const handleRegionSwitch = async (nextRegion: AppRegion) => {
    if (nextRegion === regionCfg.code || updatingRegion) return;
    setUpdatingRegion(true);
    try {
      await updateFamilyRegion(family.id, nextRegion);
      onToast?.(
        `Region set to ${nextRegion === "US" ? "United States (FTC)" : "India (1930)"}`,
        "success"
      );
    } catch (err) {
      onToast?.(err instanceof Error ? err.message : "Could not update region", "error");
    } finally {
      setUpdatingRegion(false);
    }
  };

  const handlePauseDecision = async (
    alert: GuardianAlertDoc,
    decision: "hold_scam" | "safe",
    linkedCheck?: ScamCheckDoc
  ) => {
    setDecidingAlertId(alert.id);
    try {
      await submitGuardianPauseDecision({
        familyId: family.id,
        guardianName: family.guardianName,
        alert,
        decision,
        check: linkedCheck,
      });
      onToast?.(
        decision === "hold_scam"
          ? `HOLD sent — ${family.parentName}'s screen updated`
          : `Marked safe — ${family.parentName}'s screen updated`,
        decision === "hold_scam" ? "error" : "success"
      );
    } catch (err) {
      onToast?.(
        err instanceof Error ? err.message : "Could not record guardian decision",
        "error"
      );
    } finally {
      setDecidingAlertId(null);
    }
  };

  const handleGenerateDraft = async (alert: GuardianAlertDoc) => {
    setDraftLoadingId(alert.id);
    setDraftError(null);
    try {
      const linkedCheck = alert.checkId ? checkById.get(alert.checkId) : undefined;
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
        throw new Error(draft.error || "Could not generate report draft.");
      }
      await saveAlertCybercrimeDraft(family.id, alert.id, draft);
      onToast?.(`${regionCfg.draftHeading} ready for review`, "success");
    } catch (err) {
      setDraftError(err instanceof Error ? err.message : "Failed to generate report");
    } finally {
      setDraftLoadingId(null);
    }
  };

  const phaseStyle: {
    bezelBorder: string;
    bezelGlow: string;
    screenBg: string;
    headerBg: string;
    label: string;
    headline: string;
    shieldColor: ShieldColor;
    pulse: boolean;
  } = (() => {
    if (phase === "listening") {
      return {
        bezelBorder: "border-[#2F5BFF]",
        bezelGlow: "shadow-[0_0_72px_rgba(47,91,255,0.48)]",
        screenBg: "bg-[linear-gradient(160deg,rgba(5,18,91,0.92)_0%,rgba(11,14,34,0.98)_100%)]",
        headerBg: "bg-gradient-to-r from-[#2F5BFF] to-[#0324DF] text-white",
        label: "LISTENING TO CALL",
        headline: "Live Call Guard active",
        shieldColor: "blue",
        pulse: true,
      };
    }
    if (phase === "warning") {
      return {
        bezelBorder: "border-[#FF4D5E]",
        bezelGlow: "shadow-[0_0_84px_rgba(255,77,94,0.52)]",
        screenBg: "bg-[linear-gradient(160deg,rgba(140,18,34,0.94)_0%,rgba(34,6,14,0.98)_100%)]",
        headerBg: "bg-[#FF4D5E]/35 border-b border-[#FF4D5E]/50 text-white",
        label: "SCAM WARNING ON PHONE",
        headline: "Full-screen red warning",
        shieldColor: "red",
        pulse: true,
      };
    }
    if (phase === "paused") {
      return {
        bezelBorder: "border-[#FFB020]",
        bezelGlow: "shadow-[0_0_72px_rgba(255,176,32,0.42)]",
        screenBg: "bg-[linear-gradient(160deg,rgba(62,40,8,0.92)_0%,rgba(11,14,34,0.98)_100%)]",
        headerBg: "bg-[#FFB020] text-[#03040A]",
        label: "PAUSE BEFORE PAY",
        headline: `Stop. Call ${family.guardianName} before you pay or share anything.`,
        shieldColor: "amber",
        pulse: true,
      };
    }
    if (phase === "guardian_decision") {
      const isHold = mirrorDecision === "hold_scam";
      return isHold
        ? {
            bezelBorder: "border-[#FF4D5E]",
            bezelGlow: "shadow-[0_0_78px_rgba(255,77,94,0.48)]",
            screenBg: "bg-[linear-gradient(160deg,rgba(140,18,34,0.94)_0%,rgba(34,6,14,0.98)_100%)]",
            headerBg: "bg-[#FF4D5E]/35 border-b border-[#FF4D5E]/50 text-white",
            label: "GUARDIAN DECISION · HOLD",
            headline: `Do not pay. ${family.guardianName} confirmed this is a scam.`,
            shieldColor: "red",
            pulse: false,
          }
        : {
            bezelBorder: "border-[#22D39A]",
            bezelGlow: "shadow-[0_0_68px_rgba(34,211,154,0.38)]",
            screenBg: "bg-[linear-gradient(160deg,rgba(10,72,54,0.92)_0%,rgba(11,14,34,0.98)_100%)]",
            headerBg: "bg-[#22D39A]/28 border-b border-[#22D39A]/45 text-[#F2F5FF]",
            label: "GUARDIAN DECISION · SAFE",
            headline: `${family.guardianName} says this is safe.`,
            shieldColor: "green",
            pulse: false,
          };
    }
    return {
      bezelBorder: "border-[#2F5BFF]/65",
      bezelGlow: "shadow-[0_0_54px_rgba(47,91,255,0.28)]",
      screenBg: "bg-[linear-gradient(160deg,rgba(19,22,47,0.9)_0%,rgba(11,14,34,0.98)_100%)]",
      headerBg: "bg-gradient-to-r from-[#2F5BFF] to-[#0324DF] text-white",
      label: "READY",
      headline: `Protecting ${family.parentName}`,
      shieldColor: "blue",
      pulse: false,
    };
  })();

  return (
    <div className="relative min-h-screen w-full text-[#F2F5FF] flex flex-col">
      <SpaceBackground variant="hero" />

      {/* Projector Top Bar (All text >= 24px) */}
      <header className="relative z-10 ss-glass-bar border-b px-6 lg:px-10 py-4 flex flex-wrap items-center justify-between gap-4 shrink-0">
        <div className="flex items-center gap-4 min-w-0">
          <GlowShield color="blue" size={50} animate={false} className="shrink-0" />
          <div className="min-w-0">
            <h1 className="font-display text-3xl lg:text-4xl font-bold tracking-tight ss-gradient-text truncate">
              ScamShield · Guardian Stage
            </h1>
            <p className="text-2xl font-semibold text-[#A9B6D3] truncate">
              {family.guardianName} · Paired with {family.parentName}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-3 shrink-0">
          {/* Live Region Switcher */}
          <div
            className="flex items-center p-1.5 rounded-2xl bg-[#0B0E22] border border-[rgba(135,185,219,0.22)]"
            role="group"
            aria-label="Family region"
          >
            {(["IN", "US"] as AppRegion[]).map((code) => (
              <button
                key={code}
                type="button"
                disabled={updatingRegion}
                onClick={() => void handleRegionSwitch(code)}
                className={`px-5 py-2 rounded-xl text-2xl font-bold flex items-center gap-2 transition-colors ${
                  regionCfg.code === code
                    ? "bg-[#2F5BFF] text-white shadow-[0_0_20px_rgba(47,91,255,0.55)]"
                    : "text-[#A9B6D3] hover:text-[#F2F5FF]"
                }`}
              >
                <Globe className="w-6 h-6" />
                <span>{code === "IN" ? "India" : "United States"}</span>
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={onExitStage}
            className="ss-btn-ghost min-h-[58px] px-5 rounded-2xl text-2xl font-bold"
          >
            <ArrowLeft className="w-6 h-6 text-[#87B9DB]" />
            <span>Exit Stage</span>
          </button>
        </div>
      </header>

      {/* Main Projector Split Layout */}
      <main className="relative z-10 flex-1 w-full max-w-[1760px] mx-auto px-6 lg:px-10 py-6 lg:py-8 grid grid-cols-1 lg:grid-cols-12 gap-8 ss-enter">
        {/* LEFT COLUMN: HUGE LIVE PARENT PHONE INSIDE GLOWING PHONE FRAME */}
        <section
          aria-label="Live mirror of paired parent phone"
          className="lg:col-span-5 flex flex-col gap-5"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="font-display text-2xl lg:text-3xl font-bold text-[#F2F5FF] flex items-center gap-3">
              <Smartphone className="w-7 h-7 text-[#87B9DB] shrink-0" />
              <span>{family.parentName}&apos;s Phone</span>
            </h2>
            {mirrorUpdated && (
              <span className="font-mono text-2xl font-semibold text-[#A9B6D3] tabular-nums">
                {mirrorUpdated}
              </span>
            )}
          </div>

          {/* Glowing Phone Bezel */}
          <div
            className={`flex-1 rounded-[44px] border-4 bg-[#03040A] p-4 flex flex-col transition-all ${phaseStyle.bezelBorder} ${phaseStyle.bezelGlow}`}
          >
            {/* Phone Speaker Notch */}
            <div className="flex items-center justify-center py-2.5" aria-hidden="true">
              <div className="w-28 h-2.5 rounded-full bg-[#1D2246]" />
            </div>

            {/* Inner Phone Screen */}
            <div
              className={`flex-1 rounded-[32px] border border-[rgba(135,185,219,0.18)] overflow-hidden flex flex-col ${phaseStyle.screenBg}`}
            >
              {/* Phone Status Header */}
              <div
                className={`px-6 py-4 flex flex-wrap items-center justify-between gap-3 ${phaseStyle.headerBg}`}
              >
                <div className="flex items-center gap-3">
                  {phase === "listening" ? (
                    <Mic className="w-7 h-7 shrink-0" />
                  ) : phase === "warning" ? (
                    <AlertOctagon className="w-7 h-7 shrink-0" />
                  ) : phase === "paused" ? (
                    <Hand className="w-7 h-7 shrink-0" />
                  ) : phase === "guardian_decision" && mirrorDecision === "hold_scam" ? (
                    <ShieldAlert className="w-7 h-7 shrink-0" />
                  ) : (
                    <ShieldCheck className="w-7 h-7 shrink-0" />
                  )}
                  <span className="text-2xl font-extrabold tracking-wide uppercase">
                    {phaseStyle.label}
                  </span>
                </div>
                <span className="text-2xl font-bold opacity-95">
                  {LANG_NAME[family.language]}
                </span>
              </div>

              {/* Phone Screen Body */}
              <div className="flex-1 p-7 lg:p-8 flex flex-col justify-between gap-6">
                <div className="space-y-6">
                  <div className="flex items-center gap-5">
                    <div className="relative flex items-center justify-center shrink-0">
                      {phaseStyle.pulse && (
                        <PulseRings color={phaseStyle.shieldColor} size={96} />
                      )}
                      <GlowShield
                        color={phaseStyle.shieldColor}
                        size={72}
                        animate={phaseStyle.pulse}
                      />
                    </div>
                    <p className="font-display text-3xl lg:text-4xl font-bold leading-tight text-[#F2F5FF]">
                      {phaseStyle.headline}
                    </p>
                  </div>

                  {phase === "idle" && (
                    <p className="text-2xl lg:text-[28px] text-[#A9B6D3] leading-relaxed">
                      Waiting for {family.parentName} to start Live Call Guard, check a message, or trigger Pause Before Pay. Updates stream live from Firestore.
                    </p>
                  )}

                  {phase === "listening" && (
                    <div className="space-y-3">
                      <p className="text-2xl font-extrabold uppercase tracking-wide text-[#87B9DB]">
                        Live speakerphone captions
                      </p>
                      <div className="rounded-2xl border-2 border-[#2F5BFF]/60 bg-[#03040A]/85 p-6 min-h-[200px]">
                        <p className="text-[32px] lg:text-[38px] font-bold text-[#F2F5FF] leading-snug">
                          {mirrorCaption || "Listening for caller speech on speakerphone…"}
                        </p>
                      </div>
                    </div>
                  )}

                  {(phase === "warning" || phase === "paused" || phase === "guardian_decision") && (
                    <div className="space-y-5">
                      {(mirrorScamType || mirrorAsksFor) && (
                        <div className="rounded-2xl bg-[#03040A]/60 p-5 space-y-2 border border-white/20">
                          {mirrorScamType && (
                            <p className="text-2xl lg:text-3xl font-extrabold text-[#F2F5FF]">
                              {t.scamTypeLabels[mirrorScamType] || mirrorScamType}
                            </p>
                          )}
                          {mirrorAsksFor && mirrorAsksFor !== "nothing_yet" && (
                            <p className="text-2xl font-bold text-[#FF8A95]">
                              Asked for: {mirrorAsksFor.replace(/_/g, " ")}
                            </p>
                          )}
                        </div>
                      )}

                      {mirrorCaption && (
                        <div className="rounded-2xl bg-[#03040A]/70 p-6 border border-white/20">
                          <p className="text-2xl font-bold text-[#A9B6D3] mb-2">
                            Live caption on phone
                          </p>
                          <p className="text-[32px] lg:text-[36px] font-bold text-[#F2F5FF] leading-snug">
                            &ldquo;{mirrorCaption}&rdquo;
                          </p>
                        </div>
                      )}

                      {phase === "paused" && (
                        <div className="rounded-2xl bg-[#FFB020]/15 border-2 border-[#FFB020] p-5 flex items-center gap-3 text-[#FFB020]">
                          <Clock className="w-7 h-7 shrink-0" />
                          <p className="text-2xl font-extrabold">
                            Waiting for {family.guardianName} to decide…
                          </p>
                        </div>
                      )}
                    </div>
                  )}
                </div>

                {/* Phone Footer */}
                <div className="pt-4 border-t border-[rgba(135,185,219,0.22)] flex flex-wrap items-center justify-between gap-3 text-2xl font-semibold text-[#A9B6D3]">
                  <span>
                    <strong className="text-[#F2F5FF]">{regionCfg.helplineLabel}</strong>
                  </span>
                  <span>
                    <strong className="text-[#87B9DB]">{regionCfg.reportPortalName}</strong>
                  </span>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* RIGHT COLUMN: MODEL PIPELINE STRIP + PROJECTOR KPIs + GUARDIAN ALERT CARD */}
        <section
          aria-label="Guardian live dashboard"
          className="lg:col-span-7 flex flex-col gap-6 min-w-0"
        >
          {/* Model Pipeline Strip: Decision 1 · ___ ms -> Neon -> Sandbox */}
          <div
            aria-label="Live AI model pipeline"
            className="ss-card p-5 lg:p-6 border-[rgba(47,91,255,0.38)] shadow-[0_0_32px_rgba(47,91,255,0.18)] space-y-3"
          >
            <p className="text-2xl font-bold text-[#A9B6D3]">
              Live Model Pipeline
            </p>
            <div className="flex flex-wrap items-center gap-3">
              {/* Node 1: Decision 1 */}
              <div
                className={`inline-flex items-center gap-3 px-5 py-3 rounded-2xl border-2 text-2xl font-extrabold transition-all ${
                  pipelineDecisionActive
                    ? "bg-[#2F5BFF]/24 border-[#2F5BFF] text-[#F2F5FF] shadow-[0_0_26px_rgba(47,91,255,0.55)]"
                    : "bg-[#0B0E22]/75 border-[rgba(135,185,219,0.18)] text-[#A9B6D3]"
                }`}
              >
                <span
                  aria-hidden="true"
                  className={`w-3.5 h-3.5 rounded-full shrink-0 ${
                    pipelineDecisionActive
                      ? "bg-[#87B9DB] shadow-[0_0_12px_#87B9DB]"
                      : "bg-[#545660]"
                  }`}
                />
                <Cpu className="w-6 h-6 text-[#87B9DB] shrink-0" />
                <span className="font-mono tabular-nums">
                  Decision 1
                  {typeof pipelineLatencyMs === "number" && pipelineLatencyMs > 0
                    ? ` · ${Math.round(pipelineLatencyMs)} ms`
                    : ""}
                </span>
              </div>

              <ArrowRight
                aria-hidden="true"
                className={`w-7 h-7 shrink-0 ${
                  pipelineNeonActive ? "text-[#87B9DB]" : "text-[#545660]"
                }`}
              />

              {/* Node 2: Neon */}
              <div
                className={`inline-flex items-center gap-3 px-5 py-3 rounded-2xl border-2 text-2xl font-extrabold transition-all ${
                  pipelineNeonActive
                    ? "bg-[#2F5BFF]/30 border-[#87B9DB] text-[#F2F5FF] shadow-[0_0_28px_rgba(47,91,255,0.62)]"
                    : "bg-[#0B0E22]/75 border-[rgba(135,185,219,0.18)] text-[#A9B6D3]"
                }`}
              >
                <span
                  aria-hidden="true"
                  className={`w-3.5 h-3.5 rounded-full shrink-0 ${
                    pipelineNeonActive
                      ? "bg-[#2F5BFF] shadow-[0_0_12px_#2F5BFF]"
                      : "bg-[#545660]"
                  }`}
                />
                <Sparkles className="w-6 h-6 text-[#87B9DB] shrink-0" />
                <span>Neon</span>
              </div>

              <ArrowRight
                aria-hidden="true"
                className={`w-7 h-7 shrink-0 ${
                  pipelineSandboxActive ? "text-[#87B9DB]" : "text-[#545660]"
                }`}
              />

              {/* Node 3: Sandbox */}
              <div
                className={`inline-flex items-center gap-3 px-5 py-3 rounded-2xl border-2 text-2xl font-extrabold transition-all ${
                  pipelineSandboxActive
                    ? "bg-[#22D39A]/20 border-[#22D39A] text-[#F2F5FF] shadow-[0_0_26px_rgba(34,211,154,0.45)]"
                    : "bg-[#0B0E22]/75 border-[rgba(135,185,219,0.18)] text-[#A9B6D3]"
                }`}
              >
                <span
                  aria-hidden="true"
                  className={`w-3.5 h-3.5 rounded-full shrink-0 ${
                    pipelineSandboxActive
                      ? "bg-[#22D39A] shadow-[0_0_12px_#22D39A]"
                      : "bg-[#545660]"
                  }`}
                />
                <Microscope className="w-6 h-6 text-[#87B9DB] shrink-0" />
                <span>Sandbox</span>
              </div>
            </div>
          </div>

          {/* Projector KPI Strip (all text >= 24px) */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div className="ss-card p-5 border-[rgba(47,91,255,0.28)] shadow-[0_0_26px_rgba(47,91,255,0.16)]">
              <p className="text-2xl font-bold text-[#A9B6D3]">Protected</p>
              <p className="font-mono text-4xl font-bold text-[#22D39A] tabular-nums mt-1">
                {formatRegionAmount(family.protectedInr || 0, family.region)}
              </p>
            </div>
            <div className="ss-card p-5 border-[rgba(47,91,255,0.28)] shadow-[0_0_26px_rgba(47,91,255,0.16)]">
              <p className="text-2xl font-bold text-[#A9B6D3]">Scams Caught</p>
              <p className="font-mono text-4xl font-bold text-[#FF4D5E] tabular-nums mt-1">
                {family.scamsCaughtCount}
              </p>
            </div>
            <div
              className={`ss-card p-5 ${
                pendingAlertsCount > 0
                  ? "border-[#FF4D5E]/80 bg-[rgba(48,12,24,0.75)] shadow-[0_0_30px_rgba(255,77,94,0.28)]"
                  : "border-[rgba(47,91,255,0.28)] shadow-[0_0_26px_rgba(47,91,255,0.16)]"
              }`}
            >
              <p className="text-2xl font-bold text-[#A9B6D3]">Needs Action</p>
              <p
                className={`font-mono text-4xl font-bold tabular-nums mt-1 ${
                  pendingAlertsCount > 0 ? "text-[#FF4D5E]" : "text-[#F2F5FF]"
                }`}
              >
                {pendingAlertsCount}
              </p>
            </div>
          </div>

          {draftError && (
            <div
              role="alert"
              className="rounded-2xl border border-[#FF4D5E]/45 bg-[#FF4D5E]/12 px-5 py-4 text-2xl font-bold text-[#FF4D5E]"
            >
              {draftError}
            </div>
          )}

          {/* Live Guardian Alerts Feed */}
          <div className="flex-1 space-y-5">
            <div className="flex items-center justify-between gap-3">
              <h2 className="font-display text-3xl font-bold text-[#F2F5FF] flex items-center gap-3">
                <Bell className="w-7 h-7 text-[#FF4D5E]" />
                <span>Live Guardian Alerts</span>
              </h2>
              <span className="font-mono text-2xl font-bold text-[#A9B6D3] tabular-nums">
                {alerts.length} total
              </span>
            </div>

            {sortedAlerts.length === 0 ? (
              <div className="ss-card p-10 text-center space-y-4">
                <div className="flex justify-center">
                  <GlowShield color="green" size={72} animate={false} />
                </div>
                <p className="font-display text-3xl font-bold text-[#F2F5FF]">
                  All clear right now
                </p>
                <p className="text-2xl text-[#A9B6D3] max-w-2xl mx-auto leading-relaxed">
                  When {family.parentName} checks a suspicious message or Live Call Guard flags a scam call, the alert and Hold / Safe controls appear here immediately.
                </p>
              </div>
            ) : (
              <div className="space-y-6">
                {sortedAlerts.slice(0, 6).map((alert) => {
                  const linkedCheck = alert.checkId ? checkById.get(alert.checkId) : undefined;
                  const isPausePending =
                    Boolean(alert.pauseBeforePay) &&
                    !alert.guardianDecision &&
                    alert.status !== "confirmed_scam" &&
                    alert.status !== "false_alarm";
                  const draftRegionCfg = getRegionConfig(
                    alert.cybercrimeDraft?.region || family.region
                  );

                  return (
                    <article
                      key={alert.id}
                      className={`ss-card relative overflow-hidden p-6 lg:p-8 space-y-5 ${
                        isPausePending
                          ? "pl-9 border-2 border-[#FF4D5E] bg-[rgba(45,12,24,0.78)] shadow-[0_0_40px_rgba(255,77,94,0.32)]"
                          : alert.verdict === "SCAM"
                            ? "border-[#FF4D5E]/60"
                            : "border-[#FFB020]/65"
                      }`}
                    >
                      {isPausePending && (
                        <span
                          aria-hidden="true"
                          className="absolute left-0 top-0 bottom-0 w-2 bg-[#FF4D5E] ss-urgent-edge"
                        />
                      )}

                      <div className="flex flex-wrap items-start justify-between gap-4">
                        <div className="space-y-2.5">
                          <div className="flex flex-wrap items-center gap-3">
                            {isPausePending && (
                              <span className="px-4 py-1.5 rounded-xl bg-[#FF4D5E] text-white text-2xl font-extrabold uppercase tracking-wide flex items-center gap-2">
                                <Hand className="w-6 h-6" />
                                PAUSE BEFORE PAY
                              </span>
                            )}
                            <span
                              className={`px-4 py-1.5 rounded-xl text-2xl font-extrabold uppercase border ${
                                alert.verdict === "SCAM"
                                  ? "bg-[#FF4D5E]/18 text-[#FF4D5E] border-[#FF4D5E]/40"
                                  : "bg-[#FFB020]/18 text-[#FFB020] border-[#FFB020]/40"
                              }`}
                            >
                              {alert.verdict}
                            </span>
                            {alert.guardianDecision === "hold_scam" && (
                              <span className="px-4 py-1.5 rounded-xl bg-[#FF4D5E] text-white text-2xl font-extrabold">
                                HOLD — CONFIRMED SCAM
                              </span>
                            )}
                            {alert.guardianDecision === "safe" && (
                              <span className="px-4 py-1.5 rounded-xl bg-[#22D39A] text-[#03040A] text-2xl font-extrabold">
                                MARKED SAFE
                              </span>
                            )}
                          </div>
                          <h3 className="font-display text-3xl lg:text-4xl font-bold text-[#F2F5FF]">
                            {t.scamTypeLabels[alert.scamType] || alert.scamType}
                          </h3>
                        </div>

                        {alert.amountInr > 0 && (
                          <div className="text-right">
                            <p className="text-2xl font-bold text-[#A9B6D3]">
                              Amount at risk
                            </p>
                            <p className="font-mono text-3xl lg:text-4xl font-bold text-[#FF4D5E] tabular-nums">
                              {formatRegionAmount(alert.amountInr, family.region)}
                            </p>
                          </div>
                        )}
                      </div>

                      {alert.asksFor && alert.asksFor !== "nothing_yet" && (
                        <p className="text-2xl font-extrabold text-[#FF4D5E]">
                          Asked for: {alert.asksFor.replace(/_/g, " ")}
                        </p>
                      )}

                      {alert.evidenceQuote && (
                        <blockquote className="ss-card-subtle border-l-4 border-l-[#FF4D5E] px-6 py-5 text-2xl lg:text-3xl font-semibold text-[#F2F5FF] leading-snug">
                          &ldquo;{alert.evidenceQuote}&rdquo;
                        </blockquote>
                      )}

                      {/* Primary Guardian Decision Buttons */}
                      {!alert.guardianDecision && (
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                          <button
                            type="button"
                            disabled={decidingAlertId === alert.id}
                            onClick={() => void handlePauseDecision(alert, "hold_scam", linkedCheck)}
                            className="ss-btn-danger min-h-[76px] px-6 rounded-2xl text-2xl font-extrabold"
                          >
                            {decidingAlertId === alert.id ? (
                              <Loader2 className="w-7 h-7 animate-spin" />
                            ) : (
                              <XCircle className="w-7 h-7 shrink-0" />
                            )}
                            <span>HOLD — it&apos;s a scam</span>
                          </button>

                          <button
                            type="button"
                            disabled={decidingAlertId === alert.id}
                            onClick={() => void handlePauseDecision(alert, "safe", linkedCheck)}
                            className="ss-btn-safe min-h-[76px] px-6 rounded-2xl text-2xl font-extrabold"
                          >
                            {decidingAlertId === alert.id ? (
                              <Loader2 className="w-7 h-7 animate-spin" />
                            ) : (
                              <CheckCircle2 className="w-7 h-7 shrink-0" />
                            )}
                            <span>It&apos;s safe</span>
                          </button>
                        </div>
                      )}

                      {/* Secondary Actions: Helpline + Draft Report */}
                      <div className="flex flex-wrap items-center gap-4">
                        <a
                          href={regionCfg.helplineHref}
                          target={regionCfg.helplineIsExternal ? "_blank" : undefined}
                          rel={regionCfg.helplineIsExternal ? "noopener noreferrer" : undefined}
                          className="ss-btn-primary min-h-[60px] px-6 rounded-2xl text-2xl font-bold"
                        >
                          {regionCfg.helplineIsExternal ? (
                            <ExternalLink className="w-6 h-6" />
                          ) : (
                            <PhoneCall className="w-6 h-6" />
                          )}
                          <span>{regionCfg.helplineLabel}</span>
                        </a>

                        {alert.guardianDecision !== "safe" && (
                          <button
                            type="button"
                            disabled={draftLoadingId === alert.id}
                            onClick={() => void handleGenerateDraft(alert)}
                            className="ss-btn-ghost min-h-[60px] px-6 rounded-2xl text-2xl font-bold"
                          >
                            {draftLoadingId === alert.id ? (
                              <Loader2 className="w-6 h-6 animate-spin" />
                            ) : (
                              <FileText className="w-6 h-6 text-[#87B9DB]" />
                            )}
                            <span>
                              {alert.cybercrimeDraft
                                ? `Refresh ${regionCfg.draftHeading}`
                                : `Draft ${regionCfg.draftHeading}`}
                            </span>
                          </button>
                        )}
                      </div>

                      {/* Cybercrime / FTC Report Draft Preview */}
                      {alert.cybercrimeDraft && (
                        <div className="rounded-2xl border border-[#2F5BFF]/45 bg-[#05125B]/40 p-6 space-y-3">
                          <div className="flex flex-wrap items-center justify-between gap-3">
                            <p className="text-2xl font-extrabold text-[#F2F5FF] flex items-center gap-2.5">
                              <AlertTriangle className="w-6 h-6 text-[#FFB020]" />
                              <span>{draftRegionCfg.draftHeading} (Draft Only)</span>
                            </p>
                            <a
                              href={draftRegionCfg.reportPortalUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="text-2xl font-bold text-[#87B9DB] hover:underline flex items-center gap-1.5"
                            >
                              <span>{draftRegionCfg.reportPortalName}</span>
                              <ExternalLink className="w-5 h-5" />
                            </a>
                          </div>
                          <p className="text-2xl text-[#F2F5FF] leading-relaxed">
                            {alert.cybercrimeDraft.incidentSummary}
                          </p>
                        </div>
                      )}

                      {/* Expandable Why ScamShield Decided (Guardian detail) */}
                      <WhyScamShieldDecided
                        audience="guardian"
                        language={language}
                        scamType={alert.scamType}
                        asksFor={alert.asksFor}
                        decisionLatencyMs={linkedCheck?.decisionLatencyMs}
                        triageMode={linkedCheck?.triageMode}
                        escalatedToNeon={linkedCheck?.escalatedToNeon}
                        reasonLocal={linkedCheck?.reasonLocal}
                        whyDetails={linkedCheck?.whyDetails}
                        linkXray={linkedCheck?.linkXray}
                        researchReport={linkedCheck?.researchReport}
                      />
                    </article>
                  );
                })}
              </div>
            )}
          </div>
        </section>
      </main>
    </div>
  );
};
