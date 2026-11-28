import type { AppLanguage } from "../../shared/constants.ts";

export interface UIStrings {
  tagline: string;
  heroTitle: string;
  heroSub: string;
  stat1: string;
  stat2: string;
  step1Title: string;
  step1Desc: string;
  step2Title: string;
  step2Desc: string;
  step3Title: string;
  step3Desc: string;
  iAmParent: string;
  protectMyParent: string;
  checkThisBtn: string;
  protectCallBtn: string;
  listenCallLabels: Record<AppLanguage, string>;
  voicePromptBtn: string;
  listening: string;
  checkingCarefully: string;
  checkPlaceholder: string;
  checkNow: string;
  uploadScreenshot: string;
  uploadAudio: string;
  uploadVideo: string;
  verdictScam: string;
  verdictSuspicious: string;
  verdictSafe: string;
  whatToDo: string;
  rememberThis: string;
  call1930: string;
  callGuardian: string;
  sentMoneyBtn: string;
  sentMoneyUrgentTitle: string;
  sentMoneySteps: string[];
  inspectLinkBtn: string;
  videoCheckBtn: string;
  researchBtn: string;
  readAloud: string;
  stopReading: string;
  wasHelpful: string;
  reallyScam: string;
  yes: string;
  no: string;
  notSure: string;
  navHome: string;
  navCheck: string;
  navVoice: string;
  navHistory: string;
  navAlerts: string;
  navRadar: string;
  navImpact: string;
  navSettings: string;
  errorTitle: string;
  errorBody: string;
  retry: string;
  noAudioStored: string;
  scamTypeLabels: Record<string, string>;
  asksForLabels: Record<string, string>;
  voiceLanguageLabels: Record<AppLanguage, string>;
}

const EN_STRINGS: UIStrings = {
  tagline: "Real-time family protection powered by Gemini",
  heroTitle: "Scammers target parents first.",
  heroSub:
    "Put a suspicious call on speaker. ScamShield listens, warns in Tamil, Hindi or English, and alerts you before any money moves.",
  stat1: "₹22,495 crore lost to cyber fraud reported in India in 2025 — Ministry of Home Affairs",
  stat2: "1,03,488 senior citizens reported fraud worth ₹4,005 crore in 2025 — MHA, Rajya Sabha",
  step1Title: "1. Scam arrives",
  step1Desc: "A suspicious WhatsApp tip, SMS, link, or video call arrives on your parent's phone.",
  step2Title: "2. Gemini detects it in milliseconds",
  step2Desc: "ScamShield checks the message or call across any language and explains the risk clearly.",
  step3Title: "3. Parent is warned and guardian is alerted",
  step3Desc: "Your parent hears a calm warning while you receive an instant alert before any money moves.",
  iAmParent: "I'm a parent",
  protectMyParent: "Protect my parent",
  checkThisBtn: "Is this a scam?",
  protectCallBtn: "Listen to this call",
  listenCallLabels: {
    en: "Listen to this call",
    ta: "இந்த அழைப்பைக் கேளுங்கள்",
    hi: "इस कॉल को सुनें",
  },
  voicePromptBtn: "Ask ScamShield by voice",
  listening: "Listening... tap to stop",
  checkingCarefully: "Checking carefully…",
  checkPlaceholder: "Paste a WhatsApp message, SMS, link, or phone number here...",
  checkNow: "Check now",
  uploadScreenshot: "Screenshot",
  uploadAudio: "Call audio",
  uploadVideo: "Video call",
  verdictScam: "SCAM",
  verdictSuspicious: "SUSPICIOUS",
  verdictSafe: "LOOKS SAFE",
  whatToDo: "What to do now",
  rememberThis: "Remember this",
  call1930: "Call 1930 Cyber Helpline",
  callGuardian: "Call my guardian",
  sentMoneyBtn: "I already sent money",
  sentMoneyUrgentTitle: "Take these emergency steps right now",
  sentMoneySteps: [
    "1. Call 1930 Cyber Helpline immediately to freeze the transaction.",
    "2. Call your bank's fraud desk right away to block your account and UPI.",
    "3. Save screenshots of the payment receipt, UPI ID, and chat messages.",
  ],
  inspectLinkBtn: "Inspect link safely",
  videoCheckBtn: "Video call",
  researchBtn: "Investment legitimacy report",
  readAloud: "Read aloud",
  stopReading: "Stop",
  wasHelpful: "Was this helpful?",
  reallyScam: "Was it really a scam?",
  yes: "Yes",
  no: "No",
  notSure: "Not sure",
  navHome: "Home",
  navCheck: "Check",
  navVoice: "Voice",
  navHistory: "History",
  navAlerts: "Alerts",
  navRadar: "Radar",
  navImpact: "Impact",
  navSettings: "Settings",
  errorTitle: "Could not complete check",
  errorBody: "There was a problem reaching the protection service. Please try again.",
  retry: "Retry",
  noAudioStored: "We never store your call audio — only the transcript and verdict after your consent.",
  scamTypeLabels: {
    fake_investment_tips: "Fake Investment Tips",
    digital_arrest_police: "Digital Arrest / Fake Police",
    kyc_update: "Fake KYC Update",
    bank_kyc_impersonation: "Bank / KYC Impersonation",
    bank_impersonation: "Bank Impersonation",
    government_impersonation: "Government Impersonation (IRS / SSA)",
    upi_collect_request: "UPI Collect Fraud",
    parcel_customs: "Parcel / Customs Scam",
    courier_or_customs: "Courier / Customs Scam",
    family_emergency: "Family Emergency Scam",
    toll_or_delivery: "Toll / Package Delivery Scam",
    tech_support: "Tech Support Scam",
    fake_job: "Fake Job / Task Scam",
    lottery_prize: "Lottery / Prize Scam",
    lottery_or_prize: "Lottery / Prize Scam",
    relative_impersonation: "Relative Impersonation",
    legitimate_call: "Legitimate Call",
    other: "Other",
  },
  asksForLabels: {
    money_transfer: "Money transfer / UPI payment",
    otp: "OTP or banking PIN",
    otp_or_pin: "OTP or banking PIN",
    remote_access_app: "Remote-access app install",
    install_trading_app: "Unofficial trading / APK app install",
    personal_documents: "ID documents / bank card details",
    id_documents: "ID documents / bank card details",
    gift_cards_or_crypto: "Gift cards or cryptocurrency",
    nothing: "Nothing sensitive",
    nothing_yet: "Nothing sensitive yet",
    other: "Other sensitive request",
  },
  voiceLanguageLabels: {
    en: "English",
    ta: "Tamil",
    hi: "Hindi",
  },
};

export function getStrings(_voiceLang?: AppLanguage): UIStrings {
  return EN_STRINGS;
}
