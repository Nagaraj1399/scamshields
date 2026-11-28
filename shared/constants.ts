export const DECISION = "gemini-decision-1" as const;
export const REASONING = "gemini-4-neon" as const;
export const WORKER = "gemini-4-hydrogen" as const;
export const LIVE = "gemini-3.8-live" as const;
export const SANDBOX_AGENT = "antigravity-preview-09-2026" as const;
export const RESEARCH_AGENT = "deep-research-preview-04-2026" as const;
export const TRANSCRIBE = "gemini-3.5-transcribe" as const;
export const TRANSCRIBE_LIVE = "gemini-3.5-transcribe-live" as const;
export const TTS = "gemini-3.8-flash-lite-tts" as const;
export const TTS_FLASH = "gemini-3.8-flash-tts" as const;

export const SCAM_TYPES = [
  "fake_investment_tips",
  "digital_arrest_police",
  "kyc_update",
  "upi_collect_request",
  "parcel_customs",
  "fake_job",
  "lottery_prize",
  "relative_impersonation",
  "toll_or_delivery",
  "bank_impersonation",
  "tech_support",
  "government_impersonation",
  "other",
] as const;

export type ScamType = (typeof SCAM_TYPES)[number];
export type AppLanguage = "ta" | "hi" | "en";
export type AppRegion = "IN" | "US";
export type VerdictType = "SCAM" | "SUSPICIOUS" | "SAFE";
export type SourceType = "text" | "screenshot" | "audio" | "video" | "live_call" | "share";

export interface RegionConfig {
  code: AppRegion;
  label: string;
  currencySymbol: string;
  currencyCode: string;
  locale: string;
  phonePrefix: string;
  phonePlaceholder: string;
  helplineLabel: string;
  helplineHref: string;
  helplineIsExternal: boolean;
  reportButtonLabel: string;
  reportPortalName: string;
  reportPortalUrl: string;
  draftButtonLabel: string;
  draftHeading: string;
  sentMoneySteps: string[];
}

export const REGION_CONFIG: Record<AppRegion, RegionConfig> = {
  IN: {
    code: "IN",
    label: "India",
    currencySymbol: "₹",
    currencyCode: "INR",
    locale: "en-IN",
    phonePrefix: "+91",
    phonePlaceholder: "+91 98765 43210",
    helplineLabel: "Call 1930 Cyber Helpline",
    helplineHref: "tel:1930",
    helplineIsExternal: false,
    reportButtonLabel: "Open cybercrime.gov.in",
    reportPortalName: "cybercrime.gov.in",
    reportPortalUrl: "https://cybercrime.gov.in/",
    draftButtonLabel: "Generate cybercrime report",
    draftHeading: "Cybercrime Report Draft",
    sentMoneySteps: [
      "1. Call 1930 Cyber Helpline immediately to freeze the transaction.",
      "2. Call your bank's fraud desk right away to block your account and UPI.",
      "3. Save screenshots of the payment receipt, UPI ID, and chat messages.",
    ],
  },
  US: {
    code: "US",
    label: "United States",
    currencySymbol: "$",
    currencyCode: "USD",
    locale: "en-US",
    phonePrefix: "+1",
    phonePlaceholder: "+1 (555) 234-5678",
    helplineLabel: "Report to the FTC",
    helplineHref: "https://reportfraud.ftc.gov/",
    helplineIsExternal: true,
    reportButtonLabel: "Report to the FTC (reportfraud.ftc.gov)",
    reportPortalName: "reportfraud.ftc.gov",
    reportPortalUrl: "https://reportfraud.ftc.gov/",
    draftButtonLabel: "Generate FTC fraud report draft",
    draftHeading: "FTC Fraud Report Draft",
    sentMoneySteps: [
      "1. Call your bank, credit card issuer, or payment app fraud desk immediately to stop or dispute the transfer.",
      "2. Report the scam to the Federal Trade Commission at reportfraud.ftc.gov.",
      "3. Save screenshots of texts, call logs, receipts, and gift card or transfer details.",
    ],
  },
};

export function getRegionConfig(region?: AppRegion | string): RegionConfig {
  return region === "US" ? REGION_CONFIG.US : REGION_CONFIG.IN;
}

export function formatRegionAmount(amount: number, region?: AppRegion | string): string {
  const cfg = getRegionConfig(region);
  return `${cfg.currencySymbol}${Math.round(amount).toLocaleString(cfg.locale)}`;
}

