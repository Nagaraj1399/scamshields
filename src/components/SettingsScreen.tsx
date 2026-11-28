import React, { useEffect, useState } from "react";
import {
  Check,
  ClipboardList,
  Copy,
  RotateCcw,
  Settings as SettingsIcon,
  Share2,
  Trash2,
  Type,
} from "lucide-react";
import QRCode from "qrcode";
import {
  getRegionConfig,
  REGION_CONFIG,
  type AppLanguage,
  type AppRegion,
} from "../../shared/constants.ts";
import type { FamilyDoc, PilotStudyDoc } from "../../shared/types.ts";
import { getStrings } from "../i18n/translations.ts";
import {
  createPilotStudyRecord,
  deleteAllFamilyData,
  resetDemoFamilyData,
  updateFamilyLanguage,
  updateFamilyRegion,
} from "../services/firestoreService.ts";
import { ConfirmDialog } from "./ToastAndDialog.tsx";

export type TextSizeOption = "normal" | "large" | "xlarge";

interface SettingsScreenProps {
  family: FamilyDoc;
  language: AppLanguage;
  onLanguageChange: (lang: AppLanguage) => void;
  textSize: TextSizeOption;
  onTextSizeChange: (size: TextSizeOption) => void;
  pilotStudies: PilotStudyDoc[];
  onFamilyDeleted: () => void;
  onToast?: (text: string, tone?: "success" | "error" | "info") => void;
}

const TEXT_SIZE_OPTIONS: Array<{ id: TextSizeOption; label: string; scale: string }> = [
  { id: "normal", label: "Normal", scale: "100%" },
  { id: "large", label: "Large", scale: "112.5%" },
  { id: "xlarge", label: "Extra large", scale: "125%" },
];

export const SettingsScreen: React.FC<SettingsScreenProps> = ({
  family,
  language,
  onLanguageChange,
  textSize,
  onTextSizeChange,
  pilotStudies,
  onFamilyDeleted,
  onToast,
}) => {
  const t = getStrings(language);
  const [qrDataUrl, setQrDataUrl] = useState("");
  const [copied, setCopied] = useState(false);

  // Pilot study form state (never pre-fill numbers)
  const [testerFirstName, setTesterFirstName] = useState("");
  const [ageGroup, setAgeGroup] = useState<"50-59" | "60-69" | "70-79" | "80+">("60-69");
  const [pilotLang, setPilotLang] = useState<AppLanguage>("en");
  const [messagesChecked, setMessagesChecked] = useState("");
  const [identifiedScam, setIdentifiedScam] = useState(true);
  const [timeTakenSec, setTimeTakenSec] = useState("");
  const [quote, setQuote] = useState("");
  const [pilotSaving, setPilotSaving] = useState(false);
  const [pilotMsg, setPilotMsg] = useState<string | null>(null);

  const [confirmKind, setConfirmKind] = useState<"reset" | "delete" | null>(null);
  const [busyAction, setBusyAction] = useState<"reset" | "delete" | null>(null);

  useEffect(() => {
    const pairUrl = `${window.location.origin}/?pair=${family.familyCode}`;
    QRCode.toDataURL(pairUrl, {
      width: 160,
      margin: 2,
      color: { dark: "#03040A", light: "#ffffff" },
    })
      .then(setQrDataUrl)
      .catch(() => setQrDataUrl(""));
  }, [family.familyCode]);

  const handleCopyCode = async () => {
    try {
      await navigator.clipboard.writeText(family.familyCode);
      setCopied(true);
      onToast?.("Family code copied", "success");
      setTimeout(() => setCopied(false), 2000);
    } catch {
      onToast?.("Could not copy code", "error");
    }
  };

  const handleSavePilot = async (e: React.FormEvent) => {
    e.preventDefault();
    setPilotMsg(null);
    const secs = Number(timeTakenSec);
    if (!testerFirstName.trim() || !messagesChecked.trim() || !quote.trim() || !Number.isFinite(secs)) {
      setPilotMsg("Please fill all pilot study fields.");
      return;
    }
    setPilotSaving(true);
    try {
      await createPilotStudyRecord({
        testerFirstName,
        ageGroup,
        language: pilotLang,
        messagesChecked,
        identifiedScam,
        timeTakenSec: secs,
        quote,
      });
      setTesterFirstName("");
      setMessagesChecked("");
      setTimeTakenSec("");
      setQuote("");
      setPilotMsg("Pilot test saved to Firestore.");
      onToast?.("Pilot study record saved", "success");
    } catch (err) {
      setPilotMsg(err instanceof Error ? err.message : "Failed to save pilot test.");
    } finally {
      setPilotSaving(false);
    }
  };

  const handleConfirmAction = async () => {
    if (!confirmKind) return;
    setBusyAction(confirmKind);
    try {
      if (confirmKind === "reset") {
        await resetDemoFamilyData(family);
        onToast?.("Family checks and alerts cleared (Pilot Study records preserved).", "info");
      } else {
        await deleteAllFamilyData(family);
        onToast?.("All family data deleted.", "info");
        onFamilyDeleted();
      }
    } catch (err) {
      onToast?.(err instanceof Error ? err.message : "Action failed.", "error");
    } finally {
      setBusyAction(null);
      setConfirmKind(null);
    }
  };

  const shareText = `Join our ScamShield family circle to protect ${family.parentName}. Use code ${family.familyCode} or open: ${window.location.origin}/?pair=${family.familyCode}`;

  return (
    <div className="max-w-4xl mx-auto px-4 py-6 pb-28 space-y-8 ss-enter">
      <div className="flex items-center gap-3">
        <SettingsIcon className="w-7 h-7 text-[var(--ss-accent)]" />
        <h1 className="font-display text-2xl sm:text-3xl font-bold ss-gradient-text">
          Settings
        </h1>
      </div>

      {/* Voice Language, Region & Text Size */}
      <section className="ss-card p-6 space-y-6">
        <div>
          <h2 className="font-display text-lg font-bold text-[var(--ss-text)]">
            Voice language for parent
          </h2>
          <p className="text-sm text-[var(--ss-text-2)] mt-1 mb-3">
            The entire interface remains in English. Only spoken output (Voice Assistant, Live Call Guard warnings, and verdict read-aloud) uses this language.
          </p>
          <div className="flex flex-wrap gap-2">
            {(["en", "ta", "hi"] as const).map((code) => (
              <button
                key={code}
                type="button"
                onClick={() => {
                  onLanguageChange(code);
                  void updateFamilyLanguage(family.id, code);
                  onToast?.(`Spoken voice language set to ${t.voiceLanguageLabels[code]}`, "success");
                }}
                className={`min-h-[44px] px-5 text-sm font-bold ${
                  language === code ? "ss-btn-primary" : "ss-btn-ghost"
                }`}
              >
                {t.voiceLanguageLabels[code]}
              </button>
            ))}
          </div>
        </div>

        <div className="pt-5 border-t border-[var(--ss-border)]">
          <h2 className="font-display text-lg font-bold text-[var(--ss-text)]">
            Region
          </h2>
          <p className="text-sm text-[var(--ss-text-2)] mt-1 mb-3">
            Select your family's region to match emergency reporting links and cybercrime report draft formats.
          </p>
          <div className="flex flex-wrap gap-2">
            {(["IN", "US"] as AppRegion[]).map((code) => {
              const activeRegion = getRegionConfig(family.region).code;
              const cfg = REGION_CONFIG[code];
              return (
                <button
                  key={code}
                  type="button"
                  onClick={() => {
                    void updateFamilyRegion(family.id, code);
                    onToast?.(
                      `Region set to ${cfg.label} (${cfg.reportPortalName})`,
                      "success"
                    );
                  }}
                  className={`min-h-[44px] px-5 text-sm font-bold ${
                    activeRegion === code ? "ss-btn-primary" : "ss-btn-ghost"
                  }`}
                >
                  {cfg.label}
                </button>
              );
            })}
          </div>
          <p className="text-xs text-[var(--ss-text-2)] mt-2.5">
            Active reporting:{" "}
            <span className="text-[var(--ss-accent)] font-semibold">
              {getRegionConfig(family.region).code === "US"
                ? "Report to the FTC (reportfraud.ftc.gov) & FTC fraud report drafts"
                : "1930 Cyber Helpline & cybercrime.gov.in report drafts"}
            </span>
          </p>
        </div>

        <div className="pt-5 border-t border-[var(--ss-border)]">
          <div className="flex items-center gap-2">
            <Type className="w-5 h-5 text-[var(--ss-accent)]" />
            <h2 className="font-display text-lg font-bold text-[var(--ss-text)]">
              Text size
            </h2>
          </div>
          <p className="text-sm text-[var(--ss-text-2)] mt-1 mb-3">
            Adjust reading size on this device. Parent screens default to Large for easier reading.
          </p>
          <div className="flex flex-wrap gap-2" role="group" aria-label="Text size">
            {TEXT_SIZE_OPTIONS.map((opt) => (
              <button
                key={opt.id}
                type="button"
                aria-pressed={textSize === opt.id}
                onClick={() => {
                  onTextSizeChange(opt.id);
                  onToast?.(`Text size set to ${opt.label}`, "success");
                }}
                className={`min-h-[44px] px-5 text-sm font-bold ${
                  textSize === opt.id ? "ss-btn-primary" : "ss-btn-ghost"
                }`}
              >
                <span>{opt.label}</span>
                <span className="font-mono text-xs opacity-80">{opt.scale}</span>
              </button>
            ))}
          </div>
        </div>
      </section>

      {/* Family Pairing & QR Code */}
      <section className="ss-card p-6 space-y-5">
        <h2 className="font-display text-lg font-bold text-[var(--ss-text)]">
          Family pairing
        </h2>
        <div className="grid sm:grid-cols-3 gap-4 items-center">
          <div className="sm:col-span-2 space-y-3">
            <div className="p-4 ss-card-subtle">
              <p className="text-xs font-semibold text-[var(--ss-text-2)]">6-digit family code</p>
              <p className="font-mono text-3xl font-bold text-[var(--ss-accent)] tracking-[0.2em] mt-1 tabular-nums">
                {family.familyCode}
              </p>
              <div className="flex flex-wrap gap-2 mt-3">
                <button
                  type="button"
                  onClick={() => void handleCopyCode()}
                  className="ss-btn-ghost min-h-[40px] px-3.5 text-xs"
                >
                  {copied ? (
                    <Check className="w-3.5 h-3.5 text-[var(--ss-safe)]" />
                  ) : (
                    <Copy className="w-3.5 h-3.5" />
                  )}
                  <span>{copied ? "Copied" : "Copy"}</span>
                </button>
                <a
                  href={`https://wa.me/?text=${encodeURIComponent(shareText)}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="ss-btn-safe min-h-[40px] px-3.5 text-xs"
                >
                  <Share2 className="w-3.5 h-3.5" />
                  <span>Share via WhatsApp</span>
                </a>
              </div>
            </div>

            <div className="p-4 ss-card-subtle text-sm">
              <p className="text-[var(--ss-text-2)]">Protected parent & guardian</p>
              <p className="text-base font-bold text-[var(--ss-text)] mt-1">
                {family.parentName} · {family.guardianName} ({family.guardianPhone})
              </p>
            </div>
          </div>

          {qrDataUrl && (
            <div className="flex flex-col items-center justify-center p-3 ss-card-subtle">
              <img
                src={qrDataUrl}
                alt={`QR code for family code ${family.familyCode}`}
                className="w-36 h-36 rounded-lg bg-[#FFFFFF] p-1.5"
              />
              <p className="text-xs text-[var(--ss-text-2)] mt-2">Scan to pair guardian</p>
            </div>
          )}
        </div>
      </section>

      {/* Pilot Study Logger */}
      <section className="ss-card p-6 space-y-5">
        <div className="flex items-center gap-2.5">
          <ClipboardList className="w-6 h-6 text-[var(--ss-accent)]" />
          <div>
            <h2 className="font-display text-xl font-bold text-[var(--ss-text)]">
              Pilot Study Recorder (
              <span className="font-mono tabular-nums">{pilotStudies.length}</span> logged)
            </h2>
            <p className="text-sm text-[var(--ss-text-2)]">
              Log real user tests (first name only). Saved permanently to Firestore for Impact.
            </p>
          </div>
        </div>

        <form onSubmit={handleSavePilot} className="grid sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-sm font-semibold text-[var(--ss-text)] mb-1.5">
              Tester first name only
            </label>
            <input
              type="text"
              value={testerFirstName}
              onChange={(e) => setTesterFirstName(e.target.value)}
              required
              placeholder="e.g. Lakshmi"
              className="ss-input min-h-[44px] px-3 text-sm"
            />
          </div>

          <div>
            <label className="block text-sm font-semibold text-[var(--ss-text)] mb-1.5">
              Age group
            </label>
            <select
              value={ageGroup}
              onChange={(e) => setAgeGroup(e.target.value as typeof ageGroup)}
              className="ss-input min-h-[44px] px-3 text-sm"
            >
              <option value="50-59">50-59</option>
              <option value="60-69">60-69</option>
              <option value="70-79">70-79</option>
              <option value="80+">80+</option>
            </select>
          </div>

          <div>
            <label className="block text-sm font-semibold text-[var(--ss-text)] mb-1.5">
              Voice language tested
            </label>
            <select
              value={pilotLang}
              onChange={(e) => setPilotLang(e.target.value as AppLanguage)}
              className="ss-input min-h-[44px] px-3 text-sm"
            >
              <option value="en">English</option>
              <option value="ta">Tamil</option>
              <option value="hi">Hindi</option>
            </select>
          </div>

          <div>
            <label className="block text-sm font-semibold text-[var(--ss-text)] mb-1.5">
              Time taken (seconds)
            </label>
            <input
              type="number"
              min={1}
              max={3600}
              value={timeTakenSec}
              onChange={(e) => setTimeTakenSec(e.target.value)}
              required
              placeholder="Seconds"
              className="ss-input min-h-[44px] px-3 text-sm font-mono"
            />
          </div>

          <div className="sm:col-span-2">
            <label className="block text-sm font-semibold text-[var(--ss-text)] mb-1.5">
              Test messages checked
            </label>
            <input
              type="text"
              value={messagesChecked}
              onChange={(e) => setMessagesChecked(e.target.value)}
              required
              placeholder="e.g. Fake 300% WhatsApp stock tip + digital arrest call"
              className="ss-input min-h-[44px] px-3 text-sm"
            />
          </div>

          <div className="sm:col-span-2">
            <label className="flex items-center gap-2.5 text-sm font-semibold text-[var(--ss-text)] cursor-pointer">
              <input
                type="checkbox"
                checked={identifiedScam}
                onChange={(e) => setIdentifiedScam(e.target.checked)}
                className="w-4 h-4 accent-[#22D39A]"
              />
              <span>Tester correctly identified the scam using ScamShield</span>
            </label>
          </div>

          <div className="sm:col-span-2">
            <label className="block text-sm font-semibold text-[var(--ss-text)] mb-1.5">
              Short quote
            </label>
            <textarea
              rows={2}
              value={quote}
              onChange={(e) => setQuote(e.target.value)}
              required
              placeholder="What did the tester say?"
              className="ss-input p-3 text-sm"
            />
          </div>

          <div className="sm:col-span-2 flex items-center justify-between gap-4">
            <button
              type="submit"
              disabled={pilotSaving}
              className="ss-btn-primary px-6 text-sm"
            >
              {pilotSaving ? "Saving..." : "Record Pilot Test"}
            </button>
            {pilotMsg && (
              <span className="text-sm font-semibold text-[var(--ss-safe)]">
                {pilotMsg}
              </span>
            )}
          </div>
        </form>
      </section>

      {/* Demo Controls & Privacy */}
      <section className="ss-card p-6 space-y-4">
        <h2 className="font-display text-lg font-bold text-[var(--ss-text)]">
          Privacy & Data Controls
        </h2>
        <p className="text-sm text-[var(--ss-text-2)]">
          We never store call audio. “Reset demo family” clears only this family's checks and alerts while preserving Pilot Study records.
        </p>

        <div className="flex flex-wrap gap-3">
          <button
            type="button"
            disabled={busyAction !== null}
            onClick={() => setConfirmKind("reset")}
            className="ss-btn-ghost px-5 text-sm"
          >
            <RotateCcw className="w-4 h-4" />
            <span>Reset demo family</span>
          </button>

          <button
            type="button"
            disabled={busyAction !== null}
            onClick={() => setConfirmKind("delete")}
            className="ss-btn-danger px-5 text-sm"
          >
            <Trash2 className="w-4 h-4" />
            <span>Delete my data</span>
          </button>
        </div>
      </section>

      <ConfirmDialog
        open={confirmKind !== null}
        title={confirmKind === "delete" ? "Delete all family data?" : "Reset family checks & alerts?"}
        description={
          confirmKind === "delete"
            ? "This permanently deletes your family profile, pairing code, checks, and alerts from Firestore."
            : "This clears all checks, alerts, and weekly summaries for this family while keeping Pilot Study records."
        }
        confirmLabel={confirmKind === "delete" ? "Delete everything" : "Reset family data"}
        destructive={confirmKind === "delete"}
        busy={busyAction !== null}
        onCancel={() => setConfirmKind(null)}
        onConfirm={() => void handleConfirmAction()}
      />
    </div>
  );
};
