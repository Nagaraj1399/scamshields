import React from "react";
import { Activity, BarChart3, CheckSquare, Globe2, Layers } from "lucide-react";
import type { GlobalCounterDoc, PilotStudyDoc } from "../../shared/types.ts";

interface ImpactScreenProps {
  counters: GlobalCounterDoc;
  pilotStudies: PilotStudyDoc[];
}

export const ImpactScreen: React.FC<ImpactScreenProps> = ({ counters, pilotStudies }) => {
  const avgLatencyMs =
    counters.decisionLatencyCount > 0
      ? Math.round(counters.decisionLatencySumMs / counters.decisionLatencyCount)
      : 0;
  const accuracyPct =
    counters.groundTruthTotalCount > 0
      ? Math.round((counters.confirmedTrueCount / counters.groundTruthTotalCount) * 100)
      : null;

  const pilotIdentified = pilotStudies.filter((p) => p.identifiedScam).length;

  const chartSeries: Array<{
    label: string;
    value: number;
    tone: "primary" | "scam" | "accent";
  }> = [
    { label: "Total checks", value: counters.checksTotal, tone: "primary" },
    { label: "Scams caught", value: counters.scamsCaught, tone: "scam" },
    { label: "Neon escalations", value: counters.escalationsToNeon, tone: "accent" },
    { label: "Sandbox links", value: counters.linksInspected, tone: "primary" },
    { label: "Videos analyzed", value: counters.videosAnalyzed, tone: "accent" },
    { label: "Deep Research", value: counters.legitimacyReports, tone: "accent" },
  ];
  const maxChartValue = Math.max(1, ...chartSeries.map((s) => s.value));
  const yTicks = [
    maxChartValue,
    Math.ceil(maxChartValue * 0.66),
    Math.ceil(maxChartValue * 0.33),
    0,
  ];

  const barToneCls = (tone: "primary" | "scam" | "accent") => {
    if (tone === "scam") {
      return "bg-gradient-to-t from-[#B8192B] to-[#FF4D5E] shadow-[0_0_16px_rgba(255,77,94,0.48)]";
    }
    if (tone === "accent") {
      return "bg-gradient-to-t from-[#2F5BFF] to-[#87B9DB] shadow-[0_0_14px_rgba(135,185,219,0.4)]";
    }
    return "bg-gradient-to-t from-[#0324DF] to-[#2F5BFF] shadow-[0_0_16px_rgba(47,91,255,0.5)]";
  };

  return (
    <div className="max-w-5xl mx-auto px-4 py-6 pb-28 space-y-8 ss-enter">
      <div>
        <h1 className="font-display text-2xl sm:text-3xl font-bold ss-gradient-text">
          Impact & How It Works
        </h1>
        <p className="text-sm text-[#A9B6D3] mt-1">
          All counters below come live from Firestore records — zero hardcoded metrics.
        </p>
      </div>

      {/* Live Firestore Counters */}
      <section className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-4">
        {[
          { label: "Families protected", val: counters.familiesProtected.toLocaleString("en-IN"), color: "text-[#F2F5FF]" },
          { label: "Scams caught", val: counters.scamsCaught.toLocaleString("en-IN"), color: "text-[#FF4D5E]" },
          { label: "Protected INR", val: `₹${counters.protectedInr.toLocaleString("en-IN")}`, color: "text-[#22D39A]" },
          { label: "Avg Decision latency", val: avgLatencyMs > 0 ? `${avgLatencyMs} ms` : "—", color: "text-[#87B9DB]" },
          { label: "Family accuracy", val: accuracyPct !== null ? `${accuracyPct}%` : "—", color: "text-[#22D39A]" },
          { label: "Escalations to Neon", val: counters.escalationsToNeon.toLocaleString("en-IN"), color: "text-[#87B9DB]" },
          { label: "Links in sandbox", val: counters.linksInspected.toLocaleString("en-IN"), color: "text-[#87B9DB]" },
          { label: "Videos analyzed", val: counters.videosAnalyzed.toLocaleString("en-IN"), color: "text-[#F2F5FF]" },
          { label: "Legitimacy reports", val: counters.legitimacyReports.toLocaleString("en-IN"), color: "text-[#F2F5FF]" },
          { label: "Total checks", val: counters.checksTotal.toLocaleString("en-IN"), color: "text-[#F2F5FF]" },
        ].map((item) => (
          <div
            key={item.label}
            className="ss-card p-4 border-[rgba(47,91,255,0.24)] shadow-[0_12px_28px_rgba(3,4,10,0.55),0_0_22px_rgba(47,91,255,0.12)]"
          >
            <p className="text-xs font-medium text-[#A9B6D3]">{item.label}</p>
            <p className={`font-mono text-2xl font-bold tabular-nums mt-1.5 ${item.color}`}>
              {item.val}
            </p>
          </div>
        ))}
      </section>

      {/* Dark Chart: Live Protection Activity Breakdown */}
      <section className="ss-card p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <BarChart3 className="w-5 h-5 text-[#87B9DB]" />
            <h2 className="font-display text-lg font-bold text-[#F2F5FF]">
              Live Protection Activity (Firestore)
            </h2>
          </div>
          <div className="flex flex-wrap items-center gap-3 text-xs font-semibold text-[#A9B6D3]">
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-full bg-[#2F5BFF] shadow-[0_0_8px_#2F5BFF]" />
              <span>Checks &amp; Sandbox</span>
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-full bg-[#87B9DB] shadow-[0_0_8px_#87B9DB]" />
              <span>Deep Analysis</span>
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-full bg-[#FF4D5E] shadow-[0_0_8px_#FF4D5E]" />
              <span>Scams Caught</span>
            </span>
          </div>
        </div>

        <div className="flex gap-3 pt-2">
          {/* Y-Axis (--ss-text-2) */}
          <div className="flex flex-col justify-between h-44 pb-8 font-mono text-[11px] text-[#A9B6D3] tabular-nums text-right w-8 shrink-0">
            {yTicks.map((tick, idx) => (
              <span key={idx}>{tick}</span>
            ))}
          </div>

          {/* Plot Area with rgba(135,185,219,0.08) Gridlines */}
          <div className="relative flex-1 h-44 overflow-x-auto">
            <div className="relative min-w-[440px] h-full">
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-x-0 top-1 bottom-8 flex flex-col justify-between"
              >
                {[0, 1, 2, 3].map((line) => (
                  <div
                    key={line}
                    className="w-full border-t border-[rgba(135,185,219,0.08)]"
                  />
                ))}
              </div>

              <div className="relative z-10 h-full flex items-end justify-between gap-3 px-2">
                {chartSeries.map((bar) => {
                  const pct = Math.round((bar.value / maxChartValue) * 100);
                  return (
                    <div
                      key={bar.label}
                      className="flex-1 flex flex-col items-center h-full justify-end gap-1.5"
                    >
                      <div className="w-full flex-1 flex flex-col justify-end items-center pb-0.5">
                        <span className="font-mono text-xs font-bold text-[#F2F5FF] tabular-nums mb-1">
                          {bar.value.toLocaleString("en-IN")}
                        </span>
                        <div className="w-full max-w-[44px] h-[112px] flex items-end">
                          <div
                            className={`w-full rounded-t-md transition-all ${barToneCls(bar.tone)}`}
                            style={{ height: `${Math.max(bar.value > 0 ? 12 : 4, pct)}%` }}
                          />
                        </div>
                      </div>
                      <span className="text-[11px] font-medium text-[#A9B6D3] text-center h-7 leading-tight">
                        {bar.label}
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Pilot Study Results from Real Firestore Data */}
      <section className="ss-card p-6 space-y-4">
        <div className="flex items-center gap-2.5">
          <Activity className="w-6 h-6 text-[#87B9DB]" />
          <h2 className="font-display text-xl font-bold text-[#F2F5FF]">
            Real Pilot Study Results
          </h2>
        </div>

        {pilotStudies.length === 0 ? (
          <p className="text-sm text-[#A9B6D3]">
            No pilot tests recorded yet. Record real user tests in Settings → Pilot Study.
          </p>
        ) : (
          <>
            <p className="text-lg font-bold text-[#F2F5FF] tabular-nums">
              Tested with {pilotStudies.length} real {pilotStudies.length === 1 ? "person" : "people"} —{" "}
              <span className="font-mono text-[#22D39A]">
                {pilotIdentified}/{pilotStudies.length}
              </span>{" "}
              identified the scam with ScamShield
            </p>
            <div className="grid sm:grid-cols-2 gap-4">
              {pilotStudies.map((p) => (
                <div key={p.id} className="ss-card-subtle p-4 space-y-1.5">
                  <div className="flex items-center justify-between gap-2 text-sm text-[#F2F5FF]">
                    <strong>
                      {p.testerFirstName} ({p.ageGroup}, {p.language.toUpperCase()})
                    </strong>
                    <span
                      className={`font-mono text-xs tabular-nums ${
                        p.identifiedScam ? "text-[#22D39A]" : "text-[#FFB020]"
                      }`}
                    >
                      {p.timeTakenSec}s · {p.identifiedScam ? "Identified" : "Missed"}
                    </span>
                  </div>
                  <p className="text-sm text-[#F2F5FF]/90">“{p.quote}”</p>
                  <p className="text-xs text-[#A9B6D3]">
                    Checked: {p.messagesChecked}
                  </p>
                </div>
              ))}
            </div>
          </>
        )}
      </section>

      {/* Architecture Diagram */}
      <section className="ss-card p-6 space-y-4">
        <div className="flex items-center gap-2.5">
          <Layers className="w-6 h-6 text-[#87B9DB]" />
          <h2 className="font-display text-xl font-bold text-[#F2F5FF]">
            System Architecture
          </h2>
        </div>
        <div className="overflow-x-auto pb-2">
          <div className="flex items-center gap-2 min-w-[780px] text-sm font-semibold">
            {[
              "Parent PWA (Share / Voice / Mic)",
              "Cloud Run Backend",
              "Gemini Live · Decision 1 · Neon · Hydrogen · Antigravity Sandbox · Deep Research",
              "Cloud Firestore",
              "Guardian Dashboard",
            ].map((node, i, arr) => (
              <React.Fragment key={node}>
                <div className="ss-card-subtle border-[rgba(47,91,255,0.35)] px-3.5 py-3 text-[#F2F5FF] text-center flex-1">
                  {node}
                </div>
                {i < arr.length - 1 && (
                  <span className="text-[#87B9DB] font-bold">→</span>
                )}
              </React.Fragment>
            ))}
          </div>
        </div>
      </section>

      {/* Human in the Loop & Path to Scale */}
      <div className="grid md:grid-cols-2 gap-6">
        <section className="ss-card p-6 space-y-3">
          <div className="flex items-center gap-2">
            <CheckSquare className="w-5 h-5 text-[#22D39A]" />
            <h2 className="font-display text-lg font-bold text-[#F2F5FF]">
              Human in the Loop
            </h2>
          </div>
          <ul className="text-sm text-[#A9B6D3] space-y-2 list-disc pl-5">
            <li>Calling 1930 Cyber Helpline or calling the family guardian always requires an explicit tap.</li>
            <li>Cybercrime portal drafts are generated for review (“Draft — review before filing”) and never auto-submitted.</li>
            <li>Blocking a caller number or UPI handle requires guardian confirmation in the checklist.</li>
            <li>Marking “Confirmed scam” or “False alarm” requires a human tap to train community pattern memory.</li>
            <li>Saving live call transcripts requires explicit parent consent; call audio is never stored.</li>
          </ul>
        </section>

        <section className="ss-card p-6 space-y-3">
          <div className="flex items-center gap-2">
            <Globe2 className="w-5 h-5 text-[#87B9DB]" />
            <h2 className="font-display text-lg font-bold text-[#F2F5FF]">
              Path to Scale
            </h2>
          </div>
          <ul className="text-sm text-[#A9B6D3] space-y-2 list-disc pl-5">
            <li>Works with WhatsApp, SMS, Telegram, and any messaging app via Android PWA Web Share Target.</li>
            <li>Expands cleanly from English, Tamil, and Hindi spoken voice support to Telugu, Kannada, Malayalam, Bengali, and Marathi.</li>
            <li>Anonymized scam pattern hashes can plug into bank/telecom fraud desks and the 1930 I4C helpline.</li>
            <li>Runs on serverless Cloud Run + Firestore with zero-output-token Decision 1 triage for low cost per check.</li>
          </ul>
        </section>
      </div>
    </div>
  );
};
