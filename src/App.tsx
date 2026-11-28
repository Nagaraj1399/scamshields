import React, { useCallback, useEffect, useRef, useState } from "react";
import { onAuthStateChanged, type User } from "firebase/auth";
import {
  Activity,
  ArrowLeft,
  Bell,
  Check,
  Clock,
  Home,
  Loader2,
  LogOut,
  Mic,
  Radio,
  Settings,
  ShieldAlert,
  ShieldCheck,
  Users,
} from "lucide-react";
import type { AppLanguage } from "../shared/constants.ts";
import type {
  FamilyDoc,
  GlobalCounterDoc,
  GuardianAlertDoc,
  PilotStudyDoc,
  RadarReportDoc,
  ScamCheckDoc,
  ScamPatternDoc,
  WeeklySummaryDoc,
} from "../shared/types.ts";
import { CheckScreen } from "./components/CheckScreen.tsx";
import { EvalScreen } from "./components/EvalScreen.tsx";
import { GuardianDashboard } from "./components/GuardianDashboard.tsx";
import { HistoryScreen } from "./components/HistoryScreen.tsx";
import { ImpactScreen } from "./components/ImpactScreen.tsx";
import { LandingScreen } from "./components/LandingScreen.tsx";
import { LessonsScreen } from "./components/LessonsScreen.tsx";
import { LiveCallGuard } from "./components/LiveCallGuard.tsx";
import { ParentHome } from "./components/ParentHome.tsx";
import { PauseBeforePayModal } from "./components/PauseBeforePayModal.tsx";
import { OfflineIndicator, PWAInstallBanner, PWAInstallButton } from "./components/PWAInstall.tsx";
import { ScamRadarScreen } from "./components/ScamRadarScreen.tsx";
import { SettingsScreen, type TextSizeOption } from "./components/SettingsScreen.tsx";
import { SetupScreen } from "./components/SetupScreen.tsx";
import { StagePresenterView } from "./components/StagePresenterView.tsx";
import { GlowShield, SpaceBackground } from "./components/ThemeVisuals.tsx";
import { ToastBanner, type ToastMessage } from "./components/ToastAndDialog.tsx";
import { VoiceAssistant } from "./components/VoiceAssistant.tsx";
import { auth, signInWithGoogle, signOutUser } from "./firebase.ts";
import { getStrings } from "./i18n/translations.ts";
import {
  getUserProfile,
  subscribeAlerts,
  subscribeChecks,
  subscribeFamily,
  subscribeGlobalCounters,
  subscribePilotStudies,
  subscribeRadarReports,
  subscribeScamPatterns,
  subscribeSummaries,
  updateFamilyLanguage,
} from "./services/firestoreService.ts";
import { playGuardianChime } from "./utils/media.ts";

type ParentTab = "home" | "check" | "voice" | "history" | "live" | "lessons";
type GuardianTab = "alerts" | "radar" | "impact" | "settings";

const TEXT_SIZE_STORAGE_KEY = "scamshield-text-size";

const EMPTY_COUNTERS: GlobalCounterDoc = {
  familiesProtected: 0,
  scamsCaught: 0,
  protectedInr: 0,
  checksTotal: 0,
  decisionLatencySumMs: 0,
  decisionLatencyCount: 0,
  confirmedTrueCount: 0,
  groundTruthTotalCount: 0,
  escalationsToNeon: 0,
  linksInspected: 0,
  videosAnalyzed: 0,
  legitimacyReports: 0,
};

export default function App() {
  const [authReady, setAuthReady] = useState(false);
  const [user, setUser] = useState<User | null>(null);
  const [profileLoading, setProfileLoading] = useState(false);

  const [savedTextSize, setSavedTextSize] = useState<TextSizeOption | null>(() => {
    try {
      const saved = localStorage.getItem(TEXT_SIZE_STORAGE_KEY);
      if (saved === "normal" || saved === "large" || saved === "xlarge") return saved;
    } catch {
      // ignore storage restrictions
    }
    return null;
  });

  const [language, setLanguage] = useState<AppLanguage>("en");
  const [activeRole, setActiveRole] = useState<"parent" | "guardian">("parent");
  const [setupRole, setSetupRole] = useState<"parent" | "guardian" | null>(null);
  const [initialPairCode, setInitialPairCode] = useState<string>("");
  const [authError, setAuthError] = useState<string | null>(null);
  const [signingIn, setSigningIn] = useState(false);
  const [showImpactPreview, setShowImpactPreview] = useState(false);
  const [userProfileRole, setUserProfileRole] = useState<"parent" | "guardian" | null>(null);
  const [isStageRoute, setIsStageRoute] = useState<boolean>(
    () => window.location.pathname === "/stage" || window.location.pathname.startsWith("/stage/")
  );
  const [isEvalRoute, setIsEvalRoute] = useState<boolean>(
    () => window.location.pathname === "/eval" || window.location.pathname.startsWith("/eval/")
  );

  const [familyId, setFamilyId] = useState<string | null>(null);
  const [family, setFamily] = useState<FamilyDoc | null>(null);
  const [checks, setChecks] = useState<ScamCheckDoc[]>([]);
  const [alerts, setAlerts] = useState<GuardianAlertDoc[]>([]);
  const [summaries, setSummaries] = useState<WeeklySummaryDoc[]>([]);
  const [radarReports, setRadarReports] = useState<RadarReportDoc[]>([]);
  const [patterns, setPatterns] = useState<ScamPatternDoc[]>([]);
  const [pilotStudies, setPilotStudies] = useState<PilotStudyDoc[]>([]);
  const [counters, setCounters] = useState<GlobalCounterDoc>(EMPTY_COUNTERS);

  const [parentTab, setParentTab] = useState<ParentTab>("home");
  const [guardianTab, setGuardianTab] = useState<GuardianTab>("alerts");
  const [voiceDrawerOpen, setVoiceDrawerOpen] = useState(false);
  const [toast, setToast] = useState<ToastMessage | null>(null);
  const [activePauseAlert, setActivePauseAlert] = useState<{
    alertId: string;
    openedAtMs: number;
  } | null>(null);
  const [checkPrefill, setCheckPrefill] = useState<{ text: string; autoRun: boolean }>({
    text: "",
    autoRun: false,
  });

  const handleTriggerPauseAlert = useCallback((alertId: string) => {
    setVoiceDrawerOpen(false);
    setActivePauseAlert({ alertId, openedAtMs: Date.now() });
  }, []);

  const showToast = useCallback((text: string, tone: "success" | "error" | "info" = "info") => {
    const id = Date.now();
    setToast({ id, text, tone });
    setTimeout(() => {
      setToast((prev) => (prev?.id === id ? null : prev));
    }, 3500);
  }, []);

  // Midnight Shield is permanently dark; scale root font-size per device setting (Parent screens default to Large)
  const isParentScreen = Boolean(user && family && !isStageRoute && activeRole === "parent");
  const effectiveTextSize: TextSizeOption =
    savedTextSize ?? (isParentScreen ? "large" : "normal");

  useEffect(() => {
    const root = document.documentElement;
    root.classList.add("dark");
    root.style.fontSize =
      effectiveTextSize === "xlarge"
        ? "125%"
        : effectiveTextSize === "large"
          ? "112.5%"
          : "100%";
  }, [effectiveTextSize]);

  const handleTextSizeChange = useCallback((size: TextSizeOption) => {
    setSavedTextSize(size);
    try {
      localStorage.setItem(TEXT_SIZE_STORAGE_KEY, size);
    } catch {
      // ignore storage restrictions
    }
  }, []);

  // Sync /stage and /eval browser routes on back/forward navigation
  useEffect(() => {
    const onPopState = () => {
      const p = window.location.pathname;
      setIsStageRoute(p === "/stage" || p.startsWith("/stage/"));
      setIsEvalRoute(p === "/eval" || p.startsWith("/eval/"));
    };
    window.addEventListener("popstate", onPopState);
    return () => window.removeEventListener("popstate", onPopState);
  }, []);

  const openStageView = useCallback(() => {
    if (window.location.pathname !== "/stage") {
      window.history.pushState({}, "", "/stage");
    }
    setActiveRole("guardian");
    setIsEvalRoute(false);
    setIsStageRoute(true);
  }, []);

  const exitStageView = useCallback(() => {
    if (window.location.pathname !== "/") {
      window.history.pushState({}, "", "/");
    }
    setIsStageRoute(false);
    setActiveRole("guardian");
  }, []);

  const openEvalView = useCallback(() => {
    if (window.location.pathname !== "/eval") {
      window.history.pushState({}, "", "/eval");
    }
    setActiveRole("guardian");
    setIsStageRoute(false);
    setIsEvalRoute(true);
  }, []);

  const exitEvalView = useCallback(() => {
    if (window.location.pathname !== "/") {
      window.history.pushState({}, "", "/");
    }
    setIsEvalRoute(false);
    setActiveRole("guardian");
  }, []);

  // Read PWA Web Share Target (?title=...&text=...&url=...) and QR Pairing (?pair=123456)
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const pairCode = params.get("pair") || "";
    if (/^[0-9]{6}$/.test(pairCode.trim())) {
      setInitialPairCode(pairCode.trim());
      setActiveRole("guardian");
      setSetupRole("guardian");
      window.history.replaceState({}, document.title, window.location.pathname);
      return;
    }

    const sharedTitle = params.get("title") || "";
    const sharedText = params.get("text") || "";
    const sharedUrl = params.get("url") || "";
    const combined = [sharedTitle, sharedText, sharedUrl]
      .map((s) => s.trim())
      .filter(Boolean)
      .join("\n");
    if (combined) {
      setCheckPrefill({ text: combined, autoRun: true });
      setActiveRole("parent");
      setParentTab("check");
      window.history.replaceState({}, document.title, window.location.pathname);
    }
  }, []);

  // Firebase Auth listener
  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (fbUser) => {
      setUser(fbUser);
      setAuthReady(true);
      if (!fbUser) {
        setFamilyId(null);
        setFamily(null);
        setUserProfileRole(null);
        setChecks([]);
        setAlerts([]);
        setSummaries([]);
        return;
      }
      setProfileLoading(true);
      try {
        const prof = await getUserProfile(fbUser.uid);
        if (prof?.role) {
          setUserProfileRole(prof.role);
        }
        if (prof?.familyId) {
          setFamilyId(prof.familyId);
          setActiveRole(prof.role || "parent");
          setSetupRole(null);
        }
      } catch {
        // User may not have created profile yet
      } finally {
        setProfileLoading(false);
      }
    });
    return () => unsub();
  }, []);

  // Subscribe to Family Doc
  useEffect(() => {
    if (!authReady || !user || !familyId) return;
    const unsub = subscribeFamily(familyId, (famDoc) => {
      setFamily(famDoc);
      if (famDoc?.language) {
        setLanguage(famDoc.language);
      }
    });
    return () => unsub();
  }, [authReady, user, familyId]);

  const seenAlertIdsRef = useRef<Set<string> | null>(null);

  // Subscribe to Family subcollections & community collections once family is loaded
  useEffect(() => {
    if (!authReady || !user || !family) {
      seenAlertIdsRef.current = null;
      return;
    }
    seenAlertIdsRef.current = null;
    const unsubs = [
      subscribeChecks(family, user.uid, setChecks),
      subscribeAlerts(family, user.uid, setAlerts),
      subscribeSummaries(family, user.uid, setSummaries),
      subscribeRadarReports(setRadarReports),
      subscribeScamPatterns(setPatterns),
      subscribePilotStudies(user.uid, setPilotStudies),
      subscribeGlobalCounters(setCounters),
    ];
    return () => unsubs.forEach((u) => u());
  }, [authReady, user, family]);

  // Real-time Guardian alert feedback: sound, vibration, and browser Notification on new alerts
  useEffect(() => {
    if (!family) return;
    if (seenAlertIdsRef.current === null) {
      seenAlertIdsRef.current = new Set(alerts.map((a) => a.id));
      return;
    }
    const newAlerts = alerts.filter((a) => !seenAlertIdsRef.current!.has(a.id));
    alerts.forEach((a) => seenAlertIdsRef.current!.add(a.id));

    if (newAlerts.length > 0 && (activeRole === "guardian" || isStageRoute)) {
      const latest = newAlerts[0];
      playGuardianChime();
      if (navigator.vibrate) {
        navigator.vibrate([350, 120, 350, 120, 450]);
      }
      const strings = getStrings(language);
      const scamLabel = strings.scamTypeLabels[latest.scamType] || latest.scamType;
      const bodyText = [latest.maskedEntities, latest.evidenceQuote.slice(0, 140)]
        .filter(Boolean)
        .join(" — ");
      showToast(
        `${latest.urgent ? "URGENT" : latest.verdict} alert for ${family.parentName}: ${scamLabel}`,
        "error"
      );
      if (typeof Notification !== "undefined" && Notification.permission === "granted") {
        try {
          new Notification(`ScamShield: ${latest.urgent ? "URGENT ALERT" : latest.verdict} (${scamLabel})`, {
            body: bodyText || `Potential scam detected for ${family.parentName}.`,
            tag: latest.id,
          });
        } catch {
          // Notification constructor may be unavailable in restricted contexts
        }
      }
    }
  }, [alerts, activeRole, isStageRoute, family, language, showToast]);

  const handleLanguageChange = (nextLang: AppLanguage) => {
    setLanguage(nextLang);
    if (family) {
      void updateFamilyLanguage(family.id, nextLang);
    }
  };

  const handleGoogleSignIn = async () => {
    setSigningIn(true);
    setAuthError(null);
    try {
      await signInWithGoogle();
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : "Could not sign in with Google.");
    } finally {
      setSigningIn(false);
    }
  };

  const handleStartRole = (role: "parent" | "guardian") => {
    setActiveRole(role);
    setSetupRole(role);
    setShowImpactPreview(false);
  };

  const t = getStrings(language);
  const newAlertsCount = alerts.filter((a) => a.status === "new").length;

  if (!authReady || profileLoading) {
    return (
      <div className="min-h-screen relative text-[var(--ss-text)] flex flex-col items-center justify-center gap-5 p-6">
        <SpaceBackground variant="subtle" />
        <div className="relative z-10 flex flex-col items-center gap-4 ss-enter">
          <GlowShield color="blue" size={64} />
          <div className="flex items-center gap-2.5 text-lg font-bold text-[var(--ss-text)]">
            <Loader2 className="w-5 h-5 animate-spin text-[var(--ss-primary)]" />
            <span>Loading ScamShield…</span>
          </div>
        </div>
      </div>
    );
  }

  // Impact preview accessible from landing when signed in
  if (showImpactPreview && (!user || !family)) {
    return (
      <div className="min-h-screen relative text-[var(--ss-text)]">
        <SpaceBackground variant="subtle" />
        <OfflineIndicator />
        <header className="ss-glass-bar border-b sticky top-0 z-30">
          <div className="max-w-6xl mx-auto px-4 h-16 flex items-center justify-between">
            <button
              type="button"
              onClick={() => setShowImpactPreview(false)}
              className="ss-chip min-h-[40px] hover:border-[var(--ss-accent)]/40 transition-colors"
            >
              <ArrowLeft className="w-4 h-4 text-[var(--ss-accent)]" />
              <span>Back to ScamShield</span>
            </button>
            <div className="flex items-center gap-2">
              <PWAInstallButton compact />
            </div>
          </div>
        </header>
        <div className="relative z-10">
          <ImpactScreen counters={counters} pilotStudies={pilotStudies} />
        </div>
      </div>
    );
  }

  // Sign-in gate before Setup
  if (!user && setupRole) {
    return (
      <div className="min-h-screen relative flex items-center justify-center p-4 text-[var(--ss-text)]">
        <SpaceBackground variant="subtle" />
        <OfflineIndicator />
        <div className="relative z-10 max-w-[440px] w-full ss-card p-6 sm:p-8 space-y-6 text-center ss-enter">
          <div className="flex justify-center">
            <GlowShield color="blue" size={46} animate={false} />
          </div>
          <div className="space-y-1.5">
            <h1 className="font-display text-2xl font-bold ss-gradient-text">
              {setupRole === "parent" ? t.iAmParent : t.protectMyParent}
            </h1>
            <p className="text-sm sm:text-base text-[var(--ss-text-2)] leading-relaxed">
              Sign in with Google so your family's alerts, check history, and 6-digit pairing code stay private and secure.
            </p>
          </div>

          {/* Role Choice Glass Cards */}
          <div className="grid grid-cols-2 gap-3 text-left" role="radiogroup" aria-label="Choose your role">
            <button
              type="button"
              role="radio"
              aria-checked={setupRole === "parent"}
              onClick={() => {
                setSetupRole("parent");
                setActiveRole("parent");
              }}
              className={`rounded-2xl p-4 border backdrop-blur-md transition-all flex flex-col gap-2 min-h-[108px] ${
                setupRole === "parent"
                  ? "bg-[#2F5BFF]/16 border-[#2F5BFF] shadow-[0_0_24px_rgba(47,91,255,0.42)]"
                  : "bg-[#0B0E22]/70 border-[var(--ss-border)] hover:border-[var(--ss-accent)]/40"
              }`}
            >
              <div className="flex items-center justify-between">
                <ShieldCheck
                  className={`w-5 h-5 ${
                    setupRole === "parent"
                      ? "text-[var(--ss-accent)]"
                      : "text-[var(--ss-text-2)]"
                  }`}
                />
                {setupRole === "parent" && (
                  <Check className="w-4 h-4 text-[var(--ss-accent)]" />
                )}
              </div>
              <span className="font-display text-sm font-bold text-[var(--ss-text)]">
                {t.iAmParent}
              </span>
              <span className="text-xs text-[var(--ss-text-2)] leading-snug">
                Spoken warnings &amp; call guard
              </span>
            </button>

            <button
              type="button"
              role="radio"
              aria-checked={setupRole === "guardian"}
              onClick={() => {
                setSetupRole("guardian");
                setActiveRole("guardian");
              }}
              className={`rounded-2xl p-4 border backdrop-blur-md transition-all flex flex-col gap-2 min-h-[108px] ${
                setupRole === "guardian"
                  ? "bg-[#2F5BFF]/16 border-[#2F5BFF] shadow-[0_0_24px_rgba(47,91,255,0.42)]"
                  : "bg-[#0B0E22]/70 border-[var(--ss-border)] hover:border-[var(--ss-accent)]/40"
              }`}
            >
              <div className="flex items-center justify-between">
                <Users
                  className={`w-5 h-5 ${
                    setupRole === "guardian"
                      ? "text-[var(--ss-accent)]"
                      : "text-[var(--ss-text-2)]"
                  }`}
                />
                {setupRole === "guardian" && (
                  <Check className="w-4 h-4 text-[var(--ss-accent)]" />
                )}
              </div>
              <span className="font-display text-sm font-bold text-[var(--ss-text)]">
                {t.protectMyParent}
              </span>
              <span className="text-xs text-[var(--ss-text-2)] leading-snug">
                Live alerts &amp; pause payments
              </span>
            </button>
          </div>

          {authError && (
            <div
              role="alert"
              className="rounded-xl border border-[var(--ss-scam)]/40 bg-[var(--ss-scam)]/12 p-3 text-sm font-semibold text-[#FF8A95]"
            >
              {authError}
            </div>
          )}

          {/* White-text Ghost Button with Google Logo */}
          <button
            type="button"
            disabled={signingIn}
            onClick={() => void handleGoogleSignIn()}
            className="w-full min-h-[56px] ss-btn-ghost text-white border-white/30 hover:border-[var(--ss-accent)]/60 text-base font-bold"
          >
            {signingIn ? (
              <Loader2 className="w-5 h-5 animate-spin" />
            ) : (
              <svg viewBox="0 0 24 24" className="w-5 h-5 shrink-0" aria-hidden="true">
                <path
                  fill="#4285F4"
                  d="M23.49 12.27c0-.79-.07-1.54-.2-2.27H12v4.3h6.44a5.5 5.5 0 0 1-2.39 3.61v3h3.87c2.26-2.08 3.57-5.15 3.57-8.64Z"
                />
                <path
                  fill="#34A853"
                  d="M12 24c3.24 0 5.96-1.07 7.95-2.91l-3.87-3a7.17 7.17 0 0 1-10.68-3.77H1.4v3.1A12 12 0 0 0 12 24Z"
                />
                <path
                  fill="#FBBC05"
                  d="M5.4 14.32a7.2 7.2 0 0 1 0-4.64v-3.1H1.4a12 12 0 0 0 0 10.84l4-3.1Z"
                />
                <path
                  fill="#EA4335"
                  d="M12 4.75c1.76 0 3.34.61 4.59 1.8l3.44-3.44C17.95 1.19 15.24 0 12 0A12 12 0 0 0 1.4 6.58l4 3.1A7.16 7.16 0 0 1 12 4.75Z"
                />
              </svg>
            )}
            <span>Continue with Google</span>
          </button>

          <button
            type="button"
            onClick={() => setSetupRole(null)}
            className="w-full min-h-[42px] text-sm font-semibold text-[var(--ss-text-2)] hover:text-[var(--ss-text)] transition-colors"
          >
            Back
          </button>
        </div>
      </div>
    );
  }

  // Authenticated but not paired to a family yet -> SetupScreen
  if (user && !familyId) {
    return (
      <>
        <OfflineIndicator />
        <SetupScreen
          initialRole={isEvalRoute ? "guardian" : setupRole || activeRole}
          language={language}
          initialPairCode={initialPairCode}
          onLanguageChange={setLanguage}
          onBack={() => setSetupRole(null)}
          onComplete={(newFamId, role) => {
            setFamilyId(newFamId);
            setUserProfileRole(role);
            setActiveRole(role);
            setSetupRole(null);
            setInitialPairCode("");
            showToast("Family setup complete", "success");
          }}
          onToast={showToast}
        />
        <ToastBanner toast={toast} onDismiss={() => setToast(null)} />
      </>
    );
  }

  // Sign-in gate when visiting /stage or /eval directly without an active session
  if ((isStageRoute || isEvalRoute) && !user) {
    return (
      <div className="min-h-screen relative flex items-center justify-center p-4 text-[var(--ss-text)]">
        <SpaceBackground variant="subtle" />
        <OfflineIndicator />
        <div className="relative z-10 max-w-[440px] w-full ss-card p-6 sm:p-8 space-y-6 text-center ss-enter">
          <div className="flex justify-center">
            <GlowShield color="blue" size={46} animate={false} />
          </div>
          <div className="space-y-1.5">
            <h1 className="font-display text-2xl font-bold ss-gradient-text">
              {isEvalRoute ? "Guardian Evaluation (/eval)" : "Guardian Stage View (/stage)"}
            </h1>
            <p className="text-sm sm:text-base text-[var(--ss-text-2)] leading-relaxed">
              {isEvalRoute
                ? "Sign in with a guardian Google account to run live Call Guard evaluations against Gemini."
                : "Sign in with the guardian Google account to project your live family dashboard and parent phone mirror."}
            </p>
          </div>
          {authError && (
            <div
              role="alert"
              className="rounded-xl border border-[var(--ss-scam)]/40 bg-[var(--ss-scam)]/12 p-3 text-sm font-semibold text-[#FF8A95]"
            >
              {authError}
            </div>
          )}
          <button
            type="button"
            disabled={signingIn}
            onClick={() => void handleGoogleSignIn()}
            className="w-full min-h-[56px] ss-btn-ghost text-white border-white/30 hover:border-[var(--ss-accent)]/60 text-base font-bold"
          >
            {signingIn ? (
              <Loader2 className="w-5 h-5 animate-spin" />
            ) : (
              <svg viewBox="0 0 24 24" className="w-5 h-5 shrink-0" aria-hidden="true">
                <path
                  fill="#4285F4"
                  d="M23.49 12.27c0-.79-.07-1.54-.2-2.27H12v4.3h6.44a5.5 5.5 0 0 1-2.39 3.61v3h3.87c2.26-2.08 3.57-5.15 3.57-8.64Z"
                />
                <path
                  fill="#34A853"
                  d="M12 24c3.24 0 5.96-1.07 7.95-2.91l-3.87-3a7.17 7.17 0 0 1-10.68-3.77H1.4v3.1A12 12 0 0 0 12 24Z"
                />
                <path
                  fill="#FBBC05"
                  d="M5.4 14.32a7.2 7.2 0 0 1 0-4.64v-3.1H1.4a12 12 0 0 0 0 10.84l4-3.1Z"
                />
                <path
                  fill="#EA4335"
                  d="M12 4.75c1.76 0 3.34.61 4.59 1.8l3.44-3.44C17.95 1.19 15.24 0 12 0A12 12 0 0 0 1.4 6.58l4 3.1A7.16 7.16 0 0 1 12 4.75Z"
                />
              </svg>
            )}
            <span>Continue with Google</span>
          </button>
          <button
            type="button"
            onClick={isEvalRoute ? exitEvalView : exitStageView}
            className="w-full min-h-[42px] text-sm font-semibold text-[var(--ss-text-2)] hover:text-[var(--ss-text)] transition-colors"
          >
            Back to ScamShield
          </button>
        </div>
      </div>
    );
  }

  // Landing screen when no active family/setup
  if (!user || !family) {
    return (
      <>
        <OfflineIndicator />
        <LandingScreen
          language={language}
          onStartRole={handleStartRole}
          onViewImpact={() => setShowImpactPreview(true)}
          isSignedIn={!!user}
        />
        <PWAInstallBanner />
      </>
    );
  }

  // Full-screen Projector Presenter View (/stage) for signed-in Guardian
  if (isStageRoute) {
    return (
      <>
        <OfflineIndicator />
        <StagePresenterView
          family={family}
          language={language}
          alerts={alerts}
          checks={checks}
          onExitStage={exitStageView}
          onToast={showToast}
        />
        <ToastBanner toast={toast} onDismiss={() => setToast(null)} />
      </>
    );
  }

  // Guardian-only Evaluation Console (/eval)
  if (isEvalRoute) {
    const isGuardianAuthorized =
      family.guardianUid === user.uid || userProfileRole === "guardian";

    if (!isGuardianAuthorized) {
      return (
        <div className="min-h-screen relative flex items-center justify-center p-4 text-[var(--ss-text)]">
          <SpaceBackground variant="subtle" />
          <OfflineIndicator />
          <div className="relative z-10 max-w-[440px] w-full ss-card p-6 sm:p-8 space-y-5 text-center ss-enter">
            <div className="flex justify-center">
              <GlowShield color="amber" size={46} animate={false} />
            </div>
            <div className="space-y-1.5">
              <h1 className="font-display text-2xl font-bold text-[var(--ss-text)]">
                Guardian access required
              </h1>
              <p className="text-sm text-[var(--ss-text-2)] leading-relaxed">
                The Live Call Guard evaluation console (/eval) is restricted to signed-in guardian accounts.
              </p>
            </div>
            <button
              type="button"
              onClick={() => {
                if (window.location.pathname !== "/") {
                  window.history.pushState({}, "", "/");
                }
                setIsEvalRoute(false);
              }}
              className="ss-btn-primary w-full min-h-[48px] text-sm"
            >
              Back to ScamShield
            </button>
          </div>
        </div>
      );
    }

    return (
      <>
        <OfflineIndicator />
        <EvalScreen
          family={family}
          onExitEval={exitEvalView}
          onToast={showToast}
        />
        <ToastBanner toast={toast} onDismiss={() => setToast(null)} />
      </>
    );
  }

  const parentNavItems: Array<{ id: "home" | "check" | "voice" | "history"; label: string; icon: React.ComponentType<{ className?: string }> }> = [
    { id: "home", label: t.navHome, icon: Home },
    { id: "check", label: t.navCheck, icon: ShieldAlert },
    { id: "voice", label: t.navVoice, icon: Mic },
    { id: "history", label: t.navHistory, icon: Clock },
  ];

  const guardianNavItems: Array<{ id: GuardianTab; label: string; icon: React.ComponentType<{ className?: string }>; badge?: number }> = [
    { id: "alerts", label: t.navAlerts, icon: Bell, badge: newAlertsCount },
    { id: "radar", label: t.navRadar, icon: Radio },
    { id: "impact", label: t.navImpact, icon: Activity },
    { id: "settings", label: t.navSettings, icon: Settings },
  ];

  return (
    <div className="min-h-screen relative text-[var(--ss-text)] flex flex-col">
      <SpaceBackground variant="subtle" />
      <OfflineIndicator />

      {/* Top Glass Header Bar */}
      <header className="ss-glass-bar border-b sticky top-0 z-30">
        <div className="max-w-6xl mx-auto px-4 h-16 flex items-center justify-between gap-2 sm:gap-3">
          <button
            type="button"
            onClick={() => {
              if (activeRole === "parent") setParentTab("home");
              else setGuardianTab("alerts");
            }}
            className="flex items-center gap-2.5 text-left whitespace-nowrap shrink-0"
          >
            <GlowShield color="blue" size={34} animate={false} />
            <span className="font-display text-lg sm:text-xl font-bold tracking-tight text-[var(--ss-text)]">
              ScamShield
            </span>
          </button>

          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            {/* Role Switcher */}
            <div
              className="flex items-center p-1 rounded-full bg-[#13162F]/80 border border-[var(--ss-border)] backdrop-blur-md"
              role="group"
              aria-label="View mode"
            >
              <button
                type="button"
                onClick={() => setActiveRole("parent")}
                className={`px-3 py-1 rounded-full text-xs sm:text-sm font-bold whitespace-nowrap shrink-0 min-h-[34px] transition-all ${
                  activeRole === "parent"
                    ? "bg-[var(--ss-primary)] text-white shadow-[0_0_16px_rgba(47,91,255,0.55)]"
                    : "text-[var(--ss-text-2)] hover:text-[var(--ss-text)]"
                }`}
              >
                Parent
              </button>
              <button
                type="button"
                onClick={() => setActiveRole("guardian")}
                className={`px-3 py-1 rounded-full text-xs sm:text-sm font-bold whitespace-nowrap shrink-0 min-h-[34px] flex items-center gap-1.5 transition-all ${
                  activeRole === "guardian"
                    ? "bg-[var(--ss-primary)] text-white shadow-[0_0_16px_rgba(47,91,255,0.55)]"
                    : "text-[var(--ss-text-2)] hover:text-[var(--ss-text)]"
                }`}
              >
                <span>Guardian</span>
                {newAlertsCount > 0 && (
                  <span className="inline-flex items-center justify-center min-w-[20px] h-5 px-1.5 rounded-full bg-[var(--ss-scam)] text-white font-mono text-xs font-bold tabular-nums shadow-[0_0_10px_rgba(255,77,94,0.6)]">
                    {newAlertsCount}
                  </span>
                )}
              </button>
            </div>

            <button
              type="button"
              onClick={() => {
                setActiveRole("guardian");
                setGuardianTab("settings");
              }}
              title="Settings"
              aria-label="Open Settings"
              className="ss-chip min-h-[40px] min-w-[40px] p-0 hover:border-[var(--ss-accent)]/40 text-[var(--ss-text-2)] hover:text-[var(--ss-text)] transition-colors shrink-0"
            >
              <Settings className="w-4 h-4" />
            </button>

            <div className="hidden sm:block">
              <PWAInstallButton compact />
            </div>

            <button
              type="button"
              onClick={() => void signOutUser()}
              title="Sign out"
              aria-label="Sign out"
              className="ss-chip min-h-[40px] min-w-[40px] p-0 hover:border-[var(--ss-accent)]/40 text-[var(--ss-text-2)] hover:text-[var(--ss-text)] transition-colors shrink-0"
            >
              <LogOut className="w-4 h-4" />
            </button>
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-1 relative z-10">
        {activeRole === "parent" ? (
          <>
            {(parentTab === "live" || parentTab === "lessons") && (
              <div className="max-w-3xl mx-auto px-4 pt-4">
                <button
                  type="button"
                  onClick={() => setParentTab("home")}
                  className="ss-chip min-h-[42px] text-sm font-bold text-[var(--ss-accent)] hover:border-[var(--ss-accent)]/40"
                >
                  <ArrowLeft className="w-4 h-4" />
                  <span>Back to Home</span>
                </button>
              </div>
            )}

            {parentTab === "home" && (
              <ParentHome
                language={language}
                parentName={family.parentName}
                onOpenCheck={(spoken) => {
                  setCheckPrefill({ text: spoken || "", autoRun: Boolean(spoken) });
                  setParentTab("check");
                }}
                onOpenLiveGuard={() => setParentTab("live")}
                onOpenVoiceAssistant={() => setParentTab("voice")}
                onOpenLessons={() => setParentTab("lessons")}
              />
            )}
            {parentTab === "check" && (
              <CheckScreen
                family={family}
                language={language}
                prefillText={checkPrefill.text}
                autoRun={checkPrefill.autoRun}
                onTriggerPauseAlert={handleTriggerPauseAlert}
                onToast={showToast}
              />
            )}
            {parentTab === "voice" && (
              <VoiceAssistant
                family={family}
                voiceLanguage={language}
                onStartCallGuard={() => setParentTab("live")}
                onTriggerPauseAlert={handleTriggerPauseAlert}
                onToast={showToast}
              />
            )}
            {parentTab === "live" && (
              <LiveCallGuard
                family={family}
                language={language}
                onTriggerPauseAlert={handleTriggerPauseAlert}
              />
            )}
            {parentTab === "lessons" && <LessonsScreen language={language} />}
            {parentTab === "history" && (
              <HistoryScreen language={language} checks={checks} alerts={alerts} />
            )}
          </>
        ) : (
          <>
            {guardianTab === "alerts" && (
              <GuardianDashboard
                family={family}
                language={language}
                alerts={alerts}
                checks={checks}
                summaries={summaries}
                onOpenStage={openStageView}
                onOpenEval={openEvalView}
                onToast={showToast}
              />
            )}
            {guardianTab === "radar" && (
              <ScamRadarScreen
                language={language}
                radarReports={radarReports}
                patterns={patterns}
              />
            )}
            {guardianTab === "impact" && (
              <ImpactScreen counters={counters} pilotStudies={pilotStudies} />
            )}
            {guardianTab === "settings" && (
              <SettingsScreen
                family={family}
                language={language}
                onLanguageChange={handleLanguageChange}
                textSize={effectiveTextSize}
                onTextSizeChange={handleTextSizeChange}
                pilotStudies={pilotStudies}
                onToast={showToast}
                onFamilyDeleted={() => {
                  setFamilyId(null);
                  setFamily(null);
                  setChecks([]);
                  setAlerts([]);
                  setSummaries([]);
                }}
              />
            )}
          </>
        )}
      </main>

      {/* Floating Voice Assistant Mic Button on every Parent screen (except full Voice tab) */}
      {activeRole === "parent" && parentTab !== "voice" && !voiceDrawerOpen && (
        <button
          type="button"
          onClick={() => setVoiceDrawerOpen(true)}
          aria-label="Open ScamShield Voice Assistant"
          title="Ask ScamShield by voice"
          className="fixed bottom-20 right-4 sm:right-6 z-30 h-14 px-5 rounded-full ss-btn-primary text-base"
        >
          <Mic className="w-6 h-6 shrink-0" />
          <span className="hidden sm:inline">Ask by voice</span>
        </button>
      )}

      {/* Voice Assistant Slide-Up Drawer */}
      {voiceDrawerOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="ScamShield Voice Assistant"
          className="fixed inset-0 z-50 bg-[#03040A]/80 backdrop-blur-md flex items-end sm:items-center justify-center p-0 sm:p-4"
        >
          <div className="w-full max-w-2xl max-h-[90vh] overflow-y-auto rounded-t-3xl sm:rounded-[20px] bg-[#0B0E22] border border-[var(--ss-border)] p-5 sm:p-6 shadow-[0_24px_60px_rgba(3,4,10,0.85)]">
            <VoiceAssistant
              isDrawer
              family={family}
              voiceLanguage={language}
              onCloseDrawer={() => setVoiceDrawerOpen(false)}
              onStartCallGuard={() => setParentTab("live")}
              onTriggerPauseAlert={handleTriggerPauseAlert}
              onToast={showToast}
            />
          </div>
        </div>
      )}

      {/* Full-Screen Pause Before Pay Safety Step (live synced with Guardian decision) */}
      {activeRole === "parent" &&
        activePauseAlert &&
        (() => {
          const livePauseAlert = alerts.find((a) => a.id === activePauseAlert.alertId);
          if (!livePauseAlert) return null;
          const linkedCheck = livePauseAlert.checkId
            ? checks.find((c) => c.id === livePauseAlert.checkId)
            : undefined;
          return (
            <PauseBeforePayModal
              family={family}
              language={language}
              alert={livePauseAlert}
              linkedCheck={linkedCheck}
              openedAtMs={activePauseAlert.openedAtMs}
              onClose={() => setActivePauseAlert(null)}
              onToast={showToast}
            />
          );
        })()}

      {/* Glass Bottom Navigation Bar */}
      <nav
        aria-label={activeRole === "parent" ? "Parent navigation" : "Guardian navigation"}
        className="fixed bottom-0 left-0 right-0 z-40 h-16 border-t border-[var(--ss-border)] bg-[#0B0E22]/88 backdrop-blur-xl"
      >
        <div className="max-w-3xl mx-auto h-full grid grid-cols-4">
          {activeRole === "parent"
            ? parentNavItems.map((item) => {
                const Icon = item.icon;
                const isActive =
                  parentTab === item.id ||
                  (item.id === "home" && (parentTab === "live" || parentTab === "lessons"));
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setParentTab(item.id)}
                    aria-current={isActive ? "page" : undefined}
                    className={`relative flex flex-col items-center justify-center gap-1 text-xs font-bold transition-colors ${
                      isActive
                        ? "text-[var(--ss-text)]"
                        : "text-[var(--ss-text-2)] hover:text-[var(--ss-text)]"
                    }`}
                  >
                    <Icon
                      className={`w-5 h-5 shrink-0 ${
                        isActive ? "text-[var(--ss-primary)]" : ""
                      }`}
                    />
                    <span>{item.label}</span>
                    {isActive && (
                      <span
                        aria-hidden="true"
                        className="absolute bottom-1 h-0.5 w-8 rounded-full bg-[var(--ss-primary)] shadow-[0_0_12px_#2F5BFF]"
                      />
                    )}
                  </button>
                );
              })
            : guardianNavItems.map((item) => {
                const Icon = item.icon;
                const isActive = guardianTab === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setGuardianTab(item.id)}
                    aria-current={isActive ? "page" : undefined}
                    className={`relative flex flex-col items-center justify-center gap-1 text-xs font-bold transition-colors ${
                      isActive
                        ? "text-[var(--ss-text)]"
                        : "text-[var(--ss-text-2)] hover:text-[var(--ss-text)]"
                    }`}
                  >
                    <div className="relative">
                      <Icon
                        className={`w-5 h-5 shrink-0 ${
                          isActive ? "text-[var(--ss-primary)]" : ""
                        }`}
                      />
                      {item.badge !== undefined && item.badge > 0 && (
                        <span className="absolute -top-1.5 -right-2.5 min-w-[16px] h-4 px-1 rounded-full bg-[var(--ss-scam)] text-white font-mono text-[10px] font-bold flex items-center justify-center tabular-nums shadow-[0_0_8px_rgba(255,77,94,0.65)]">
                          {item.badge}
                        </span>
                      )}
                    </div>
                    <span>{item.label}</span>
                    {isActive && (
                      <span
                        aria-hidden="true"
                        className="absolute bottom-1 h-0.5 w-8 rounded-full bg-[var(--ss-primary)] shadow-[0_0_12px_#2F5BFF]"
                      />
                    )}
                  </button>
                );
              })}
        </div>
      </nav>

      <PWAInstallBanner offsetForNav />
      <ToastBanner toast={toast} onDismiss={() => setToast(null)} />
    </div>
  );
}
