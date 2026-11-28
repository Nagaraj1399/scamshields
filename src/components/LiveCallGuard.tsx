import React, { useEffect, useRef, useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  ExternalLink,
  Loader2,
  PauseOctagon,
  PhoneCall,
  PhoneOff,
  Save,
  ShieldAlert,
  ShieldCheck,
  Trash2,
} from "lucide-react";
import { getRegionConfig, TTS_FLASH, type AppLanguage } from "../../shared/constants.ts";
import type {
  CallGuardScoreResult,
  CheckAnalysisResult,
  FamilyDoc,
  GuardianAlertDoc,
  PauseTimelineEvent,
  WhyDetails,
} from "../../shared/types.ts";
import { getStrings } from "../i18n/translations.ts";
import {
  createGuardianAlert,
  saveCheckAndMaybeAlert,
  updateParentLiveState,
} from "../services/firestoreService.ts";
import {
  arrayBufferToBase64,
  base64ToBlobUrl,
  fetchWithRetry,
  speakWithGeminiTTS,
  stopSpokenAudio,
} from "../utils/media.ts";
import { GlowShield, PulseRings } from "./ThemeVisuals.tsx";
import { WhyScamShieldDecided } from "./WhyScamShieldDecided.tsx";

interface LiveCallGuardProps {
  family: FamilyDoc;
  language: AppLanguage;
  onTriggerPauseAlert?: (alertId: string) => void;
}

const WARNING_SCRIPT =
  "This is a scam call. Do not send money or share any OTP. Hang up now.";

const MIC_UNAVAILABLE_MSG =
  "Your phone is using the microphone for the call. Open ScamShield on another phone, tablet or laptop near the speaker.";

function isMicBusyOrBlockedError(err: unknown): boolean {
  if (!err || typeof err !== "object") return false;
  const anyErr = err as { name?: string; message?: string };
  const name = String(anyErr.name || "");
  const msg = String(anyErr.message || "").toLowerCase();
  return (
    name === "NotAllowedError" ||
    name === "NotReadableError" ||
    name === "NotFoundError" ||
    name === "AbortError" ||
    name === "SecurityError" ||
    name === "TrackStartError" ||
    msg.includes("permission") ||
    msg.includes("microphone") ||
    msg.includes("device in use") ||
    msg.includes("not found") ||
    msg.includes("could not start audio source")
  );
}

function buildCallGuardDecisionDetails(
  data: CallGuardScoreResult
): GuardianAlertDoc["decisionDetails"] {
  const pressureLabel =
    data.pressureScore >= 2 ? "High" : data.pressureScore === 1 ? "Medium" : "Low";
  const escalationReason = data.escalatedToNeon
    ? data.isScamConfidence < 0.75
      ? `Escalated to Gemini 4 Neon because is_scam confidence was ${Math.round(data.isScamConfidence * 100)}%`
      : `Escalated to Gemini 4 Neon because scam probability was in the uncertain band (${Math.round(data.isScamProb * 100)}%)`
    : data.triageMode === "hydrogen"
      ? "Handled by Hydrogen triage (Decisions API unavailable)"
      : "Handled by Decision 1";

  const whyDetails: WhyDetails = {
    isScamProb: data.isScamProb,
    isScamConfidence: data.isScamConfidence,
    minConfidence: data.minConfidence,
    scamTypeConfidence: data.scamTypeConfidence,
    pressureScore: data.pressureScore,
    pressureLabel,
    pressureConfidence: data.pressureConfidence,
    asksFor: data.asksFor,
    asksForConfidence: data.asksForConfidence,
    scamTypeProbabilities: data.scamTypeProbabilities,
    asksForProbabilities: data.asksForProbabilities,
    pressureProbabilities: data.pressureProbabilities,
    impersonatesAuthorityProb: data.impersonatesAuthorityProb,
    impersonatesAuthorityConfidence: data.impersonatesAuthorityConfidence,
    escalationReason,
    ...(data.neonReason ? { neonReason: data.neonReason } : {}),
    ...(data.neonRedFlags && data.neonRedFlags.length > 0
      ? { neonRedFlags: data.neonRedFlags }
      : {}),
  };

  return {
    decisionLatencyMs: data.decisionLatencyMs,
    triageMode: data.triageMode,
    escalatedToNeon: data.escalatedToNeon,
    ...(data.neonReason ? { reasonLocal: data.neonReason } : {}),
    whyDetails,
  };
}

export const LiveCallGuard: React.FC<LiveCallGuardProps> = ({
  family,
  language,
  onTriggerPauseAlert,
}) => {
  const t = getStrings(language);
  const regionCfg = getRegionConfig(family.region);
  const [phase, setPhase] = useState<"idle" | "connecting" | "listening" | "summary">("idle");
  const [activeModel, setActiveModel] = useState<string>("");
  const [finalizedLines, setFinalizedLines] = useState<string[]>([]);
  const [interimCaption, setInterimCaption] = useState<string>("");
  const [latestScore, setLatestScore] = useState<CallGuardScoreResult | null>(null);
  const [alertOverlay, setAlertOverlay] = useState<{
    scamType: string;
    asksFor: string;
    evidenceQuote: string;
    neonReason?: string;
    neonWhatToDo?: string;
  } | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [savingTranscript, setSavingTranscript] = useState(false);
  const [savedConfirmed, setSavedConfirmed] = useState(false);
  const [scoringActive, setScoringActive] = useState(false);
  const [reconnecting, setReconnecting] = useState(false);

  const wsRef = useRef<WebSocket | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const sourceRef = useRef<MediaStreamAudioSourceNode | null>(null);
  const workletRef = useRef<AudioWorkletNode | null>(null);
  const silentGainRef = useRef<GainNode | null>(null);
  const readyRef = useRef(false);
  const phaseRef = useRef(phase);

  const finalizedLinesRef = useRef<string[]>([]);
  const interimRef = useRef<string>("");
  const lastScoredTextRef = useRef<string>("");
  const scoreInFlightRef = useRef(false);
  const pendingScoreRef = useRef(false);
  const scoreTimerRef = useRef<number | null>(null);
  const tokenRefreshTimerRef = useRef<number | null>(null);
  const reconnectTimerRef = useRef<number | null>(null);
  const reconnectAttemptsRef = useRef(0);
  const reconnectingRef = useRef(false);
  const stoppingRef = useRef(false);

  const lastWarnedAtRef = useRef<number | null>(null);
  const prevPressureScoreRef = useRef<number | null>(null);
  const prevAsksForRef = useRef<string | null>(null);

  const warningAudioRef = useRef<HTMLAudioElement | null>(null);
  const warningBlobUrlRef = useRef<string | null>(null);
  const activeRunIdRef = useRef(0);
  const pauseAlertIdRef = useRef<string | null>(null);

  useEffect(() => {
    phaseRef.current = phase;
  }, [phase]);

  useEffect(() => {
    return () => {
      cleanupAudioAndSocket();
      cleanupPreGeneratedAudio();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const cleanupPreGeneratedAudio = () => {
    if (warningAudioRef.current) {
      try {
        warningAudioRef.current.pause();
        warningAudioRef.current.src = "";
      } catch {
        // ignore
      }
      warningAudioRef.current = null;
    }
    if (warningBlobUrlRef.current) {
      URL.revokeObjectURL(warningBlobUrlRef.current);
      warningBlobUrlRef.current = null;
    }
    stopSpokenAudio();
  };

  const clearReconnectTimers = () => {
    if (tokenRefreshTimerRef.current !== null) {
      window.clearTimeout(tokenRefreshTimerRef.current);
      tokenRefreshTimerRef.current = null;
    }
    if (reconnectTimerRef.current !== null) {
      window.clearTimeout(reconnectTimerRef.current);
      reconnectTimerRef.current = null;
    }
  };

  const closeCurrentSocketOnly = () => {
    readyRef.current = false;
    const ws = wsRef.current;
    wsRef.current = null;
    if (ws) {
      ws.onopen = null;
      ws.onmessage = null;
      ws.onerror = null;
      ws.onclose = null;
      try {
        ws.close(1000, "reconnecting");
      } catch {
        // ignore
      }
    }
  };

  const cleanupAudioAndSocket = () => {
    readyRef.current = false;
    reconnectingRef.current = false;
    setReconnecting(false);
    clearReconnectTimers();
    if (scoreTimerRef.current !== null) {
      window.clearInterval(scoreTimerRef.current);
      scoreTimerRef.current = null;
    }
    if (workletRef.current) {
      workletRef.current.port.onmessage = null;
      try {
        workletRef.current.disconnect();
      } catch {
        // ignore
      }
      workletRef.current = null;
    }
    if (silentGainRef.current) {
      try {
        silentGainRef.current.disconnect();
      } catch {
        // ignore
      }
      silentGainRef.current = null;
    }
    if (sourceRef.current) {
      try {
        sourceRef.current.disconnect();
      } catch {
        // ignore
      }
      sourceRef.current = null;
    }
    closeCurrentSocketOnly();
    streamRef.current?.getTracks().forEach((tr) => tr.stop());
    streamRef.current = null;
    try {
      void audioCtxRef.current?.close();
    } catch {
      // ignore
    }
    audioCtxRef.current = null;
  };

  const playInstantWarningAudio = () => {
    const cached = warningAudioRef.current;
    if (cached) {
      try {
        cached.currentTime = 0;
        void cached.play().catch(() => {
          void speakWithGeminiTTS(WARNING_SCRIPT, language, TTS_FLASH).catch(() => {});
        });
        return;
      } catch {
        // fallback below
      }
    }
    void speakWithGeminiTTS(WARNING_SCRIPT, language, TTS_FLASH).catch(() => {});
  };

  const pregenerateWarningAudio = async (runId: number) => {
    try {
      const resp = await fetchWithRetry(
        "/api/tts",
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            text: WARNING_SCRIPT,
            language,
            model: TTS_FLASH,
          }),
        },
        1
      );
      const data = (await resp.json()) as { audioBase64?: string };
      if (!resp.ok || !data.audioBase64 || activeRunIdRef.current !== runId) {
        return;
      }
      cleanupPreGeneratedAudio();
      const blobUrl = base64ToBlobUrl(data.audioBase64, "audio/wav");
      const audio = new Audio(blobUrl);
      audio.preload = "auto";
      warningBlobUrlRef.current = blobUrl;
      warningAudioRef.current = audio;
    } catch {
      // If pre-gen fails, playInstantWarningAudio falls back to live /api/tts when WARN triggers
    }
  };

  const evaluateTranscript = async (force = false) => {
    if (phaseRef.current !== "listening") return;
    const fullTranscript = [...finalizedLinesRef.current, interimRef.current]
      .map((s) => s.trim())
      .filter(Boolean)
      .join("\n")
      .trim();

    if (fullTranscript.length < 4) return;
    if (!force && fullTranscript === lastScoredTextRef.current) return;

    if (scoreInFlightRef.current) {
      pendingScoreRef.current = true;
      return;
    }

    scoreInFlightRef.current = true;
    setScoringActive(true);
    lastScoredTextRef.current = fullTranscript;

    try {
      const resp = await fetchWithRetry(
        "/api/call-guard/score",
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            transcript: fullTranscript,
            lastWarnedAtMs: lastWarnedAtRef.current,
            prevPressureScore: prevPressureScoreRef.current,
            prevAsksFor: prevAsksForRef.current,
          }),
        },
        1
      );
      const data = (await resp.json()) as CallGuardScoreResult & { error?: string };
      if (!resp.ok || typeof data.isScamProb !== "number") {
        throw new Error(data.error || t.errorBody);
      }
      if (phaseRef.current !== "listening") return;

      setLatestScore(data);

      const last3Lines = finalizedLinesRef.current.slice(-3);
      const captionSnippet =
        last3Lines.length > 0
          ? last3Lines.join(" | ")
          : interimRef.current || fullTranscript.slice(-240);
      const asksForKey = data.pauseBeforePayTrigger || data.asksFor;
      const asksLabel = t.asksForLabels[asksForKey] || asksForKey;
      const evidenceQuote = `Asks for: ${asksLabel} — Captions: ${captionSnippet}`.slice(0, 1900);

      if (data.shouldWarn) {
        lastWarnedAtRef.current = Date.now();
        prevPressureScoreRef.current = data.pressureScore;
        prevAsksForRef.current = data.asksFor;

        if (navigator.vibrate) {
          navigator.vibrate([500, 150, 500, 150, 700]);
        }
        playInstantWarningAudio();

        if (!data.pauseBeforePay) {
          setAlertOverlay({
            scamType: data.scamType,
            asksFor: data.asksFor,
            evidenceQuote,
            neonReason: data.neonReason,
            neonWhatToDo: data.neonWhatToDo,
          });

          void updateParentLiveState(family.id, {
            phase: "warning",
            scamType: data.scamType,
            asksFor: data.asksFor,
            caption: evidenceQuote,
          });

          const nowIso = new Date().toISOString();
          const timeline: PauseTimelineEvent[] = [
            {
              step: "detected",
              label: `Live call scam detected (${data.scamType.replace(/_/g, " ")})`,
              atIso: nowIso,
              actor: "ScamShield",
            },
          ];

          void createGuardianAlert({
            family,
            checkId: "",
            urgent: true,
            verdict: "SCAM",
            scamType: data.scamType,
            asksFor: data.asksFor,
            pauseBeforePay: false,
            pauseTimeline: timeline,
            maskedEntities: `Asks for: ${asksLabel}`,
            amountInr: 0,
            evidenceQuote,
            sourceType: "live_call",
            decisionDetails: buildCallGuardDecisionDetails(data),
          });
        }
      }

      if (data.pauseBeforePay && !pauseAlertIdRef.current) {
        const nowIso = new Date().toISOString();
        const pauseTimeline: PauseTimelineEvent[] = [
          {
            step: "detected",
            label: `Live call asked for ${asksLabel}`,
            atIso: nowIso,
            actor: "ScamShield",
          },
          {
            step: "paused",
            label: `Pause before pay activated — waiting for ${family.guardianName}`,
            atIso: nowIso,
            actor: family.parentName,
          },
        ];

        const alertId = await createGuardianAlert({
          family,
          checkId: "",
          urgent: true,
          verdict: data.shouldWarn || data.isScamProb >= 0.65 ? "SCAM" : "SUSPICIOUS",
          scamType: data.scamType,
          asksFor: asksForKey,
          pauseBeforePay: true,
          pauseTimeline,
          maskedEntities: `Asks for: ${asksLabel}`,
          amountInr: 0,
          evidenceQuote,
          sourceType: "live_call",
          decisionDetails: buildCallGuardDecisionDetails(data),
        });
        pauseAlertIdRef.current = alertId;
        void updateParentLiveState(family.id, {
          phase: "paused",
          alertId,
          scamType: data.scamType,
          asksFor: asksForKey,
          caption: evidenceQuote,
        });
        onTriggerPauseAlert?.(alertId);
      }
    } catch (err) {
      if (phaseRef.current === "listening") {
        setErrorMsg(err instanceof Error ? err.message : t.errorBody);
      }
    } finally {
      scoreInFlightRef.current = false;
      setScoringActive(false);
      if (pendingScoreRef.current && phaseRef.current === "listening") {
        pendingScoreRef.current = false;
        void evaluateTranscript();
      }
    }
  };

  const scheduleReconnect = (runId: number, immediate = false) => {
    if (
      activeRunIdRef.current !== runId ||
      stoppingRef.current ||
      phaseRef.current !== "listening"
    ) {
      return;
    }
    if (reconnectingRef.current) return;

    const attempt = reconnectAttemptsRef.current + 1;
    if (attempt > 5) {
      setReconnecting(false);
      setErrorMsg("Live transcription connection dropped. Please tap Retry.");
      stopListening();
      return;
    }

    reconnectingRef.current = true;
    reconnectAttemptsRef.current = attempt;
    setReconnecting(true);
    clearReconnectTimers();
    closeCurrentSocketOnly();

    // Preserve any real interim words already received before switching sockets
    if (interimRef.current.trim()) {
      finalizedLinesRef.current = [...finalizedLinesRef.current, interimRef.current.trim()];
      interimRef.current = "";
      setFinalizedLines([...finalizedLinesRef.current]);
      setInterimCaption("");
    }

    const delayMs = immediate ? 150 : Math.min(4000, 600 * attempt);
    reconnectTimerRef.current = window.setTimeout(() => {
      reconnectTimerRef.current = null;
      if (activeRunIdRef.current !== runId || stoppingRef.current) {
        reconnectingRef.current = false;
        return;
      }
      void openTranscriptionSocket(runId, true);
    }, delayMs);
  };

  const openTranscriptionSocket = async (runId: number, isReconnect: boolean) => {
    try {
      // Fetch single-use ephemeral token from server (never touches GEMINI_API_KEY in browser)
      const tokenResp = await fetchWithRetry("/api/live-token", { method: "POST" }, 1);
      const tokenData = (await tokenResp.json()) as {
        model?: string;
        wsUrl?: string;
        setup?: Record<string, unknown>;
        expiresAt?: string;
        error?: string;
      };
      if (!tokenResp.ok || !tokenData.wsUrl || !tokenData.setup) {
        throw new Error(tokenData.error || "Could not start live transcription session.");
      }

      if (activeRunIdRef.current !== runId || stoppingRef.current) {
        return;
      }

      setActiveModel(tokenData.model || "");
      closeCurrentSocketOnly();

      const ws = new WebSocket(tokenData.wsUrl);
      wsRef.current = ws;

      // Proactively refresh the Live session ~60s before token expiration during long calls
      clearReconnectTimers();
      const expiresAtMs = tokenData.expiresAt ? Date.parse(tokenData.expiresAt) : NaN;
      const refreshDelayMs = Number.isFinite(expiresAtMs)
        ? Math.max(30_000, expiresAtMs - Date.now() - 60_000)
        : 8 * 60 * 1000;
      tokenRefreshTimerRef.current = window.setTimeout(() => {
        tokenRefreshTimerRef.current = null;
        if (activeRunIdRef.current === runId && phaseRef.current === "listening" && !stoppingRef.current) {
          scheduleReconnect(runId, true);
        }
      }, refreshDelayMs);

      ws.onopen = () => {
        if (wsRef.current === ws) {
          ws.send(JSON.stringify(tokenData.setup));
        }
      };

      ws.onmessage = async (ev) => {
        if (wsRef.current !== ws || activeRunIdRef.current !== runId) return;

        let rawText = "";
        if (typeof ev.data === "string") {
          rawText = ev.data;
        } else if (ev.data instanceof Blob) {
          rawText = await ev.data.text();
        } else if (ev.data instanceof ArrayBuffer) {
          rawText = new TextDecoder().decode(ev.data);
        }
        if (!rawText) return;

        let msg: {
          setupComplete?: unknown;
          goAway?: { timeLeft?: string };
          serverContent?: {
            interimInputTranscription?: { text?: string };
            inputTranscription?: { text?: string };
          };
          error?: { message?: string };
        };
        try {
          msg = JSON.parse(rawText);
        } catch {
          return;
        }

        if (msg.goAway) {
          scheduleReconnect(runId, true);
          return;
        }

        if (msg.error?.message) {
          if (phaseRef.current === "listening") {
            scheduleReconnect(runId, false);
          } else {
            setErrorMsg(msg.error.message);
            stopListening();
          }
          return;
        }

        if (msg.setupComplete && !readyRef.current) {
          readyRef.current = true;
          reconnectingRef.current = false;
          reconnectAttemptsRef.current = 0;
          setReconnecting(false);
          setErrorMsg(null);

          if (!isReconnect) {
            setPhase("listening");
            void updateParentLiveState(family.id, {
              phase: "listening",
              caption: "",
            });
          }

          // Connect AudioWorklet pipeline once; worklet forwards PCM to the active wsRef.current
          if (!workletRef.current && audioCtxRef.current && streamRef.current) {
            const audioCtx = audioCtxRef.current;
            const stream = streamRef.current;
            const source = audioCtx.createMediaStreamSource(stream);
            const worklet = new AudioWorkletNode(audioCtx, "pcm-capture-processor");
            const silentGain = audioCtx.createGain();
            silentGain.gain.value = 0;

            sourceRef.current = source;
            workletRef.current = worklet;
            silentGainRef.current = silentGain;

            worklet.port.onmessage = (portEv: MessageEvent<ArrayBuffer>) => {
              const activeWs = wsRef.current;
              if (readyRef.current && activeWs && activeWs.readyState === WebSocket.OPEN) {
                const b64 = arrayBufferToBase64(portEv.data);
                activeWs.send(
                  JSON.stringify({
                    realtimeInput: {
                      audio: {
                        data: b64,
                        mimeType: "audio/pcm;rate=16000",
                      },
                    },
                  })
                );
              }
            };

            source.connect(worklet);
            worklet.connect(silentGain);
            silentGain.connect(audioCtx.destination);
          }

          if (scoreTimerRef.current === null) {
            scoreTimerRef.current = window.setInterval(() => {
              void evaluateTranscript();
            }, 5000);
          }
        }

        const sc = msg.serverContent;
        if (sc?.interimInputTranscription?.text) {
          const interim = sc.interimInputTranscription.text.trim();
          interimRef.current = interim;
          setInterimCaption(interim);
        }

        if (sc?.inputTranscription?.text) {
          const fin = sc.inputTranscription.text.trim();
          if (fin) {
            finalizedLinesRef.current = [...finalizedLinesRef.current, fin];
            interimRef.current = "";
            setFinalizedLines([...finalizedLinesRef.current]);
            setInterimCaption("");
            if (!pauseAlertIdRef.current) {
              void updateParentLiveState(family.id, {
                phase: "listening",
                caption: finalizedLinesRef.current.slice(-3).join(" · "),
              });
            }
            void evaluateTranscript(true);
          }
        }
      };

      ws.onerror = () => {
        if (wsRef.current !== ws || activeRunIdRef.current !== runId || stoppingRef.current) {
          return;
        }
        if (phaseRef.current === "listening") {
          scheduleReconnect(runId, false);
        } else {
          setErrorMsg("Live transcription connection error. Please tap Retry.");
          stopListening();
        }
      };

      ws.onclose = (ev) => {
        if (wsRef.current !== ws || activeRunIdRef.current !== runId || stoppingRef.current) {
          return;
        }
        if (phaseRef.current === "listening" && ev.code !== 1000) {
          scheduleReconnect(runId, false);
          return;
        }
        if (ev.code !== 1000 && ev.reason) {
          setErrorMsg(`Live transcription ended (${ev.code}): ${ev.reason}`);
        }
        stopListening();
      };
    } catch (err) {
      if (activeRunIdRef.current !== runId || stoppingRef.current) return;
      if (isReconnect && phaseRef.current === "listening") {
        reconnectingRef.current = false;
        scheduleReconnect(runId, false);
        return;
      }
      const msg = isMicBusyOrBlockedError(err)
        ? MIC_UNAVAILABLE_MSG
        : err instanceof Error
          ? err.message
          : t.errorBody;
      setErrorMsg(msg);
      cleanupAudioAndSocket();
      setPhase("idle");
    }
  };

  const startLiveGuard = async () => {
    const runId = ++activeRunIdRef.current;
    stoppingRef.current = false;
    reconnectingRef.current = false;
    reconnectAttemptsRef.current = 0;
    setReconnecting(false);
    setErrorMsg(null);
    setAlertOverlay(null);
    setLatestScore(null);
    setFinalizedLines([]);
    setInterimCaption("");
    setSavedConfirmed(false);
    finalizedLinesRef.current = [];
    interimRef.current = "";
    lastScoredTextRef.current = "";
    lastWarnedAtRef.current = null;
    prevPressureScoreRef.current = null;
    prevAsksForRef.current = null;
    pauseAlertIdRef.current = null;
    readyRef.current = false;
    setPhase("connecting");

    // Pre-generate warning speech via Gemini 3.8 Flash TTS immediately on start
    void pregenerateWarningAudio(runId);

    try {
      if (!navigator.mediaDevices?.getUserMedia) {
        throw new Error(MIC_UNAVAILABLE_MSG);
      }

      let stream: MediaStream;
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          audio: {
            channelCount: 1,
            echoCancellation: false,
            noiseSuppression: false,
            autoGainControl: true,
          },
        });
      } catch (micErr) {
        if (isMicBusyOrBlockedError(micErr)) {
          throw new Error(MIC_UNAVAILABLE_MSG);
        }
        stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      }

      if (activeRunIdRef.current !== runId) {
        stream.getTracks().forEach((tr) => tr.stop());
        return;
      }
      streamRef.current = stream;

      const audioCtx = new AudioContext({ sampleRate: 16000 });
      audioCtxRef.current = audioCtx;
      await audioCtx.resume();
      await audioCtx.audioWorklet.addModule("/pcm-worklet.js");

      await openTranscriptionSocket(runId, false);
    } catch (err) {
      const msg = isMicBusyOrBlockedError(err)
        ? MIC_UNAVAILABLE_MSG
        : err instanceof Error
          ? err.message
          : t.errorBody;
      setErrorMsg(msg);
      cleanupAudioAndSocket();
      setPhase("idle");
    }
  };

  const stopListening = () => {
    stoppingRef.current = true;
    activeRunIdRef.current++;
    cleanupAudioAndSocket();

    // Flush any pending interim text into finalized lines for end-of-call review
    if (interimRef.current.trim()) {
      finalizedLinesRef.current = [...finalizedLinesRef.current, interimRef.current.trim()];
      interimRef.current = "";
      setFinalizedLines([...finalizedLinesRef.current]);
      setInterimCaption("");
    }

    const hasContent = finalizedLinesRef.current.length > 0 || Boolean(latestScore);
    setPhase(hasContent ? "summary" : "idle");
    if (!pauseAlertIdRef.current) {
      void updateParentLiveState(family.id, { phase: "idle" });
    }
  };

  const handleSaveConsentedTranscript = async () => {
    const fullTranscript = finalizedLinesRef.current.join("\n").trim();
    if (!fullTranscript) return;
    setSavingTranscript(true);
    setErrorMsg(null);
    try {
      const resp = await fetchWithRetry(
        "/api/check",
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            text: fullTranscript.slice(0, 8000),
            patternMatchesCount: 0,
          }),
        },
        1
      );
      const data = (await resp.json()) as CheckAnalysisResult & { error?: string };
      if (!resp.ok || !data.verdict) {
        throw new Error(data.error || t.errorBody);
      }
      const { alertId } = await saveCheckAndMaybeAlert({
        family,
        sourceType: "live_call",
        language,
        analysis: data,
        patternMatchesCount: 0,
      });
      setSavedConfirmed(true);
      if (data.pauseBeforePay && alertId && !pauseAlertIdRef.current) {
        pauseAlertIdRef.current = alertId;
        onTriggerPauseAlert?.(alertId);
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : t.errorBody);
    } finally {
      setSavingTranscript(false);
    }
  };

  const handleDiscardTranscript = () => {
    finalizedLinesRef.current = [];
    interimRef.current = "";
    setFinalizedLines([]);
    setInterimCaption("");
    setLatestScore(null);
    setAlertOverlay(null);
    setSavedConfirmed(false);
    setPhase("idle");
  };

  const showListeningScreen = phase === "connecting" || phase === "listening";

  return (
    <div className="max-w-3xl mx-auto px-4 py-6 pb-28 space-y-6 ss-enter">
      {/* Full-Screen Red Warning Overlay when WARN triggers */}
      {alertOverlay && (
        <div
          role="alertdialog"
          aria-modal="true"
          className="fixed inset-0 z-50 bg-gradient-to-b from-[#3B0812] via-[#21050B] to-[#03040A] text-[#F2F5FF] flex flex-col justify-between p-6 sm:p-10 overflow-y-auto"
        >
          <div className="max-w-xl mx-auto w-full space-y-5 mt-4">
            <div className="flex items-center gap-5">
              <div className="relative flex items-center justify-center w-24 h-24 shrink-0">
                <PulseRings color="red" size={96} />
                <GlowShield color="red" size={68} className="relative z-10" />
              </div>
              <h2 className="font-display text-3xl sm:text-4xl font-bold text-[#FF7A87] leading-tight">
                This is a scam call!
              </h2>
            </div>

            <p className="text-2xl sm:text-3xl font-bold leading-snug text-[#F2F5FF]">
              Do not send money or share any OTP. Hang up now.
            </p>

            <div className="rounded-[20px] bg-[#13162F]/80 border border-[var(--ss-scam)]/55 p-5 space-y-2 text-lg shadow-[0_0_32px_rgba(255,77,94,0.28)]">
              <p className="text-sm font-bold text-[#FF7A87] uppercase tracking-wide">
                {t.scamTypeLabels[alertOverlay.scamType] || alertOverlay.scamType}
              </p>
              <p className="font-bold text-[#F2F5FF]">
                Asking for: {t.asksForLabels[alertOverlay.asksFor] || alertOverlay.asksFor}
              </p>
              <p className="text-[#E6ECF8] text-base leading-relaxed">“{alertOverlay.evidenceQuote}”</p>
              {alertOverlay.neonReason && (
                <p className="text-sm text-[#FFB3BB] pt-1">{alertOverlay.neonReason}</p>
              )}
            </div>

            <p className="text-base font-semibold text-[#FFB3BB]">
              {family.guardianName} has been alerted automatically.
            </p>
          </div>

          <div className="max-w-xl mx-auto w-full space-y-3 mt-6 mb-4">
            <a
              href={regionCfg.helplineHref}
              target={regionCfg.helplineIsExternal ? "_blank" : undefined}
              rel={regionCfg.helplineIsExternal ? "noopener noreferrer" : undefined}
              className="w-full min-h-[64px] ss-btn-danger text-2xl"
            >
              {regionCfg.helplineIsExternal ? (
                <ExternalLink className="w-7 h-7" />
              ) : (
                <PhoneCall className="w-7 h-7" />
              )}
              <span>{regionCfg.helplineLabel}</span>
            </a>
            <a
              href={`tel:${family.guardianPhone}`}
              className="w-full min-h-[64px] ss-btn-primary text-2xl"
            >
              <PhoneCall className="w-7 h-7" />
              <span>
                {t.callGuardian} ({family.guardianName})
              </span>
            </a>
            <button
              type="button"
              onClick={() => {
                setAlertOverlay(null);
                if (phaseRef.current === "listening") {
                  void updateParentLiveState(family.id, {
                    phase: "listening",
                    caption: finalizedLinesRef.current.slice(-3).join(" · "),
                  });
                } else {
                  void updateParentLiveState(family.id, { phase: "idle" });
                }
              }}
              className="w-full min-h-[52px] ss-btn-ghost text-lg"
            >
              Dismiss warning
            </button>
          </div>
        </div>
      )}

      {/* Header */}
      <div>
        <h1 className="font-display text-2xl sm:text-3xl font-bold ss-gradient-text">
          Live Call Guard
        </h1>
        <p className="text-lg text-[var(--ss-text-2)] mt-1">{t.noAudioStored}</p>
      </div>

      {/* Error Card (including busy/blocked mic message) */}
      {errorMsg && (
        <div
          role="alert"
          className="ss-card border-[var(--ss-scam)]/50 p-5 space-y-3 shadow-[0_0_24px_rgba(255,77,94,0.18)]"
        >
          <p className="text-xl font-bold text-[#FF7A87]">
            Microphone or live protection notice
          </p>
          <p className="text-lg font-medium text-[var(--ss-text)] leading-relaxed">
            {errorMsg}
          </p>
          <button
            type="button"
            onClick={() => void startLiveGuard()}
            className="ss-btn-danger min-h-[48px] px-5 text-base"
          >
            {t.retry}
          </button>
        </div>
      )}

      {/* Pause Before Pay Alert Banner (triggers whenever sensitive ask >= 0.60, even if is_scam is lower) */}
      {latestScore?.pauseBeforePay && !alertOverlay && (
        <div
          role="status"
          className="ss-card border-[var(--ss-warn)]/60 p-5 space-y-3 shadow-[0_0_28px_rgba(255,176,32,0.2)]"
        >
          <div className="flex items-center gap-3">
            <PauseOctagon className="w-8 h-8 text-[var(--ss-warn)] shrink-0" />
            <h2 className="font-display text-xl font-bold text-[var(--ss-text)]">
              Pause before you pay or share anything
            </h2>
          </div>
          <p className="text-lg font-semibold text-[var(--ss-text)]">
            Caller appears to ask for:{" "}
            <span className="text-[var(--ss-warn)]">
              {t.asksForLabels[latestScore.pauseBeforePayTrigger || latestScore.asksFor] ||
                latestScore.asksFor}
            </span>
          </p>
          <p className="text-base text-[var(--ss-text-2)]">
            Hang up or check with {family.guardianName} first before sending money, sharing an OTP,
            or installing any app.
          </p>
          {pauseAlertIdRef.current && onTriggerPauseAlert && (
            <button
              type="button"
              onClick={() => {
                if (pauseAlertIdRef.current) onTriggerPauseAlert(pauseAlertIdRef.current);
              }}
              className="ss-btn-primary min-h-[48px] px-5 text-base"
            >
              Open Pause before pay screen
            </button>
          )}
        </div>
      )}

      {/* Idle or Calm Listening Screen */}
      {phase !== "summary" && (
        <div className="ss-card p-6 sm:p-8 text-center space-y-6">
          {/* Pulsing Shield */}
          <div className="relative w-32 h-32 mx-auto flex items-center justify-center">
            {phase === "listening" && <PulseRings color="green" size={124} />}
            {phase === "connecting" && <PulseRings color="blue" size={124} />}
            <div className="relative z-10 flex items-center justify-center">
              {phase === "connecting" ? (
                <div className="w-20 h-20 rounded-full bg-[var(--ss-primary)]/20 border border-[var(--ss-primary)]/50 flex items-center justify-center text-[var(--ss-accent)]">
                  <Loader2 className="w-10 h-10 animate-spin" />
                </div>
              ) : (
                <GlowShield
                  color={phase === "listening" ? "green" : "blue"}
                  size={84}
                  animate={phase === "listening"}
                />
              )}
            </div>
          </div>

          <div className="space-y-2">
            <p className="font-display text-2xl font-bold text-[var(--ss-text)]">
              {phase === "connecting"
                ? "Connecting live speakerphone guard…"
                : phase === "listening"
                  ? "Listening to this call on speakerphone"
                  : "Put the suspicious call on speakerphone"}
            </p>
            <p className="text-base text-[var(--ss-text-2)]">
              {phase === "listening"
                ? `Warnings play aloud in ${t.voiceLanguageLabels[language]} if a scam is detected.`
                : "ScamShield listens silently with live captions and alerts your family immediately."}
            </p>
            {phase === "listening" && (
              <div className="flex flex-wrap items-center justify-center gap-2 text-xs font-semibold text-[var(--ss-text-2)] pt-1 font-mono tabular-nums">
                {activeModel && <span className="ss-chip text-xs">stream: {activeModel}</span>}
                {latestScore && (
                  <>
                    <span className="ss-chip text-xs">triage: {latestScore.triageMode}</span>
                    <span className="ss-chip text-xs">{latestScore.decisionLatencyMs} ms</span>
                    {latestScore.escalatedToNeon && (
                      <span className="ss-chip text-xs text-[var(--ss-accent)] border-[var(--ss-primary)]/40">
                        Neon verified ({latestScore.neonVerdict})
                      </span>
                    )}
                  </>
                )}
                {scoringActive && (
                  <span className="ss-chip text-xs text-[var(--ss-safe)]">Checking…</span>
                )}
              </div>
            )}
          </div>

          {/* Primary Action Button */}
          {!showListeningScreen ? (
            <button
              type="button"
              onClick={() => void startLiveGuard()}
              className="w-full min-h-[76px] ss-btn-safe text-2xl"
            >
              <PhoneCall className="w-7 h-7" />
              <span>{t.listenCallLabels[language]}</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={stopListening}
              className="w-full min-h-[76px] ss-btn-danger text-2xl"
            >
              <PhoneOff className="w-7 h-7" />
              <span>Stop listening</span>
            </button>
          )}

          {/* Large High-Contrast Live Captions */}
          {showListeningScreen && (
            <div
              aria-live="polite"
              className="text-left rounded-[20px] border border-[var(--ss-border)] bg-[#03040A]/90 text-[var(--ss-text)] p-5 sm:p-6 space-y-3 min-h-[180px] max-h-96 overflow-y-auto shadow-[inset_0_1px_0_rgba(255,255,255,0.06)]"
            >
              <div className="flex items-center justify-between gap-2">
                <p className="text-xs font-bold uppercase tracking-wider text-[var(--ss-safe)]">
                  Live Captions
                </p>
                {reconnecting && (
                  <p className="text-xs font-semibold text-[var(--ss-warn)] flex items-center gap-1.5">
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    <span>Reconnecting…</span>
                  </p>
                )}
              </div>
              {finalizedLines.length === 0 && !interimCaption ? (
                <p className="text-xl text-[var(--ss-text-2)] font-medium">
                  {reconnecting ? "Reconnecting…" : "Waiting for speech on speakerphone…"}
                </p>
              ) : (
                <div className="space-y-3">
                  {finalizedLines.map((line, idx) => (
                    <p
                      key={idx}
                      className="text-2xl sm:text-3xl font-bold leading-snug text-[#F2F5FF]"
                    >
                      {line}
                    </p>
                  ))}
                  {interimCaption && (
                    <p className="text-2xl sm:text-3xl font-bold leading-snug text-[var(--ss-warn)]">
                      {interimCaption}
                    </p>
                  )}
                  {reconnecting && (
                    <p className="text-sm font-semibold text-[var(--ss-warn)]">
                      Reconnecting…
                    </p>
                  )}
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* End-of-Call Summary & Consent Before Saving Transcript */}
      {phase === "summary" && (
        <div className="ss-card p-6 sm:p-8 space-y-6">
          <div className="flex items-start justify-between gap-3">
            <div>
              <h2 className="font-display text-2xl font-bold text-[var(--ss-text)]">
                Call Listening Summary
              </h2>
              <p className="text-base text-[var(--ss-text-2)] mt-1">
                Call audio was processed live and never stored.
              </p>
            </div>
            {latestScore && (
              <span
                className={`ss-chip text-xs font-bold ${
                  latestScore.isScamProb >= 0.8 || latestScore.neonVerdict === "scam"
                    ? "bg-[var(--ss-scam)]/20 text-[#FF8A95] border-[var(--ss-scam)]/50"
                    : latestScore.isScamProb >= 0.5 ||
                        latestScore.pauseBeforePay ||
                        latestScore.neonVerdict === "suspicious"
                      ? "bg-[var(--ss-warn)]/20 text-[var(--ss-warn)] border-[var(--ss-warn)]/50"
                      : "bg-[var(--ss-safe)]/20 text-[var(--ss-safe)] border-[var(--ss-safe)]/50"
                }`}
              >
                {latestScore.isScamProb >= 0.8 || latestScore.neonVerdict === "scam"
                  ? "SCAM DETECTED"
                  : latestScore.isScamProb >= 0.5 ||
                      latestScore.pauseBeforePay ||
                      latestScore.neonVerdict === "suspicious"
                    ? "SUSPICIOUS"
                    : "LOOKS SAFE"}
              </span>
            )}
          </div>

          {latestScore && (
            <div className="ss-card-subtle p-5 space-y-3">
              <div className="grid sm:grid-cols-3 gap-3 text-sm tabular-nums">
                <div>
                  <p className="text-[var(--ss-text-2)] font-semibold">Category</p>
                  <p className="text-base font-bold text-[var(--ss-text)]">
                    {t.scamTypeLabels[latestScore.scamType] || latestScore.scamType}
                  </p>
                </div>
                <div>
                  <p className="text-[var(--ss-text-2)] font-semibold">Caller asked for</p>
                  <p className="text-base font-bold text-[var(--ss-text)]">
                    {t.asksForLabels[latestScore.asksFor] || latestScore.asksFor}
                  </p>
                </div>
                <div>
                  <p className="text-[var(--ss-text-2)] font-semibold">
                    Risk / Pressure
                  </p>
                  <p className="font-mono text-base font-bold text-[var(--ss-text)]">
                    {Math.round(latestScore.isScamProb * 100)}% · Pressure {latestScore.pressureScore}/2
                  </p>
                </div>
              </div>

              {latestScore.neonReason && (
                <p className="text-base font-semibold text-[var(--ss-text)]">
                  {latestScore.neonReason}
                </p>
              )}
              {latestScore.neonWhatToDo && (
                <p className="text-base text-[var(--ss-text-2)]">
                  <strong className="text-[var(--ss-text)]">{t.whatToDo}:</strong> {latestScore.neonWhatToDo}
                </p>
              )}
              {latestScore.neonRedFlags && latestScore.neonRedFlags.length > 0 && (
                <ul className="list-disc pl-5 text-sm text-[var(--ss-text-2)] space-y-1">
                  {latestScore.neonRedFlags.map((flag, i) => (
                    <li key={i}>{flag}</li>
                  ))}
                </ul>
              )}
              <p className="font-mono text-xs text-[var(--ss-text-2)] tabular-nums">
                triage: {latestScore.triageMode} · {latestScore.decisionLatencyMs} ms
                {latestScore.escalatedToNeon ? " · Gemini 4 Neon checked" : ""}
              </p>
            </div>
          )}

          {latestScore && (
            <WhyScamShieldDecided
              audience="parent"
              language={language}
              callGuardScore={latestScore}
            />
          )}

          {finalizedLines.length > 0 && (
            <div className="ss-card-subtle p-4 space-y-2 max-h-60 overflow-y-auto">
              <p className="text-xs font-bold text-[var(--ss-accent)] uppercase">
                Captured Transcript ({finalizedLines.length} lines)
              </p>
              {finalizedLines.map((line, i) => (
                <p key={i} className="text-base text-[var(--ss-text)]">
                  {line}
                </p>
              ))}
            </div>
          )}

          {savedConfirmed ? (
            <div className="ss-card-subtle border-[var(--ss-safe)]/45 p-4 flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5 text-[var(--ss-safe)] font-bold text-base">
                <CheckCircle2 className="w-5 h-5 shrink-0" />
                <span>Transcript and verdict saved to Family History.</span>
              </div>
              <button
                type="button"
                onClick={handleDiscardTranscript}
                className="ss-btn-safe min-h-[44px] px-4 text-sm"
              >
                Done
              </button>
            </div>
          ) : (
            <div className="ss-card-subtle border-[var(--ss-primary)]/40 p-5 space-y-4">
              <div className="flex items-start gap-3">
                <AlertTriangle className="w-6 h-6 text-[var(--ss-accent)] shrink-0 mt-0.5" />
                <div>
                  <p className="text-lg font-bold text-[var(--ss-text)]">
                    Save this transcript to Family History?
                  </p>
                  <p className="text-sm text-[var(--ss-text-2)] mt-0.5">
                    With your consent, only the text transcript and safety verdict are saved. Audio
                    is never saved.
                  </p>
                </div>
              </div>

              <div className="flex flex-wrap gap-3">
                <button
                  type="button"
                  disabled={savingTranscript || finalizedLines.length === 0}
                  onClick={() => void handleSaveConsentedTranscript()}
                  className="flex-1 min-h-[56px] px-5 ss-btn-primary text-lg"
                >
                  {savingTranscript ? (
                    <Loader2 className="w-5 h-5 animate-spin" />
                  ) : (
                    <Save className="w-5 h-5" />
                  )}
                  <span>Save transcript</span>
                </button>
                <button
                  type="button"
                  disabled={savingTranscript}
                  onClick={handleDiscardTranscript}
                  className="min-h-[56px] px-5 ss-btn-ghost text-base"
                >
                  <Trash2 className="w-5 h-5" />
                  <span>Discard</span>
                </button>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
