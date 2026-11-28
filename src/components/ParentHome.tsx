import React from "react";
import { BookOpen, Mic, PhoneCall, ShieldAlert } from "lucide-react";
import type { AppLanguage } from "../../shared/constants.ts";
import { getStrings } from "../i18n/translations.ts";
import { GlowShield } from "./ThemeVisuals.tsx";

interface ParentHomeProps {
  language: AppLanguage;
  parentName: string;
  onOpenCheck: (prefillText?: string) => void;
  onOpenLiveGuard: () => void;
  onOpenVoiceAssistant: () => void;
  onOpenLessons: () => void;
}

export const ParentHome: React.FC<ParentHomeProps> = ({
  language,
  parentName,
  onOpenCheck,
  onOpenLiveGuard,
  onOpenVoiceAssistant,
  onOpenLessons,
}) => {
  const t = getStrings(language);

  return (
    <div className="max-w-3xl mx-auto px-4 py-8 sm:py-10 pb-28 ss-enter">
      <div className="mb-8 flex items-center gap-4">
        <GlowShield color="blue" size={48} animate={false} className="shrink-0" />
        <div>
          <p className="text-lg text-[var(--ss-accent)] font-semibold mb-1">
            Hello {parentName}, your protection is active
          </p>
          <h1 className="font-display text-3xl sm:text-4xl font-bold ss-gradient-text">
            How can ScamShield help?
          </h1>
        </div>
      </div>

      {/* 2 Giant Primary Elder-Mode Action Buttons */}
      <div className="grid sm:grid-cols-2 gap-5 mb-6">
        <button
          type="button"
          onClick={() => onOpenCheck()}
          className="min-h-[176px] rounded-[20px] bg-gradient-to-br from-[#2F5BFF] to-[#0324DF] border border-[#87B9DB]/35 text-white p-7 text-left flex flex-col justify-between shadow-[0_0_32px_rgba(47,91,255,0.42)] hover:shadow-[0_0_44px_rgba(47,91,255,0.65)] transition-shadow"
        >
          <div className="w-14 h-14 rounded-2xl bg-white/15 border border-white/20 flex items-center justify-center">
            <ShieldAlert className="w-8 h-8 text-white" />
          </div>
          <div>
            <span className="block font-display text-2xl sm:text-3xl font-bold leading-tight">
              {t.checkThisBtn}
            </span>
            <span className="block text-base text-[#E2EAFF] mt-2">
              WhatsApp, SMS, link, screenshot, or video
            </span>
          </div>
        </button>

        <button
          type="button"
          onClick={onOpenLiveGuard}
          className="min-h-[176px] rounded-[20px] bg-gradient-to-br from-[#22D39A] to-[#12B882] border border-[#22D39A]/55 text-[#03040A] p-7 text-left flex flex-col justify-between shadow-[0_0_32px_rgba(34,211,154,0.36)] hover:shadow-[0_0_44px_rgba(34,211,154,0.58)] transition-shadow"
        >
          <div className="w-14 h-14 rounded-2xl bg-[#03040A]/12 border border-[#03040A]/15 flex items-center justify-center">
            <PhoneCall className="w-8 h-8 text-[#03040A]" />
          </div>
          <div>
            <span className="block font-display text-2xl sm:text-3xl font-bold leading-tight">
              {t.listenCallLabels[language]}
            </span>
            <span className="block text-base text-[#062219] font-semibold mt-2">
              Put call on speakerphone — live captions & instant warning
            </span>
          </div>
        </button>
      </div>

      {/* Big Voice Assistant Launcher + Safety Lessons */}
      <div className="space-y-4">
        <button
          type="button"
          onClick={onOpenVoiceAssistant}
          className="w-full min-h-[68px] px-6 py-4 rounded-[20px] ss-card hover:border-[var(--ss-primary)]/60 text-[var(--ss-text)] text-xl font-bold flex items-center justify-center gap-3 transition-colors"
        >
          <Mic className="w-7 h-7 text-[var(--ss-accent)] shrink-0" />
          <span>{t.voicePromptBtn}</span>
        </button>

        <button
          type="button"
          onClick={onOpenLessons}
          className="w-full min-h-[64px] px-6 py-4 rounded-[20px] ss-card-subtle hover:border-[var(--ss-accent)]/40 text-[var(--ss-text)] text-lg font-bold flex items-center justify-center gap-3 transition-colors"
        >
          <BookOpen className="w-6 h-6 text-[var(--ss-accent)] shrink-0" />
          <span>Listen to 8 Scam Safety Lessons</span>
        </button>
      </div>
    </div>
  );
};
