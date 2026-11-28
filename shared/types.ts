import type { AppLanguage, AppRegion, ScamType, SourceType, VerdictType } from "./constants.ts";

export interface ExtractedEntities {
  original_text: string;
  detected_language: string;
  english_text: string;
  phone_numbers: string[];
  upi_ids: string[];
  links: string[];
  app_or_company_names: string[];
  amount_inr: number;
}

export interface ParallelWorkerItemResult {
  kind: "message" | "link" | "screenshot" | "audio";
  item: string;
  summary: string;
  red_flags: string[];
  needs_sandbox: boolean;
  status: "done" | "error";
  latencyMs?: number;
  sandboxStatus?: "inspected" | "unavailable";
  sandboxVerdict?: VerdictType;
  sandboxUrl?: string;
  errorMessage?: string;
}

export interface WhyDetails {
  isScamProb: number;
  isScamConfidence?: number;
  minConfidence?: number;
  scamTypeConfidence: number;
  pressureScore: number;
  pressureLabel: string;
  pressureConfidence: number;
  asksFor: string;
  asksForConfidence: number;
  scamTypeProbabilities: Record<string, number>;
  asksForProbabilities: Record<string, number>;
  pressureProbabilities: Record<string, number>;
  impersonatesAuthorityProb?: number;
  impersonatesAuthorityConfidence?: number;
  injectionAttemptProb?: number;
  injectionAttemptConfidence?: number;
  escalationReason: string;
  neonReason?: string;
  neonRedFlags?: string[];
  workerItems?: ParallelWorkerItemResult[];
  sandboxResults?: LinkXrayResult[];
}

export interface CheckAnalysisResult {
  extracted: ExtractedEntities;
  verdict: VerdictType;
  scamType: ScamType;
  asksFor: string;
  pressureLevel: number;
  isScamProb: number;
  scamTypeConfidence: number;
  pressureConfidence: number;
  asksForConfidence: number;
  decisionLatencyMs: number;
  triageMode: "decision-1" | "hydrogen";
  escalatedToNeon: boolean;
  reasonLocal: string;
  whatToDoLocal: string;
  rememberTipLocal: string;
  pauseBeforePay?: boolean;
  workerItems?: ParallelWorkerItemResult[];
  sandboxResults?: LinkXrayResult[];
  whyDetails: WhyDetails;
}

export interface LinkXrayResult {
  url: string;
  verdict: VerdictType;
  finalUrl: string;
  pageTitle: string;
  domainAge?: string;
  screenshotUrl?: string;
  asksLoginOrOtp: boolean;
  downloadsApk: boolean;
  requestsPayment: boolean;
  imitatedBrand: string;
  redirectChain: string[];
  summaryLocal: string;
  stepsTrace: string[];
}

export interface VideoFlag {
  timestampSec: number;
  timestampLabel: string;
  category: string;
  evidence: string;
  severity: "high" | "medium" | "low";
}

export interface VideoCheckResult {
  overallVerdict: VerdictType;
  summaryLocal: string;
  flags: VideoFlag[];
}

export interface ResearchReportResult {
  entityName: string;
  isRegistered: "registered" | "unregistered" | "flagged" | "unclear";
  summaryLocal: string;
  findings: string[];
  citations: Array<{ title: string; url: string }>;
}

export interface CybercrimeDraft {
  title: string;
  incidentSummary: string;
  timeline: string[];
  suspectedEntities: string;
  amountInr: number;
  filingChecklist: string[];
  disclaimer: string;
  region?: AppRegion;
}

export interface ScamLesson {
  scamType: string;
  title: string;
  howItWorks: string;
  warningSigns: string[];
  whatToDo: string;
  rememberTip: string;
}

export type ParentLivePhase =
  | "idle"
  | "listening"
  | "warning"
  | "paused"
  | "guardian_decision";

export interface ParentLiveState {
  phase: ParentLivePhase;
  alertId?: string;
  scamType?: string;
  asksFor?: string;
  caption?: string;
  guardianDecision?: "" | "hold_scam" | "safe";
  updatedAtIso: string;
}

export interface FamilyDoc {
  id: string;
  familyCode: string;
  parentUid: string;
  guardianUid: string;
  parentName: string;
  guardianName: string;
  guardianPhone: string;
  language: AppLanguage;
  region?: AppRegion;
  parentLiveState?: ParentLiveState;
  protectedInr: number;
  checksCount: number;
  scamsCaughtCount: number;
  escalationsCount: number;
  sandboxCount: number;
  videoCount: number;
  researchCount: number;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface ScamCheckDoc {
  id: string;
  familyId: string;
  createdByUid: string;
  parentUid: string;
  guardianUid: string;
  sourceType: SourceType;
  language: AppLanguage;
  originalText: string;
  englishText: string;
  detectedLanguage: string;
  phoneNumbers: string[];
  upiIds: string[];
  links: string[];
  appOrCompanyNames: string[];
  amountInr: number;
  verdict: VerdictType;
  scamType: string;
  asksFor: string;
  pressureLevel: number;
  isScamProb: number;
  scamTypeConfidence: number;
  pressureConfidence: number;
  asksForConfidence: number;
  decisionLatencyMs: number;
  triageMode: "decision-1" | "hydrogen";
  escalatedToNeon: boolean;
  reasonLocal: string;
  whatToDoLocal: string;
  rememberTipLocal: string;
  patternMatchesCount: number;
  userHelpful: "" | "up" | "down";
  userConfirmedScam: "" | "yes" | "no" | "unsure";
  guardianGroundTruth: "" | "confirmed_scam" | "false_alarm";
  urgentSentMoney: boolean;
  whyDetails: WhyDetails;
  linkXray?: LinkXrayResult;
  videoFlags?: VideoFlag[];
  researchReport?: ResearchReportResult;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface PauseTimelineEvent {
  step:
    | "detected"
    | "paused"
    | "guardian_hold_scam"
    | "guardian_safe"
    | "parent_continued_anyway";
  label: string;
  atIso: string;
  actor?: string;
}

export interface GuardianAlertDoc {
  id: string;
  familyId: string;
  checkId: string;
  createdByUid: string;
  parentUid: string;
  guardianUid: string;
  urgent: boolean;
  verdict: "SCAM" | "SUSPICIOUS" | "URGENT";
  scamType: string;
  asksFor?: string;
  pauseBeforePay?: boolean;
  guardianDecision?: "" | "hold_scam" | "safe";
  decidedAt?: unknown;
  decidedBy?: string;
  parentContinuedAnyway?: boolean;
  pauseTimeline?: PauseTimelineEvent[];
  maskedEntities: string;
  amountInr: number;
  evidenceQuote: string;
  sourceType: "check" | "live_call" | "video" | "urgent_money";
  status: "new" | "acknowledged" | "confirmed_scam" | "false_alarm";
  blockedPhoneDone: boolean;
  blockedUpiDone: boolean;
  cybercrimeDraft?: CybercrimeDraft;
  decisionDetails?: {
    decisionLatencyMs?: number;
    triageMode?: "decision-1" | "hydrogen";
    escalatedToNeon?: boolean;
    reasonLocal?: string;
    whyDetails?: WhyDetails;
  };
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface WeeklySummaryDoc {
  id: string;
  familyId: string;
  createdByUid: string;
  parentUid: string;
  guardianUid: string;
  summaryText: string;
  riskTrend: "rising" | "stable" | "improving";
  checksAnalyzed: number;
  scamsBlocked: number;
  avgRiskScore: number;
  createdAt?: unknown;
}

export interface ScamPatternDoc {
  id: string;
  patternKey: string;
  kind: "phone" | "upi" | "link" | "app";
  maskedValue: string;
  scamType: string;
  reportCount: number;
  confirmedCount: number;
  totalInr: number;
  isAnonymized: boolean;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface RadarReportDoc {
  id: string;
  createdByUid: string;
  scamType: string;
  amountInr: number;
  maskedIndicator: string;
  dayKey: string;
  isAnonymized: boolean;
  createdAt?: unknown;
}

export interface PilotStudyDoc {
  id: string;
  createdByUid: string;
  testerFirstName: string;
  ageGroup: "50-59" | "60-69" | "70-79" | "80+";
  language: AppLanguage;
  messagesChecked: string;
  identifiedScam: boolean;
  timeTakenSec: number;
  quote: string;
  createdAt?: unknown;
}

export interface GlobalCounterDoc {
  familiesProtected: number;
  scamsCaught: number;
  protectedInr: number;
  checksTotal: number;
  decisionLatencySumMs: number;
  decisionLatencyCount: number;
  confirmedTrueCount: number;
  groundTruthTotalCount: number;
  escalationsToNeon: number;
  linksInspected: number;
  videosAnalyzed: number;
  legitimacyReports: number;
  updatedAt?: unknown;
}

export type CallGuardAsksFor =
  | "money_transfer"
  | "otp_or_pin"
  | "remote_access_app"
  | "id_documents"
  | "gift_cards_or_crypto"
  | "nothing_yet"
  | "other";

export type CallGuardScamType =
  | "digital_arrest_police"
  | "fake_investment_tips"
  | "bank_kyc_impersonation"
  | "bank_impersonation"
  | "government_impersonation"
  | "family_emergency"
  | "courier_or_customs"
  | "toll_or_delivery"
  | "tech_support"
  | "lottery_or_prize"
  | "legitimate_call"
  | "other";

export interface CallGuardScoreResult {
  isScamProb: number;
  isScamConfidence: number;
  asksFor: CallGuardAsksFor;
  asksForConfidence: number;
  asksForProbabilities: Record<string, number>;
  scamType: CallGuardScamType;
  scamTypeConfidence: number;
  scamTypeProbabilities: Record<string, number>;
  pressureScore: number;
  pressureConfidence: number;
  pressureProbabilities: Record<string, number>;
  impersonatesAuthorityProb: number;
  impersonatesAuthorityConfidence: number;
  injectionAttemptProb?: number;
  injectionAttemptConfidence?: number;
  minConfidence: number;
  decisionLatencyMs: number;
  triageMode: "decision-1" | "hydrogen";
  escalatedToNeon: boolean;
  neonVerdict?: "scam" | "suspicious" | "safe";
  neonReason?: string;
  neonWhatToDo?: string;
  neonRedFlags?: string[];
  shouldWarn: boolean;
  cooldownSuppressed: boolean;
  pauseBeforePay: boolean;
  pauseBeforePayTrigger?: string;
  pauseBeforePayProb?: number;
}

