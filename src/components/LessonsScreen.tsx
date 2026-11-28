import React, { useEffect, useState } from "react";
import { AlertTriangle, BookOpen, Loader2, ShieldCheck, Volume2, VolumeX } from "lucide-react";
import type { AppLanguage } from "../../shared/constants.ts";
import type { ScamLesson } from "../../shared/types.ts";
import { getStrings } from "../i18n/translations.ts";
import { fetchWithRetry, speakWithGeminiTTS, stopSpokenAudio } from "../utils/media.ts";

interface LessonsScreenProps {
  language: AppLanguage;
}

export const LessonsScreen: React.FC<LessonsScreenProps> = ({ language }) => {
  const t = getStrings(language);
  const [lessons, setLessons] = useState<ScamLesson[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [playingIdx, setPlayingIdx] = useState<number | null>(null);

  const loadLessons = async () => {
    setLoading(true);
    setError(null);
    try {
      const resp = await fetchWithRetry(
        "/api/scam-lessons",
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ language }),
        },
        1
      );
      const data = (await resp.json()) as { lessons?: ScamLesson[]; error?: string };
      if (!resp.ok || !data.lessons) {
        throw new Error(data.error || t.errorBody);
      }
      setLessons(data.lessons);
    } catch (err) {
      setError(err instanceof Error ? err.message : t.errorBody);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadLessons();
    return () => stopSpokenAudio();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const togglePlay = async (idx: number, lesson: ScamLesson) => {
    if (playingIdx === idx) {
      stopSpokenAudio();
      setPlayingIdx(null);
      return;
    }
    setPlayingIdx(idx);
    try {
      const text = `${lesson.title}. ${lesson.howItWorks}. ${lesson.whatToDo}. ${lesson.rememberTip}`;
      await speakWithGeminiTTS(text, language);
    } catch {
      // ignore autoplay block
    } finally {
      setPlayingIdx(null);
    }
  };

  return (
    <div className="max-w-3xl mx-auto px-4 py-6 pb-28 space-y-6 ss-enter">
      <div className="flex items-center gap-3">
        <BookOpen className="w-8 h-8 text-[#87B9DB]" />
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-bold ss-gradient-text">
            Safety Lessons
          </h1>
          <p className="text-base text-[#A9B6D3]">
            Tap Read aloud on any card to hear it in {t.voiceLanguageLabels[language]}
          </p>
        </div>
      </div>

      {loading && (
        <div className="space-y-4">
          <div className="flex items-center gap-3 text-lg font-semibold text-[#87B9DB]">
            <Loader2 className="w-6 h-6 animate-spin text-[#2F5BFF]" />
            <span>Loading 8 voice safety lessons…</span>
          </div>
          {[1, 2, 3].map((i) => (
            <div
              key={i}
              className="h-44 rounded-2xl bg-[#13162F]/80 border border-[rgba(135,185,219,0.14)] animate-pulse"
            />
          ))}
        </div>
      )}

      {error && (
        <div className="ss-card border-[#FF4D5E]/45 bg-[#FF4D5E]/10 p-6 space-y-3">
          <p className="text-xl font-bold text-[#FF4D5E]">{t.errorTitle}</p>
          <p className="text-base text-[#F2F5FF]">{error}</p>
          <button
            type="button"
            onClick={() => void loadLessons()}
            className="ss-btn-danger min-h-[52px] px-6 rounded-xl font-bold"
          >
            {t.retry}
          </button>
        </div>
      )}

      {!loading && !error && (
        <div className="space-y-5">
          {lessons.map((lesson, idx) => (
            <article key={lesson.scamType + idx} className="ss-card p-6 space-y-4">
              <div className="flex flex-wrap items-start justify-between gap-4">
                <h2 className="font-display text-2xl font-bold text-[#F2F5FF]">
                  {lesson.title}
                </h2>
                <button
                  type="button"
                  onClick={() => void togglePlay(idx, lesson)}
                  className="ss-btn-primary min-h-[56px] px-5 rounded-2xl font-bold shrink-0"
                >
                  {playingIdx === idx ? <VolumeX className="w-6 h-6" /> : <Volume2 className="w-6 h-6" />}
                  <span>{playingIdx === idx ? t.stopReading : t.readAloud}</span>
                </button>
              </div>

              <p className="text-xl text-[#F2F5FF] leading-relaxed">
                {lesson.howItWorks}
              </p>

              <div className="bg-[#FFB020]/10 border border-[#FFB020]/40 rounded-2xl p-4">
                <p className="text-sm font-bold text-[#FFB020] mb-2 flex items-center gap-1.5">
                  <AlertTriangle className="w-4 h-4 text-[#FFB020]" />
                  <span>Warning signs</span>
                </p>
                <ul className="space-y-1.5 text-lg text-[#F2F5FF] list-disc pl-5">
                  {lesson.warningSigns.map((sign, sIdx) => (
                    <li key={sIdx}>{sign}</li>
                  ))}
                </ul>
              </div>

              <p className="text-lg font-semibold text-[#22D39A]">
                {lesson.whatToDo}
              </p>
              <p className="text-base font-bold text-[#A9B6D3] pt-3 border-t border-[rgba(135,185,219,0.14)] flex items-center gap-2">
                <ShieldCheck className="w-5 h-5 text-[#22D39A] shrink-0" />
                <span>{lesson.rememberTip}</span>
              </p>
            </article>
          ))}
        </div>
      )}
    </div>
  );
};
