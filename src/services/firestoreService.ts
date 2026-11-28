import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  increment,
  limit,
  onSnapshot,
  query,
  runTransaction,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
  type Unsubscribe,
} from "firebase/firestore";
import type { AppLanguage, AppRegion } from "../../shared/constants.ts";
import type {
  CheckAnalysisResult,
  CybercrimeDraft,
  FamilyDoc,
  GlobalCounterDoc,
  GuardianAlertDoc,
  LinkXrayResult,
  ParentLiveState,
  PauseTimelineEvent,
  PilotStudyDoc,
  RadarReportDoc,
  ResearchReportResult,
  ScamCheckDoc,
  ScamPatternDoc,
  VideoFlag,
  WeeklySummaryDoc,
} from "../../shared/types.ts";
import { auth, db, handleFirestoreError, OperationType } from "../firebase.ts";

export function maskIndicator(raw: string, kind: "phone" | "upi" | "link" | "app"): string {
  const s = raw.trim();
  if (!s) return "";
  if (kind === "phone") {
    const digits = s.replace(/\s+/g, "");
    if (digits.length <= 4) return "****";
    return `${digits.slice(0, 4)}****${digits.slice(-2)}`;
  }
  if (kind === "upi") {
    const [user, bank] = s.split("@");
    if (!bank) return `${s.slice(0, 2)}***`;
    return `${user.slice(0, 3)}***@${bank}`;
  }
  if (kind === "link") {
    try {
      const u = new URL(s.startsWith("http") ? s : `https://${s}`);
      const host = u.hostname;
      return host.length > 8 ? `${host.slice(0, 4)}***${host.slice(-6)}` : host;
    } catch {
      return `${s.slice(0, 6)}***`;
    }
  }
  return s.length > 24 ? `${s.slice(0, 20)}...` : s;
}

export async function hashPatternKey(kind: string, value: string): Promise<string> {
  const normalized = `${kind}:${value.trim().toLowerCase().replace(/\s+/g, "")}`;
  const data = new TextEncoder().encode(normalized);
  const hashBuffer = await crypto.subtle.digest("SHA-256", data);
  const hex = Array.from(new Uint8Array(hashBuffer))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
  return `pat_${hex.slice(0, 32)}`;
}

export function generateFamilyCode(): string {
  const arr = new Uint32Array(1);
  crypto.getRandomValues(arr);
  return String(100000 + (arr[0] % 900000));
}

export function todayDayKey(): string {
  return new Date().toISOString().slice(0, 10);
}

export async function getUserProfile(uid: string) {
  const path = `users/${uid}`;
  try {
    const snap = await getDoc(doc(db, "users", uid));
    return snap.exists() ? (snap.data() as { uid: string; familyId: string; role: "parent" | "guardian"; displayName: string; email: string }) : null;
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, path);
  }
}

export async function ensureUserProfile(role: "parent" | "guardian", familyId = "") {
  const user = auth.currentUser;
  if (!user) throw new Error("Please sign in first.");
  const path = `users/${user.uid}`;
  try {
    const existing = await getDoc(doc(db, "users", user.uid));
    if (!existing.exists()) {
      await setDoc(doc(db, "users", user.uid), {
        uid: user.uid,
        displayName: (user.displayName || user.email?.split("@")[0] || "User").slice(0, 120),
        email: (user.email || "user@example.com").slice(0, 254),
        familyId,
        role,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else if (familyId) {
      await updateDoc(doc(db, "users", user.uid), {
        familyId,
        role,
        updatedAt: serverTimestamp(),
      });
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function createFamilySetup(params: {
  parentName: string;
  guardianName: string;
  guardianPhone: string;
  language: AppLanguage;
  region?: AppRegion;
  role: "parent" | "guardian";
}): Promise<FamilyDoc> {
  const user = auth.currentUser;
  if (!user) throw new Error("Sign in required.");

  const familyId = `fam_${crypto.randomUUID().replace(/-/g, "").slice(0, 20)}`;
  const familyCode = generateFamilyCode();

  const cleanGuardianPhone = params.guardianPhone.trim().slice(0, 32);
  if (!cleanGuardianPhone) {
    throw new Error("Guardian phone number is required.");
  }

  const familyRegion: AppRegion = params.region === "US" ? "US" : "IN";

  const familyData = {
    familyCode,
    parentUid: user.uid,
    guardianUid: params.role === "guardian" ? user.uid : "",
    parentName: params.parentName.trim().slice(0, 80) || "Parent",
    guardianName: params.guardianName.trim().slice(0, 80) || "Guardian",
    guardianPhone: cleanGuardianPhone,
    language: params.language,
    region: familyRegion,
    parentLiveState: {
      phase: "idle" as const,
      updatedAtIso: new Date().toISOString(),
    },
    protectedInr: 0,
    checksCount: 0,
    scamsCaughtCount: 0,
    escalationsCount: 0,
    sandboxCount: 0,
    videoCount: 0,
    researchCount: 0,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  try {
    const batch = writeBatch(db);
    batch.set(doc(db, "families", familyId), familyData);
    batch.set(doc(db, "familyCodes", familyCode), {
      code: familyCode,
      familyId,
      creatorUid: user.uid,
      parentName: familyData.parentName,
      language: familyData.language,
      createdAt: serverTimestamp(),
    });
    await batch.commit();

    await ensureUserProfile(params.role, familyId);
    await bumpGlobalCounters({ familiesProtected: 1 });

    return {
      id: familyId,
      ...familyData,
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `families/${familyId}`);
  }
}

export async function pairGuardianWithCode(params: {
  code: string;
  guardianName: string;
  guardianPhone: string;
}): Promise<string> {
  const user = auth.currentUser;
  if (!user) throw new Error("Sign in required.");
  const cleanCode = params.code.trim();
  if (!/^[0-9]{6}$/.test(cleanCode)) {
    throw new Error("Enter a valid 6-digit family code.");
  }

  let familyId = "";
  try {
    const codeSnap = await getDoc(doc(db, "familyCodes", cleanCode));
    if (!codeSnap.exists()) {
      throw new Error("Family code not found. Please verify the 6 digits.");
    }
    familyId = String(codeSnap.data().familyId);
  } catch (err) {
    if (err instanceof Error && err.message.includes("not found")) throw err;
    handleFirestoreError(err, OperationType.GET, `familyCodes/${cleanCode}`);
  }

  const cleanGuardianPhone = params.guardianPhone.trim().slice(0, 32);
  if (!cleanGuardianPhone) {
    throw new Error("Guardian phone number is required.");
  }

  try {
    await updateDoc(doc(db, "families", familyId), {
      guardianUid: user.uid,
      guardianName: params.guardianName.trim().slice(0, 80) || "Guardian",
      guardianPhone: cleanGuardianPhone,
      updatedAt: serverTimestamp(),
    });
    await ensureUserProfile("guardian", familyId);

    // Backfill guardianUid on existing checks/alerts if list permission allows (e.g. same-user role switch)
    try {
      const checksSnap = await getDocs(
        query(
          collection(db, "families", familyId, "checks"),
          where("familyId", "==", familyId),
          where("parentUid", "==", user.uid)
        )
      );
      const alertsSnap = await getDocs(
        query(
          collection(db, "families", familyId, "alerts"),
          where("familyId", "==", familyId),
          where("parentUid", "==", user.uid)
        )
      );
      const batch = writeBatch(db);
      checksSnap.forEach((d) => {
        batch.update(d.ref, { guardianUid: user.uid, updatedAt: serverTimestamp() });
      });
      alertsSnap.forEach((d) => {
        batch.update(d.ref, { guardianUid: user.uid, updatedAt: serverTimestamp() });
      });
      await batch.commit();
    } catch {
      // Newly paired second-device guardian cannot list pre-pairing parent-only docs; new alerts will include guardianUid
    }

    return familyId;
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `families/${familyId}`);
  }
}

export function subscribeFamily(familyId: string, onChange: (fam: FamilyDoc | null) => void): Unsubscribe {
  return onSnapshot(
    doc(db, "families", familyId),
    (snap) => {
      if (!snap.exists()) {
        onChange(null);
        return;
      }
      onChange({ id: snap.id, ...(snap.data() as Omit<FamilyDoc, "id">) });
    },
    (err) => handleFirestoreError(err, OperationType.GET, `families/${familyId}`)
  );
}

function toMillis(ts: unknown): number {
  if (ts && typeof ts === "object" && "toMillis" in ts && typeof (ts as { toMillis: () => number }).toMillis === "function") {
    return (ts as { toMillis: () => number }).toMillis();
  }
  return 0;
}

export function subscribeChecks(
  family: FamilyDoc,
  uid: string,
  onChange: (checks: ScamCheckDoc[]) => void
): Unsubscribe {
  const uidField = family.parentUid === uid ? "parentUid" : "guardianUid";
  const q = query(
    collection(db, "families", family.id, "checks"),
    where("familyId", "==", family.id),
    where(uidField, "==", uid),
    limit(50)
  );
  return onSnapshot(
    q,
    (snap) => {
      const rows = snap.docs
        .map((d) => ({ id: d.id, ...(d.data() as Omit<ScamCheckDoc, "id">) }))
        .sort((a, b) => toMillis(b.createdAt) - toMillis(a.createdAt));
      onChange(rows);
    },
    (err) => handleFirestoreError(err, OperationType.LIST, `families/${family.id}/checks`)
  );
}

export function subscribeAlerts(
  family: FamilyDoc,
  uid: string,
  onChange: (alerts: GuardianAlertDoc[]) => void
): Unsubscribe {
  const uidField = family.parentUid === uid ? "parentUid" : "guardianUid";
  const q = query(
    collection(db, "families", family.id, "alerts"),
    where("familyId", "==", family.id),
    where(uidField, "==", uid),
    limit(50)
  );
  return onSnapshot(
    q,
    (snap) => {
      const rows = snap.docs
        .map((d) => ({ id: d.id, ...(d.data() as Omit<GuardianAlertDoc, "id">) }))
        .sort((a, b) => toMillis(b.createdAt) - toMillis(a.createdAt));
      onChange(rows);
    },
    (err) => handleFirestoreError(err, OperationType.LIST, `families/${family.id}/alerts`)
  );
}

export function subscribeSummaries(
  family: FamilyDoc,
  uid: string,
  onChange: (summaries: WeeklySummaryDoc[]) => void
): Unsubscribe {
  const uidField = family.parentUid === uid ? "parentUid" : "guardianUid";
  const q = query(
    collection(db, "families", family.id, "summaries"),
    where("familyId", "==", family.id),
    where(uidField, "==", uid),
    limit(15)
  );
  return onSnapshot(
    q,
    (snap) => {
      const rows = snap.docs
        .map((d) => ({ id: d.id, ...(d.data() as Omit<WeeklySummaryDoc, "id">) }))
        .sort((a, b) => toMillis(b.createdAt) - toMillis(a.createdAt));
      onChange(rows);
    },
    (err) => handleFirestoreError(err, OperationType.LIST, `families/${family.id}/summaries`)
  );
}

export async function lookupPatternMemory(indicators: {
  phones: string[];
  upis: string[];
  links: string[];
  apps: string[];
}): Promise<{ totalReports: number; matchedLabels: string[] }> {
  const queries: Array<{ kind: "phone" | "upi" | "link" | "app"; value: string }> = [
    ...indicators.phones.map((v) => ({ kind: "phone" as const, value: v })),
    ...indicators.upis.map((v) => ({ kind: "upi" as const, value: v })),
    ...indicators.links.map((v) => ({ kind: "link" as const, value: v })),
    ...indicators.apps.map((v) => ({ kind: "app" as const, value: v })),
  ].slice(0, 10);

  let totalReports = 0;
  const matchedLabels: string[] = [];

  for (const item of queries) {
    const key = await hashPatternKey(item.kind, item.value);
    try {
      const snap = await getDoc(doc(db, "scamPatterns", key));
      if (snap.exists()) {
        const data = snap.data() as ScamPatternDoc;
        totalReports += data.reportCount;
        matchedLabels.push(data.maskedValue);
      }
    } catch (err) {
      handleFirestoreError(err, OperationType.GET, `scamPatterns/${key}`);
    }
  }
  return { totalReports, matchedLabels };
}

export async function recordPatternIndicators(params: {
  phones: string[];
  upis: string[];
  links: string[];
  apps: string[];
  scamType: string;
  amountInr: number;
  confirmed?: boolean;
}) {
  const items: Array<{ kind: "phone" | "upi" | "link" | "app"; value: string }> = [
    ...params.phones.map((v) => ({ kind: "phone" as const, value: v })),
    ...params.upis.map((v) => ({ kind: "upi" as const, value: v })),
    ...params.links.map((v) => ({ kind: "link" as const, value: v })),
    ...params.apps.map((v) => ({ kind: "app" as const, value: v })),
  ].slice(0, 8);

  for (const item of items) {
    const key = await hashPatternKey(item.kind, item.value);
    const ref = doc(db, "scamPatterns", key);
    const masked = maskIndicator(item.value, item.kind);
    try {
      await runTransaction(db, async (tx) => {
        const snap = await tx.get(ref);
        if (!snap.exists()) {
          tx.set(ref, {
            patternKey: key,
            kind: item.kind,
            maskedValue: masked,
            scamType: params.scamType,
            reportCount: 1,
            confirmedCount: params.confirmed ? 1 : 0,
            totalInr: params.amountInr,
            isAnonymized: true,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        } else {
          tx.update(ref, {
            reportCount: increment(1),
            confirmedCount: increment(params.confirmed ? 1 : 0),
            totalInr: increment(params.amountInr),
            scamType: params.scamType,
            updatedAt: serverTimestamp(),
          });
        }
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `scamPatterns/${key}`);
    }
  }
}

export async function saveCheckAndMaybeAlert(params: {
  family: FamilyDoc;
  sourceType: "text" | "screenshot" | "audio" | "video" | "live_call" | "share";
  language: AppLanguage;
  analysis: CheckAnalysisResult;
  patternMatchesCount: number;
  videoFlags?: VideoFlag[];
}): Promise<{ checkId: string; alertId?: string }> {
  const user = auth.currentUser;
  if (!user) throw new Error("Sign in required.");

  const checkId = `chk_${crypto.randomUUID().replace(/-/g, "").slice(0, 20)}`;
  const { analysis, family } = params;
  const ex = analysis.extracted;

  const checkData = {
    familyId: family.id,
    createdByUid: user.uid,
    parentUid: family.parentUid,
    guardianUid: family.guardianUid,
    sourceType: params.sourceType,
    language: params.language,
    originalText: ex.original_text.slice(0, 10000),
    englishText: ex.english_text.slice(0, 10000),
    detectedLanguage: ex.detected_language.slice(0, 64),
    phoneNumbers: ex.phone_numbers.slice(0, 10),
    upiIds: ex.upi_ids.slice(0, 10),
    links: ex.links.slice(0, 10),
    appOrCompanyNames: ex.app_or_company_names.slice(0, 10),
    amountInr: ex.amount_inr,
    verdict: analysis.verdict,
    scamType: analysis.scamType,
    asksFor: analysis.asksFor,
    pressureLevel: analysis.pressureLevel,
    isScamProb: analysis.isScamProb,
    scamTypeConfidence: analysis.scamTypeConfidence,
    pressureConfidence: analysis.pressureConfidence,
    asksForConfidence: analysis.asksForConfidence,
    decisionLatencyMs: analysis.decisionLatencyMs,
    triageMode: analysis.triageMode,
    escalatedToNeon: analysis.escalatedToNeon,
    reasonLocal: (() => {
      const s = analysis.reasonLocal.trim().slice(0, 2000);
      if (!s) throw new Error("Missing AI reasonLocal");
      return s;
    })(),
    whatToDoLocal: (() => {
      const s = analysis.whatToDoLocal.trim().slice(0, 2000);
      if (!s) throw new Error("Missing AI whatToDoLocal");
      return s;
    })(),
    rememberTipLocal: (() => {
      const s = analysis.rememberTipLocal.trim().slice(0, 500);
      if (!s) throw new Error("Missing AI rememberTipLocal");
      return s;
    })(),
    patternMatchesCount: params.patternMatchesCount,
    userHelpful: "" as const,
    userConfirmedScam: "" as const,
    guardianGroundTruth: "" as const,
    urgentSentMoney: false,
    whyDetails: analysis.whyDetails,
    ...(analysis.sandboxResults && analysis.sandboxResults.length > 0
      ? {
          linkXray:
            analysis.sandboxResults.find((r) => r.verdict === "SCAM") ??
            analysis.sandboxResults.find((r) => r.verdict === "SUSPICIOUS") ??
            analysis.sandboxResults[0],
        }
      : {}),
    ...(params.videoFlags ? { videoFlags: params.videoFlags.slice(0, 50) } : {}),
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  try {
    await setDoc(doc(db, "families", family.id, "checks", checkId), checkData);

    const isThreat = analysis.verdict === "SCAM" || analysis.verdict === "SUSPICIOUS";
    const protectedDelta = isThreat ? (ex.amount_inr > 0 ? ex.amount_inr : 25000) : 0;
    const autoSandboxCount = analysis.sandboxResults?.length ?? 0;

    await updateDoc(doc(db, "families", family.id), {
      checksCount: increment(1),
      scamsCaughtCount: increment(isThreat ? 1 : 0),
      protectedInr: increment(protectedDelta),
      escalationsCount: increment(analysis.escalatedToNeon ? 1 : 0),
      sandboxCount: increment(autoSandboxCount),
      videoCount: increment(params.sourceType === "video" ? 1 : 0),
      updatedAt: serverTimestamp(),
    });

    await bumpGlobalCounters({
      checksTotal: 1,
      scamsCaught: isThreat ? 1 : 0,
      protectedInr: protectedDelta,
      decisionLatencySumMs: analysis.decisionLatencyMs,
      decisionLatencyCount: 1,
      escalationsToNeon: analysis.escalatedToNeon ? 1 : 0,
      linksInspected: autoSandboxCount,
      videosAnalyzed: params.sourceType === "video" ? 1 : 0,
    });

    let alertId: string | undefined;
    const shouldPause = Boolean(analysis.pauseBeforePay);
    if (isThreat || shouldPause) {
      const nowIso = new Date().toISOString();
      const pauseTimeline: PauseTimelineEvent[] = [
        {
          step: "detected",
          label: `Detected ${analysis.verdict} (${analysis.scamType.replace(/_/g, " ")})`,
          atIso: nowIso,
          actor: "ScamShield",
        },
        ...(shouldPause
          ? [
              {
                step: "paused" as const,
                label: `Pause before pay activated — waiting for ${family.guardianName}`,
                atIso: nowIso,
                actor: family.parentName,
              },
            ]
          : []),
      ];

      alertId = await createGuardianAlert({
        family,
        checkId,
        urgent: params.sourceType === "live_call" || shouldPause,
        verdict: analysis.verdict === "SCAM" ? "SCAM" : "SUSPICIOUS",
        scamType: analysis.scamType,
        asksFor: analysis.asksFor,
        pauseBeforePay: shouldPause,
        pauseTimeline,
        decisionDetails: {
          decisionLatencyMs: analysis.decisionLatencyMs,
          triageMode: analysis.triageMode,
          escalatedToNeon: analysis.escalatedToNeon,
          reasonLocal: analysis.reasonLocal.slice(0, 1200),
          whyDetails: analysis.whyDetails,
        },
        maskedEntities: [
          ...ex.phone_numbers.map((p) => maskIndicator(p, "phone")),
          ...ex.upi_ids.map((u) => maskIndicator(u, "upi")),
          ...ex.links.map((l) => maskIndicator(l, "link")),
        ]
          .filter(Boolean)
          .join(", "),
        amountInr: ex.amount_inr,
        evidenceQuote: ex.original_text.slice(0, 500),
        sourceType:
          params.sourceType === "live_call"
            ? "live_call"
            : params.sourceType === "video"
              ? "video"
              : "check",
      });

      if (isThreat) {
        await recordPatternIndicators({
          phones: ex.phone_numbers,
          upis: ex.upi_ids,
          links: ex.links,
          apps: ex.app_or_company_names,
          scamType: analysis.scamType,
          amountInr: ex.amount_inr,
          confirmed: false,
        });
      }
    }

    return { checkId, alertId };
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `families/${family.id}/checks/${checkId}`);
  }
}

export async function createGuardianAlert(params: {
  family: FamilyDoc;
  checkId: string;
  urgent: boolean;
  verdict: "SCAM" | "SUSPICIOUS" | "URGENT";
  scamType: string;
  asksFor?: string;
  pauseBeforePay?: boolean;
  pauseTimeline?: PauseTimelineEvent[];
  decisionDetails?: GuardianAlertDoc["decisionDetails"];
  maskedEntities: string;
  amountInr: number;
  evidenceQuote: string;
  sourceType: "check" | "live_call" | "video" | "urgent_money";
}): Promise<string> {
  const user = auth.currentUser;
  if (!user) throw new Error("Sign in required.");
  const alertId = `alt_${crypto.randomUUID().replace(/-/g, "").slice(0, 20)}`;

  const payload: Record<string, unknown> = {
    familyId: params.family.id,
    checkId: params.checkId,
    createdByUid: user.uid,
    parentUid: params.family.parentUid,
    guardianUid: params.family.guardianUid,
    urgent: params.urgent,
    verdict: params.verdict,
    scamType: params.scamType,
    maskedEntities: params.maskedEntities.slice(0, 1000),
    amountInr: Math.max(0, params.amountInr),
    evidenceQuote: params.evidenceQuote.slice(0, 2000),
    sourceType: params.sourceType,
    status: "new",
    blockedPhoneDone: false,
    blockedUpiDone: false,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  if (params.asksFor) {
    payload.asksFor = params.asksFor.slice(0, 64);
  }
  if (typeof params.pauseBeforePay === "boolean") {
    payload.pauseBeforePay = params.pauseBeforePay;
    payload.guardianDecision = "";
    payload.parentContinuedAnyway = false;
  }
  if (params.pauseTimeline && params.pauseTimeline.length > 0) {
    payload.pauseTimeline = params.pauseTimeline.slice(0, 12);
  }
  if (params.decisionDetails) {
    payload.decisionDetails = params.decisionDetails;
  }

  try {
    await setDoc(doc(db, "families", params.family.id, "alerts", alertId), payload);
    return alertId;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `families/${params.family.id}/alerts/${alertId}`);
  }
}

export async function saveLinkXrayToCheck(
  familyId: string,
  checkId: string,
  linkXray: LinkXrayResult
) {
  try {
    await updateDoc(doc(db, "families", familyId, "checks", checkId), {
      linkXray,
      updatedAt: serverTimestamp(),
    });
    await updateDoc(doc(db, "families", familyId), {
      sandboxCount: increment(1),
      updatedAt: serverTimestamp(),
    });
    await bumpGlobalCounters({ linksInspected: 1 });
    await recordPatternIndicators({
      phones: [],
      upis: [],
      links: [linkXray.url, linkXray.finalUrl],
      apps: linkXray.imitatedBrand && linkXray.imitatedBrand !== "None" ? [linkXray.imitatedBrand] : [],
      scamType: linkXray.verdict === "SCAM" ? "fake_investment_tips" : "other",
      amountInr: 0,
      confirmed: linkXray.verdict === "SCAM",
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `families/${familyId}/checks/${checkId}`);
  }
}

export async function saveResearchToCheck(
  familyId: string,
  checkId: string,
  researchReport: ResearchReportResult
) {
  try {
    await updateDoc(doc(db, "families", familyId, "checks", checkId), {
      researchReport,
      updatedAt: serverTimestamp(),
    });
    await updateDoc(doc(db, "families", familyId), {
      researchCount: increment(1),
      updatedAt: serverTimestamp(),
    });
    await bumpGlobalCounters({ legitimacyReports: 1 });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `families/${familyId}/checks/${checkId}`);
  }
}

export async function submitParentFeedback(
  familyId: string,
  checkId: string,
  updates: { userHelpful?: "up" | "down"; userConfirmedScam?: "yes" | "no" | "unsure" }
) {
  try {
    await updateDoc(doc(db, "families", familyId, "checks", checkId), {
      ...updates,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `families/${familyId}/checks/${checkId}`);
  }
}

export async function triggerUrgentSentMoney(family: FamilyDoc, check: ScamCheckDoc) {
  try {
    if (check.id) {
      await updateDoc(doc(db, "families", family.id, "checks", check.id), {
        urgentSentMoney: true,
        updatedAt: serverTimestamp(),
      });
    }
    await createGuardianAlert({
      family,
      checkId: check.id || "",
      urgent: true,
      verdict: "URGENT",
      scamType: check.scamType,
      maskedEntities: [
        ...check.phoneNumbers.map((p) => maskIndicator(p, "phone")),
        ...check.upiIds.map((u) => maskIndicator(u, "upi")),
      ]
        .filter(Boolean)
        .join(", "),
      amountInr: check.amountInr,
      evidenceQuote: `URGENT: Parent tapped "I already sent money". ${check.originalText.slice(0, 300)}`,
      sourceType: "urgent_money",
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `families/${family.id}/checks/${check.id}`);
  }
}

export async function markAlertGroundTruth(params: {
  familyId: string;
  alert: GuardianAlertDoc;
  truth: "confirmed_scam" | "false_alarm";
  check?: ScamCheckDoc;
}) {
  const user = auth.currentUser;
  if (!user) throw new Error("Sign in required.");
  try {
    await updateDoc(doc(db, "families", params.familyId, "alerts", params.alert.id), {
      status: params.truth,
      updatedAt: serverTimestamp(),
    });
    if (params.alert.checkId) {
      await updateDoc(doc(db, "families", params.familyId, "checks", params.alert.checkId), {
        guardianGroundTruth: params.truth,
        updatedAt: serverTimestamp(),
      });
    }

    const wasConfirmedScam = params.truth === "confirmed_scam";
    await bumpGlobalCounters({
      confirmedTrueCount: wasConfirmedScam ? 1 : 0,
      groundTruthTotalCount: 1,
    });

    if (wasConfirmedScam) {
      const reportId = `rad_${crypto.randomUUID().replace(/-/g, "").slice(0, 20)}`;
      await setDoc(doc(db, "radarReports", reportId), {
        createdByUid: user.uid,
        scamType: params.alert.scamType,
        amountInr: params.alert.amountInr,
        maskedIndicator: params.alert.maskedEntities.slice(0, 200),
        dayKey: todayDayKey(),
        isAnonymized: true,
        createdAt: serverTimestamp(),
      });

      if (params.check) {
        await recordPatternIndicators({
          phones: params.check.phoneNumbers,
          upis: params.check.upiIds,
          links: params.check.links,
          apps: params.check.appOrCompanyNames,
          scamType: params.alert.scamType,
          amountInr: params.alert.amountInr,
          confirmed: true,
        });
      }
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `families/${params.familyId}/alerts/${params.alert.id}`);
  }
}

export async function submitGuardianPauseDecision(params: {
  familyId: string;
  guardianName: string;
  alert: GuardianAlertDoc;
  decision: "hold_scam" | "safe";
  check?: ScamCheckDoc;
}) {
  const user = auth.currentUser;
  if (!user) throw new Error("Sign in required.");

  const truth: "confirmed_scam" | "false_alarm" =
    params.decision === "hold_scam" ? "confirmed_scam" : "false_alarm";
  const nowIso = new Date().toISOString();
  const baseTimeline: PauseTimelineEvent[] = Array.isArray(params.alert.pauseTimeline)
    ? params.alert.pauseTimeline
    : [
        {
          step: "detected",
          label: `Detected ${params.alert.verdict} (${params.alert.scamType.replace(/_/g, " ")})`,
          atIso: nowIso,
          actor: "ScamShield",
        },
        ...(params.alert.pauseBeforePay
          ? [
              {
                step: "paused" as const,
                label: "Pause before pay activated",
                atIso: nowIso,
                actor: "Parent",
              },
            ]
          : []),
      ];

  const decisionEvent: PauseTimelineEvent =
    params.decision === "hold_scam"
      ? {
          step: "guardian_hold_scam",
          label: `${params.guardianName} tapped HOLD — confirmed scam`,
          atIso: nowIso,
          actor: params.guardianName,
        }
      : {
          step: "guardian_safe",
          label: `${params.guardianName} marked this as safe`,
          atIso: nowIso,
          actor: params.guardianName,
        };

  const nextTimeline = [...baseTimeline, decisionEvent].slice(-12);

  try {
    await updateDoc(doc(db, "families", params.familyId, "alerts", params.alert.id), {
      guardianDecision: params.decision,
      decidedAt: serverTimestamp(),
      decidedBy: user.uid,
      status: truth,
      pauseTimeline: nextTimeline,
      updatedAt: serverTimestamp(),
    });

    await updateParentLiveState(params.familyId, {
      phase: "guardian_decision",
      alertId: params.alert.id,
      scamType: params.alert.scamType,
      asksFor: params.alert.asksFor || "",
      caption: params.alert.evidenceQuote,
      guardianDecision: params.decision,
    });

    if (params.alert.checkId) {
      await updateDoc(doc(db, "families", params.familyId, "checks", params.alert.checkId), {
        guardianGroundTruth: truth,
        updatedAt: serverTimestamp(),
      });
    }

    const wasConfirmedScam = truth === "confirmed_scam";
    await bumpGlobalCounters({
      confirmedTrueCount: wasConfirmedScam ? 1 : 0,
      groundTruthTotalCount: 1,
    });

    if (wasConfirmedScam) {
      const reportId = `rad_${crypto.randomUUID().replace(/-/g, "").slice(0, 20)}`;
      await setDoc(doc(db, "radarReports", reportId), {
        createdByUid: user.uid,
        scamType: params.alert.scamType,
        amountInr: params.alert.amountInr,
        maskedIndicator: params.alert.maskedEntities.slice(0, 200),
        dayKey: todayDayKey(),
        isAnonymized: true,
        createdAt: serverTimestamp(),
      });

      if (params.check) {
        await recordPatternIndicators({
          phones: params.check.phoneNumbers,
          upis: params.check.upiIds,
          links: params.check.links,
          apps: params.check.appOrCompanyNames,
          scamType: params.alert.scamType,
          amountInr: params.alert.amountInr,
          confirmed: true,
        });
      }
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `families/${params.familyId}/alerts/${params.alert.id}`);
  }
}

export async function recordParentContinueAnyway(params: {
  familyId: string;
  parentName: string;
  alert: GuardianAlertDoc;
}) {
  const nowIso = new Date().toISOString();
  const existingTimeline = Array.isArray(params.alert.pauseTimeline)
    ? params.alert.pauseTimeline
    : [];
  const nextTimeline: PauseTimelineEvent[] = [
    ...existingTimeline,
    {
      step: "parent_continued_anyway" as const,
      label: `${params.parentName} confirmed "Continue anyway" after 10-minute wait`,
      atIso: nowIso,
      actor: params.parentName,
    },
  ].slice(-12);

  try {
    await updateDoc(doc(db, "families", params.familyId, "alerts", params.alert.id), {
      parentContinuedAnyway: true,
      pauseTimeline: nextTimeline,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `families/${params.familyId}/alerts/${params.alert.id}`);
  }
}

export async function updateAlertChecklist(
  familyId: string,
  alertId: string,
  blockedPhoneDone: boolean,
  blockedUpiDone: boolean
) {
  try {
    await updateDoc(doc(db, "families", familyId, "alerts", alertId), {
      blockedPhoneDone,
      blockedUpiDone,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `families/${familyId}/alerts/${alertId}`);
  }
}

export async function saveAlertCybercrimeDraft(
  familyId: string,
  alertId: string,
  cybercrimeDraft: CybercrimeDraft
) {
  try {
    await updateDoc(doc(db, "families", familyId, "alerts", alertId), {
      cybercrimeDraft,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `families/${familyId}/alerts/${alertId}`);
  }
}

export async function saveWeeklySummary(
  family: FamilyDoc,
  summary: {
    summaryText: string;
    riskTrend: "rising" | "stable" | "improving";
    checksAnalyzed: number;
    scamsBlocked: number;
    avgRiskScore: number;
  }
) {
  const user = auth.currentUser;
  if (!user) throw new Error("Sign in required.");
  const summaryId = `sum_${crypto.randomUUID().replace(/-/g, "").slice(0, 20)}`;
  try {
    await setDoc(doc(db, "families", family.id, "summaries", summaryId), {
      familyId: family.id,
      createdByUid: user.uid,
      parentUid: family.parentUid,
      guardianUid: family.guardianUid,
      summaryText: summary.summaryText.slice(0, 4000),
      riskTrend: summary.riskTrend,
      checksAnalyzed: summary.checksAnalyzed,
      scamsBlocked: summary.scamsBlocked,
      avgRiskScore: summary.avgRiskScore,
      createdAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `families/${family.id}/summaries/${summaryId}`);
  }
}

export async function updateFamilyLanguage(familyId: string, language: AppLanguage) {
  try {
    await updateDoc(doc(db, "families", familyId), {
      language,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `families/${familyId}`);
  }
}

export async function updateFamilyRegion(familyId: string, region: AppRegion) {
  try {
    await updateDoc(doc(db, "families", familyId), {
      region,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `families/${familyId}`);
  }
}

export async function updateParentLiveState(
  familyId: string,
  state: Omit<ParentLiveState, "updatedAtIso">
) {
  if (!auth.currentUser || !familyId) return;
  const cleanState: ParentLiveState = {
    phase: state.phase,
    updatedAtIso: new Date().toISOString(),
  };
  if (state.alertId) cleanState.alertId = state.alertId.slice(0, 128);
  if (state.scamType) cleanState.scamType = state.scamType.slice(0, 64);
  if (state.asksFor) cleanState.asksFor = state.asksFor.slice(0, 64);
  if (state.caption) cleanState.caption = state.caption.slice(0, 600);
  if (
    state.guardianDecision === "" ||
    state.guardianDecision === "hold_scam" ||
    state.guardianDecision === "safe"
  ) {
    cleanState.guardianDecision = state.guardianDecision;
  }
  try {
    await updateDoc(doc(db, "families", familyId), {
      parentLiveState: cleanState,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `families/${familyId}`);
  }
}

export async function resetDemoFamilyData(family: FamilyDoc) {
  const user = auth.currentUser;
  if (!user) throw new Error("Sign in required.");
  const uidField = family.parentUid === user.uid ? "parentUid" : "guardianUid";
  try {
    const subcols = ["checks", "alerts", "summaries"] as const;
    for (const sub of subcols) {
      const snap = await getDocs(
        query(
          collection(db, "families", family.id, sub),
          where("familyId", "==", family.id),
          where(uidField, "==", user.uid)
        )
      );
      const batch = writeBatch(db);
      snap.docs.forEach((d) => batch.delete(d.ref));
      await batch.commit();
    }
    await updateDoc(doc(db, "families", family.id), {
      protectedInr: 0,
      checksCount: 0,
      scamsCaughtCount: 0,
      escalationsCount: 0,
      sandboxCount: 0,
      videoCount: 0,
      researchCount: 0,
      parentLiveState: {
        phase: "idle",
        updatedAtIso: new Date().toISOString(),
      },
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `families/${family.id}`);
  }
}

export async function deleteAllFamilyData(family: FamilyDoc) {
  const user = auth.currentUser;
  if (!user) throw new Error("Sign in required.");
  try {
    await resetDemoFamilyData(family);
    await deleteDoc(doc(db, "familyCodes", family.familyCode)).catch(() => {});
    await deleteDoc(doc(db, "families", family.id));
    await deleteDoc(doc(db, "users", user.uid)).catch(() => {});
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `families/${family.id}`);
  }
}

export async function createPilotStudyRecord(params: {
  testerFirstName: string;
  ageGroup: "50-59" | "60-69" | "70-79" | "80+";
  language: AppLanguage;
  messagesChecked: string;
  identifiedScam: boolean;
  timeTakenSec: number;
  quote: string;
}) {
  const user = auth.currentUser;
  if (!user) throw new Error("Sign in required.");
  const id = `pil_${crypto.randomUUID().replace(/-/g, "").slice(0, 20)}`;
  try {
    await setDoc(doc(db, "pilotStudies", id), {
      createdByUid: user.uid,
      testerFirstName: params.testerFirstName.trim().slice(0, 60),
      ageGroup: params.ageGroup,
      language: params.language,
      messagesChecked: params.messagesChecked.trim().slice(0, 500),
      identifiedScam: params.identifiedScam,
      timeTakenSec: Math.max(0, Math.min(3600, params.timeTakenSec)),
      quote: params.quote.trim().slice(0, 600),
      createdAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `pilotStudies/${id}`);
  }
}

export function subscribeRadarReports(onChange: (rows: RadarReportDoc[]) => void): Unsubscribe {
  const q = query(
    collection(db, "radarReports"),
    where("isAnonymized", "==", true),
    limit(200)
  );
  return onSnapshot(
    q,
    (snap) => {
      const rows = snap.docs
        .map((d) => ({ id: d.id, ...(d.data() as Omit<RadarReportDoc, "id">) }))
        .sort((a, b) => toMillis(b.createdAt) - toMillis(a.createdAt));
      onChange(rows);
    },
    (err) => handleFirestoreError(err, OperationType.LIST, "radarReports")
  );
}

export function subscribeScamPatterns(onChange: (rows: ScamPatternDoc[]) => void): Unsubscribe {
  const q = query(
    collection(db, "scamPatterns"),
    where("isAnonymized", "==", true),
    limit(50)
  );
  return onSnapshot(
    q,
    (snap) => {
      const rows = snap.docs
        .map((d) => ({ id: d.id, ...(d.data() as Omit<ScamPatternDoc, "id">) }))
        .sort((a, b) => b.reportCount - a.reportCount)
        .slice(0, 25);
      onChange(rows);
    },
    (err) => handleFirestoreError(err, OperationType.LIST, "scamPatterns")
  );
}

export function subscribePilotStudies(
  uid: string,
  onChange: (rows: PilotStudyDoc[]) => void
): Unsubscribe {
  const q = query(
    collection(db, "pilotStudies"),
    where("createdByUid", "==", uid),
    limit(100)
  );
  return onSnapshot(
    q,
    (snap) => {
      const rows = snap.docs
        .map((d) => ({ id: d.id, ...(d.data() as Omit<PilotStudyDoc, "id">) }))
        .sort((a, b) => toMillis(b.createdAt) - toMillis(a.createdAt));
      onChange(rows);
    },
    (err) => handleFirestoreError(err, OperationType.LIST, "pilotStudies")
  );
}

export function subscribeGlobalCounters(onChange: (docData: GlobalCounterDoc) => void): Unsubscribe {
  return onSnapshot(
    doc(db, "globalCounters", "main"),
    (snap) => {
      if (!snap.exists()) {
        onChange({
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
        });
        return;
      }
      onChange(snap.data() as GlobalCounterDoc);
    },
    (err) => handleFirestoreError(err, OperationType.GET, "globalCounters/main")
  );
}

export async function bumpGlobalCounters(delta: Partial<Record<keyof Omit<GlobalCounterDoc, "updatedAt">, number>>) {
  const ref = doc(db, "globalCounters", "main");
  try {
    await runTransaction(db, async (tx) => {
      const snap = await tx.get(ref);
      if (!snap.exists()) {
        tx.set(ref, {
          familiesProtected: delta.familiesProtected ?? 0,
          scamsCaught: delta.scamsCaught ?? 0,
          protectedInr: delta.protectedInr ?? 0,
          checksTotal: delta.checksTotal ?? 0,
          decisionLatencySumMs: delta.decisionLatencySumMs ?? 0,
          decisionLatencyCount: delta.decisionLatencyCount ?? 0,
          confirmedTrueCount: delta.confirmedTrueCount ?? 0,
          groundTruthTotalCount: delta.groundTruthTotalCount ?? 0,
          escalationsToNeon: delta.escalationsToNeon ?? 0,
          linksInspected: delta.linksInspected ?? 0,
          videosAnalyzed: delta.videosAnalyzed ?? 0,
          legitimacyReports: delta.legitimacyReports ?? 0,
          updatedAt: serverTimestamp(),
        });
      } else {
        const updatePayload: Record<string, unknown> = { updatedAt: serverTimestamp() };
        for (const [k, v] of Object.entries(delta)) {
          if (typeof v === "number" && v !== 0) {
            updatePayload[k] = increment(v);
          }
        }
        tx.update(ref, updatePayload);
      }
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, "globalCounters/main");
  }
}
