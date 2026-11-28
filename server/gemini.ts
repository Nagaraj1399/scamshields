import { GoogleGenAI } from "@google/genai";

const TELEMETRY_HEADERS = {
  "User-Agent": "aistudio-build",
};

export function assertApiKey(): string {
  const key = process.env.GEMINI_API_KEY;
  if (!key || key === "MY_GEMINI_API_KEY" || key.trim() === "") {
    const err = new Error("GEMINI_API_KEY is not configured in server secrets.");
    (err as Error & { statusCode?: number }).statusCode = 500;
    throw err;
  }
  return key;
}

export function getAiClient(): GoogleGenAI {
  const apiKey = assertApiKey();
  return new GoogleGenAI({
    apiKey,
    httpOptions: { headers: TELEMETRY_HEADERS },
  });
}

export function getV1BetaAiClient(): GoogleGenAI {
  const apiKey = assertApiKey();
  return new GoogleGenAI({
    apiKey,
    apiVersion: "v1beta",
    httpOptions: { headers: TELEMETRY_HEADERS },
  });
}

export function getV1AlphaAiClient(): GoogleGenAI {
  const apiKey = assertApiKey();
  return new GoogleGenAI({
    apiKey,
    apiVersion: "v1alpha",
    httpOptions: { headers: TELEMETRY_HEADERS },
  });
}

export function voiceLanguageName(lang: string): string {
  if (lang === "ta") return "spoken Tamil (simple, warm, respectful Tamil suitable for an elderly parent)";
  if (lang === "hi") return "spoken Hindi (simple, warm, respectful Hindi suitable for an elderly parent)";
  return "spoken Indian English (clear, warm, simple everyday English suitable for an elderly parent)";
}

export function getErrorStatus(err: unknown): number {
  if (err && typeof err === "object") {
    const anyErr = err as Record<string, unknown>;
    if (typeof anyErr.status === "number") return anyErr.status;
    if (typeof anyErr.statusCode === "number") return anyErr.statusCode;
    if (typeof anyErr.code === "number") return anyErr.code;
  }
  return 500;
}

export function getErrorMessage(err: unknown): string {
  if (err instanceof Error) return err.message;
  return String(err);
}

export function isAuthOrKeyError(err: unknown): boolean {
  const msg = getErrorMessage(err).toLowerCase();
  const status = getErrorStatus(err);
  return (
    status === 401 ||
    status === 403 ||
    msg.includes("api_key_invalid") ||
    msg.includes("permission_denied") ||
    msg.includes("api key")
  );
}
