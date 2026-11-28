import React, { useEffect, useState } from "react";
import {
  ArrowLeft,
  Check,
  CheckCircle2,
  Copy,
  KeyRound,
  Lock,
  QrCode,
  Share2,
  ShieldCheck,
  Users,
} from "lucide-react";
import QRCode from "qrcode";
import { REGION_CONFIG, type AppLanguage, type AppRegion } from "../../shared/constants.ts";
import { getStrings } from "../i18n/translations.ts";
import { createFamilySetup, pairGuardianWithCode } from "../services/firestoreService.ts";
import { GlowShield, SpaceBackground } from "./ThemeVisuals.tsx";

interface SetupScreenProps {
  initialRole: "parent" | "guardian";
  language: AppLanguage;
  initialPairCode?: string;
  onLanguageChange: (lang: AppLanguage) => void;
  onBack: () => void;
  onComplete: (familyId: string, role: "parent" | "guardian") => void;
  onToast?: (text: string, tone?: "success" | "error" | "info") => void;
}

function validatePhoneForRegion(
  raw: string,
  region: AppRegion,
  allowEither = false
): { valid: boolean; normalized: string; error?: string } {
  const cleaned = raw.replace(/[\s\-().]/g, "");
  const tryIndian = () => {
    const m = cleaned.match(/^(?:\+?91)?([6-9]\d{9})$/);
    if (!m) return null;
    const ten = m[1];
    return `+91 ${ten.slice(0, 5)} ${ten.slice(5)}`;
  };
  const tryUs = () => {
    const m = cleaned.match(/^(?:\+?1)?([2-9]\d{2}[2-9]\d{6})$/);
    if (!m) return null;
    const ten = m[1];
    return `+1 (${ten.slice(0, 3)}) ${ten.slice(3, 6)}-${ten.slice(6)}`;
  };

  if (region === "US") {
    const us = tryUs();
    if (us) return { valid: true, normalized: us };
    if (allowEither) {
      const ind = tryIndian();
      if (ind) return { valid: true, normalized: ind };
    }
    return {
      valid: false,
      normalized: raw,
      error: "Enter a valid US phone number (+1 followed by 10 digits).",
    };
  }

  const ind = tryIndian();
  if (ind) return { valid: true, normalized: ind };
  if (allowEither) {
    const us = tryUs();
    if (us) return { valid: true, normalized: us };
  }
  return {
    valid: false,
    normalized: raw,
    error: "Enter a valid Indian mobile number (+91 followed by 10 digits starting with 6–9).",
  };
}

export const SetupScreen: React.FC<SetupScreenProps> = ({
  initialRole,
  language,
  initialPairCode = "",
  onLanguageChange,
  onBack,
  onComplete,
  onToast,
}) => {
  const t = getStrings(language);
  const [selectedRole, setSelectedRole] = useState<"parent" | "guardian">(initialRole);
  const [mode, setMode] = useState<"create" | "join">(
    initialPairCode ? "join" : "create"
  );
  const [step, setStep] = useState<1 | 2 | 3>(1);

  const [region, setRegion] = useState<AppRegion>("IN");
  const [parentName, setParentName] = useState("");
  const [guardianName, setGuardianName] = useState("");
  const [guardianPhone, setGuardianPhone] = useState("+91 ");
  const [phoneError, setPhoneError] = useState<string | null>(null);

  const [familyCodeInput, setFamilyCodeInput] = useState(initialPairCode);
  const [createdCode, setCreatedCode] = useState<string | null>(null);
  const [createdFamilyId, setCreatedFamilyId] = useState<string | null>(null);
  const [qrDataUrl, setQrDataUrl] = useState<string>("");
  const [copied, setCopied] = useState(false);

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!createdCode) return;
    const pairUrl = `${window.location.origin}/?pair=${createdCode}`;
    QRCode.toDataURL(pairUrl, {
      width: 220,
      margin: 2,
      color: { dark: "#03040A", light: "#ffffff" },
    })
      .then(setQrDataUrl)
      .catch(() => setQrDataUrl(""));
  }, [createdCode]);

  const handleDetailsContinue = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setPhoneError(null);

    if (!parentName.trim()) {
      setError("Please enter the parent's name.");
      return;
    }
    if (!guardianName.trim()) {
      setError("Please enter the guardian's name.");
      return;
    }
    const phoneCheck = validatePhoneForRegion(guardianPhone, region);
    if (!phoneCheck.valid) {
      setPhoneError(phoneCheck.error || "Invalid phone number.");
      return;
    }

    setLoading(true);
    try {
      const fam = await createFamilySetup({
        parentName: parentName.trim(),
        guardianName: guardianName.trim(),
        guardianPhone: phoneCheck.normalized,
        language,
        region,
        role: selectedRole,
      });
      setGuardianPhone(phoneCheck.normalized);
      setCreatedCode(fam.familyCode);
      setCreatedFamilyId(fam.id);
      setStep(2);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not complete setup. Try again.");
    } finally {
      setLoading(false);
    }
  };

  const handleJoinCode = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setPhoneError(null);

    if (!/^[0-9]{6}$/.test(familyCodeInput.trim())) {
      setError("Please enter the 6-digit family code shown on the parent's phone.");
      return;
    }
    if (!guardianName.trim()) {
      setError("Please enter your name.");
      return;
    }
    const phoneCheck = validatePhoneForRegion(guardianPhone, region, true);
    if (!phoneCheck.valid) {
      setPhoneError(phoneCheck.error || "Invalid phone number.");
      return;
    }

    setLoading(true);
    try {
      const familyId = await pairGuardianWithCode({
        code: familyCodeInput.trim(),
        guardianName: guardianName.trim(),
        guardianPhone: phoneCheck.normalized,
      });
      setCreatedFamilyId(familyId);
      setStep(3);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not join family.");
    } finally {
      setLoading(false);
    }
  };

  const handleCopyCode = async () => {
    if (!createdCode) return;
    try {
      await navigator.clipboard.writeText(createdCode);
      setCopied(true);
      onToast?.("Family code copied to clipboard", "success");
      setTimeout(() => setCopied(false), 2000);
    } catch {
      onToast?.("Could not copy code automatically", "error");
    }
  };

  const shareText = createdCode
    ? `Join our ScamShield family circle to protect ${parentName || "our parent"}. Use code ${createdCode} or open: ${window.location.origin}/?pair=${createdCode}`
    : "";

  const steps = [
    { num: 1, label: "1 Details" },
    { num: 2, label: "2 Pair" },
    { num: 3, label: "3 Done" },
  ];

  const pairingDigits = (createdCode || "").padEnd(6, " ").slice(0, 6).split("");

  return (
    <div className="min-h-screen relative text-[var(--ss-text)] flex flex-col items-center justify-center py-8 px-4">
      <SpaceBackground variant="subtle" />

      <div className="relative z-10 w-full max-w-[440px] mx-auto ss-enter">
        <button
          type="button"
          onClick={() => {
            if (step === 2 && mode === "join") setStep(1);
            else if (step === 3 && createdFamilyId) onComplete(createdFamilyId, selectedRole);
            else onBack();
          }}
          className="ss-chip min-h-[40px] mb-4 text-sm font-semibold hover:border-[var(--ss-accent)]/40"
        >
          <ArrowLeft className="w-4 h-4 text-[var(--ss-accent)]" />
          <span>Back</span>
        </button>

        <div className="ss-card p-6 sm:p-7 space-y-6">
          {/* Centered small GlowShield + Title */}
          <div className="flex flex-col items-center text-center space-y-2.5">
            <GlowShield color="blue" size={44} animate={false} />
            <div>
              <h1 className="font-display text-2xl font-bold ss-gradient-text">
                Family setup
              </h1>
              <p className="text-sm text-[var(--ss-text-2)] mt-0.5">
                Connect a parent and a guardian in under a minute.
              </p>
            </div>
          </div>

          {/* 3-Step Indicator */}
          <div className="grid grid-cols-3 gap-2" aria-label="Setup progress">
            {steps.map((s) => {
              const isActive = step === s.num;
              const isDone = step > s.num;
              return (
                <div
                  key={s.num}
                  className={`rounded-xl px-2.5 py-2 text-center text-xs font-bold border transition-colors whitespace-nowrap ${
                    isActive
                      ? "bg-[var(--ss-primary)] text-white border-[var(--ss-accent)]/40 shadow-[0_0_18px_rgba(47,91,255,0.45)]"
                      : isDone
                        ? "bg-[var(--ss-safe)]/15 text-[var(--ss-safe)] border-[var(--ss-safe)]/35"
                        : "bg-[var(--ss-surface-2)] text-[var(--ss-text-2)] border-[var(--ss-border)]"
                  }`}
                >
                  {s.label}
                </div>
              );
            })}
          </div>

          {/* Step 1: Role Choice + Details */}
          {step === 1 && (
            <>
              {/* Selectable Role Glass Cards */}
              {!initialPairCode && (
                <div className="space-y-2">
                  <p className="text-xs font-semibold text-[var(--ss-text-2)]">
                    Choose role for this device
                  </p>
                  <div className="grid grid-cols-2 gap-3" role="radiogroup" aria-label="Device role">
                    <button
                      type="button"
                      role="radio"
                      aria-checked={selectedRole === "parent"}
                      onClick={() => {
                        setSelectedRole("parent");
                        setMode("create");
                        setError(null);
                      }}
                      className={`text-left rounded-2xl p-4 border backdrop-blur-md transition-all flex flex-col gap-2 min-h-[108px] ${
                        selectedRole === "parent"
                          ? "bg-[#2F5BFF]/16 border-[#2F5BFF] shadow-[0_0_24px_rgba(47,91,255,0.42)]"
                          : "bg-[#0B0E22]/70 border-[var(--ss-border)] hover:border-[var(--ss-accent)]/40"
                      }`}
                    >
                      <div className="flex items-center justify-between">
                        <ShieldCheck
                          className={`w-5 h-5 ${
                            selectedRole === "parent"
                              ? "text-[var(--ss-accent)]"
                              : "text-[var(--ss-text-2)]"
                          }`}
                        />
                        {selectedRole === "parent" && (
                          <Check className="w-4 h-4 text-[var(--ss-accent)]" />
                        )}
                      </div>
                      <span className="font-display text-sm font-bold text-[var(--ss-text)]">
                        {t.iAmParent}
                      </span>
                      <span className="text-xs text-[var(--ss-text-2)] leading-snug">
                        Get spoken alerts &amp; call guard
                      </span>
                    </button>

                    <button
                      type="button"
                      role="radio"
                      aria-checked={selectedRole === "guardian"}
                      onClick={() => {
                        setSelectedRole("guardian");
                        setError(null);
                      }}
                      className={`text-left rounded-2xl p-4 border backdrop-blur-md transition-all flex flex-col gap-2 min-h-[108px] ${
                        selectedRole === "guardian"
                          ? "bg-[#2F5BFF]/16 border-[#2F5BFF] shadow-[0_0_24px_rgba(47,91,255,0.42)]"
                          : "bg-[#0B0E22]/70 border-[var(--ss-border)] hover:border-[var(--ss-accent)]/40"
                      }`}
                    >
                      <div className="flex items-center justify-between">
                        <Users
                          className={`w-5 h-5 ${
                            selectedRole === "guardian"
                              ? "text-[var(--ss-accent)]"
                              : "text-[var(--ss-text-2)]"
                          }`}
                        />
                        {selectedRole === "guardian" && (
                          <Check className="w-4 h-4 text-[var(--ss-accent)]" />
                        )}
                      </div>
                      <span className="font-display text-sm font-bold text-[var(--ss-text)]">
                        {t.protectMyParent}
                      </span>
                      <span className="text-xs text-[var(--ss-text-2)] leading-snug">
                        Receive alerts &amp; pause payments
                      </span>
                    </button>
                  </div>
                </div>
              )}

              {(selectedRole === "guardian" || initialPairCode) && (
                <div className="grid grid-cols-2 gap-1.5 p-1 bg-[var(--ss-surface-2)] border border-[var(--ss-border)] rounded-xl">
                  <button
                    type="button"
                    onClick={() => {
                      setMode("create");
                      setError(null);
                    }}
                    className={`py-2 px-2.5 rounded-lg text-xs sm:text-sm font-bold transition-colors min-h-[42px] whitespace-nowrap ${
                      mode === "create"
                        ? "bg-[var(--ss-primary)] text-white shadow-[0_0_16px_rgba(47,91,255,0.45)]"
                        : "text-[var(--ss-text-2)] hover:text-[var(--ss-text)]"
                    }`}
                  >
                    Create new family
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setMode("join");
                      setError(null);
                    }}
                    className={`py-2 px-2.5 rounded-lg text-xs sm:text-sm font-bold transition-colors min-h-[42px] whitespace-nowrap ${
                      mode === "join"
                        ? "bg-[var(--ss-primary)] text-white shadow-[0_0_16px_rgba(47,91,255,0.45)]"
                        : "text-[var(--ss-text-2)] hover:text-[var(--ss-text)]"
                    }`}
                  >
                    Join with 6-digit code
                  </button>
                </div>
              )}

              {error && (
                <div
                  role="alert"
                  className="rounded-xl border border-[var(--ss-scam)]/45 bg-[var(--ss-scam)]/12 p-3.5 text-sm font-semibold text-[#FF8A95]"
                >
                  {error}
                </div>
              )}

              {mode === "create" ? (
                <form onSubmit={handleDetailsContinue} className="space-y-4">
                  <div>
                    <label
                      htmlFor="parent-name"
                      className="block text-sm font-semibold text-[var(--ss-text)] mb-1.5"
                    >
                      Parent's name
                    </label>
                    <input
                      id="parent-name"
                      type="text"
                      value={parentName}
                      onChange={(e) => setParentName(e.target.value)}
                      required
                      placeholder="e.g. Lakshmi or Dad"
                      className="ss-input min-h-[48px] px-4 text-base"
                    />
                  </div>

                  <div>
                    <label
                      htmlFor="guardian-name"
                      className="block text-sm font-semibold text-[var(--ss-text)] mb-1.5"
                    >
                      Guardian's name
                    </label>
                    <input
                      id="guardian-name"
                      type="text"
                      value={guardianName}
                      onChange={(e) => setGuardianName(e.target.value)}
                      required
                      placeholder="e.g. Karthik"
                      className="ss-input min-h-[48px] px-4 text-base"
                    />
                  </div>

                  <div>
                    <p className="block text-sm font-semibold text-[var(--ss-text)] mb-1.5">
                      Region
                    </p>
                    <div className="grid grid-cols-2 gap-2">
                      {(["IN", "US"] as AppRegion[]).map((code) => (
                        <button
                          key={code}
                          type="button"
                          onClick={() => {
                            setRegion(code);
                            setPhoneError(null);
                            if (
                              guardianPhone.trim() === "" ||
                              guardianPhone.trim() === "+91" ||
                              guardianPhone.trim() === "+1"
                            ) {
                              setGuardianPhone(`${REGION_CONFIG[code].phonePrefix} `);
                            }
                          }}
                          className={`min-h-[46px] text-sm font-bold whitespace-nowrap ${
                            region === code ? "ss-btn-primary" : "ss-btn-ghost"
                          }`}
                        >
                          {REGION_CONFIG[code].label}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div>
                    <label
                      htmlFor="guardian-phone"
                      className="block text-sm font-semibold text-[var(--ss-text)] mb-1.5"
                    >
                      Guardian's phone ({REGION_CONFIG[region].phonePrefix})
                    </label>
                    <input
                      id="guardian-phone"
                      type="tel"
                      value={guardianPhone}
                      onChange={(e) => {
                        setGuardianPhone(e.target.value);
                        if (phoneError) setPhoneError(null);
                      }}
                      required
                      placeholder={REGION_CONFIG[region].phonePlaceholder}
                      aria-invalid={Boolean(phoneError)}
                      className={`ss-input min-h-[48px] px-4 text-base ${
                        phoneError ? "!border-[var(--ss-scam)]" : ""
                      }`}
                    />
                    {phoneError && (
                      <p className="mt-1.5 text-sm font-semibold text-[#FF8A95]">
                        {phoneError}
                      </p>
                    )}
                  </div>

                  <div>
                    <p className="block text-sm font-semibold text-[var(--ss-text)] mb-1">
                      Voice language for parent
                    </p>
                    <p className="text-xs text-[var(--ss-text-2)] mb-2">
                      The app interface stays in English; only spoken warnings and voice replies use this language.
                    </p>
                    <div className="grid grid-cols-3 gap-2">
                      {(["en", "ta", "hi"] as const).map((code) => (
                        <button
                          key={code}
                          type="button"
                          onClick={() => onLanguageChange(code)}
                          className={`min-h-[46px] px-2 text-sm font-bold whitespace-nowrap ${
                            language === code ? "ss-btn-primary" : "ss-btn-ghost"
                          }`}
                        >
                          {t.voiceLanguageLabels[code]}
                        </button>
                      ))}
                    </div>
                  </div>

                  <p className="flex items-center gap-2 text-xs text-[var(--ss-text-2)]">
                    <Lock className="w-4 h-4 text-[var(--ss-safe)] shrink-0" />
                    <span>Your family's data is private and secure.</span>
                  </p>

                  <div className="flex gap-3 pt-1">
                    <button
                      type="button"
                      onClick={onBack}
                      className="min-h-[52px] px-4 ss-btn-ghost text-base"
                    >
                      Back
                    </button>
                    <button
                      type="submit"
                      disabled={loading}
                      className="flex-1 min-h-[52px] ss-btn-primary text-base"
                    >
                      {loading ? "Saving..." : "Continue"}
                    </button>
                  </div>
                </form>
              ) : (
                <form onSubmit={handleJoinCode} className="space-y-4">
                  <div>
                    <label
                      htmlFor="pair-code"
                      className="block text-sm font-semibold text-[var(--ss-text)] mb-1.5"
                    >
                      6-digit family code from parent's phone
                    </label>
                    <div className="relative">
                      <KeyRound className="w-5 h-5 text-[var(--ss-accent)] absolute left-4 top-1/2 -translate-y-1/2" />
                      <input
                        id="pair-code"
                        type="text"
                        inputMode="numeric"
                        maxLength={6}
                        value={familyCodeInput}
                        onChange={(e) => setFamilyCodeInput(e.target.value.replace(/\D/g, ""))}
                        required
                        placeholder="123456"
                        className="ss-input min-h-[54px] pl-12 pr-4 font-mono text-2xl tracking-[0.22em] tabular-nums"
                      />
                    </div>
                  </div>

                  <div>
                    <label
                      htmlFor="join-guardian-name"
                      className="block text-sm font-semibold text-[var(--ss-text)] mb-1.5"
                    >
                      Your name (Guardian)
                    </label>
                    <input
                      id="join-guardian-name"
                      type="text"
                      value={guardianName}
                      onChange={(e) => setGuardianName(e.target.value)}
                      required
                      placeholder="e.g. Karthik"
                      className="ss-input min-h-[48px] px-4 text-base"
                    />
                  </div>

                  <div>
                    <label
                      htmlFor="join-guardian-phone"
                      className="block text-sm font-semibold text-[var(--ss-text)] mb-1.5"
                    >
                      Your phone number (+91 or +1)
                    </label>
                    <input
                      id="join-guardian-phone"
                      type="tel"
                      value={guardianPhone}
                      onChange={(e) => {
                        setGuardianPhone(e.target.value);
                        if (phoneError) setPhoneError(null);
                      }}
                      required
                      placeholder="+91 98765 43210 or +1 (555) 234-5678"
                      className={`ss-input min-h-[48px] px-4 text-base ${
                        phoneError ? "!border-[var(--ss-scam)]" : ""
                      }`}
                    />
                    {phoneError && (
                      <p className="mt-1.5 text-sm font-semibold text-[#FF8A95]">
                        {phoneError}
                      </p>
                    )}
                  </div>

                  <p className="flex items-center gap-2 text-xs text-[var(--ss-text-2)]">
                    <Lock className="w-4 h-4 text-[var(--ss-safe)] shrink-0" />
                    <span>Your family's data is private and secure.</span>
                  </p>

                  <div className="flex gap-3 pt-1">
                    <button
                      type="button"
                      onClick={onBack}
                      className="min-h-[52px] px-4 ss-btn-ghost text-base"
                    >
                      Back
                    </button>
                    <button
                      type="submit"
                      disabled={loading}
                      className="flex-1 min-h-[52px] ss-btn-primary text-base"
                    >
                      {loading ? "Pairing..." : "Continue"}
                    </button>
                  </div>
                </form>
              )}
            </>
          )}

          {/* Step 2: Pair Devices (6-Digit Code in Individual Glass Boxes + White QR Tile) */}
          {step === 2 && createdCode && (
            <div className="space-y-5 text-center">
              <div className="space-y-1">
                <h2 className="font-display text-xl font-bold text-[var(--ss-text)]">
                  Pair {guardianName || "Guardian"}'s device
                </h2>
                <p className="text-sm text-[var(--ss-text-2)]">
                  Have the guardian enter this 6-digit code or scan the QR code with their camera.
                </p>
              </div>

              <div className="space-y-3">
                <p className="text-xs font-bold uppercase tracking-wider text-[var(--ss-text-2)]">
                  6-digit family code
                </p>

                {/* Individual Glass Digit Boxes */}
                <div
                  aria-label={`Family pairing code ${createdCode}`}
                  className="grid grid-cols-6 gap-2"
                >
                  {pairingDigits.map((digit, idx) => (
                    <div
                      key={idx}
                      className="h-14 rounded-xl bg-[#0B0E22]/85 border border-[rgba(135,185,219,0.3)] backdrop-blur-md shadow-[inset_0_1px_0_rgba(255,255,255,0.08),0_0_18px_rgba(47,91,255,0.22)] flex items-center justify-center font-mono text-2xl sm:text-3xl font-bold text-[var(--ss-text)] tabular-nums"
                    >
                      {digit}
                    </div>
                  ))}
                </div>

                <div className="flex flex-wrap justify-center gap-2.5 pt-2">
                  <button
                    type="button"
                    onClick={() => void handleCopyCode()}
                    className="ss-btn-ghost min-h-[44px] px-4 text-sm"
                  >
                    {copied ? (
                      <Check className="w-4 h-4 text-[var(--ss-safe)]" />
                    ) : (
                      <Copy className="w-4 h-4" />
                    )}
                    <span>{copied ? "Copied" : "Copy"}</span>
                  </button>

                  <a
                    href={`https://wa.me/?text=${encodeURIComponent(shareText)}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="ss-btn-safe min-h-[44px] px-4 text-sm"
                  >
                    <Share2 className="w-4 h-4" />
                    <span>Share via WhatsApp</span>
                  </a>
                </div>
              </div>

              {/* Scannable QR Code on White Rounded Tile */}
              {qrDataUrl && (
                <div className="flex flex-col items-center gap-2 pt-1">
                  <div className="p-3.5 rounded-2xl bg-[#FFFFFF] shadow-[0_12px_32px_rgba(3,4,10,0.55)]">
                    <img
                      src={qrDataUrl}
                      alt={`QR code to pair family code ${createdCode}`}
                      className="w-44 h-44 block"
                    />
                  </div>
                  <p className="text-xs text-[var(--ss-text-2)] flex items-center gap-1.5">
                    <QrCode className="w-4 h-4 text-[var(--ss-accent)]" />
                    <span>Scan to pair instantly</span>
                  </p>
                </div>
              )}

              <button
                type="button"
                onClick={() => setStep(3)}
                className="w-full min-h-[52px] ss-btn-primary text-base"
              >
                Continue
              </button>
            </div>
          )}

          {/* Step 3: Done */}
          {step === 3 && createdFamilyId && (
            <div className="space-y-6 text-center py-2">
              <div className="w-16 h-16 rounded-2xl bg-[var(--ss-safe)]/15 border border-[var(--ss-safe)]/35 text-[var(--ss-safe)] flex items-center justify-center mx-auto shadow-[0_0_24px_rgba(34,211,154,0.3)]">
                <CheckCircle2 className="w-9 h-9" />
              </div>
              <div className="space-y-2">
                <h2 className="font-display text-2xl font-bold ss-gradient-text">
                  You're all set
                </h2>
                <p className="text-base text-[var(--ss-text-2)]">
                  ScamShield is active for {parentName || "your parent"} and linked to{" "}
                  {guardianName || "your guardian"}.
                </p>
              </div>
              <button
                type="button"
                onClick={() => onComplete(createdFamilyId, selectedRole)}
                className="w-full min-h-[56px] ss-btn-primary text-lg"
              >
                {selectedRole === "parent" ? "Open Parent Home" : "Open Guardian Alerts"}
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
