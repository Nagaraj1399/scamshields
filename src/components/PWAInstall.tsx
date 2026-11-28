import React, { useEffect, useState } from "react";
import { Download, WifiOff, X } from "lucide-react";
import { GlowShield } from "./ThemeVisuals.tsx";

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed"; platform: string }>;
}

export function usePWAInstall() {
  const [deferredPrompt, setDeferredPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [isInstalled, setIsInstalled] = useState(false);
  const [isIOS, setIsIOS] = useState(false);

  useEffect(() => {
    const isStandalone =
      window.matchMedia("(display-mode: standalone)").matches ||
      (window.navigator as unknown as { standalone?: boolean }).standalone === true;
    setIsInstalled(isStandalone);

    const ua = window.navigator.userAgent.toLowerCase();
    setIsIOS(/iphone|ipad|ipod/.test(ua));

    const handlePrompt = (e: Event) => {
      e.preventDefault();
      setDeferredPrompt(e as BeforeInstallPromptEvent);
    };
    const handleInstalled = () => {
      setIsInstalled(true);
      setDeferredPrompt(null);
    };

    window.addEventListener("beforeinstallprompt", handlePrompt);
    window.addEventListener("appinstalled", handleInstalled);
    return () => {
      window.removeEventListener("beforeinstallprompt", handlePrompt);
      window.removeEventListener("appinstalled", handleInstalled);
    };
  }, []);

  const install = async () => {
    if (!deferredPrompt) return false;
    await deferredPrompt.prompt();
    const { outcome } = await deferredPrompt.userChoice;
    if (outcome === "accepted") {
      setIsInstalled(true);
      setDeferredPrompt(null);
      return true;
    }
    return false;
  };

  return { isInstallable: !!deferredPrompt, isInstalled, isIOS, install };
}

export const PWAInstallButton: React.FC<{ compact?: boolean }> = ({ compact }) => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);

  if (isInstalled) return null;

  if (isInstallable) {
    return (
      <button
        type="button"
        onClick={install}
        className="ss-btn-primary min-h-[40px] px-4 py-1.5 text-sm whitespace-nowrap shrink-0"
      >
        <Download className="w-4 h-4" />
        <span>{compact ? "Install" : "Add to Home Screen"}</span>
      </button>
    );
  }

  if (isIOS) {
    return (
      <>
        <button
          type="button"
          onClick={() => setShowIOSGuide(true)}
          className="ss-chip min-h-[40px] px-3.5 text-sm text-[#87B9DB] hover:border-[#87B9DB]/40 transition-colors whitespace-nowrap shrink-0"
        >
          <Download className="w-4 h-4" />
          <span>{compact ? "Install" : "Add to Home Screen"}</span>
        </button>
        {showIOSGuide && (
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="ios-install-title"
            className="fixed inset-0 z-50 flex items-center justify-center bg-[#03040A]/80 backdrop-blur-md p-4"
          >
            <div className="w-full max-w-sm ss-card p-6 ss-enter">
              <h3 id="ios-install-title" className="font-display text-xl font-bold text-[#F2F5FF]">
                Install ScamShield
              </h3>
              <p className="mt-2 text-base text-[#A9B6D3] leading-relaxed">
                1. Tap the <strong className="text-[#F2F5FF]">Share</strong> button in Safari.
                <br />
                2. Tap <strong className="text-[#F2F5FF]">Add to Home Screen</strong>.
              </p>
              <button
                type="button"
                onClick={() => setShowIOSGuide(false)}
                className="mt-4 w-full ss-btn-primary"
              >
                Got it
              </button>
            </div>
          </div>
        )}
      </>
    );
  }

  return null;
};

export const PWAInstallBanner: React.FC<{ offsetForNav?: boolean }> = ({ offsetForNav = false }) => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [dismissed, setDismissed] = useState(false);
  const [showIOSGuide, setShowIOSGuide] = useState(false);

  if (isInstalled || dismissed || (!isInstallable && !isIOS)) return null;

  return (
    <>
      <div
        role="region"
        aria-label="Install ScamShield app"
        className={`fixed left-4 right-4 z-40 mx-auto max-w-xl ss-glass-bar rounded-2xl border border-[#2F5BFF]/40 px-4 py-3 shadow-[0_16px_40px_rgba(3,4,10,0.8),0_0_28px_rgba(47,91,255,0.22)] flex items-center justify-between gap-3 ss-enter ${
          offsetForNav ? "bottom-20" : "bottom-4"
        }`}
      >
        <div className="flex items-center gap-3 min-w-0">
          <GlowShield color="blue" size={32} animate={false} className="shrink-0" />
          <div className="min-w-0">
            <p className="font-display text-sm font-bold text-[#F2F5FF] truncate">
              Install ScamShield
            </p>
            <p className="text-xs text-[#A9B6D3] truncate">
              One-tap access &amp; WhatsApp Share Target protection
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => {
              if (isInstallable) {
                void install();
              } else {
                setShowIOSGuide(true);
              }
            }}
            className="ss-btn-primary min-h-[40px] px-4 py-1.5 text-sm whitespace-nowrap"
          >
            <Download className="w-4 h-4" />
            <span>Install</span>
          </button>
          <button
            type="button"
            onClick={() => setDismissed(true)}
            aria-label="Dismiss install banner"
            className="p-2 rounded-xl text-[#A9B6D3] hover:text-[#F2F5FF] hover:bg-white/10 transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>

      {showIOSGuide && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="ios-banner-install-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#03040A]/80 backdrop-blur-md p-4"
        >
          <div className="w-full max-w-sm ss-card p-6 ss-enter">
            <h3 id="ios-banner-install-title" className="font-display text-xl font-bold text-[#F2F5FF]">
              Install ScamShield
            </h3>
            <p className="mt-2 text-base text-[#A9B6D3] leading-relaxed">
              1. Tap the <strong className="text-[#F2F5FF]">Share</strong> button in Safari.
              <br />
              2. Tap <strong className="text-[#F2F5FF]">Add to Home Screen</strong>.
            </p>
            <button
              type="button"
              onClick={() => setShowIOSGuide(false)}
              className="mt-4 w-full ss-btn-primary"
            >
              Got it
            </button>
          </div>
        </div>
      )}
    </>
  );
};

export const OfflineIndicator: React.FC = () => {
  const [isOnline, setIsOnline] = useState(
    typeof navigator !== "undefined" ? navigator.onLine : true
  );

  useEffect(() => {
    const on = () => setIsOnline(true);
    const off = () => setIsOnline(false);
    window.addEventListener("online", on);
    window.addEventListener("offline", off);
    return () => {
      window.removeEventListener("online", on);
      window.removeEventListener("offline", off);
    };
  }, []);

  if (isOnline) return null;

  return (
    <div
      role="status"
      className="fixed top-16 left-4 right-4 z-50 mx-auto max-w-md flex items-center justify-center gap-2 rounded-xl bg-[#FFB020] px-4 py-2.5 text-sm font-bold text-[#03040A] shadow-[0_0_24px_rgba(255,176,32,0.45)]"
    >
      <WifiOff className="w-4 h-4 shrink-0" />
      <span>You are offline — showing saved family history</span>
    </div>
  );
};
