import React, { useRef, useState } from "react";
import { Mic, Square } from "lucide-react";
import type { AppLanguage } from "../../shared/constants.ts";
import { getStrings } from "../i18n/translations.ts";

interface VoiceInputButtonProps {
  language: AppLanguage;
  onTranscript: (text: string) => void;
  onAudioRecorded?: (base64: string, mimeType: string) => void;
  compact?: boolean;
}

interface SpeechRecognitionEventLike {
  results: ArrayLike<ArrayLike<{ transcript: string }>>;
}

interface SpeechRecognitionLike {
  lang: string;
  interimResults: boolean;
  maxAlternatives: number;
  onresult: ((e: SpeechRecognitionEventLike) => void) | null;
  onerror: (() => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}

export const VoiceInputButton: React.FC<VoiceInputButtonProps> = ({
  language,
  onTranscript,
  onAudioRecorded,
  compact = false,
}) => {
  const t = getStrings(language);
  const [listening, setListening] = useState(false);
  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);
  const recorderRef = useRef<MediaRecorder | null>(null);

  const startVoice = async () => {
    if (listening) {
      recognitionRef.current?.stop();
      recorderRef.current?.stop();
      setListening(false);
      return;
    }

    const SpeechRec =
      (window as unknown as { SpeechRecognition?: new () => SpeechRecognitionLike }).SpeechRecognition ||
      (window as unknown as { webkitSpeechRecognition?: new () => SpeechRecognitionLike }).webkitSpeechRecognition;

    if (SpeechRec) {
      const rec = new SpeechRec();
      rec.lang = language === "hi" ? "hi-IN" : language === "ta" ? "ta-IN" : "en-IN";
      rec.interimResults = false;
      rec.maxAlternatives = 1;
      rec.onresult = (e) => {
        const spoken = e.results?.[0]?.[0]?.transcript || "";
        if (spoken.trim()) {
          onTranscript(spoken.trim());
        }
      };
      rec.onerror = () => setListening(false);
      rec.onend = () => setListening(false);
      recognitionRef.current = rec;
      setListening(true);
      rec.start();
      return;
    }

    // Fallback: record audio clip and send to Gemini worker transcription
    if (onAudioRecorded && navigator.mediaDevices?.getUserMedia) {
      try {
        const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
        const recorder = new MediaRecorder(stream);
        const chunks: BlobPart[] = [];
        recorder.ondataavailable = (ev) => {
          if (ev.data.size > 0) chunks.push(ev.data);
        };
        recorder.onstop = () => {
          stream.getTracks().forEach((tr) => tr.stop());
          const blob = new Blob(chunks, { type: recorder.mimeType || "audio/webm" });
          const reader = new FileReader();
          reader.onload = () => {
            const b64 = String(reader.result).split(",")[1] || "";
            if (b64) onAudioRecorded(b64, blob.type);
          };
          reader.readAsDataURL(blob);
          setListening(false);
        };
        recorderRef.current = recorder;
        setListening(true);
        recorder.start();
      } catch {
        setListening(false);
      }
    }
  };

  if (compact) {
    return (
      <button
        type="button"
        onClick={startVoice}
        aria-label={t.voicePromptBtn}
        title={t.voicePromptBtn}
        className={`min-h-[48px] min-w-[48px] px-4 text-sm font-bold whitespace-nowrap shrink-0 ${
          listening ? "ss-btn-danger" : "ss-btn-ghost border-[var(--ss-accent)]/35 text-[var(--ss-accent)]"
        }`}
      >
        {listening ? <Square className="w-5 h-5" /> : <Mic className="w-5 h-5" />}
        <span>{listening ? t.listening : "Dictate"}</span>
      </button>
    );
  }

  return (
    <button
      type="button"
      onClick={startVoice}
      className={`w-full min-h-[68px] px-6 py-4 text-xl ${
        listening ? "ss-btn-danger" : "ss-btn-primary"
      }`}
    >
      {listening ? <Square className="w-7 h-7 shrink-0" /> : <Mic className="w-7 h-7 shrink-0" />}
      <span>{listening ? t.listening : t.voicePromptBtn}</span>
    </button>
  );
};
