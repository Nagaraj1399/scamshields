import React, { useEffect, useRef, useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  ExternalLink,
  FileVideo,
  Image as ImageIcon,
  Loader2,
  Mic,
  Microscope,
  PhoneCall,
  SearchCheck,
  ShieldAlert,
  ShieldCheck,
  ThumbsDown,
  ThumbsUp,
  Volume2,
  VolumeX,
  X,
} from "lucide-react";
import {
  formatRegionAmount,
  getRegionConfig,
  type AppLanguage,
} from "../../shared/constants.ts";
import type {
  CheckAnalysisResult,
  FamilyDoc,
  LinkXrayResult,
  ResearchReportResult,
  ScamCheckDoc,
  VideoCheckResult,
} from "../../shared/types.ts";
import { getStrings } from "../i18n/translations.ts";
import {
  createGuardianAlert,
  lookupPatternMemory,
  saveCheckAndMaybeAlert,
  saveLinkXrayToCheck,
  saveResearchToCheck,
  submitParentFeedback,
  triggerUrgentSentMoney,
  updateParentLiveState,
} from "../services/firestoreService.ts";
import {
  compressImageToBase64,
  fetchWithRetry,
  fileToBase64,
  speakWithGeminiTTS,
  stopSpokenAudio,
} from "../utils/media.ts";
import { VoiceInputButton } from "./VoiceInputButton.tsx";
import { WhyScamShieldDecided } from "./WhyScamShieldDecided.tsx";

interface CheckScreenProps {
  family: FamilyDoc;
  language: AppLanguage;
  prefillText?: string;
  autoRun?: boolean;
  onTriggerPauseAlert?: (alertId: string) => void;
  onToast?: (text: string, tone?: "success" | "error" | "info") => void;
}

export const CheckScreen: React.FC<CheckScreenProps> = ({
  family,
  language,
  prefillText = "",
  autoRun = false,
  onTriggerPauseAlert,
  onToast,
}) => {
  const t = getStrings(language);
  const [textInput, setTextInput] = useState(prefillText);
  const [imagesData, setImagesData] = useState<
    Array<{
      base64: string;
      mimeType: string;
      name: string;
      sizeKb: number;
    }>
  >([]);
  const [audioData, setAudioData] = useState<{
    base64: string;
    mimeType: string;
    name: string;
  } | null>(null);
  const [uploadProgress, setUploadProgress] = useState<number>(0);

  const [loading, setLoading] = useState(false);
  const [loadingStage, setLoadingStage] = useState<"triaging" | "careful">("triaging");
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [analysis, setAnalysis] = useState<CheckAnalysisResult | null>(null);
  const [savedCheckId, setSavedCheckId] = useState<string | null>(null);
  const [patternMatchCount, setPatternMatchCount] = useState(0);
  const [isSpeaking, setIsSpeaking] = useState(false);

  const [helpfulVote, setHelpfulVote] = useState<"up" | "down" | "">("");
  const [scamVote, setScamVote] = useState<"yes" | "no" | "unsure" | "">("");
  const [showUrgentSteps, setShowUrgentSteps] = useState(false);

  const [linkXrayLoading, setLinkXrayLoading] = useState(false);
  const [linkXrayError, setLinkXrayError] = useState<string | null>(null);
  const [linkXray, setLinkXray] = useState<LinkXrayResult | null>(null);
  const [sandboxResults, setSandboxResults] = useState<LinkXrayResult[]>([]);
  const [xrayScreenshotFailed, setXrayScreenshotFailed] = useState(false);

  const [videoFileUrl, setVideoFileUrl] = useState<string | null>(null);
  const [videoLoading, setVideoLoading] = useState(false);
  const [videoError, setVideoError] = useState<string | null>(null);
  const [videoResult, setVideoResult] = useState<VideoCheckResult | null>(null);
  const [videoAnalysis, setVideoAnalysis] = useState<CheckAnalysisResult | null>(null);
  const videoElRef = useRef<HTMLVideoElement | null>(null);

  const [researchLoading, setResearchLoading] = useState(false);
  const [researchThoughts, setResearchThoughts] = useState<string[]>([]);
  const [researchError, setResearchError] = useState<string | null>(null);
  const [researchReport, setResearchReport] = useState<ResearchReportResult | null>(null);

  useEffect(() => {
    if (prefillText) {
      setTextInput(prefillText);
      if (autoRun) {
        void runCheck(prefillText);
      }
    }
    return () => {
      stopSpokenAudio();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [prefillText]);

  const handleImagePick = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files ?? []);
    if (files.length === 0) return;
    setErrorMsg(null);
    const remainingSlots = Math.max(0, 5 - imagesData.length);
    const selected = files.slice(0, remainingSlots || 5);
    try {
      const compressedList = await Promise.all(
        selected.map(async (file, idx) => {
          const compressed = await compressImageToBase64(
            file,
            1280,
            0.78,
            idx === 0 ? setUploadProgress : undefined
          );
          return {
            base64: compressed.base64,
            mimeType: compressed.mimeType,
            name: file.name,
            sizeKb: compressed.sizeKb,
          };
        })
      );
      setImagesData((prev) =>
        remainingSlots > 0 ? [...prev, ...compressedList].slice(0, 5) : compressedList.slice(0, 5)
      );
      onToast?.(
        compressedList.length > 1
          ? `${compressedList.length} screenshots compressed and ready for parallel check`
          : "Screenshot compressed and ready to check",
        "info"
      );
    } catch {
      setErrorMsg(t.errorBody);
    } finally {
      e.target.value = "";
      setTimeout(() => setUploadProgress(0), 600);
    }
  };

  const handleAudioPick = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setErrorMsg(null);
    try {
      const res = await fileToBase64(file);
      setAudioData({ base64: res.base64, mimeType: res.mimeType, name: file.name });
      onToast?.("Audio attached and ready to check", "info");
    } catch {
      setErrorMsg(t.errorBody);
    }
  };

  const handleSpeakVerdict = async (res: CheckAnalysisResult) => {
    if (isSpeaking) {
      stopSpokenAudio();
      setIsSpeaking(false);
      return;
    }
    setIsSpeaking(true);
    try {
      const prefix =
        res.verdict === "SCAM"
          ? t.verdictScam
          : res.verdict === "SUSPICIOUS"
            ? t.verdictSuspicious
            : t.verdictSafe;
      const speechText = `${prefix}. ${res.reasonLocal} ${res.whatToDoLocal} ${res.rememberTipLocal}`;
      await speakWithGeminiTTS(speechText, language);
    } catch {
      // Allow UI to continue cleanly if audio autoplay blocked
    } finally {
      setIsSpeaking(false);
    }
  };

  const runCheck = async (overrideText?: string) => {
    const txt = (overrideText ?? textInput).trim();
    if (!txt && imagesData.length === 0 && !audioData) {
      setErrorMsg("Please paste a message, link, screenshot, or call audio to check.");
      return;
    }

    setErrorMsg(null);
    setLoading(true);
    setLoadingStage("triaging");
    setAnalysis(null);
    setSavedCheckId(null);
    setLinkXray(null);
    setSandboxResults([]);
    setLinkXrayError(null);
    setResearchReport(null);
    setResearchError(null);
    setShowUrgentSteps(false);
    setHelpfulVote("");
    setScamVote("");

    const carefulTimer = setTimeout(() => setLoadingStage("careful"), 1500);

    try {
      const rawPhones = txt.match(/(?:\+?91[\s-]?)?[6-9]\d{9}/g) ?? [];
      const rawLinks = txt.match(/https?:\/\/[^\s]+/gi) ?? [];
      const rawUpis = txt.match(/[a-zA-Z0-9._-]+@[a-zA-Z]{2,}/g) ?? [];

      const preMatch = await lookupPatternMemory({
        phones: rawPhones,
        links: rawLinks,
        upis: rawUpis,
        apps: [],
      });

      const resp = await fetchWithRetry(
        "/api/check",
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            text: txt,
            imageBase64: imagesData[0]?.base64,
            imageMimeType: imagesData[0]?.mimeType,
            images: imagesData.map((img) => ({
              base64: img.base64,
              mimeType: img.mimeType,
              name: img.name,
            })),
            audioBase64: audioData?.base64,
            audioMimeType: audioData?.mimeType,
            language,
            patternMatchesCount: preMatch.totalReports,
          }),
        },
        1
      );

      const data = (await resp.json()) as CheckAnalysisResult & { error?: string };
      if (!resp.ok) {
        throw new Error(data.error || t.errorBody);
      }

      const fullMatch = await lookupPatternMemory({
        phones: data.extracted.phone_numbers,
        upis: data.extracted.upi_ids,
        links: data.extracted.links,
        apps: data.extracted.app_or_company_names,
      });

      setPatternMatchCount(fullMatch.totalReports);
      setAnalysis(data);
      if (data.sandboxResults && data.sandboxResults.length > 0) {
        setSandboxResults(data.sandboxResults);
        setLinkXray(
          data.sandboxResults.find((r) => r.verdict === "SCAM") ??
            data.sandboxResults.find((r) => r.verdict === "SUSPICIOUS") ??
            data.sandboxResults[0]
        );
        setXrayScreenshotFailed(false);
      }

      const sourceType =
        imagesData.length > 0 ? "screenshot" : audioData ? "audio" : prefillText ? "share" : "text";
      const { checkId, alertId } = await saveCheckAndMaybeAlert({
        family,
        sourceType,
        language,
        analysis: data,
        patternMatchesCount: fullMatch.totalReports,
      });
      setSavedCheckId(checkId);
      if (alertId) {
        onToast?.(`Alert sent to ${family.guardianName}`, "info");
        if (data.pauseBeforePay) {
          onTriggerPauseAlert?.(alertId);
        } else if (data.verdict === "SCAM") {
          void updateParentLiveState(family.id, {
            phase: "warning",
            alertId,
            scamType: data.scamType,
            asksFor: data.asksFor,
            caption: data.extracted.original_text.slice(0, 400),
          });
        }
      }

      void handleSpeakVerdict(data);

      const entityCandidate =
        data.extracted.app_or_company_names[0] ||
        (data.scamType === "fake_investment_tips" ? data.extracted.english_text.slice(0, 120) : "");
      if (data.scamType === "fake_investment_tips" || data.extracted.app_or_company_names.length > 0) {
        void startInvestmentResearch(entityCandidate, data.extracted.english_text, checkId);
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : t.errorBody);
    } finally {
      clearTimeout(carefulTimer);
      setLoading(false);
    }
  };

  const inspectLinkInSandbox = async (urlToInspect: string) => {
    setLinkXrayLoading(true);
    setLinkXrayError(null);
    try {
      const resp = await fetchWithRetry(
        "/api/sandbox-inspect",
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ url: urlToInspect, language }),
        },
        1
      );
      const data = (await resp.json()) as LinkXrayResult & { unavailable?: boolean; error?: string };
      if (!resp.ok) {
        throw new Error(data.unavailable ? "Feature unavailable — retry" : data.error || "Feature unavailable — retry");
      }
      setLinkXray(data);
      setSandboxResults((prev) => {
        const filtered = prev.filter((item) => item.url !== data.url);
        return [...filtered, data];
      });
      setXrayScreenshotFailed(false);
      if (savedCheckId) {
        await saveLinkXrayToCheck(family.id, savedCheckId, data);
      }
      if (
        data.verdict !== "SAFE" &&
        (data.asksLoginOrOtp || data.downloadsApk || data.requestsPayment)
      ) {
        const asksFor = data.asksLoginOrOtp
          ? "otp_or_pin"
          : data.downloadsApk
            ? "remote_access_app"
            : "money_transfer";
        const nowIso = new Date().toISOString();
        const pauseAlertId = await createGuardianAlert({
          family,
          checkId: savedCheckId || "",
          urgent: true,
          verdict: data.verdict === "SCAM" ? "SCAM" : "SUSPICIOUS",
          scamType: analysis?.scamType || "other",
          asksFor,
          pauseBeforePay: true,
          pauseTimeline: [
            {
              step: "detected",
              label: `Link X-Ray flagged ${data.verdict} (${data.finalUrl})`,
              atIso: nowIso,
              actor: "ScamShield",
            },
            {
              step: "paused",
              label: `Pause before pay activated — waiting for ${family.guardianName}`,
              atIso: nowIso,
              actor: family.parentName,
            },
          ],
          maskedEntities: data.finalUrl,
          amountInr: analysis?.extracted.amount_inr || 0,
          evidenceQuote: `${data.summaryLocal} (${data.finalUrl})`,
          sourceType: "check",
          decisionDetails: analysis
            ? {
                decisionLatencyMs: analysis.decisionLatencyMs,
                triageMode: analysis.triageMode,
                escalatedToNeon: analysis.escalatedToNeon,
                reasonLocal: analysis.reasonLocal,
                whyDetails: analysis.whyDetails,
              }
            : undefined,
        });
        onTriggerPauseAlert?.(pauseAlertId);
      }
    } catch (err) {
      setLinkXrayError(err instanceof Error ? err.message : "Feature unavailable — retry");
    } finally {
      setLinkXrayLoading(false);
    }
  };

  const startInvestmentResearch = async (entityName: string, context: string, checkIdOverride?: string) => {
    if (!entityName) return;
    setResearchLoading(true);
    setResearchError(null);
    setResearchThoughts([]);
    try {
      const startResp = await fetchWithRetry(
        "/api/research-start",
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            entityName,
            context,
            language,
            region: getRegionConfig(family.region).code,
          }),
        },
        1
      );
      const startData = (await startResp.json()) as {
        interactionId?: string;
        unavailable?: boolean;
        error?: string;
      };
      if (!startResp.ok || !startData.interactionId) {
        throw new Error(startData.unavailable ? "Feature unavailable — retry" : startData.error || "Feature unavailable — retry");
      }

      const interactionId = startData.interactionId;
      for (let i = 0; i < 40; i++) {
        await new Promise((r) => setTimeout(r, 4000));
        const pollResp = await fetchWithRetry(
          `/api/research-status/${encodeURIComponent(interactionId)}?lang=${language}&entity=${encodeURIComponent(entityName)}`,
          { method: "GET" },
          0
        );
        const pollData = (await pollResp.json()) as {
          status?: string;
          thoughts?: string[];
          report?: ResearchReportResult;
          unavailable?: boolean;
          error?: string;
        };
        if (!pollResp.ok || pollData.unavailable) {
          throw new Error(pollData.error || "Feature unavailable — retry");
        }
        if (pollData.thoughts) {
          setResearchThoughts(pollData.thoughts);
        }
        if (pollData.status === "completed" && pollData.report) {
          setResearchReport(pollData.report);
          const targetCheckId = checkIdOverride || savedCheckId;
          if (targetCheckId) {
            await saveResearchToCheck(family.id, targetCheckId, pollData.report);
          }
          setResearchLoading(false);
          return;
        }
      }
      throw new Error("Feature unavailable — retry");
    } catch (err) {
      setResearchError(err instanceof Error ? err.message : "Feature unavailable — retry");
      setResearchLoading(false);
    }
  };

  const handleVideoPick = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setVideoError(null);
    setVideoResult(null);
    setVideoAnalysis(null);
    const localUrl = URL.createObjectURL(file);
    setVideoFileUrl(localUrl);
    setVideoLoading(true);

    try {
      const form = new FormData();
      form.append("video", file);
      form.append("language", language);

      const resp = await fetchWithRetry(
        "/api/video-check",
        {
          method: "POST",
          body: form,
        },
        0
      );
      const data = (await resp.json()) as VideoCheckResult & {
        analysis?: CheckAnalysisResult;
        error?: string;
      };
      if (!resp.ok || !data.analysis) {
        throw new Error(data.error || "Video check failed — retry");
      }
      setVideoResult(data);
      setVideoAnalysis({
        ...data.analysis,
        verdict: data.overallVerdict,
        escalatedToNeon: true,
      });

      const videoShouldPause =
        data.overallVerdict !== "SAFE" && Boolean(data.analysis.pauseBeforePay);
      const { alertId } = await saveCheckAndMaybeAlert({
        family,
        sourceType: "video",
        language,
        analysis: {
          ...data.analysis,
          extracted: {
            ...data.analysis.extracted,
            original_text: `Video call check: ${file.name} — ${data.analysis.extracted.original_text}`.slice(
              0,
              10000
            ),
          },
          verdict: data.overallVerdict,
          pauseBeforePay: videoShouldPause,
          escalatedToNeon: true,
        },
        patternMatchesCount: 0,
        videoFlags: data.flags,
      });
      if (videoShouldPause && alertId) {
        onTriggerPauseAlert?.(alertId);
      }
    } catch (err) {
      setVideoError(err instanceof Error ? err.message : "Video check failed — retry");
    } finally {
      setVideoLoading(false);
    }
  };

  const handleUrgentSentMoney = async () => {
    setShowUrgentSteps(true);
    if (analysis && savedCheckId) {
      const checkStub: ScamCheckDoc = {
        id: savedCheckId,
        familyId: family.id,
        createdByUid: family.parentUid,
        parentUid: family.parentUid,
        guardianUid: family.guardianUid,
        sourceType: "text",
        language,
        originalText: analysis.extracted.original_text,
        englishText: analysis.extracted.english_text,
        detectedLanguage: analysis.extracted.detected_language,
        phoneNumbers: analysis.extracted.phone_numbers,
        upiIds: analysis.extracted.upi_ids,
        links: analysis.extracted.links,
        appOrCompanyNames: analysis.extracted.app_or_company_names,
        amountInr: analysis.extracted.amount_inr,
        verdict: analysis.verdict,
        scamType: analysis.scamType,
        asksFor: analysis.asksFor,
        pressureLevel: analysis.pressureLevel,
        isScamProb: analysis.isScamProb,
        scamTypeConfidence: analysis.scamTypeConfidence,
        pressureConfidence: analysis.pressureConfidence,
        asksForConfidence: analysis.asksForConfidence,
        decisionLatencyMs: analysis.decisionLatencyMs,
        triageMode: analysis.triageMode,
        escalatedToNeon: analysis.escalatedToNeon,
        reasonLocal: analysis.reasonLocal,
        whatToDoLocal: analysis.whatToDoLocal,
        rememberTipLocal: analysis.rememberTipLocal,
        patternMatchesCount: patternMatchCount,
        userHelpful: helpfulVote,
        userConfirmedScam: scamVote,
        guardianGroundTruth: "",
        urgentSentMoney: true,
        whyDetails: analysis.whyDetails,
      };
      await triggerUrgentSentMoney(family, checkStub);
      onToast?.(`Urgent money alert sent to ${family.guardianName}`, "error");
    }
  };

  const verdictStyle =
    analysis?.verdict === "SCAM"
      ? {
          bg: "bg-gradient-to-r from-[#D92D42] to-[#A61729] text-white shadow-[0_0_28px_rgba(255,77,94,0.38)]",
          border: "border-[var(--ss-scam)]/55 shadow-[0_0_32px_rgba(255,77,94,0.18)]",
          label: t.verdictScam,
          Icon: ShieldAlert,
        }
      : analysis?.verdict === "SUSPICIOUS"
        ? {
            bg: "bg-gradient-to-r from-[#FFB020] to-[#E08E00] text-[#03040A] shadow-[0_0_28px_rgba(255,176,32,0.34)]",
            border: "border-[var(--ss-warn)]/55 shadow-[0_0_32px_rgba(255,176,32,0.15)]",
            label: t.verdictSuspicious,
            Icon: AlertTriangle,
          }
        : {
            bg: "bg-gradient-to-r from-[#22D39A] to-[#12B882] text-[#03040A] shadow-[0_0_28px_rgba(34,211,154,0.34)]",
            border: "border-[var(--ss-safe)]/55 shadow-[0_0_32px_rgba(34,211,154,0.15)]",
            label: t.verdictSafe,
            Icon: CheckCircle2,
          };

  return (
    <div className="max-w-3xl mx-auto px-4 py-6 pb-28 space-y-6 ss-enter">
      <div className="flex items-center justify-between gap-3">
        <h1 className="font-display text-2xl sm:text-3xl font-bold ss-gradient-text">
          {t.checkThisBtn}
        </h1>
        <VoiceInputButton
          compact
          language={language}
          onTranscript={(spoken) => {
            setTextInput(spoken);
            void runCheck(spoken);
          }}
        />
      </div>

      {/* Input Card */}
      <div className="ss-card p-5 sm:p-6 space-y-4">
        <textarea
          rows={4}
          value={textInput}
          onChange={(e) => setTextInput(e.target.value)}
          placeholder={t.checkPlaceholder}
          aria-label="Message, link, or phone number to check"
          className="ss-input p-4 text-xl"
        />

        {uploadProgress > 0 && (
          <div className="w-full bg-[var(--ss-surface-2)] rounded-full h-2.5 overflow-hidden border border-[var(--ss-border)]">
            <div
              className="bg-[var(--ss-primary)] h-full transition-all shadow-[0_0_12px_#2F5BFF]"
              style={{ width: `${uploadProgress}%` }}
            />
          </div>
        )}

        {(imagesData.length > 0 || audioData) && (
          <div className="flex flex-wrap gap-2 text-sm">
            {imagesData.map((img, idx) => (
              <span
                key={`${img.name}-${idx}`}
                className="ss-chip"
              >
                <span>
                  {img.name} ({img.sizeKb} KB)
                </span>
                <button
                  type="button"
                  aria-label={`Remove ${img.name}`}
                  onClick={() => setImagesData((prev) => prev.filter((_, i) => i !== idx))}
                  className="text-[var(--ss-text-2)] hover:text-[var(--ss-scam)] p-0.5"
                >
                  <X className="w-4 h-4" />
                </button>
              </span>
            ))}
            {audioData && (
              <span className="ss-chip">
                <span>Audio: {audioData.name}</span>
                <button
                  type="button"
                  aria-label="Remove audio"
                  onClick={() => setAudioData(null)}
                  className="text-[var(--ss-text-2)] hover:text-[var(--ss-scam)] p-0.5"
                >
                  <X className="w-4 h-4" />
                </button>
              </span>
            )}
          </div>
        )}

        {(() => {
          const linkMatches = textInput.match(/https?:\/\/[^\s<>()"']+/gi) ?? [];
          const uniqueLinkCount = new Set(linkMatches.map((u) => u.trim())).size;
          const nonUrlLen = textInput
            .replace(/https?:\/\/[^\s<>()"']+/gi, " ")
            .replace(/\s+/g, " ")
            .trim().length;
          const totalItems =
            (nonUrlLen >= 8 ? 1 : 0) +
            uniqueLinkCount +
            imagesData.length +
            (audioData ? 1 : 0);
          if (totalItems < 2) return null;
          return (
            <p className="text-xs font-semibold text-[var(--ss-accent)]">
              {totalItems} items detected — ScamShield will inspect each item in parallel.
            </p>
          );
        })()}

        <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
          <label className="min-h-[56px] px-4 rounded-xl border border-[var(--ss-border)] bg-[var(--ss-surface-2)] hover:border-[var(--ss-accent)]/45 flex items-center justify-center gap-2 text-base font-semibold text-[var(--ss-text)] cursor-pointer transition-colors">
            <ImageIcon className="w-5 h-5 text-[var(--ss-accent)] shrink-0" />
            <span>
              {imagesData.length > 0
                ? `${t.uploadScreenshot} (${imagesData.length}/5)`
                : t.uploadScreenshot}
            </span>
            <input
              type="file"
              accept="image/*"
              multiple
              onChange={handleImagePick}
              className="hidden"
            />
          </label>

          <label className="min-h-[56px] px-4 rounded-xl border border-[var(--ss-border)] bg-[var(--ss-surface-2)] hover:border-[var(--ss-accent)]/45 flex items-center justify-center gap-2 text-base font-semibold text-[var(--ss-text)] cursor-pointer transition-colors">
            <Mic className="w-5 h-5 text-[var(--ss-accent)] shrink-0" />
            <span>{t.uploadAudio}</span>
            <input type="file" accept="audio/*" onChange={handleAudioPick} className="hidden" />
          </label>

          <label className="col-span-2 sm:col-span-1 min-h-[56px] px-4 rounded-xl border border-[var(--ss-border)] bg-[var(--ss-surface-2)] hover:border-[var(--ss-scam)]/50 flex items-center justify-center gap-2 text-base font-semibold text-[var(--ss-text)] cursor-pointer transition-colors">
            <FileVideo className="w-5 h-5 text-[var(--ss-scam)] shrink-0" />
            <span>{t.videoCheckBtn}</span>
            <input type="file" accept="video/*" onChange={handleVideoPick} className="hidden" />
          </label>
        </div>

        <button
          type="button"
          onClick={() => void runCheck()}
          disabled={loading}
          className="w-full min-h-[64px] ss-btn-primary text-xl"
        >
          {loading ? (
            <>
              <Loader2 className="w-6 h-6 animate-spin" />
              <span>{loadingStage === "careful" ? t.checkingCarefully : t.checkingCarefully}</span>
            </>
          ) : (
            <>
              <ShieldAlert className="w-6 h-6" />
              <span>{t.checkNow}</span>
            </>
          )}
        </button>
      </div>

      {/* Loading Skeleton */}
      {loading && (
        <div className="ss-card p-6 space-y-4 animate-pulse">
          <div className="h-10 bg-[#1D2246] rounded-xl w-2/3" />
          <div className="h-6 bg-[#13162F] rounded-lg w-full" />
          <div className="h-6 bg-[#13162F] rounded-lg w-5/6" />
        </div>
      )}

      {/* Error Card with Retry */}
      {errorMsg && (
        <div
          role="alert"
          className="ss-card border-[var(--ss-scam)]/50 p-6 space-y-4"
        >
          <h2 className="font-display text-xl font-bold text-[#FF7A87]">{t.errorTitle}</h2>
          <p className="text-lg text-[var(--ss-text)]">{t.errorBody}</p>
          <p className="text-sm text-[var(--ss-text-2)]">{errorMsg}</p>
          <button
            type="button"
            onClick={() => void runCheck()}
            className="ss-btn-danger min-h-[52px] px-6 text-lg"
          >
            {t.retry}
          </button>
        </div>
      )}

      {/* Giant Verdict Card */}
      {analysis && (
        <div className={`ss-card border ${verdictStyle.border} p-6 sm:p-7 space-y-5 ss-enter`}>
          {/* Top Verdict Banner */}
          <div
            className={`${verdictStyle.bg} rounded-2xl p-5 flex items-center justify-between gap-4`}
          >
            <div className="flex items-center gap-3">
              <verdictStyle.Icon className="w-10 h-10 shrink-0" />
              <div>
                <p className="font-display text-2xl sm:text-3xl font-bold">
                  {verdictStyle.label}
                </p>
                <p className="text-base font-semibold opacity-90 mt-0.5">
                  {t.scamTypeLabels[analysis.scamType] || analysis.scamType}
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={() => void handleSpeakVerdict(analysis)}
              aria-label={isSpeaking ? t.stopReading : t.readAloud}
              className="min-h-[52px] px-4 rounded-xl bg-black/20 hover:bg-black/30 font-bold flex items-center gap-2 shrink-0"
            >
              {isSpeaking ? <VolumeX className="w-6 h-6" /> : <Volume2 className="w-6 h-6" />}
              <span className="hidden sm:inline">{isSpeaking ? t.stopReading : t.readAloud}</span>
            </button>
          </div>

          {/* Pattern Memory Alert */}
          {patternMatchCount > 0 && (
            <div className="rounded-2xl bg-[var(--ss-scam)]/20 border border-[var(--ss-scam)]/55 text-[#FFD7DC] px-5 py-3.5 text-lg font-bold flex items-center gap-2.5">
              <AlertTriangle className="w-6 h-6 text-[var(--ss-scam)] shrink-0" />
              <span>
                Reported in <span className="font-mono">{patternMatchCount}</span> earlier scam
                {patternMatchCount > 1 ? "s" : ""}
              </span>
            </div>
          )}

          {/* Metadata Line (· separators, latency & triage badge) */}
          <div className="flex flex-wrap items-center gap-2 text-xs font-semibold font-mono tabular-nums">
            <span className="ss-chip text-xs">Decision: {analysis.decisionLatencyMs} ms</span>
            <span className="ss-chip text-xs">
              {analysis.triageMode === "hydrogen" ? "triage: hydrogen" : "triage: decision-1"}
            </span>
            {analysis.escalatedToNeon && (
              <span className="ss-chip text-xs text-[var(--ss-accent)] border-[var(--ss-primary)]/45">
                Deep check: Gemini 4 Neon
              </span>
            )}
            {analysis.extracted.amount_inr > 0 && (
              <span className="ss-chip text-xs text-[#FF8A95] border-[var(--ss-scam)]/45">
                {formatRegionAmount(analysis.extracted.amount_inr, family.region)}
              </span>
            )}
          </div>

          {/* 2-line Reason + What to do + Remember Tip */}
          <div className="space-y-4 ss-card-subtle p-5">
            <p className="text-xl text-[var(--ss-text)] leading-relaxed font-medium">
              {analysis.reasonLocal}
            </p>
            <div className="pt-3 border-t border-[var(--ss-border)]">
              <p className="text-sm font-bold text-[var(--ss-accent)] mb-1">{t.whatToDo}</p>
              <p className="text-lg text-[var(--ss-text-2)] leading-relaxed">
                {analysis.whatToDoLocal}
              </p>
            </div>
            <div className="pt-3 border-t border-[var(--ss-border)]">
              <p className="text-sm font-bold text-[var(--ss-safe)] mb-1">
                {t.rememberThis}
              </p>
              <p className="text-lg font-semibold text-[var(--ss-text)]">
                {analysis.rememberTipLocal}
              </p>
            </div>
          </div>

          {/* One-tap Emergency on SCAM / SUSPICIOUS verdict */}
          {(analysis.verdict === "SCAM" || analysis.verdict === "SUSPICIOUS") && (() => {
            const regionCfg = getRegionConfig(family.region);
            return (
              <div className="grid sm:grid-cols-2 gap-3">
                <a
                  href={regionCfg.helplineHref}
                  target={regionCfg.helplineIsExternal ? "_blank" : undefined}
                  rel={regionCfg.helplineIsExternal ? "noopener noreferrer" : undefined}
                  className="min-h-[64px] px-5 ss-btn-danger text-xl"
                >
                  {regionCfg.helplineIsExternal ? (
                    <ExternalLink className="w-6 h-6 shrink-0" />
                  ) : (
                    <PhoneCall className="w-6 h-6 shrink-0" />
                  )}
                  <span>{regionCfg.helplineLabel}</span>
                </a>
                <a
                  href={`tel:${family.guardianPhone}`}
                  className="min-h-[64px] px-5 ss-btn-primary text-xl"
                >
                  <PhoneCall className="w-6 h-6 shrink-0" />
                  <span>
                    {t.callGuardian} ({family.guardianName})
                  </span>
                </a>
              </div>
            );
          })()}

          {/* Big "I already sent money" button */}
          <button
            type="button"
            onClick={() => void handleUrgentSentMoney()}
            className="w-full min-h-[60px] rounded-xl border-2 border-[var(--ss-scam)]/60 bg-[var(--ss-scam)]/10 hover:bg-[var(--ss-scam)]/20 text-[#FF8A95] text-xl font-bold transition-colors"
          >
            {t.sentMoneyBtn}
          </button>

          {showUrgentSteps && (
            <div className="ss-card border-[var(--ss-scam)]/60 bg-[#3A0C16]/85 text-[#F2F5FF] p-5 space-y-3">
              <p className="text-xl font-bold text-[#FF8A95]">{t.sentMoneyUrgentTitle}</p>
              {getRegionConfig(family.region).sentMoneySteps.map((step, i) => (
                <p key={i} className="text-lg leading-snug">
                  {step}
                </p>
              ))}
              <p className="text-sm font-semibold text-[var(--ss-safe)] pt-1 flex items-center gap-1.5">
                <ShieldCheck className="w-4 h-4 shrink-0" />
                <span>URGENT alert sent to {family.guardianName}</span>
              </p>
            </div>
          )}

          {/* Advanced Tool Triggers */}
          <div className="flex flex-wrap gap-3">
            {analysis.extracted.links.map((lnk, idx) => (
              <button
                key={idx}
                type="button"
                onClick={() => void inspectLinkInSandbox(lnk)}
                disabled={linkXrayLoading}
                className="min-h-[56px] px-5 ss-btn-primary text-lg"
              >
                {linkXrayLoading ? <Loader2 className="w-5 h-5 animate-spin" /> : <Microscope className="w-5 h-5" />}
                <span>
                  {t.inspectLinkBtn}: {lnk.slice(0, 28)}
                </span>
              </button>
            ))}

            {(analysis.scamType === "fake_investment_tips" || analysis.extracted.app_or_company_names.length > 0) &&
              !researchLoading &&
              !researchReport && (
                <button
                  type="button"
                  onClick={() =>
                    void startInvestmentResearch(
                      analysis.extracted.app_or_company_names[0] || analysis.extracted.english_text.slice(0, 100),
                      analysis.extracted.english_text
                    )
                  }
                  className="min-h-[56px] px-5 ss-btn-ghost text-lg"
                >
                  <SearchCheck className="w-5 h-5 text-[var(--ss-accent)]" />
                  <span>{t.researchBtn}</span>
                </button>
              )}
          </div>

          {/* Expandable "Why ScamShield decided" Panel */}
          <WhyScamShieldDecided
            audience="parent"
            language={language}
            scamType={analysis.scamType}
            asksFor={analysis.asksFor}
            decisionLatencyMs={analysis.decisionLatencyMs}
            triageMode={analysis.triageMode}
            escalatedToNeon={analysis.escalatedToNeon}
            reasonLocal={analysis.reasonLocal}
            whyDetails={analysis.whyDetails}
            linkXray={linkXray ?? undefined}
            sandboxResults={sandboxResults}
            researchReport={researchReport ?? undefined}
          />

          {/* Feedback Section */}
          <div className="ss-card-subtle p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <span className="text-lg font-semibold text-[var(--ss-text)]">
                {t.wasHelpful}
              </span>
              <div className="flex gap-2">
                <button
                  type="button"
                  aria-label="Helpful"
                  onClick={() => {
                    setHelpfulVote("up");
                    if (savedCheckId) {
                      void submitParentFeedback(family.id, savedCheckId, { userHelpful: "up" });
                      onToast?.("Thank you for your feedback", "success");
                    }
                  }}
                  className={`min-h-[48px] px-4 ${
                    helpfulVote === "up" ? "ss-btn-safe" : "ss-btn-ghost"
                  }`}
                >
                  <ThumbsUp className="w-5 h-5" />
                </button>
                <button
                  type="button"
                  aria-label="Not helpful"
                  onClick={() => {
                    setHelpfulVote("down");
                    if (savedCheckId) {
                      void submitParentFeedback(family.id, savedCheckId, { userHelpful: "down" });
                      onToast?.("Feedback recorded", "info");
                    }
                  }}
                  className={`min-h-[48px] px-4 ${
                    helpfulVote === "down" ? "ss-btn-danger" : "ss-btn-ghost"
                  }`}
                >
                  <ThumbsDown className="w-5 h-5" />
                </button>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-[var(--ss-border)]">
              <span className="text-lg font-semibold text-[var(--ss-text)]">
                {t.reallyScam}
              </span>
              <div className="flex gap-2">
                {(["yes", "no", "unsure"] as const).map((opt) => (
                  <button
                    key={opt}
                    type="button"
                    onClick={() => {
                      setScamVote(opt);
                      if (savedCheckId) {
                        void submitParentFeedback(family.id, savedCheckId, { userConfirmedScam: opt });
                        onToast?.("Thank you for confirming", "success");
                      }
                    }}
                    className={`min-h-[48px] px-4 text-base ${
                      scamVote === opt ? "ss-btn-primary" : "ss-btn-ghost"
                    }`}
                  >
                    {opt === "yes" ? t.yes : opt === "no" ? t.no : t.notSure}
                  </button>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Link X-Ray Result Card */}
      {linkXrayLoading && (
        <div className="ss-card border-[var(--ss-primary)]/40 p-6 flex items-center gap-3 text-lg font-semibold text-[var(--ss-accent)]">
          <Loader2 className="w-6 h-6 animate-spin text-[var(--ss-primary)]" />
          <span>Opening link inside isolated cloud sandbox — the parent's phone stays safe…</span>
        </div>
      )}
      {linkXrayError && (
        <div className="ss-card border-[var(--ss-warn)]/55 p-5 flex items-center justify-between gap-4">
          <span className="text-lg font-semibold text-[var(--ss-warn)]">{linkXrayError}</span>
          {analysis?.extracted.links[0] && (
            <button
              type="button"
              onClick={() => void inspectLinkInSandbox(analysis.extracted.links[0])}
              className="ss-btn-ghost min-h-[48px] px-4"
            >
              {t.retry}
            </button>
          )}
        </div>
      )}
      {linkXray && (
        <div className="ss-card p-6 space-y-4">
          <div className="flex items-center justify-between gap-3">
            <h3 className="font-display text-xl font-bold text-[var(--ss-text)] flex items-center gap-2">
              {linkXray.verdict === "SCAM" ? (
                <ShieldAlert className="w-6 h-6 text-[var(--ss-scam)]" />
              ) : linkXray.verdict === "SUSPICIOUS" ? (
                <AlertTriangle className="w-6 h-6 text-[var(--ss-warn)]" />
              ) : (
                <CheckCircle2 className="w-6 h-6 text-[var(--ss-safe)]" />
              )}
              <span>Link X-Ray · {linkXray.verdict}</span>
            </h3>
            <span className="ss-chip text-xs text-[var(--ss-accent)]">Sandboxed Inspection</span>
          </div>
          <p className="text-lg text-[var(--ss-text)]">{linkXray.summaryLocal}</p>
          <div className="grid sm:grid-cols-2 gap-3 text-sm ss-card-subtle p-4 text-[var(--ss-text)]">
            <div className="sm:col-span-2">
              <span className="text-[var(--ss-text-2)]">Final URL (not clickable for safety):</span>{" "}
              <code className="font-mono font-bold text-[var(--ss-accent)] break-all select-all">
                {linkXray.finalUrl}
              </code>
            </div>
            {linkXray.pageTitle && !/^(unknown|none|n\/a)$/i.test(linkXray.pageTitle.trim()) && (
              <div>
                <span className="text-[var(--ss-text-2)]">Page title:</span>{" "}
                <strong>{linkXray.pageTitle}</strong>
              </div>
            )}
            {linkXray.domainAge && !/^(unknown|unavailable|none|n\/a)$/i.test(linkXray.domainAge.trim()) && (
              <div>
                <span className="text-[var(--ss-text-2)]">Domain age:</span>{" "}
                <strong className="font-mono">{linkXray.domainAge}</strong>
              </div>
            )}
            <div>
              <span className="text-[var(--ss-text-2)]">Asks bank/UPI/OTP:</span>{" "}
              <strong className={linkXray.asksLoginOrOtp ? "text-[#FF7A87]" : "text-[var(--ss-safe)]"}>
                {linkXray.asksLoginOrOtp ? "YES (Risk)" : "No"}
              </strong>
            </div>
            <div>
              <span className="text-[var(--ss-text-2)]">Downloads APK/app:</span>{" "}
              <strong className={linkXray.downloadsApk ? "text-[#FF7A87]" : "text-[var(--ss-safe)]"}>
                {linkXray.downloadsApk ? "YES (Risk)" : "No"}
              </strong>
            </div>
            <div>
              <span className="text-[var(--ss-text-2)]">Requests payment:</span>{" "}
              <strong className={linkXray.requestsPayment ? "text-[#FF7A87]" : "text-[var(--ss-safe)]"}>
                {linkXray.requestsPayment ? "YES (Risk)" : "No"}
              </strong>
            </div>
            {linkXray.imitatedBrand && !/^(none|unknown|n\/a)$/i.test(linkXray.imitatedBrand.trim()) && (
              <div>
                <span className="text-[var(--ss-text-2)]">Imitated brand:</span>{" "}
                <strong className="text-[#FF7A87]">{linkXray.imitatedBrand}</strong>
              </div>
            )}
          </div>
          {linkXray.redirectChain.length > 0 && (
            <div className="text-sm text-[var(--ss-text-2)] break-all font-mono">
              <span className="font-sans font-semibold text-[var(--ss-text)]">Redirect chain:</span>{" "}
              {linkXray.redirectChain.join(" → ")}
            </div>
          )}
          {linkXray.screenshotUrl && !xrayScreenshotFailed && (
            <div className="space-y-1.5">
              <p className="text-xs font-bold text-[var(--ss-text-2)]">
                Landing page screenshot (captured inside isolated sandbox)
              </p>
              <div className="rounded-xl overflow-hidden border border-[var(--ss-border)] bg-[#03040A]">
                <img
                  src={linkXray.screenshotUrl}
                  alt="Sandboxed landing page preview"
                  loading="lazy"
                  onError={() => setXrayScreenshotFailed(true)}
                  className="w-full max-h-72 object-contain"
                />
              </div>
            </div>
          )}
        </div>
      )}

      {/* Investment Legitimacy Deep Research Card */}
      {researchLoading && (
        <div className="ss-card border-[var(--ss-primary)]/40 p-6 space-y-2">
          <div className="flex items-center gap-3 text-lg font-bold text-[var(--ss-accent)]">
            <Loader2 className="w-6 h-6 animate-spin text-[var(--ss-primary)]" />
            <span>Researching SEBI/RBI registration & fraud warnings…</span>
          </div>
          {researchThoughts.map((th, idx) => (
            <p key={idx} className="text-sm text-[var(--ss-text-2)]">
              • {th}
            </p>
          ))}
        </div>
      )}
      {researchError && (
        <div className="ss-card border-[var(--ss-warn)]/55 p-5 flex items-center justify-between gap-4">
          <span className="text-lg font-semibold text-[var(--ss-warn)]">{researchError}</span>
          <button
            type="button"
            onClick={() =>
              void startInvestmentResearch(
                analysis?.extracted.app_or_company_names[0] || "Investment Entity",
                analysis?.extracted.english_text || ""
              )
            }
            className="ss-btn-ghost min-h-[48px] px-4"
          >
            {t.retry}
          </button>
        </div>
      )}
      {researchReport && (
        <div className="ss-card p-6 space-y-4">
          <div className="flex items-center justify-between gap-3">
            <h3 className="font-display text-xl font-bold text-[var(--ss-text)]">
              Legitimacy Report: {researchReport.entityName}
            </h3>
            <span className="ss-chip text-xs text-[#FF8A95] border-[var(--ss-scam)]/45 uppercase">
              {researchReport.isRegistered}
            </span>
          </div>
          <p className="text-lg text-[var(--ss-text)]">{researchReport.summaryLocal}</p>
          {researchReport.findings.length > 0 && (
            <ul className="space-y-1.5 text-base text-[var(--ss-text-2)] list-disc pl-5">
              {researchReport.findings.map((f, idx) => (
                <li key={idx}>{f}</li>
              ))}
            </ul>
          )}
          {researchReport.citations.length > 0 && (
            <div className="pt-2 border-t border-[var(--ss-border)] space-y-1">
              <p className="text-xs font-bold text-[var(--ss-text-2)]">Citations</p>
              {researchReport.citations.map((c, idx) => (
                <a
                  key={idx}
                  href={c.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex items-center gap-1.5 text-sm text-[var(--ss-accent)] hover:text-[var(--ss-text)] hover:underline"
                >
                  <ExternalLink className="w-3.5 h-3.5 shrink-0" />
                  <span className="truncate">{c.title || c.url}</span>
                </a>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Video-Call Digital Arrest Detector */}
      {(videoFileUrl || videoLoading || videoResult || videoError) && (
        <div className="ss-card p-6 space-y-4">
          <h3 className="font-display text-xl font-bold text-[var(--ss-text)]">
            Video-Call Digital Arrest Detector
          </h3>
          {videoFileUrl && (
            <video
              ref={videoElRef}
              src={videoFileUrl}
              controls
              className="w-full rounded-2xl bg-[#03040A] border border-[var(--ss-border)] max-h-[340px]"
            />
          )}
          {videoLoading && (
            <div className="flex items-center gap-3 text-lg font-semibold text-[var(--ss-accent)]">
              <Loader2 className="w-6 h-6 animate-spin text-[var(--ss-primary)]" />
              <span>Analyzing video frames & audio with Gemini 4 Neon…</span>
            </div>
          )}
          {videoError && (
            <p className="text-lg font-semibold text-[#FF7A87]">{videoError}</p>
          )}
          {videoResult && (
            <div className="space-y-4">
              <div className="font-display text-xl font-bold text-[var(--ss-text)]">
                Verdict: {videoResult.overallVerdict}
              </div>
              <p className="text-lg text-[var(--ss-text-2)]">{videoResult.summaryLocal}</p>
              {videoResult.flags.length > 0 && (
                <div className="space-y-2">
                  <p className="text-sm font-bold text-[var(--ss-text-2)]">
                    Red-flag timeline (tap to jump)
                  </p>
                  {videoResult.flags.map((flag, i) => (
                    <button
                      key={i}
                      type="button"
                      onClick={() => {
                        if (videoElRef.current) {
                          videoElRef.current.currentTime = flag.timestampSec;
                          void videoElRef.current.play();
                        }
                      }}
                      className="w-full text-left p-4 rounded-2xl border border-[var(--ss-scam)]/35 bg-[var(--ss-scam)]/10 hover:bg-[var(--ss-scam)]/18 transition-colors flex items-start gap-3"
                    >
                      <span className="font-mono font-bold text-[#FF7A87] shrink-0">
                        {flag.timestampLabel}
                      </span>
                      <div>
                        <p className="font-bold text-[var(--ss-text)]">{flag.category}</p>
                        <p className="text-base text-[var(--ss-text-2)]">{flag.evidence}</p>
                      </div>
                    </button>
                  ))}
                </div>
              )}
              {videoAnalysis && (
                <WhyScamShieldDecided
                  audience="parent"
                  language={language}
                  scamType={videoAnalysis.scamType}
                  asksFor={videoAnalysis.asksFor}
                  decisionLatencyMs={videoAnalysis.decisionLatencyMs}
                  triageMode={videoAnalysis.triageMode}
                  escalatedToNeon={true}
                  reasonLocal={videoAnalysis.reasonLocal}
                  whyDetails={videoAnalysis.whyDetails}
                />
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
};
