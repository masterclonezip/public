/**
 * adminAuthService.ts
 * Server-authoritative admin authentication, in-memory session storage,
 * HttpOnly cookie persistence, and automatic token refresh.
 */

import { firebaseConfig, hydrateFirebaseRuntimeConfig, setActiveFirebaseIdToken } from "../lib/firebase";

export interface AdminSession {
  idToken: string;
  refreshToken: string;
  email: string;
  expiresAt: number; // epoch ms
  firebaseIdToken?: string;
  firebaseRefreshToken?: string;
}

export interface AuthResult {
  ok: boolean;
  session?: AdminSession;
  error?: string;
  mfaRequired?: boolean;
  locked?: boolean;
  retryAfterSeconds?: number;
  lockoutUntil?: number;
  setupRequired?: boolean;
}

export interface AuthStatusResult {
  locked: boolean;
  retryAfterSeconds: number;
  lockoutUntil: number;
  setupRequired: boolean;
}

const LEGACY_SESSION_KEY = "__adm_session";
const TOKEN_LIFETIME_MS = 55 * 60 * 1000; // 55 minutes

// Strictly in-memory session cache (never persisted to localStorage or sessionStorage)
let memorySession: AdminSession | null = null;

function purgeLegacyBrowserStorage(): void {
  if (typeof window === "undefined") return;
  try {
    localStorage.removeItem(LEGACY_SESSION_KEY);
    sessionStorage.removeItem(LEGACY_SESSION_KEY);
  } catch {
    // Ignore storage access errors in restricted contexts
  }
}

// Immediately scrub any legacy tokens stored by older builds
purgeLegacyBrowserStorage();

const isRealValue = (key: string | undefined): boolean => {
  if (!key) return false;
  const clean = key.trim();
  if (
    clean === "" ||
    clean === "PLACEHOLDER" ||
    clean === "undefined" ||
    clean === "null" ||
    clean.includes("REPLACE_WITH_YOUR_REAL_KEY") ||
    clean.includes("YOUR_API_KEY")
  ) {
    return false;
  }
  if (
    clean.includes("#") ||
    clean.includes("!") ||
    clean.includes("@") ||
    clean.includes("&") ||
    clean.includes("*") ||
    clean.includes("$") ||
    clean.includes("^") ||
    clean.includes("+") ||
    clean.includes("proj-U7m") ||
    clean.includes("Db7!Xp2") ||
    clean.includes("Sy8@Kp3")
  ) {
    return false;
  }
  return true;
};

const getResolvedApiKey = (): string => {
  let envKey: string | undefined;
  if (typeof process !== "undefined" && process.env) {
    envKey = process.env.VITE_FIREBASE_API_KEY || process.env.FIREBASE_API_KEY;
  }
  if (!envKey) {
    try {
      const meta =
        (globalThis as any).importMetaEnv ||
        (typeof import.meta !== "undefined" ? (import.meta as any).env : undefined);
      if (meta) envKey = meta.VITE_FIREBASE_API_KEY || meta.FIREBASE_API_KEY;
    } catch {
      // ignore
    }
  }
  return isRealValue(envKey) ? envKey! : "";
};

const FIREBASE_API_KEY = getResolvedApiKey();

// ─────────────────────────────────────────────────────────────────────────────
// IN-MEMORY SESSION MANAGEMENT (Backed by server HttpOnly cookie across reloads)
// ─────────────────────────────────────────────────────────────────────────────
export function saveSession(session: AdminSession): void {
  purgeLegacyBrowserStorage();
  memorySession = {
    ...session,
    expiresAt: session.expiresAt || Date.now() + TOKEN_LIFETIME_MS,
  };
  if (session.firebaseIdToken) {
    setActiveFirebaseIdToken(session.firebaseIdToken);
  }
}

export function loadSession(): AdminSession | null {
  if (!memorySession || !memorySession.idToken) return null;
  if (memorySession.expiresAt && Date.now() >= memorySession.expiresAt) {
    clearSession();
    return null;
  }
  return memorySession;
}

export function clearSession(): void {
  memorySession = null;
  setActiveFirebaseIdToken(null);
  purgeLegacyBrowserStorage();
}

export function isSessionExpired(session: AdminSession): boolean {
  if (!session?.expiresAt) return false;
  return Date.now() >= session.expiresAt;
}

// ─────────────────────────────────────────────────────────────────────────────
// AUTH STATUS & ONE-TIME INITIAL SETUP (LOCAL PREVIEW ONLY WHEN UNCONFIGURED)
// ─────────────────────────────────────────────────────────────────────────────
export async function getAuthStatus(): Promise<AuthStatusResult> {
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 5000);
    const res = await fetch("/api/v1/admin/auth/status", {
      method: "GET",
      credentials: "include",
      cache: "no-store",
      signal: controller.signal,
    });
    clearTimeout(timer);
    if (res.ok) {
      const data = await res.json().catch(() => ({}));
      return {
        locked: Boolean(data?.locked),
        retryAfterSeconds: Math.max(0, Number(data?.retryAfterSeconds) || 0),
        lockoutUntil: Number(data?.lockoutUntil) || 0,
        setupRequired: Boolean(data?.setupRequired),
      };
    }
  } catch {
    // Default to unlocked when status endpoint is unreachable
  }
  return { locked: false, retryAfterSeconds: 0, lockoutUntil: 0, setupRequired: false };
}

export async function setupInitialAdmin(email: string, password: string): Promise<AuthResult> {
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 8000);
    const res = await fetch("/api/v1/admin/auth/setup", {
      method: "POST",
      credentials: "include",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email: email.trim(), password }),
      signal: controller.signal,
    });
    clearTimeout(timer);

    const data = await res.json().catch(() => ({}));
    if (res.status === 429 || data?.locked) {
      return {
        ok: false,
        locked: true,
        retryAfterSeconds: Math.max(1, Number(data?.retryAfterSeconds) || 180),
        lockoutUntil: Number(data?.lockoutUntil) || Date.now() + 180_000,
        error: data?.error || "Too many failed attempts. Please wait before trying again.",
      };
    }

    if (res.ok && data?.token) {
      const session: AdminSession = {
        idToken: data.token,
        refreshToken: "SERVER_SESSION",
        email: String(data?.session?.email || email).toLowerCase().trim(),
        expiresAt: Number(data?.session?.expiresAt) || Date.now() + TOKEN_LIFETIME_MS,
      };
      saveSession(session);
      return { ok: true, session };
    }

    return { ok: false, error: data?.error || "Setup could not be completed." };
  } catch {
    return { ok: false, error: "Unable to connect to authentication server." };
  }
}

// ─────────────────────────────────────────────────────────────────────────────
// SERVER SESSION VERIFICATION & TOKEN REFRESH
// ─────────────────────────────────────────────────────────────────────────────
export async function refreshIdToken(
  _refreshToken?: string
): Promise<{ idToken: string; email?: string; expiresAt: number } | null> {
  const session = loadSession();
  try {
    const headers: Record<string, string> = { "Content-Type": "application/json" };
    if (session?.idToken) {
      headers.Authorization = `Bearer ${session.idToken}`;
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 6000);
    const res = await fetch("/api/v1/admin/refresh-token", {
      method: "POST",
      credentials: "include",
      headers,
      body: JSON.stringify(session?.idToken ? { idToken: session.idToken } : {}),
      signal: controller.signal,
    });
    clearTimeout(timer);

    if (res.ok) {
      const data = await res.json().catch(() => ({}));
      if (data?.token) {
        const refreshed = {
          idToken: String(data.token),
          email: String(data.email || session?.email || "").toLowerCase().trim(),
          expiresAt: Number(data.expiresAt) || Date.now() + TOKEN_LIFETIME_MS,
        };
        saveSession({
          idToken: refreshed.idToken,
          refreshToken: "SERVER_SESSION",
          email: refreshed.email || "admin",
          expiresAt: refreshed.expiresAt,
          firebaseIdToken: session?.firebaseIdToken,
          firebaseRefreshToken: session?.firebaseRefreshToken,
        });
        return refreshed;
      }
    }

    if (res.status === 401 || res.status === 403) {
      clearSession();
    }
  } catch {
    // Network errors do not fabricate or extend tokens
  }
  return null;
}

export async function verifySessionWithServer(): Promise<{ valid: boolean; email?: string; session?: AdminSession }> {
  const existing = loadSession();
  try {
    const headers: Record<string, string> = {};
    if (existing?.idToken) {
      headers.Authorization = `Bearer ${existing.idToken}`;
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 6000);
    const res = await fetch("/api/v1/admin/verify", {
      method: "GET",
      credentials: "include",
      cache: "no-store",
      headers,
      signal: controller.signal,
    });
    clearTimeout(timer);

    if (!res.ok) {
      clearSession();
      return { valid: false };
    }

    const data = await res.json().catch(() => ({}));
    if (!(data?.authorized || data?.valid)) {
      clearSession();
      return { valid: false };
    }

    const verifiedEmail = String(data?.email || existing?.email || "").toLowerCase().trim();
    if (existing?.idToken) {
      const updated: AdminSession = {
        ...existing,
        email: verifiedEmail || existing.email,
        expiresAt: Number(data?.expiresAt) || existing.expiresAt,
      };
      saveSession(updated);
      return { valid: true, email: updated.email, session: updated };
    }

    // Authenticated via HttpOnly cookie after page reload: rotate into a fresh in-memory Bearer token
    const refreshed = await refreshIdToken();
    if (refreshed?.idToken) {
      const hydrated = loadSession();
      return { valid: true, email: verifiedEmail || refreshed.email, session: hydrated || undefined };
    }

    return { valid: true, email: verifiedEmail };
  } catch {
    return { valid: false };
  }
}

export async function getValidAdminToken(): Promise<string | null> {
  const session = loadSession();
  if (session?.idToken) {
    if (!session.expiresAt || Date.now() < session.expiresAt - 2 * 60 * 1000) {
      return session.idToken;
    }
    const refreshed = await refreshIdToken(session.refreshToken);
    if (refreshed?.idToken) {
      return refreshed.idToken;
    }
    return Date.now() < session.expiresAt ? session.idToken : null;
  }

  // Hydrate from server HttpOnly session cookie if available
  const refreshed = await refreshIdToken();
  return refreshed?.idToken || null;
}

// ─────────────────────────────────────────────────────────────────────────────
// SIGN IN — Strictly Server-Authoritative (Zero Client-Side Fallbacks)
// ─────────────────────────────────────────────────────────────────────────────
export async function signInAdmin(
  email: string,
  password: string,
  _cfToken?: string,
  code?: string
): Promise<AuthResult> {
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 8000);
    const res = await fetch("/api/v1/admin/login", {
      method: "POST",
      credentials: "include",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email: email.trim(), password, code }),
      signal: controller.signal,
    });
    clearTimeout(timer);

    const contentType = res.headers.get("content-type") || "";
    if (!contentType.includes("application/json")) {
      return { ok: false, error: "Unable to connect to authentication server." };
    }

    const data = await res.json().catch(() => ({}));

    if (res.status === 429 || data?.locked) {
      return {
        ok: false,
        locked: true,
        retryAfterSeconds: Math.max(1, Number(data?.retryAfterSeconds) || 180),
        lockoutUntil: Number(data?.lockoutUntil) || Date.now() + 180_000,
        error: data?.error || "Too many failed attempts. Please wait before trying again.",
      };
    }

    if (data?.setupRequired) {
      return { ok: false, setupRequired: true, error: data?.error || "Administrator setup is required." };
    }

    if (data?.mfaRequired) {
      return { ok: true, mfaRequired: true };
    }

    if (res.ok && data?.token) {
      const normalizedEmail = String(data?.session?.email || email).toLowerCase().trim();
      const session: AdminSession = {
        idToken: String(data.token),
        refreshToken: "SERVER_SESSION",
        email: normalizedEmail,
        expiresAt: Number(data?.session?.expiresAt) || Date.now() + TOKEN_LIFETIME_MS,
      };
      saveSession(session);

      // Optional non-blocking background acquisition of Firebase client token (strictly AFTER server auth succeeds)
      void (async () => {
        try {
          await hydrateFirebaseRuntimeConfig().catch(() => {});
          const activeApiKey = FIREBASE_API_KEY || firebaseConfig.apiKey || "";
          if (!isRealValue(activeApiKey)) return;
          const fbController = new AbortController();
          const fbTimer = setTimeout(() => fbController.abort(), 3000);
          const fbRes = await fetch(
            `https://identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=${encodeURIComponent(activeApiKey)}`,
            {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ email: normalizedEmail, password, returnSecureToken: true }),
              signal: fbController.signal,
            }
          );
          clearTimeout(fbTimer);
          if (fbRes.ok) {
            const fbData = await fbRes.json().catch(() => null);
            const cur = loadSession();
            if (fbData?.idToken && cur && cur.idToken === session.idToken) {
              saveSession({
                ...cur,
                firebaseIdToken: fbData.idToken,
                firebaseRefreshToken: fbData.refreshToken,
              });
            }
          }
        } catch {
          // Optional client Firebase SDK token failure never impacts server session
        }
      })();

      return { ok: true, session };
    }

    return {
      ok: false,
      locked: false,
      error: data?.error || "Invalid credentials.",
    };
  } catch {
    return { ok: false, error: "Unable to connect to authentication server." };
  }
}

export async function signInAdminWithGoogle(idToken: string): Promise<AuthResult> {
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 8000);
    const res = await fetch("/api/v1/admin/google-login", {
      method: "POST",
      credentials: "include",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ idToken }),
      signal: controller.signal,
    });
    clearTimeout(timer);

    const data = await res.json().catch(() => ({}));

    if (res.status === 429 || data?.locked) {
      return {
        ok: false,
        locked: true,
        retryAfterSeconds: Math.max(1, Number(data?.retryAfterSeconds) || 180),
        lockoutUntil: Number(data?.lockoutUntil) || Date.now() + 180_000,
        error: data?.error || "Too many failed attempts. Please wait before trying again.",
      };
    }

    if (res.ok && data?.token) {
      const session: AdminSession = {
        idToken: String(data.token),
        refreshToken: "SERVER_SESSION",
        email: String(data.email || "").toLowerCase().trim(),
        expiresAt: Number(data.expiresAt) || Date.now() + TOKEN_LIFETIME_MS,
        firebaseIdToken: idToken,
      };
      saveSession(session);
      return { ok: true, session };
    }

    return {
      ok: false,
      locked: false,
      error: data?.error || "Invalid credentials.",
    };
  } catch {
    return { ok: false, error: "Unable to connect to authentication server." };
  }
}

// ─────────────────────────────────────────────────────────────────────────────
// SIGN OUT (Server-Side Token Revocation + Cookie Clear + Memory Scrub)
// ─────────────────────────────────────────────────────────────────────────────
export async function signOutAdmin(): Promise<void> {
  const current = loadSession();
  try {
    const headers: Record<string, string> = { "Content-Type": "application/json" };
    if (current?.idToken) {
      headers.Authorization = `Bearer ${current.idToken}`;
    }
    await fetch("/api/v1/admin/logout", {
      method: "POST",
      credentials: "include",
      headers,
      body: JSON.stringify({}),
    }).catch(() => {});
  } finally {
    clearSession();
  }

  try {
    const { getAuth, signOut } = await import("firebase/auth");
    const a = getAuth();
    if (a && typeof a.signOut === "function") {
      await signOut(a).catch(() => {});
    }
  } catch {
    // ignore
  }
}

// ─────────────────────────────────────────────────────────────────────────────
// ADMIN API FETCH — Injects in-memory Bearer token + HttpOnly cookie + auto-refresh
// ─────────────────────────────────────────────────────────────────────────────
export async function adminFetch(
  url: string,
  options: RequestInit = {}
): Promise<Response> {
  let token = loadSession()?.idToken || null;
  const rawExistingAuth =
    (options.headers as any)?.Authorization || (options.headers as any)?.authorization;
  const existingAuth =
    rawExistingAuth &&
    !String(rawExistingAuth).includes("undefined") &&
    !String(rawExistingAuth).includes("null") &&
    String(rawExistingAuth).trim() !== "Bearer"
      ? String(rawExistingAuth)
      : null;

  const isFormData = typeof FormData !== "undefined" && options.body instanceof FormData;
  const finalHeaders: Record<string, string> = {
    ...((options.headers as Record<string, string>) || {}),
    "Cache-Control": "no-cache, no-store, must-revalidate",
    Pragma: "no-cache",
    Expires: "0",
  };
  if (!isFormData && !finalHeaders["Content-Type"] && !finalHeaders["content-type"]) {
    finalHeaders["Content-Type"] = "application/json";
  }

  if (token) {
    finalHeaders.Authorization = `Bearer ${token}`;
  } else if (existingAuth) {
    finalHeaders.Authorization = existingAuth;
  }

  const fetchWithSignal = async (
    reqUrl: string,
    reqOpts: RequestInit,
    timeoutMs = 10000
  ): Promise<Response> => {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      return await fetch(reqUrl, {
        ...reqOpts,
        credentials: "include",
        signal: controller.signal,
      });
    } finally {
      clearTimeout(timer);
    }
  };

  let res = await fetchWithSignal(url, {
    ...options,
    headers: finalHeaders,
    cache: "no-store",
  });

  // Auto-save refreshed token if server returned X-Refreshed-Admin-Token
  const refreshedHeaderToken = res.headers.get("X-Refreshed-Admin-Token");
  if (refreshedHeaderToken) {
    const curSession = loadSession();
    if (curSession) {
      saveSession({
        ...curSession,
        idToken: refreshedHeaderToken,
        expiresAt: Date.now() + TOKEN_LIFETIME_MS,
      });
    }
  }

  // On 401, attempt a single server-verified refresh and retry once
  if (res.status === 401) {
    const refreshed = await refreshIdToken();
    if (refreshed?.idToken) {
      finalHeaders.Authorization = `Bearer ${refreshed.idToken}`;
      res = await fetchWithSignal(url, {
        ...options,
        headers: finalHeaders,
        cache: "no-store",
      });
    }
  }

  return res;
}
