import React, { useEffect, useState } from "react";
import {
  ArrowRight,
  ExternalLink,
  MessageSquareWarning,
  PhoneCall,
  PhoneOff,
  ShieldAlert,
  Users,
  Volume2,
} from "lucide-react";
import type { AppLanguage } from "../../shared/constants.ts";
import { getStrings } from "../i18n/translations.ts";
import { PWAInstallButton } from "./PWAInstall.tsx";
import { GlowShield, PulseRings, SpaceBackground } from "./ThemeVisuals.tsx";

interface LandingScreenProps {
  language: AppLanguage;
  onStartRole: (role: "parent" | "guardian") => void;
  onViewImpact: () => void;
  isSignedIn: boolean;
}

export const LandingScreen: React.FC<LandingScreenProps> = ({
  language,
  onStartRole,
  onViewImpact,
  isSignedIn,
}) => {
  const t = getStrings(language);
  const [prefersReducedMotion, setPrefersReducedMotion] = useState<boolean>(() =>
    typeof window !== "undefined" && typeof window.matchMedia === "function"
      ? window.matchMedia("(prefers-reduced-motion: reduce)").matches
      : false
  );
  const [hasLoopVideo, setHasLoopVideo] = useState(false);

  useEffect(() => {
    if (typeof window === "undefined" || typeof window.matchMedia !== "function") {
      return;
    }
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    const onChange = () => setPrefersReducedMotion(mq.matches);
    onChange();
    mq.addEventListener("change", onChange);
    return () => mq.removeEventListener("change", onChange);
  }, []);

  useEffect(() => {
    if (prefersReducedMotion) {
      setHasLoopVideo(false);
      return;
    }
    const controller = new AbortController();
    fetch("/theme/shield-loop.webm", { method: "HEAD", signal: controller.signal })
      .then((res) => {
        const contentType = (res.headers.get("content-type") || "").toLowerCase();
        if (res.ok && contentType.startsWith("video/")) {
          setHasLoopVideo(true);
        }
      })
      .catch(() => {
        // Fallback to static PNG shield
      });
    return () => controller.abort();
  }, [prefersReducedMotion]);

  // Preserve exact heroTitle copy while styling the opening words slightly dimmer for a two-tone headline
  const titleWords = t.heroTitle.trim().split(/\s+/);
  const dimPart = titleWords.length > 2 ? titleWords.slice(0, 2).join(" ") : "";
  const brightPart = titleWords.length > 2 ? titleWords.slice(2).join(" ") : t.heroTitle;

  const stats = [
    {
      figure: "₹22,495 Cr",
      detail: "lost to cyber fraud reported in India in 2025",
      source: "Ministry of Home Affairs",
      fullLabel: t.stat1,
      accent: "text-[var(--ss-text)]",
    },
    {
      figure: "1,03,488",
      detail: "senior citizens reported cyber fraud in 2025",
      source: "MHA, Rajya Sabha",
      fullLabel: t.stat2,
      accent: "text-[#FF7A87]",
    },
    {
      figure: "₹4,005 Cr",
      detail: "reported lost by senior citizens in 2025",
      source: "MHA, Rajya Sabha",
      fullLabel: t.stat2,
      accent: "text-[var(--ss-accent)]",
    },
  ];

  const steps = [
    {
      num: "01",
      title: t.step1Title,
      desc: t.step1Desc,
      icon: MessageSquareWarning,
      iconTone:
        "bg-[var(--ss-scam)]/15 border-[var(--ss-scam)]/35 text-[var(--ss-scam)]",
    },
    {
      num: "02",
      title: t.step2Title,
      desc: t.step2Desc,
      icon: PhoneCall,
      iconTone:
        "bg-[var(--ss-primary)]/20 border-[var(--ss-primary)]/45 text-[var(--ss-accent)]",
    },
    {
      num: "03",
      title: t.step3Title,
      desc: t.step3Desc,
      icon: Users,
      iconTone:
        "bg-[var(--ss-safe)]/15 border-[var(--ss-safe)]/35 text-[var(--ss-safe)]",
    },
  ];

  return (
    <div className="min-h-screen relative text-[var(--ss-text)] flex flex-col">
      <SpaceBackground variant="hero" />

      {/* Transparent Glass Top Bar (3-zone contract) */}
      <header className="ss-glass-bar border-b sticky top-0 z-30">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-6">
          <a
            href="#top"
            className="flex items-center gap-2.5 whitespace-nowrap shrink-0"
          >
            <GlowShield color="blue" size={32} animate={false} />
            <span className="font-display text-lg font-bold tracking-tight text-[var(--ss-text)]">
              ScamShield
            </span>
          </a>

          <nav
            aria-label="Landing sections"
            className="hidden md:flex items-center gap-7 text-sm font-medium text-[var(--ss-text-2)]"
          >
            <a
              href="#stats"
              className="hover:text-[var(--ss-text)] transition-colors whitespace-nowrap shrink-0"
            >
              Why it matters
            </a>
            <a
              href="#how-it-works"
              className="hover:text-[var(--ss-text)] transition-colors whitespace-nowrap shrink-0"
            >
              How it works
            </a>
            <a
              href="#live-demo"
              className="hover:text-[var(--ss-text)] transition-colors whitespace-nowrap shrink-0"
            >
              Live Call Guard
            </a>
            {isSignedIn && (
              <button
                type="button"
                onClick={onViewImpact}
                className="hover:text-[var(--ss-text)] transition-colors whitespace-nowrap shrink-0"
              >
                Impact
              </button>
            )}
          </nav>

          <div className="flex items-center gap-2 shrink-0">
            <PWAInstallButton compact />
          </div>
        </div>
      </header>

      <main id="top" className="relative z-10 flex-1">
        {/* Full-Height Centered Hero */}
        <section className="relative min-h-[calc(100vh-4rem)] flex flex-col items-center justify-between pt-12 sm:pt-16 pb-10 px-4 sm:px-6 overflow-hidden">
          <div className="max-w-4xl mx-auto text-center flex flex-col items-center ss-enter">
            {/* Eyebrow chip */}
            <div className="ss-chip mb-6 text-[var(--ss-accent)] border-[rgba(135,185,219,0.28)]">
              <span>{t.tagline}</span>
            </div>

            {/* Two-tone Sora Hero Headline */}
            <h1 className="font-display text-[36px] sm:text-[52px] lg:text-[62px] font-bold leading-[1.08] tracking-[-0.025em] mb-5 text-balance">
              {dimPart && (
                <span className="text-[#A9B6D3]">{dimPart} </span>
              )}
              <span className="ss-gradient-text">{brightPart}</span>
            </h1>

            {/* Subtitle max 560px */}
            <p className="text-base sm:text-lg text-[var(--ss-text-2)] leading-relaxed max-w-[560px] mx-auto mb-8">
              {t.heroSub}
            </p>

            {/* Centered Dual CTAs */}
            <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-center gap-3.5 w-full sm:w-auto">
              <button
                type="button"
                onClick={() => onStartRole("parent")}
                className="min-h-[56px] px-7 py-3.5 ss-btn-primary text-lg whitespace-nowrap"
              >
                <span>{t.iAmParent}</span>
                <ArrowRight className="w-5 h-5 shrink-0" />
              </button>
              <button
                type="button"
                onClick={() => onStartRole("guardian")}
                className="min-h-[56px] px-7 py-3.5 ss-btn-ghost text-lg whitespace-nowrap"
              >
                <span>{t.protectMyParent}</span>
                <Users className="w-5 h-5 shrink-0 text-[var(--ss-accent)]" />
              </button>
            </div>

            {isSignedIn && (
              <div className="mt-4">
                <button
                  type="button"
                  onClick={onViewImpact}
                  className="text-sm font-semibold text-[var(--ss-accent)] hover:text-[var(--ss-text)] hover:underline min-h-[40px]"
                >
                  View live community impact →
                </button>
              </div>
            )}
          </div>

          {/* Large Blue GlowShield resting on the glowing planet horizon */}
          <div className="relative w-full max-w-5xl mx-auto mt-12 sm:mt-16 pt-6 pb-8 flex flex-col items-center justify-end">
            {/* Local glowing horizon rim arc directly beneath the shield */}
            <div
              aria-hidden="true"
              className="pointer-events-none absolute left-1/2 -translate-x-1/2 bottom-0 w-[130%] max-w-[1040px] h-28 overflow-hidden"
            >
              <div
                className="w-full h-[340px] rounded-[50%] mx-auto"
                style={{
                  background:
                    "radial-gradient(ellipse at 50% 0%, rgba(47, 91, 255, 0.32) 0%, rgba(5, 18, 91, 0.45) 36%, transparent 70%)",
                  borderTop: "1.5px solid rgba(135, 185, 219, 0.55)",
                  boxShadow: "0 -12px 42px rgba(47, 91, 255, 0.55)",
                }}
              />
            </div>

            <div className="relative z-10 flex items-center justify-center mb-3">
              <div
                aria-hidden="true"
                className="absolute w-44 h-44 rounded-full blur-3xl opacity-55"
                style={{
                  background:
                    "radial-gradient(circle, rgba(47, 91, 255, 0.65) 0%, transparent 72%)",
                }}
              />
              {hasLoopVideo && !prefersReducedMotion ? (
                <video
                  src="/theme/shield-loop.webm"
                  poster="/theme/shield-blue.png"
                  autoPlay
                  muted
                  loop
                  playsInline
                  width={120}
                  height={120}
                  aria-hidden="true"
                  onError={() => setHasLoopVideo(false)}
                  className="relative z-10 w-[120px] h-[120px] object-contain ss-shield-float"
                />
              ) : (
                <GlowShield
                  color="blue"
                  size={120}
                  animate={!prefersReducedMotion}
                  className="relative z-10"
                />
              )}
            </div>
          </div>
        </section>

        {/* Stats Row: Three .ss-card tiles with JetBrains Mono numbers */}
        <section
          id="stats"
          aria-label="Official cyber fraud statistics"
          className="max-w-6xl mx-auto px-4 sm:px-6 py-14 border-t border-[var(--ss-border)] ss-enter"
        >
          <div className="grid md:grid-cols-3 gap-5">
            {stats.map((item) => (
              <article
                key={item.figure}
                aria-label={item.fullLabel}
                className="ss-card p-6 sm:p-7 flex flex-col justify-between gap-4"
              >
                <div>
                  <p
                    className={`font-mono text-3xl sm:text-4xl font-bold tracking-tight tabular-nums ${item.accent}`}
                  >
                    {item.figure}
                  </p>
                  <p className="text-base font-medium text-[var(--ss-text)] mt-2.5 leading-snug">
                    {item.detail}
                  </p>
                </div>
                <p className="text-xs text-[var(--ss-text-2)] pt-3 border-t border-[var(--ss-border)]">
                  Source: {item.source}
                </p>
              </article>
            ))}
          </div>
        </section>

        {/* How It Works: Three .ss-card steps connected by a thin glowing line */}
        <section
          id="how-it-works"
          className="max-w-6xl mx-auto px-4 sm:px-6 py-14 border-t border-[var(--ss-border)] ss-enter"
        >
          <div className="text-center max-w-2xl mx-auto mb-10">
            <h2 className="font-display text-2xl sm:text-3xl font-bold ss-gradient-text">
              How it works
            </h2>
          </div>

          <div className="relative">
            {/* Thin glowing connecting line on desktop */}
            <div
              aria-hidden="true"
              className="hidden md:block pointer-events-none absolute top-11 left-[14%] right-[14%] h-[2px]"
              style={{
                background:
                  "linear-gradient(90deg, rgba(255,77,94,0.45) 0%, rgba(47,91,255,0.85) 50%, rgba(34,211,154,0.55) 100%)",
                boxShadow: "0 0 18px rgba(47, 91, 255, 0.7)",
              }}
            />

            <div className="grid md:grid-cols-3 gap-6 relative z-10">
              {steps.map((step) => {
                const StepIcon = step.icon;
                return (
                  <div key={step.num} className="ss-card p-6 sm:p-7 flex flex-col gap-4">
                    <div className="flex items-center justify-between gap-3">
                      <span className="inline-flex items-center justify-center w-10 h-10 rounded-full font-mono text-sm font-bold text-white bg-gradient-to-br from-[#2F5BFF] to-[#0324DF] border border-[#87B9DB]/40 shadow-[0_0_20px_rgba(47,91,255,0.65)] tabular-nums">
                        {step.num}
                      </span>
                      <div
                        className={`w-9 h-9 rounded-xl border flex items-center justify-center ${step.iconTone}`}
                      >
                        <StepIcon className="w-4 h-4" />
                      </div>
                    </div>
                    <h3 className="font-display text-lg sm:text-xl font-bold text-[var(--ss-text)]">
                      {step.title}
                    </h3>
                    <p className="text-sm sm:text-base text-[var(--ss-text-2)] leading-relaxed">
                      {step.desc}
                    </p>
                  </div>
                );
              })}
            </div>
          </div>
        </section>

        {/* Live-Demo Strip: Glass phone frame showing the red warning state with PulseRings */}
        <section
          id="live-demo"
          aria-label="Live Call Guard warning preview"
          className="max-w-6xl mx-auto px-4 sm:px-6 py-16 border-t border-[var(--ss-border)] ss-enter"
        >
          <div className="ss-card p-6 sm:p-10 lg:p-12 overflow-hidden relative">
            <div
              aria-hidden="true"
              className="pointer-events-none absolute -right-24 top-1/2 -translate-y-1/2 w-96 h-96 rounded-full blur-3xl opacity-35"
              style={{
                background:
                  "radial-gradient(circle, rgba(255, 77, 94, 0.55) 0%, transparent 70%)",
              }}
            />

            <div className="grid lg:grid-cols-12 gap-10 items-center relative z-10">
              <div className="lg:col-span-6 space-y-5">
                <p className="text-xs font-semibold uppercase tracking-wider text-[#FF7A87]">
                  Live Call Guard · Speakerphone Protection
                </p>
                <h2 className="font-display text-2xl sm:text-3xl font-bold ss-gradient-text leading-tight">
                  Instant spoken warning before any money moves
                </h2>
                <p className="text-base text-[var(--ss-text-2)] leading-relaxed">
                  {t.heroSub}
                </p>
                <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-sm text-[var(--ss-text-2)] pt-1">
                  <span className="text-[var(--ss-text)] font-semibold">Tamil · Hindi · English</span>
                  <span aria-hidden="true">·</span>
                  <span>Pause before pay</span>
                  <span aria-hidden="true">·</span>
                  <span>Call audio never stored</span>
                </div>
                <div className="pt-2">
                  <button
                    type="button"
                    onClick={() => onStartRole("parent")}
                    className="ss-btn-primary min-h-[52px] px-6 text-base whitespace-nowrap"
                  >
                    <span>{t.iAmParent}</span>
                    <ArrowRight className="w-4 h-4 shrink-0" />
                  </button>
                </div>
              </div>

              {/* Glass Phone Frame with PulseRings behind it */}
              <div className="lg:col-span-6 flex items-center justify-center py-6">
                <div className="relative flex items-center justify-center">
                  <PulseRings color="red" size={290} />

                  <div className="relative z-10 w-[290px] sm:w-[320px] rounded-[36px] p-3 bg-[#0B0E22]/90 border border-[rgba(255,77,94,0.48)] backdrop-blur-xl shadow-[0_0_54px_rgba(255,77,94,0.34),inset_0_1px_0_rgba(255,255,255,0.16)]">
                    {/* Top speaker notch */}
                    <div
                      aria-hidden="true"
                      className="w-20 h-1.5 rounded-full bg-[#F2F5FF]/20 mx-auto mb-3"
                    />

                    {/* Inner red alert display */}
                    <div className="rounded-[26px] p-5 bg-[linear-gradient(165deg,rgba(148,18,36,0.94)_0%,rgba(44,6,14,0.98)_100%)] border border-[#FF4D5E]/55 text-center space-y-4">
                      <div className="flex items-center justify-center gap-1.5 text-xs font-extrabold uppercase tracking-wider text-[#FFD1D6]">
                        <ShieldAlert className="w-4 h-4 text-[#FF4D5E]" />
                        <span>Scam Call Warning</span>
                      </div>

                      <div className="flex justify-center">
                        <GlowShield color="red" size={64} animate={false} />
                      </div>

                      <p className="font-display text-lg sm:text-xl font-bold text-white leading-snug">
                        “This is a scam call. Do not send money. Hang up now.”
                      </p>

                      <div className="rounded-xl bg-[#03040A]/55 border border-white/15 px-3 py-2.5 flex items-center justify-center gap-2 text-xs font-semibold text-[#F2F5FF]">
                        <Volume2 className="w-4 h-4 text-[#FF7A87] shrink-0" />
                        <span>Spoken aloud + Guardian alerted</span>
                      </div>

                      <div className="grid grid-cols-2 gap-2 pt-1 text-xs font-bold">
                        <div className="rounded-xl bg-[#FF4D5E] text-white py-2.5 px-2 flex items-center justify-center gap-1.5">
                          <PhoneOff className="w-3.5 h-3.5" />
                          <span>Hang up</span>
                        </div>
                        <div className="rounded-xl bg-white/15 border border-white/25 text-white py-2.5 px-2 flex items-center justify-center gap-1.5">
                          <PhoneCall className="w-3.5 h-3.5" />
                          <span>Call Guardian</span>
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </section>
      </main>

      {/* Footer: thin border-top, small links, helpline note */}
      <footer className="relative z-10 border-t border-[var(--ss-border)] bg-[#03040A]/75 backdrop-blur-md">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 py-8 flex flex-col md:flex-row items-start md:items-center justify-between gap-4 text-xs text-[var(--ss-text-2)]">
          <div className="space-y-1.5">
            <div className="flex items-center gap-2">
              <GlowShield color="blue" size={20} animate={false} />
              <span className="font-display text-sm font-bold text-[var(--ss-text)]">
                ScamShield
              </span>
              <span aria-hidden="true">·</span>
              <span>{t.tagline}</span>
            </div>
            <p className="text-[var(--ss-text-2)]">
              Emergency helplines: India{" "}
              <a href="tel:1930" className="font-mono font-semibold text-[var(--ss-accent)] hover:underline">
                1930
              </a>{" "}
              (National Cyber Crime Helpline) · US{" "}
              <a
                href="https://reportfraud.ftc.gov"
                target="_blank"
                rel="noopener noreferrer"
                className="font-semibold text-[var(--ss-accent)] hover:underline"
              >
                reportfraud.ftc.gov
              </a>{" "}
              · {t.noAudioStored}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-x-5 gap-y-2 shrink-0">
            <a href="#stats" className="hover:text-[var(--ss-text)] transition-colors">
              Statistics
            </a>
            <a href="#how-it-works" className="hover:text-[var(--ss-text)] transition-colors">
              How it works
            </a>
            <a href="#live-demo" className="hover:text-[var(--ss-text)] transition-colors">
              Live Call Guard
            </a>
            <a
              href="https://cybercrime.gov.in"
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 hover:text-[var(--ss-text)] transition-colors"
            >
              <span>cybercrime.gov.in</span>
              <ExternalLink className="w-3 h-3" />
            </a>
            {isSignedIn && (
              <button
                type="button"
                onClick={onViewImpact}
                className="hover:text-[var(--ss-text)] transition-colors"
              >
                Community impact
              </button>
            )}
          </div>
        </div>
      </footer>
    </div>
  );
};
