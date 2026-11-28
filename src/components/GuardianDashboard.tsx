import React, { useEffect, useState } from "react";
import {
  AlertOctagon,
  AlertTriangle,
  Bell,
  CheckCircle2,
  ClipboardCheck,
  Clock,
  FileText,
  FlaskConical,
  Hand,
  Loader2,
  Mic,
  Monitor,
  PhoneCall,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  Smartphone,
  XCircle,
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
  ParentLivePhase,
  ScamCheckDoc,
  WeeklySummaryDoc,
} from "../../shared/types.ts";
import { getStrings } from "../i18n/translations.ts";
import {
  saveAlertCybercrimeDraft,
  saveWeeklySummary,
  submitGuardianPauseDecision,
  updateAlertChecklist,
} from "../services/firestoreService.ts";
import { fetchWithRetry } from "../utils/media.ts";
import { WhyScamShieldDecided } from "./WhyScamShieldDecided.tsx";
import { GlowShield, PulseRings, type ShieldColor } from "./ThemeVisuals.tsx";

interface GuardianDashboardProps {
  family: FamilyDoc;
  language: AppLanguage;
  alerts: GuardianAlertDoc[];
  checks: ScamCheckDoc[];
  summaries: WeeklySummaryDoc[];
  onOpenStage?: () => void;
  onOpenEval?: () => void;
  onToast?: (text: string, tone?: "success" | "error" | "info") => void;
}

export const GuardianDashboard: React.FC<GuardianDashboardProps> = ({
  family,
  language,
  alerts,
  checks,
  summaries,
  onOpenStage,
  onOpenEval,
  onToast,
}) => {
  const t = getStrings(language);
  const regionCfg = getRegionConfig(family.region);
  const [displayInr, setDisplayInr] = useState(family.protectedInr);
  const [draftLoadingId, setDraftLoadingId] = useState<string | null>(null);
  const [decidingAlertId, setDecidingAlertId] = useState<string | null>(null);
  const [draftError, setDraftError] = useState<string | null>(null);
  const [weeklyLoading, setWeeklyLoading] = useState(false);
  const [weeklyError, setWeeklyError] = useState<string | null>(null);
  const [notifPermission, setNotifPermission] = useState<NotificationPermission | "unsupported">(() =>
    typeof Notification !== "undefined" ? Notification.permission : "unsupported"
  );

  useEffect(() => {
    const target = family.protectedInr || 0;
    const start = displayInr;
    if (start === target) return;
    const startTime = performance.now();
    const duration = 600;
    let raf = 0;
    const tick = (now: number) => {
      const p = Math.min(1, (now - startTime) / duration);
      setDisplayInr(Math.round(start + (target - start) * p));
      if (p < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [family.protectedInr]);

  const requestBrowserNotifications = async () => {
    if (typeof Notification === "undefined") return;
    try {
      const res = await Notification.requestPermission();
      setNotifPermission(res);
      if (res === "granted") {
        onToast?.("Browser alerts enabled for new scams", "success");
      }
    } catch {
      // ignore permission prompt errors
    }
  };

  const sortedAlerts = [...alerts].sort((a, b) => {
    const aPendingPause =
      Boolean(a.pauseBeforePay) &&
      !a.guardianDecision &&
      a.status !== "confirmed_scam" &&
      a.status !== "false_alarm";
    const bPendingPause =
      Boolean(b.pauseBeforePay) &&
      !b.guardianDecision &&
      b.status !== "confirmed_scam" &&
      b.status !== "false_alarm";
    if (aPendingPause !== bPendingPause) return aPendingPause ? -1 : 1;
    if (a.urgent !== b.urgent) return a.urgent ? -1 : 1;
    return 0;
  });

  const checkById = new Map(checks.map((c) => [c.id, c]));

  // Live KPI metrics derived from Firestore family & checks
  const totalChecks = Math.max(family.checksCount || 0, checks.length);
  const escalationsToNeonCount = checks.filter((c) => Boolean(c.escalatedToNeon)).length;
  const linksInspectedCount = checks.reduce((acc, c) => {
    const parallelLinks = c.whyDetails?.sandboxResults?.length ?? 0;
    if (parallelLinks > 0) return acc + parallelLinks;
    return acc + (c.linkXray ? 1 : 0);
  }, 0);

  // Parent live phone-frame mirror state
  const liveState = family.parentLiveState;
  const linkedLiveAlert = liveState?.alertId
    ? alerts.find((a) => a.id === liveState.alertId)
    : undefined;
  let livePhase: ParentLivePhase = liveState?.phase || "idle";
  let liveDecision = liveState?.guardianDecision || linkedLiveAlert?.guardianDecision;
  if (livePhase === "paused" && linkedLiveAlert?.guardianDecision) {
    livePhase = "guardian_decision";
    liveDecision = linkedLiveAlert.guardianDecision;
  }
  const liveCaption = liveState?.caption || linkedLiveAlert?.evidenceQuote || "";
  const liveScamType = liveState?.scamType || linkedLiveAlert?.scamType;

  const phoneMirrorTheme: {
    border: string;
    glow: string;
    badgeBg: string;
    label: string;
    headline: string;
    shieldColor: ShieldColor;
    pulse: boolean;
  } = (() => {
    if (livePhase === "listening") {
      return {
        border: "border-[#2F5BFF]",
        glow: "shadow-[0_0_38px_rgba(47,91,255,0.42)]",
        badgeBg: "bg-[#2F5BFF]/20 text-[#87B9DB] border-[#2F5BFF]/50",
        label: "LISTENING",
        headline: "Live Call Guard active",
        shieldColor: "blue",
        pulse: true,
      };
    }
    if (livePhase === "warning") {
      return {
        border: "border-[#FF4D5E]",
        glow: "shadow-[0_0_40px_rgba(255,77,94,0.45)]",
        badgeBg: "bg-[#FF4D5E]/22 text-[#FF8A95] border-[#FF4D5E]/55",
        label: "WARNING",
        headline: "Red scam warning shown",
        shieldColor: "red",
        pulse: true,
      };
    }
    if (livePhase === "paused") {
      return {
        border: "border-[#FFB020]",
        glow: "shadow-[0_0_38px_rgba(255,176,32,0.36)]",
        badgeBg: "bg-[#FFB020]/20 text-[#FFB020] border-[#FFB020]/55",
        label: "PAUSED",
        headline: `Waiting for ${family.guardianName}`,
        shieldColor: "amber",
        pulse: true,
      };
    }
    if (livePhase === "guardian_decision") {
      if (liveDecision === "hold_scam") {
        return {
          border: "border-[#FF4D5E]",
          glow: "shadow-[0_0_38px_rgba(255,77,94,0.4)]",
          badgeBg: "bg-[#FF4D5E]/22 text-[#FF8A95] border-[#FF4D5E]/55",
          label: "HOLD SENT",
          headline: "Do not pay — confirmed scam",
          shieldColor: "red",
          pulse: false,
        };
      }
      return {
        border: "border-[#22D39A]",
        glow: "shadow-[0_0_34px_rgba(34,211,154,0.32)]",
        badgeBg: "bg-[#22D39A]/18 text-[#22D39A] border-[#22D39A]/50",
        label: "MARKED SAFE",
        headline: `${family.guardianName} marked safe`,
        shieldColor: "green",
        pulse: false,
      };
    }
    return {
      border: "border-[rgba(135,185,219,0.28)]",
      glow: "shadow-[0_0_24px_rgba(47,91,255,0.16)]",
      badgeBg: "bg-[#2F5BFF]/14 text-[#87B9DB] border-[rgba(135,185,219,0.25)]",
      label: "PROTECTED",
      headline: `${family.parentName}'s phone is ready`,
      shieldColor: "blue",
      pulse: false,
    };
  })();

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

  const handleGenerateWeekly = async () => {
    if (checks.length === 0) return;
    setWeeklyLoading(true);
    setWeeklyError(null);
    try {
      const resp = await fetchWithRetry(
        "/api/weekly-summary",
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            checks: checks.slice(0, 25),
            parentName: family.parentName,
            language,
          }),
        },
        1
      );
      const data = (await resp.json()) as {
        summaryText?: string;
        riskTrend?: "rising" | "stable" | "improving";
        checksAnalyzed?: number;
        scamsBlocked?: number;
        avgRiskScore?: number;
        error?: string;
      };
      if (!resp.ok || !data.summaryText) {
        throw new Error(data.error || "Could not compute weekly summary.");
      }
      await saveWeeklySummary(family, {
        summaryText: data.summaryText,
        riskTrend: data.riskTrend || "stable",
        checksAnalyzed: data.checksAnalyzed || checks.length,
        scamsBlocked: data.scamsBlocked || 0,
        avgRiskScore: data.avgRiskScore || 0,
      });
      onToast?.("Weekly risk summary updated", "success");
    } catch (err) {
      setWeeklyError(err instanceof Error ? err.message : "Weekly summary failed");
    } finally {
      setWeeklyLoading(false);
    }
  };

  const latestSummary = summaries[0];

  const kpiTiles = [
    {
      label: "Protected amount",
      value: formatRegionAmount(displayInr, family.region),
      accent: "text-[#22D39A]",
      sub: `${family.scamsCaughtCount} threats caught`,
    },
    {
      label: "Checks",
      value: totalChecks.toLocaleString("en-IN"),
      accent: "text-[#F2F5FF]",
      sub: "Messages, calls & links",
    },
    {
      label: "Scams caught",
      value: family.scamsCaughtCount.toLocaleString("en-IN"),
      accent: family.scamsCaughtCount > 0 ? "text-[#FF4D5E]" : "text-[#F2F5FF]",
      sub: "Blocked for family",
    },
    {
      label: "Escalations to Neon",
      value: escalationsToNeonCount.toLocaleString("en-IN"),
      accent: "text-[#87B9DB]",
      sub: "Deep reasoning runs",
    },
    {
      label: "Links inspected",
      value: linksInspectedCount.toLocaleString("en-IN"),
      accent: "text-[#87B9DB]",
      sub: "Isolated sandbox scans",
    },
  ];

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 py-5 pb-28 space-y-5 ss-enter">
      {/* Compact Header Strip */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="flex items-center gap-3.5 min-w-0">
          <GlowShield color="blue" size={44} animate={false} className="shrink-0" />
          <div className="min-w-0">
            <h1 className="font-display text-2xl sm:text-3xl font-bold ss-gradient-text tracking-tight truncate">
              Guardian Dashboard
            </h1>
            <p className="text-sm font-semibold text-[#A9B6D3] truncate">
              Protecting <span className="text-[#F2F5FF]">{family.parentName}</span> · Code{" "}
              <span className="font-mono text-[#87B9DB]">{family.familyCode}</span> ·{" "}
              {regionCfg.label}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          {notifPermission === "default" && (
            <button
              type="button"
              onClick={() => void requestBrowserNotifications()}
              className="ss-btn-ghost min-h-[46px] px-4 rounded-xl border-[#2F5BFF]/55 text-[#87B9DB] text-sm font-bold"
            >
              <Bell className="w-4 h-4 text-[#2F5BFF]" />
              <span>Enable browser alerts</span>
            </button>
          )}
          {onOpenEval && (
            <button
              type="button"
              onClick={onOpenEval}
              className="ss-btn-ghost min-h-[46px] px-4 rounded-xl text-sm font-bold whitespace-nowrap"
            >
              <FlaskConical className="w-4 h-4 text-[#87B9DB]" />
              <span>Evaluation (/eval)</span>
            </button>
          )}
          {onOpenStage && (
            <button
              type="button"
              onClick={onOpenStage}
              className="ss-btn-ghost min-h-[46px] px-4 rounded-xl text-sm font-bold whitespace-nowrap"
            >
              <Monitor className="w-4 h-4 text-[#87B9DB]" />
              <span>Presenter View (/stage)</span>
            </button>
          )}
          <a
            href={`tel:${family.guardianPhone}`}
            className="ss-btn-primary min-h-[46px] px-5 rounded-xl text-sm font-extrabold whitespace-nowrap"
          >
            <PhoneCall className="w-4 h-4" />
            <span>Call {family.parentName} now</span>
          </a>
        </div>
      </div>

      {/* Top KPI Row: 5 Glass Tiles with Big JetBrains Mono Numbers & Soft Blue Glow */}
      <section
        aria-label="Family protection metrics"
        className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3.5"
      >
        {kpiTiles.map((tile) => (
          <div
            key={tile.label}
            className="ss-card p-4 sm:p-5 border-[rgba(47,91,255,0.28)] shadow-[0_12px_32px_rgba(3,4,10,0.58),0_0_26px_rgba(47,91,255,0.16)] flex flex-col justify-between gap-1.5"
          >
            <p className="text-xs font-bold uppercase tracking-wider text-[#A9B6D3]">
              {tile.label}
            </p>
            <p
              className={`font-mono text-2xl sm:text-3xl font-bold tabular-nums tracking-tight ${tile.accent}`}
            >
              {tile.value}
            </p>
            <p className="text-xs text-[#A9B6D3] truncate">{tile.sub}</p>
          </div>
        ))}
      </section>

      {draftError && (
        <div
          role="alert"
          className="rounded-xl border border-[#FF4D5E]/45 bg-[#FF4D5E]/12 p-4 text-sm font-semibold text-[#FF4D5E]"
        >
          {draftError}
        </div>
      )}

      {/* Denser Desktop 2-Column Layout: Alerts Feed (Left 8 cols) + Live Parent Mirror & Weekly Summary (Right 4 cols) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* MAIN FEED: URGENT ALERTS AT TOP */}
        <section className="lg:col-span-8 space-y-4 min-w-0">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="font-display text-xl font-bold text-[#F2F5FF] flex items-center gap-2">
              <Bell className="w-5 h-5 text-[#FF4D5E]" />
              <span>
                Real-Time Guardian Alerts (
                <span className="font-mono tabular-nums">{alerts.length}</span>)
              </span>
            </h2>
          </div>

          {sortedAlerts.length === 0 ? (
            <div className="ss-card p-8 text-center space-y-3">
              <div className="flex justify-center">
                <GlowShield color="green" size={60} animate={false} />
              </div>
              <p className="text-lg font-bold text-[#F2F5FF]">
                All quiet for {family.parentName}
              </p>
              <p className="text-sm text-[#A9B6D3] max-w-md mx-auto">
                Scam or suspicious detections from checks, links, video calls, or Live Call Guard appear here immediately.
              </p>
            </div>
          ) : (
            <div className="space-y-4">
              {sortedAlerts.map((alert) => {
                const linkedCheck = alert.checkId ? checkById.get(alert.checkId) : undefined;
                const isConfirmed =
                  alert.status === "confirmed_scam" || alert.guardianDecision === "hold_scam";
                const isFalseAlarm =
                  alert.status === "false_alarm" || alert.guardianDecision === "safe";
                const isPendingPause = Boolean(alert.pauseBeforePay) && !isConfirmed && !isFalseAlarm;
                const isUrgentCard = isPendingPause || (alert.urgent && !isConfirmed && !isFalseAlarm);
                const needsDecisionButtons = !isConfirmed && !isFalseAlarm;
                const asksForKey = alert.asksFor || linkedCheck?.asksFor || "";
                const asksForLabel = asksForKey
                  ? t.asksForLabels[asksForKey] || asksForKey.replace(/_/g, " ")
                  : "";
                const VerdictIcon = isPendingPause
                  ? Hand
                  : alert.urgent
                    ? AlertOctagon
                    : alert.verdict === "SCAM"
                      ? ShieldAlert
                      : AlertTriangle;

                return (
                  <article
                    key={alert.id}
                    className={`ss-card relative overflow-hidden p-5 sm:p-6 space-y-4 ${
                      isUrgentCard
                        ? "pl-7 sm:pl-8 border-[#FF4D5E]/65 bg-[rgba(36,12,24,0.72)] shadow-[0_14px_36px_rgba(3,4,10,0.65),0_0_32px_rgba(255,77,94,0.24)]"
                        : alert.verdict === "SCAM"
                          ? "border-[#FF4D5E]/40"
                          : "border-[#FFB020]/45"
                    }`}
                  >
                    {/* Pulsing Red Left Edge on Urgent Alerts */}
                    {isUrgentCard && (
                      <span
                        aria-hidden="true"
                        className="absolute left-0 top-0 bottom-0 w-1.5 bg-[#FF4D5E] ss-urgent-edge"
                      />
                    )}

                    {isPendingPause && (
                      <div className="rounded-xl bg-gradient-to-r from-[#E53547] to-[#B8192B] text-white px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 shadow-[0_0_24px_rgba(255,77,94,0.35)]">
                        <div className="flex items-center gap-2 font-extrabold text-sm">
                          <Hand className="w-4 h-4 shrink-0" />
                          <span>
                            PAUSE BEFORE PAY ACTIVE — {family.parentName} is waiting for your decision
                          </span>
                        </div>
                        <span className="text-xs font-bold uppercase tracking-wider bg-[#03040A]/30 border border-white/25 px-2.5 py-0.5 rounded-lg">
                          Action needed now
                        </span>
                      </div>
                    )}

                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div>
                        <div className="flex items-center gap-2">
                          <VerdictIcon
                            className={`w-5 h-5 shrink-0 ${
                              alert.verdict === "SUSPICIOUS" && !isPendingPause
                                ? "text-[#FFB020]"
                                : "text-[#FF4D5E]"
                            }`}
                          />
                          <h3 className="font-display text-lg sm:text-xl font-bold text-[#F2F5FF]">
                            {alert.urgent ? "URGENT ALERT" : alert.verdict} ·{" "}
                            {t.scamTypeLabels[alert.scamType] || alert.scamType}
                          </h3>
                        </div>
                        <div className="flex flex-wrap items-center gap-2 text-sm text-[#A9B6D3] mt-1 tabular-nums">
                          <span>Source: {alert.sourceType}</span>
                          {asksForLabel && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span className="font-bold text-[#F2F5FF]">
                                Asked for: {asksForLabel}
                              </span>
                            </>
                          )}
                          {alert.amountInr > 0 && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span className="font-mono font-bold text-[#FF4D5E]">
                                {formatRegionAmount(alert.amountInr, family.region)}
                              </span>
                            </>
                          )}
                          {alert.maskedEntities && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span className="font-mono text-[#87B9DB]">
                                {alert.maskedEntities}
                              </span>
                            </>
                          )}
                        </div>
                      </div>

                      <span
                        className={`text-xs font-bold px-3 py-1 rounded-lg inline-flex items-center gap-1.5 border ${
                          isConfirmed
                            ? "bg-[#FF4D5E]/20 text-[#FF4D5E] border-[#FF4D5E]/45"
                            : isFalseAlarm
                              ? "bg-[#22D39A]/18 text-[#22D39A] border-[#22D39A]/45"
                              : "bg-[#FFB020]/18 text-[#FFB020] border-[#FFB020]/45"
                        }`}
                      >
                        {isConfirmed ? (
                          <ShieldAlert className="w-3.5 h-3.5" />
                        ) : isFalseAlarm ? (
                          <CheckCircle2 className="w-3.5 h-3.5" />
                        ) : (
                          <AlertTriangle className="w-3.5 h-3.5" />
                        )}
                        <span>
                          {alert.guardianDecision === "hold_scam"
                            ? "HOLD — SCAM"
                            : alert.guardianDecision === "safe"
                              ? "MARKED SAFE"
                              : alert.status.replace("_", " ").toUpperCase()}
                        </span>
                      </span>
                    </div>

                    {alert.evidenceQuote && (
                      <blockquote className="ss-card-subtle border-l-4 border-l-[#FF4D5E] p-3.5 text-base text-[#F2F5FF]">
                        “{alert.evidenceQuote}”
                      </blockquote>
                    )}

                    {/* Large Side-by-Side HOLD (.ss-btn-danger) & It's safe (.ss-btn-safe) Buttons */}
                    {needsDecisionButtons && (isUrgentCard || alert.pauseBeforePay) && (
                      <div className="ss-card-subtle border border-[#FF4D5E]/40 p-3.5 space-y-2.5">
                        <p className="text-xs font-bold uppercase tracking-wider text-[#A9B6D3]">
                          Your decision updates {family.parentName}’s screen immediately:
                        </p>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                          <button
                            type="button"
                            disabled={decidingAlertId === alert.id}
                            onClick={() => void handlePauseDecision(alert, "hold_scam", linkedCheck)}
                            className="ss-btn-danger min-h-[60px] px-5 rounded-xl text-base font-extrabold"
                          >
                            {decidingAlertId === alert.id ? (
                              <Loader2 className="w-5 h-5 animate-spin" />
                            ) : (
                              <ShieldAlert className="w-5 h-5 shrink-0" />
                            )}
                            <span>HOLD — it's a scam</span>
                          </button>

                          <button
                            type="button"
                            disabled={decidingAlertId === alert.id}
                            onClick={() => void handlePauseDecision(alert, "safe", linkedCheck)}
                            className="ss-btn-safe min-h-[60px] px-5 rounded-xl text-base font-extrabold"
                          >
                            <CheckCircle2 className="w-5 h-5 shrink-0" />
                            <span>It's safe</span>
                          </button>
                        </div>
                      </div>
                    )}

                    {/* Pause Timeline */}
                    {alert.pauseTimeline && alert.pauseTimeline.length > 0 && (
                      <div className="ss-card-subtle p-3.5 space-y-2">
                        <p className="text-xs font-bold uppercase tracking-wider text-[#87B9DB] flex items-center gap-1.5">
                          <Clock className="w-4 h-4 text-[#2F5BFF]" />
                          <span>Safety Timeline</span>
                        </p>
                        <ol className="space-y-1.5 text-sm text-[#F2F5FF]">
                          {alert.pauseTimeline.map((ev, idx) => (
                            <li key={idx} className="flex flex-wrap items-center gap-2">
                              <span className="font-mono text-xs text-[#A9B6D3] tabular-nums">
                                {new Date(ev.atIso).toLocaleTimeString([], {
                                  hour: "2-digit",
                                  minute: "2-digit",
                                })}
                              </span>
                              <span className="font-semibold">{ev.label}</span>
                            </li>
                          ))}
                        </ol>
                      </div>
                    )}

                    <WhyScamShieldDecided
                      audience="guardian"
                      language={language}
                      scamType={linkedCheck?.scamType || alert.scamType}
                      asksFor={linkedCheck?.asksFor || alert.asksFor}
                      decisionLatencyMs={
                        linkedCheck?.decisionLatencyMs ?? alert.decisionDetails?.decisionLatencyMs
                      }
                      triageMode={linkedCheck?.triageMode ?? alert.decisionDetails?.triageMode}
                      escalatedToNeon={
                        linkedCheck?.escalatedToNeon ?? alert.decisionDetails?.escalatedToNeon
                      }
                      reasonLocal={linkedCheck?.reasonLocal ?? alert.decisionDetails?.reasonLocal}
                      whyDetails={linkedCheck?.whyDetails ?? alert.decisionDetails?.whyDetails}
                      linkXray={linkedCheck?.linkXray}
                      researchReport={linkedCheck?.researchReport}
                    />

                    {linkedCheck?.videoFlags && linkedCheck.videoFlags.length > 0 && (
                      <div className="rounded-xl border border-[#FF4D5E]/40 bg-[#FF4D5E]/10 p-4 text-sm space-y-1">
                        <p className="font-bold text-[#FF4D5E]">
                          Video-Call Red Flags ({linkedCheck.videoFlags.length})
                        </p>
                        {linkedCheck.videoFlags.map((vf, idx) => (
                          <p key={idx} className="text-[#F2F5FF]">
                            <span className="font-mono font-bold text-[#87B9DB]">
                              {vf.timestampLabel}
                            </span>{" "}
                            — {vf.category}: {vf.evidence}
                          </p>
                        ))}
                      </div>
                    )}

                    <div className="flex flex-wrap gap-2.5 pt-1">
                      <a
                        href={`tel:${family.guardianPhone}`}
                        className="ss-btn-ghost min-h-[44px] px-4 rounded-xl text-sm font-bold"
                      >
                        <PhoneCall className="w-4 h-4 text-[#87B9DB]" />
                        <span>Call {family.parentName}</span>
                      </a>

                      <button
                        type="button"
                        disabled={draftLoadingId === alert.id}
                        onClick={() => void handleGenerateDraft(alert)}
                        className="ss-btn-primary min-h-[44px] px-4 rounded-xl text-sm font-bold"
                      >
                        {draftLoadingId === alert.id ? (
                          <Loader2 className="w-4 h-4 animate-spin" />
                        ) : (
                          <FileText className="w-4 h-4" />
                        )}
                        <span>{regionCfg.draftButtonLabel}</span>
                      </button>

                      {needsDecisionButtons && !isUrgentCard && !alert.pauseBeforePay && (
                        <>
                          <button
                            type="button"
                            disabled={decidingAlertId === alert.id}
                            onClick={() => void handlePauseDecision(alert, "hold_scam", linkedCheck)}
                            className="ss-btn-danger min-h-[44px] px-4 rounded-xl text-sm font-bold"
                          >
                            <ShieldAlert className="w-4 h-4" />
                            <span>HOLD — it's a scam</span>
                          </button>

                          <button
                            type="button"
                            disabled={decidingAlertId === alert.id}
                            onClick={() => void handlePauseDecision(alert, "safe", linkedCheck)}
                            className="ss-btn-safe min-h-[44px] px-4 rounded-xl text-sm font-bold"
                          >
                            <XCircle className="w-4 h-4" />
                            <span>It's safe</span>
                          </button>
                        </>
                      )}
                    </div>

                    {/* Block Checklist */}
                    <div className="ss-card-subtle p-3.5 space-y-2">
                      <p className="text-xs font-bold uppercase tracking-wider text-[#87B9DB] flex items-center gap-1.5">
                        <ClipboardCheck className="w-4 h-4 text-[#2F5BFF]" />
                        <span>Guardian Block Checklist</span>
                      </p>
                      <label className="flex items-center gap-2.5 text-sm text-[#F2F5FF] cursor-pointer">
                        <input
                          type="checkbox"
                          checked={alert.blockedPhoneDone}
                          onChange={(e) =>
                            void updateAlertChecklist(
                              family.id,
                              alert.id,
                              e.target.checked,
                              alert.blockedUpiDone
                            )
                          }
                          className="w-4 h-4 accent-[#22D39A]"
                        />
                        <span>Blocked caller / WhatsApp number on {family.parentName}'s phone</span>
                      </label>
                      <label className="flex items-center gap-2.5 text-sm text-[#F2F5FF] cursor-pointer">
                        <input
                          type="checkbox"
                          checked={alert.blockedUpiDone}
                          onChange={(e) =>
                            void updateAlertChecklist(
                              family.id,
                              alert.id,
                              alert.blockedPhoneDone,
                              e.target.checked
                            )
                          }
                          className="w-4 h-4 accent-[#22D39A]"
                        />
                        <span>Blocked UPI ID / suspicious handle in bank app</span>
                      </label>
                    </div>

                    {/* Draft Cybercrime Report */}
                    {alert.cybercrimeDraft && (
                      <div className="rounded-2xl border border-[#2F5BFF]/45 bg-[#05125B]/40 p-4 space-y-3">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <h4 className="font-display text-base font-bold text-[#F2F5FF]">
                            {alert.cybercrimeDraft.title}
                          </h4>
                          <span className="text-xs font-bold text-[#FFB020]">
                            {alert.cybercrimeDraft.disclaimer}
                          </span>
                        </div>
                        <p className="text-sm text-[#F2F5FF] leading-relaxed">
                          {alert.cybercrimeDraft.incidentSummary}
                        </p>
                        {alert.cybercrimeDraft.timeline.length > 0 && (
                          <div>
                            <p className="text-xs font-bold uppercase tracking-wider text-[#87B9DB] mb-1">
                              Timeline
                            </p>
                            <ul className="text-sm text-[#A9B6D3] list-disc pl-5 space-y-1">
                              {alert.cybercrimeDraft.timeline.map((tItem, tIdx) => (
                                <li key={tIdx}>{tItem}</li>
                              ))}
                            </ul>
                          </div>
                        )}
                        <p className="text-sm text-[#A9B6D3]">
                          <strong className="text-[#F2F5FF]">Suspected entities:</strong>{" "}
                          {alert.cybercrimeDraft.suspectedEntities}
                        </p>
                        <div className="flex flex-wrap gap-2.5 pt-1">
                          <a
                            href={regionCfg.reportPortalUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="ss-btn-primary min-h-[44px] px-4 rounded-xl text-sm font-bold"
                          >
                            {regionCfg.reportButtonLabel}
                          </a>
                          {regionCfg.code === "IN" && (
                            <a
                              href="tel:1930"
                              className="ss-btn-danger min-h-[44px] px-4 rounded-xl text-sm font-bold"
                            >
                              Call 1930 Helpline
                            </a>
                          )}
                        </div>
                      </div>
                    )}
                  </article>
                );
              })}
            </div>
          )}
        </section>

        {/* RIGHT SIDEBAR: SMALL PHONE-FRAME PARENT LIVE MIRROR + WEEKLY SUMMARY */}
        <aside className="lg:col-span-4 space-y-5 lg:sticky lg:top-20">
          {/* Small Phone-Frame Live Mirror */}
          <section
            aria-label="Parent live phone mirror"
            className="ss-card p-5 space-y-4"
          >
            <div className="flex items-center justify-between gap-2">
              <h2 className="font-display text-base font-bold text-[#F2F5FF] flex items-center gap-2">
                <Smartphone className="w-4 h-4 text-[#87B9DB]" />
                <span>{family.parentName}&apos;s Phone · Live</span>
              </h2>
              <span
                className={`text-[11px] font-extrabold uppercase tracking-wider px-2.5 py-0.5 rounded-full border ${phoneMirrorTheme.badgeBg}`}
              >
                {phoneMirrorTheme.label}
              </span>
            </div>

            {/* Phone Bezel with Matching Color Glow */}
            <div
              className={`mx-auto max-w-[260px] rounded-[30px] border-2 bg-[#03040A] p-2.5 transition-all ${phoneMirrorTheme.border} ${phoneMirrorTheme.glow}`}
            >
              {/* Speaker notch */}
              <div className="w-16 h-1.5 rounded-full bg-[#1D2246] mx-auto mb-3" aria-hidden="true" />

              <div className="rounded-[22px] bg-[#0B0E22] border border-[rgba(135,185,219,0.12)] p-4 text-center space-y-3 min-h-[210px] flex flex-col justify-between">
                <div className="flex flex-col items-center gap-2.5 pt-1">
                  <div className="relative flex items-center justify-center">
                    {phoneMirrorTheme.pulse && (
                      <PulseRings color={phoneMirrorTheme.shieldColor} size={64} />
                    )}
                    <GlowShield
                      color={phoneMirrorTheme.shieldColor}
                      size={44}
                      animate={phoneMirrorTheme.pulse}
                    />
                  </div>
                  <p className="font-display text-sm font-bold text-[#F2F5FF] leading-snug">
                    {phoneMirrorTheme.headline}
                  </p>
                  {liveScamType && (
                    <span className="text-[11px] font-bold text-[#87B9DB]">
                      {t.scamTypeLabels[liveScamType] || liveScamType}
                    </span>
                  )}
                </div>

                {liveCaption ? (
                  <p className="rounded-xl bg-[#03040A]/85 border border-[rgba(135,185,219,0.16)] p-2.5 text-xs text-[#F2F5FF] leading-relaxed line-clamp-4 text-left">
                    {livePhase === "listening" ? (
                      <span className="inline-flex items-center gap-1 text-[#87B9DB] font-bold mr-1">
                        <Mic className="w-3 h-3" />
                      </span>
                    ) : null}
                    “{liveCaption}”
                  </p>
                ) : (
                  <p className="text-xs text-[#A9B6D3] leading-relaxed">
                    Live state updates from {family.parentName}&apos;s phone appear here in real time.
                  </p>
                )}

                <div className="pt-2 border-t border-[rgba(135,185,219,0.12)] flex items-center justify-between text-[11px] font-mono text-[#A9B6D3]">
                  <span>{regionCfg.label}</span>
                  <span className="inline-flex items-center gap-1 text-[#22D39A]">
                    <ShieldCheck className="w-3 h-3" />
                    <span>Live</span>
                  </span>
                </div>
              </div>
            </div>

            {onOpenStage && (
              <button
                type="button"
                onClick={onOpenStage}
                className="w-full ss-btn-ghost min-h-[42px] rounded-xl text-xs font-bold text-[#87B9DB]"
              >
                <Monitor className="w-4 h-4" />
                <span>Open Full-Screen Stage (/stage)</span>
              </button>
            )}
          </section>

          {/* Weekly Family Risk Summary */}
          <section className="ss-card p-5 space-y-4">
            <div className="space-y-1">
              <h2 className="font-display text-lg font-bold text-[#F2F5FF]">
                Weekly Family Risk Summary
              </h2>
              <p className="text-xs text-[#A9B6D3]">
                Batched Decision 1 rubric re-score and Gemini 4 Neon trend analysis
              </p>
            </div>

            <button
              type="button"
              disabled={weeklyLoading || checks.length === 0}
              onClick={() => void handleGenerateWeekly()}
              className="w-full ss-btn-primary min-h-[44px] px-4 rounded-xl text-sm font-bold"
            >
              {weeklyLoading ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <RefreshCw className="w-4 h-4" />
              )}
              <span>Analyze Week ({checks.length} checks)</span>
            </button>

            {weeklyError && (
              <p className="text-sm font-semibold text-[#FF4D5E]">{weeklyError}</p>
            )}

            {latestSummary ? (
              <div className="ss-card-subtle p-4 space-y-2.5">
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs font-semibold text-[#A9B6D3] tabular-nums">
                  <span>
                    Risk trend:{" "}
                    <strong className="uppercase font-mono text-[#87B9DB]">
                      {latestSummary.riskTrend}
                    </strong>
                  </span>
                  <span>
                    Checks:{" "}
                    <strong className="font-mono text-[#F2F5FF]">
                      {latestSummary.checksAnalyzed}
                    </strong>
                  </span>
                  <span>
                    Blocked:{" "}
                    <strong className="font-mono text-[#FF4D5E]">
                      {latestSummary.scamsBlocked}
                    </strong>
                  </span>
                  <span>
                    Avg risk:{" "}
                    <strong className="font-mono text-[#F2F5FF]">
                      {latestSummary.avgRiskScore}/3
                    </strong>
                  </span>
                </div>
                <p className="text-sm text-[#F2F5FF] leading-relaxed">
                  {latestSummary.summaryText}
                </p>
              </div>
            ) : (
              <p className="text-xs text-[#A9B6D3] leading-relaxed">
                {checks.length === 0
                  ? "Run at least one check on the Parent view to generate a weekly family summary."
                  : "Tap Analyze Week to score all checks in one Decision 1 call."}
              </p>
            )}
          </section>
        </aside>
      </div>
    </div>
  );
};
