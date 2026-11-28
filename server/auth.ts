import type { NextFunction, Request, Response } from "express";
import fs from "node:fs";
import { getApp, getApps, initializeApp } from "firebase-admin/app";
import { getAuth, type DecodedIdToken } from "firebase-admin/auth";

interface FirebaseAppletConfig {
  projectId?: string;
}

function loadProjectId(): string {
  const raw = fs.readFileSync(
    new URL("../firebase-applet-config.json", import.meta.url),
    "utf8"
  );
  const cfg = JSON.parse(raw) as FirebaseAppletConfig;
  const projectId = String(cfg.projectId || "").trim();
  if (!projectId || projectId === "remixed-project-id") {
    throw new Error("Firebase projectId is not configured in firebase-applet-config.json.");
  }
  return projectId;
}

function getAdminAuth() {
  const app = getApps().length ? getApp() : initializeApp({ projectId: loadProjectId() });
  return getAuth(app);
}

export interface AuthenticatedRequest extends Request {
  user?: DecodedIdToken;
}

export async function verifyFirebaseIdToken(token: string): Promise<DecodedIdToken> {
  const clean = token.trim();
  if (!clean) {
    throw new Error("Missing Firebase ID token.");
  }
  // verifyIdToken(token) verifies signature and claims locally against Google's public keys (no IAM needed)
  return getAdminAuth().verifyIdToken(clean);
}

export async function requireFirebaseAuth(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith("Bearer ")) {
    res.status(401).json({ error: "Authentication required." });
    return;
  }

  const token = authHeader.slice("Bearer ".length).trim();
  if (!token) {
    res.status(401).json({ error: "Authentication required." });
    return;
  }

  try {
    const decoded = await verifyFirebaseIdToken(token);
    req.user = decoded;
    next();
  } catch {
    res.status(401).json({ error: "Invalid or expired authentication token." });
  }
}

interface RateBucket {
  timestamps: number[];
}

export function createPerUserRateLimit(
  bucketName: string,
  maxRequests: number,
  windowMs = 60_000
) {
  const store = new Map<string, RateBucket>();
  let lastPruneAt = Date.now();

  return (req: AuthenticatedRequest, res: Response, next: NextFunction): void => {
    const now = Date.now();
    const cutoff = now - windowMs;

    if (now - lastPruneAt > windowMs) {
      lastPruneAt = now;
      for (const [key, bucket] of store.entries()) {
        bucket.timestamps = bucket.timestamps.filter((ts) => ts > cutoff);
        if (bucket.timestamps.length === 0) {
          store.delete(key);
        }
      }
    }

    const userKey = req.user?.uid || req.ip || "unknown";
    const key = `${bucketName}:${userKey}`;
    const bucket = store.get(key) ?? { timestamps: [] };
    bucket.timestamps = bucket.timestamps.filter((ts) => ts > cutoff);

    if (bucket.timestamps.length >= maxRequests) {
      const oldestInWindow = bucket.timestamps[0] ?? now;
      const retryAfterSec = Math.max(1, Math.ceil((oldestInWindow + windowMs - now) / 1000));
      res.setHeader("Retry-After", String(retryAfterSec));
      res.status(429).json({
        error: `Rate limit exceeded (${maxRequests} requests/minute). Please retry in ${retryAfterSec}s.`,
      });
      return;
    }

    bucket.timestamps.push(now);
    store.set(key, bucket);
    next();
  };
}
