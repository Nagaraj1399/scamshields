// Slow 4G friendly client-side media compression and audio playback helpers
import { auth } from "../firebase.ts";

export async function compressImageToBase64(
  file: File,
  maxWidth = 1280,
  quality = 0.78,
  onProgress?: (pct: number) => void
): Promise<{ base64: string; mimeType: string; sizeKb: number }> {
  onProgress?.(20);
  const dataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error("Failed to read image"));
    reader.readAsDataURL(file);
  });

  onProgress?.(45);
  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error("Invalid image file"));
    image.src = dataUrl;
  });

  onProgress?.(70);
  const scale = img.width > maxWidth ? maxWidth / img.width : 1;
  const width = Math.round(img.width * scale);
  const height = Math.round(img.height * scale);

  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Canvas unavailable");
  ctx.drawImage(img, 0, 0, width, height);

  const compressedDataUrl = canvas.toDataURL("image/jpeg", quality);
  const base64 = compressedDataUrl.split(",")[1] || "";
  onProgress?.(100);
  return {
    base64,
    mimeType: "image/jpeg",
    sizeKb: Math.round((base64.length * 3) / 4 / 1024),
  };
}

export async function fileToBase64(file: File): Promise<{ base64: string; mimeType: string }> {
  const dataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error("Failed to read file"));
    reader.readAsDataURL(file);
  });
  const base64 = dataUrl.split(",")[1] || "";
  return { base64, mimeType: file.type || "application/octet-stream" };
}

async function buildAuthorizedOptions(
  url: string,
  options: RequestInit,
  forceRefresh = false
): Promise<RequestInit> {
  if (!url.startsWith("/api/") || url === "/api/health") {
    return options;
  }
  const headers = new Headers(options.headers);
  if (!headers.has("Authorization") || forceRefresh) {
    const user = auth.currentUser;
    if (user) {
      const token = await user.getIdToken(forceRefresh);
      headers.set("Authorization", `Bearer ${token}`);
    }
  }
  return { ...options, headers };
}

export async function fetchWithRetry(
  url: string,
  options: RequestInit = {},
  retries = 1
): Promise<Response> {
  let lastErr: unknown;
  let refreshedOn401 = false;

  for (let i = 0; i <= retries; i++) {
    try {
      const authedOptions = await buildAuthorizedOptions(url, options, false);
      let resp = await fetch(url, authedOptions);

      if (resp.status === 401 && !refreshedOn401 && auth.currentUser && url.startsWith("/api/")) {
        refreshedOn401 = true;
        const retryOptions = await buildAuthorizedOptions(url, options, true);
        resp = await fetch(url, retryOptions);
      }

      if (resp.status >= 500 && i < retries) {
        await new Promise((r) => setTimeout(r, 900));
        continue;
      }
      return resp;
    } catch (err) {
      lastErr = err;
      if (i < retries) {
        await new Promise((r) => setTimeout(r, 900));
      }
    }
  }
  throw lastErr instanceof Error ? lastErr : new Error("Network error");
}

let activeAudioEl: HTMLAudioElement | null = null;

export function stopSpokenAudio() {
  if (activeAudioEl) {
    activeAudioEl.pause();
    activeAudioEl.src = "";
    activeAudioEl = null;
  }
}

export async function speakWithGeminiTTS(
  text: string,
  language: "ta" | "hi" | "en",
  model?: string
): Promise<void> {
  stopSpokenAudio();
  const resp = await fetchWithRetry(
    "/api/tts",
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ text, language, ...(model ? { model } : {}) }),
    },
    1
  );
  const data = (await resp.json()) as { audioBase64?: string; error?: string };
  if (!resp.ok || !data.audioBase64) {
    throw new Error(data.error || "TTS failed");
  }
  const audio = new Audio(`data:audio/wav;base64,${data.audioBase64}`);
  activeAudioEl = audio;
  await audio.play();
}

export function playGuardianChime() {
  try {
    const ctx = new AudioContext();
    const now = ctx.currentTime;
    [660, 880].forEach((freq, i) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "sine";
      osc.frequency.value = freq;
      gain.gain.setValueAtTime(0.08, now + i * 0.14);
      gain.gain.exponentialRampToValueAtTime(0.001, now + i * 0.14 + 0.22);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + i * 0.14);
      osc.stop(now + i * 0.14 + 0.24);
    });
  } catch {
    // AudioContext blocked before user interaction
  }
}

export function arrayBufferToBase64(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  let binary = "";
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(binary);
}

export function base64ToBlobUrl(base64: string, mimeType = "audio/wav"): string {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return URL.createObjectURL(new Blob([bytes], { type: mimeType }));
}

export function pcmFloatToBase64(float32: Float32Array): string {
  const int16 = new Int16Array(float32.length);
  for (let i = 0; i < float32.length; i++) {
    const s = Math.max(-1, Math.min(1, float32[i]));
    int16[i] = s < 0 ? s * 0x8000 : s * 0x7fff;
  }
  return arrayBufferToBase64(int16.buffer);
}

export function base64PcmToFloat32(base64: string): Float32Array {
  if (!base64) return new Float32Array(0);
  const binary = atob(base64);
  const evenLen = binary.length - (binary.length % 2);
  if (evenLen <= 0) return new Float32Array(0);
  const bytes = new Uint8Array(evenLen);
  for (let i = 0; i < evenLen; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  const int16 = new Int16Array(bytes.buffer);
  const float32 = new Float32Array(int16.length);
  for (let i = 0; i < int16.length; i++) {
    float32[i] = int16[i] / 0x8000;
  }
  return float32;
}
