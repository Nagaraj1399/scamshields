import React from "react";
import { AlertTriangle, CheckCircle2, Clock, Hand, ShieldAlert } from "lucide-react";
import type { AppLanguage } from "../../shared/constants.ts";
import type {
  GuardianAlertDoc,
  PauseTimelineEvent,
  ScamCheckDoc,
} from "../../shared/types.ts";
import { getStrings } from "../i18n/translations.ts";
import { WhyScamShieldDecided } from "./WhyScamShieldDecided.tsx";
import { GlowShield } from "./ThemeVisuals.tsx";

interface HistoryScreenProps {
  language: AppLanguage;
  checks: ScamCheckDoc[];
  alerts?: GuardianAlertDoc[];
}

function renderTimeline(timeline?: PauseTimelineEvent[]) {
  if (!timeline || timeline.length === 0) return null;
  return (
    <div className="ss-card-subtle p-3.5 space-y-2 mt-2">
      <p className="text-xs font-extrabold uppercase tracking-wider text-[#87B9DB] flex items-center gap-1.5">
        <Hand className="w-3.5 h-3.5 text-[#2F5BFF]" />
        <span>Pause Before Pay Timeline</span>
      </p>
      <ol className="space-y-1.5 text-sm text-[#F2F5FF]">
        {timeline.map((ev, idx) => (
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
  );
}

export const HistoryScreen: React.FC<HistoryScreenProps> = ({
  language,
  checks,
  alerts = [],
}) => {
  const t = getStrings(language);
  const checkIds = new Set(checks.map((c) => c.id));
  const alertByCheckId = new Map<string, GuardianAlertDoc>();
  for (const a of alerts) {
    if (a.checkId && !alertByCheckId.has(a.checkId)) {
      alertByCheckId.set(a.checkId, a);
    }
  }

  // Standalone alerts (e.g. Live Call Guard pause events where parent did not save full transcript)
  const standalonePauseAlerts = alerts.filter(
    (a) =>
      (!a.checkId || !checkIds.has(a.checkId)) &&
      (a.pauseBeforePay || (a.pauseTimeline && a.pauseTimeline.length > 0))
  );

  const isEmpty = checks.length === 0 && standalonePauseAlerts.length === 0;

  return (
    <div className="max-w-3xl mx-auto px-4 py-6 pb-28 space-y-5 ss-enter">
      <div className="flex items-center gap-3">
        <Clock className="w-7 h-7 text-[#87B9DB]" />
        <h1 className="font-display text-2xl sm:text-3xl font-bold ss-gradient-text">
          {t.navHistory}
        </h1>
      </div>

      {isEmpty ? (
        <div className="ss-card p-8 text-center space-y-4">
          <div className="flex justify-center">
            <GlowShield color="blue" size={64} animate={false} />
          </div>
          <p className="text-xl font-bold text-[#F2F5FF]">No checks yet</p>
          <p className="text-lg text-[#A9B6D3] max-w-md mx-auto">
            Checked messages, screenshots, links, and call transcripts will appear here for your
            family.
          </p>
        </div>
      ) : (
        <div className="space-y-4">
          {standalonePauseAlerts.map((alert) => {
            const isScam = alert.verdict === "SCAM" || alert.guardianDecision === "hold_scam";
            const cardCls = isScam
              ? "border-[#FF4D5E]/50 bg-[rgba(40,12,24,0.62)]"
              : alert.guardianDecision === "safe"
                ? "border-[#22D39A]/45 bg-[rgba(10,42,36,0.58)]"
                : "border-[#FFB020]/50 bg-[rgba(42,30,10,0.58)]";
            const asksLabel = alert.asksFor
              ? t.asksForLabels[alert.asksFor] || alert.asksFor
              : "";

            return (
              <div key={alert.id} className={`ss-card p-5 space-y-2.5 ${cardCls}`}>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span
                    className={`font-display text-lg font-bold flex items-center gap-2 ${
                      isScam
                        ? "text-[#FF4D5E]"
                        : alert.guardianDecision === "safe"
                          ? "text-[#22D39A]"
                          : "text-[#FFB020]"
                    }`}
                  >
                    <Hand className="w-5 h-5 shrink-0" />
                    <span>
                      {alert.verdict} · {t.scamTypeLabels[alert.scamType] || alert.scamType}
                    </span>
                  </span>
                  <span className="ss-chip text-xs text-[#A9B6D3]">
                    {alert.sourceType}
                  </span>
                </div>
                {asksLabel && (
                  <p className="text-base font-semibold text-[#F2F5FF]">
                    Asked for: {asksLabel}
                  </p>
                )}
                {alert.evidenceQuote && (
                  <p className="text-base text-[#A9B6D3] line-clamp-2">
                    “{alert.evidenceQuote}”
                  </p>
                )}
                {renderTimeline(alert.pauseTimeline)}
                <WhyScamShieldDecided
                  audience="parent"
                  language={language}
                  scamType={alert.scamType}
                  asksFor={alert.asksFor}
                  decisionLatencyMs={alert.decisionDetails?.decisionLatencyMs}
                  triageMode={alert.decisionDetails?.triageMode}
                  escalatedToNeon={alert.decisionDetails?.escalatedToNeon}
                  reasonLocal={alert.decisionDetails?.reasonLocal}
                  whyDetails={alert.decisionDetails?.whyDetails}
                />
              </div>
            );
          })}

          {checks.map((chk) => {
            const linkedAlert = alertByCheckId.get(chk.id);
            const isScam = chk.verdict === "SCAM";
            const isSuspicious = chk.verdict === "SUSPICIOUS";
            const cardCls = isScam
              ? "border-[#FF4D5E]/50 bg-[rgba(40,12,24,0.62)]"
              : isSuspicious
                ? "border-[#FFB020]/50 bg-[rgba(42,30,10,0.58)]"
                : "border-[#22D39A]/45 bg-[rgba(10,42,36,0.55)]";
            const badgeTextCls = isScam
              ? "text-[#FF4D5E]"
              : isSuspicious
                ? "text-[#FFB020]"
                : "text-[#22D39A]";
            const Icon = isScam ? ShieldAlert : isSuspicious ? AlertTriangle : CheckCircle2;

            return (
              <div key={chk.id} className={`ss-card p-5 space-y-2.5 ${cardCls}`}>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span
                    className={`font-display text-lg font-bold flex items-center gap-2 ${badgeTextCls}`}
                  >
                    <Icon className="w-5 h-5 shrink-0" />
                    <span>
                      {chk.verdict === "SAFE" ? t.verdictSafe : chk.verdict} ·{" "}
                      {t.scamTypeLabels[chk.scamType] || chk.scamType}
                    </span>
                  </span>
                  <span className="font-mono text-xs text-[#A9B6D3] tabular-nums">
                    {chk.sourceType} · {chk.decisionLatencyMs} ms
                  </span>
                </div>
                <p className="text-xl text-[#F2F5FF] font-medium">
                  {chk.reasonLocal}
                </p>
                {chk.originalText && (
                  <p className="text-base text-[#A9B6D3] line-clamp-2">
                    “{chk.originalText}”
                  </p>
                )}
                {chk.linkXray && (
                  <p className="text-sm font-mono font-semibold text-[#87B9DB] break-all">
                    Link X-Ray: {chk.linkXray.verdict} · {chk.linkXray.finalUrl}
                  </p>
                )}
                {linkedAlert && renderTimeline(linkedAlert.pauseTimeline)}
                <WhyScamShieldDecided
                  audience="parent"
                  language={language}
                  scamType={chk.scamType}
                  asksFor={chk.asksFor}
                  decisionLatencyMs={chk.decisionLatencyMs}
                  triageMode={chk.triageMode}
                  escalatedToNeon={chk.escalatedToNeon}
                  reasonLocal={chk.reasonLocal}
                  whyDetails={chk.whyDetails}
                  linkXray={chk.linkXray}
                  researchReport={chk.researchReport}
                />
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
