import React, { useMemo, useState } from "react";
import { Loader2, Radio, Share2 } from "lucide-react";
import type { AppLanguage } from "../../shared/constants.ts";
import type { RadarReportDoc, ScamPatternDoc } from "../../shared/types.ts";
import { getStrings } from "../i18n/translations.ts";
import { fetchWithRetry } from "../utils/media.ts";

interface ScamRadarScreenProps {
  language: AppLanguage;
  radarReports: RadarReportDoc[];
  patterns: ScamPatternDoc[];
}

export const ScamRadarScreen: React.FC<ScamRadarScreenProps> = ({
  language,
  radarReports,
  patterns,
}) => {
  const t = getStrings(language);
  const [sotwLoading, setSotwLoading] = useState(false);
  const [sotwError, setSotwError] = useState<string | null>(null);
  const [sotw, setSotw] = useState<{
    headline: string;
    explainer: string;
    whatsappShareText: string;
  } | null>(null);

  const byType = useMemo(() => {
    const counts: Record<string, number> = {};
    radarReports.forEach((r) => {
      counts[r.scamType] = (counts[r.scamType] || 0) + 1;
    });
    return Object.entries(counts).sort(([, a], [, b]) => b - a);
  }, [radarReports]);

  const last7Days = useMemo(() => {
    const days: Array<{ key: string; label: string; count: number }> = [];
    for (let i = 6; i >= 0; i--) {
      const d = new Date(Date.now() - i * 86400000);
      const key = d.toISOString().slice(0, 10);
      const label = d.toLocaleDateString("en-IN", { weekday: "short" });
      days.push({
        key,
        label,
        count: radarReports.filter((r) => r.dayKey === key).length,
      });
    }
    return days;
  }, [radarReports]);

  const maxDayCount = Math.max(1, ...last7Days.map((d) => d.count));
  const yTicks = [maxDayCount, Math.ceil(maxDayCount * 0.66), Math.ceil(maxDayCount * 0.33), 0];
  const maxTypeCount = Math.max(1, ...byType.map(([, c]) => c));

  const generateScamOfWeek = async () => {
    setSotwLoading(true);
    setSotwError(null);
    try {
      const countsObj = Object.fromEntries(byType);
      const resp = await fetchWithRetry(
        "/api/scam-of-the-week",
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            language,
            radarCounts: countsObj,
            totalConfirmed: radarReports.length,
          }),
        },
        1
      );
      const data = (await resp.json()) as {
        headline?: string;
        explainer?: string;
        whatsappShareText?: string;
        error?: string;
      };
      if (!resp.ok || !data.headline) {
        throw new Error(data.error || "Could not generate Scam of the Week.");
      }
      setSotw({
        headline: data.headline,
        explainer: data.explainer || "",
        whatsappShareText: data.whatsappShareText || data.explainer || "",
      });
    } catch (err) {
      setSotwError(err instanceof Error ? err.message : "Failed to generate explainer");
    } finally {
      setSotwLoading(false);
    }
  };

  return (
    <div className="max-w-5xl mx-auto px-4 py-6 pb-28 space-y-6 ss-enter">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <Radio className="w-7 h-7 text-[#FF4D5E]" />
          <div>
            <h1 className="font-display text-2xl sm:text-3xl font-bold ss-gradient-text">
              Scam Radar (Community Impact)
            </h1>
            <p className="text-sm text-[#A9B6D3] tabular-nums">
              Anonymized confirmed scams across all ScamShield families (
              <span className="font-mono font-bold text-[#F2F5FF]">{radarReports.length}</span>{" "}
              confirmed)
            </p>
          </div>
        </div>
      </div>

      {/* 7-Day Trend + Category Breakdown (Dark Charts) */}
      <div className="grid md:grid-cols-2 gap-6">
        <div className="ss-card p-6 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <h2 className="font-display text-lg font-bold text-[#F2F5FF]">
              7-Day Confirmed Scam Trend
            </h2>
            <div className="flex items-center gap-3 text-xs font-semibold text-[#A9B6D3]">
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-full bg-[#2F5BFF] shadow-[0_0_8px_#2F5BFF]" />
                <span>Reports</span>
              </span>
            </div>
          </div>

          {/* Dark Bar Chart with Y-axis (--ss-text-2), horizontal gridlines (rgba(135,185,219,0.08)), and --ss-primary/--ss-accent bars */}
          <div className="relative pt-2">
            <div className="flex gap-3">
              {/* Y-Axis */}
              <div className="flex flex-col justify-between h-40 pb-6 font-mono text-[11px] text-[#A9B6D3] tabular-nums text-right w-6 shrink-0">
                {yTicks.map((tick, idx) => (
                  <span key={idx}>{tick}</span>
                ))}
              </div>

              {/* Plot Area */}
              <div className="relative flex-1 h-40">
                {/* Horizontal Gridlines */}
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-x-0 top-1 bottom-6 flex flex-col justify-between"
                >
                  {[0, 1, 2, 3].map((line) => (
                    <div
                      key={line}
                      className="w-full border-t border-[rgba(135,185,219,0.08)]"
                    />
                  ))}
                </div>

                {/* Bars */}
                <div className="relative z-10 h-full flex items-end justify-between gap-2.5 px-1">
                  {last7Days.map((day) => {
                    const pct = Math.round((day.count / maxDayCount) * 100);
                    return (
                      <div
                        key={day.key}
                        className="flex-1 flex flex-col items-center h-full justify-end gap-1.5"
                      >
                        <div className="w-full flex-1 flex flex-col justify-end items-center pb-0.5">
                          <span className="font-mono text-[11px] font-bold text-[#87B9DB] tabular-nums mb-1">
                            {day.count}
                          </span>
                          <div className="w-full max-w-[34px] h-[108px] flex items-end">
                            <div
                              className="w-full rounded-t-md bg-gradient-to-t from-[#2F5BFF] to-[#87B9DB] transition-all shadow-[0_0_16px_rgba(47,91,255,0.45)]"
                              style={{ height: `${Math.max(day.count > 0 ? 14 : 4, pct)}%` }}
                            />
                          </div>
                        </div>
                        <span className="text-xs font-medium text-[#A9B6D3] h-5 leading-5">
                          {day.label}
                        </span>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          </div>
        </div>

        <div className="ss-card p-6 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <h2 className="font-display text-lg font-bold text-[#F2F5FF]">
              Confirmed Scams by Type
            </h2>
            <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#A9B6D3]">
              <span className="w-2.5 h-2.5 rounded-full bg-[#FF4D5E] shadow-[0_0_8px_#FF4D5E]" />
              <span>Confirmed</span>
            </span>
          </div>
          {byType.length === 0 ? (
            <p className="text-sm text-[#A9B6D3]">
              No confirmed scams logged yet. Mark an alert as "Confirmed scam" on Alerts to publish anonymously here.
            </p>
          ) : (
            <div className="space-y-3">
              {byType.map(([type, count]) => {
                const widthPct = Math.max(8, Math.round((count / maxTypeCount) * 100));
                return (
                  <div
                    key={type}
                    className="space-y-1.5 pb-2.5 border-b border-[rgba(135,185,219,0.08)] last:border-b-0 last:pb-0"
                  >
                    <div className="flex items-center justify-between text-sm gap-2">
                      <span className="font-medium text-[#F2F5FF] truncate">
                        {t.scamTypeLabels[type] || type}
                      </span>
                      <span className="font-mono font-bold text-[#FF4D5E] tabular-nums shrink-0">
                        {count}
                      </span>
                    </div>
                    <div className="w-full h-2 rounded-full bg-[rgba(135,185,219,0.08)] overflow-hidden">
                      <div
                        className="h-full rounded-full bg-gradient-to-r from-[#B8192B] via-[#FF4D5E] to-[#FF8A95] shadow-[0_0_12px_rgba(255,77,94,0.55)]"
                        style={{ width: `${widthPct}%` }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* Top Masked Reported Indicators */}
      <div className="ss-card p-6 space-y-4">
        <h2 className="font-display text-lg font-bold text-[#F2F5FF]">
          Top Reported Indicators (Masked for Privacy)
        </h2>
        {patterns.length === 0 ? (
          <p className="text-sm text-[#A9B6D3]">No indicators reported yet.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-[rgba(135,185,219,0.16)] text-[#A9B6D3]">
                  <th className="py-2 pr-4 font-semibold">Type</th>
                  <th className="py-2 pr-4 font-semibold">Masked Indicator</th>
                  <th className="py-2 pr-4 font-semibold">Category</th>
                  <th className="py-2 text-right font-semibold">Reports</th>
                </tr>
              </thead>
              <tbody>
                {patterns.slice(0, 10).map((pat) => (
                  <tr key={pat.id} className="border-b border-[rgba(135,185,219,0.08)]">
                    <td className="py-2.5 pr-4 uppercase text-xs font-bold text-[#87B9DB]">
                      {pat.kind}
                    </td>
                    <td className="py-2.5 pr-4 font-mono text-[#F2F5FF]">
                      {pat.maskedValue}
                    </td>
                    <td className="py-2.5 pr-4 text-[#A9B6D3]">
                      {t.scamTypeLabels[pat.scamType] || pat.scamType}
                    </td>
                    <td className="py-2.5 text-right font-mono font-bold text-[#FF4D5E] tabular-nums">
                      {pat.reportCount}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Scam of the Week Explainer + Share to WhatsApp */}
      <div className="ss-card p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="font-display text-lg font-bold text-[#F2F5FF]">
              Scam of the Week (Gemini 4 Neon)
            </h2>
            <p className="text-sm text-[#A9B6D3]">
              Generated from real confirmed scam data in clear English
            </p>
          </div>
          <button
            type="button"
            disabled={sotwLoading}
            onClick={() => void generateScamOfWeek()}
            className="ss-btn-primary min-h-[44px] px-4 rounded-xl text-sm font-bold"
          >
            {sotwLoading && <Loader2 className="w-4 h-4 animate-spin" />}
            <span>Generate Explainer</span>
          </button>
        </div>

        {sotwError && (
          <p className="text-sm font-semibold text-[#FF4D5E]">{sotwError}</p>
        )}

        {sotw && (
          <div className="rounded-xl bg-[#FFB020]/10 border border-[#FFB020]/45 p-5 space-y-3">
            <h3 className="font-display text-xl font-bold text-[#F2F5FF]">
              {sotw.headline}
            </h3>
            <p className="text-base text-[#F2F5FF]/90 leading-relaxed">
              {sotw.explainer}
            </p>
            <a
              href={`https://wa.me/?text=${encodeURIComponent(sotw.whatsappShareText)}`}
              target="_blank"
              rel="noopener noreferrer"
              className="ss-btn-safe min-h-[44px] px-5 rounded-xl text-sm font-bold"
            >
              <Share2 className="w-4 h-4" />
              <span>Share via WhatsApp</span>
            </a>
          </div>
        )}
      </div>
    </div>
  );
};
