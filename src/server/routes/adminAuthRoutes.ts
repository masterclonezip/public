import { Router, Request, Response, NextFunction } from 'express';
import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { verifyTOTPToken } from '../../lib/totp';
import {
  AdminLockoutStore,
  LockoutBucketRecord,
  normalizeLockoutIp,
} from '../security/adminLockout';

export const adminAuthRouter = Router();

// Per-process ephemeral fallback secret (never hardcoded in source)
const EPHEMERAL_SESSION_SECRET = crypto.randomBytes(32).toString('hex');
const SESSION_COOKIE_NAME = '__adm_sid';
const SESSION_LIFETIME_MS = 55 * 60 * 1000; // 55 minutes
const SESSION_LIFETIME_SECONDS = Math.floor(SESSION_LIFETIME_MS / 1000);
const FAILURE_DELAY_MS = 220;

const DATA_DIR = path.join(process.cwd(), '.data');
const LOCKOUT_STATE_FILE = path.join(DATA_DIR, 'admin_lockout_state.json');
const REVOKED_TOKENS_FILE = path.join(DATA_DIR, 'admin_revoked_tokens.json');
const BOOTSTRAP_FILE = path.join(DATA_DIR, 'admin_bootstrap.json');

interface BootstrapRecord {
  email: string;
  salt: string;
  passwordHash: string;
  createdAt: number;
}

interface RevokedEntry {
  expiresAt: number;
  effectiveAt: number;
}

// Short-TTL in-memory cache for server-verified Firebase ID tokens (keyed by SHA-256 hash)
const verifiedFirebaseTokenCache = new Map<string, { email: string; expiresAt: number }>();

function ensureDataDir(): void {
  try {
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true, mode: 0o700 });
    }
  } catch {
    // Best effort in read-only filesystems
  }
}

function atomicWriteJson(filePath: string, data: unknown): void {
  try {
    ensureDataDir();
    const tmpPath = `${filePath}.${process.pid}.${Date.now()}.tmp`;
    fs.writeFileSync(tmpPath, JSON.stringify(data), { encoding: 'utf8', mode: 0o600 });
    fs.renameSync(tmpPath, filePath);
  } catch {
    // Ignore persistence errors on read-only environments
  }
}

// ─────────────────────────────────────────────────────────────────────────────
// PERSISTENT PROGRESSIVE LOCKOUT STORE
// ─────────────────────────────────────────────────────────────────────────────
const lockoutStore = new AdminLockoutStore({
  load: (): Record<string, LockoutBucketRecord> | null => {
    try {
      if (!fs.existsSync(LOCKOUT_STATE_FILE)) return null;
      return JSON.parse(fs.readFileSync(LOCKOUT_STATE_FILE, 'utf8'));
    } catch {
      return null;
    }
  },
  save: (state: Record<string, LockoutBucketRecord>) => {
    atomicWriteJson(LOCKOUT_STATE_FILE, state);
  },
});

// ─────────────────────────────────────────────────────────────────────────────
// SERVER-SIDE TOKEN REVOCATION REGISTRY (jti & Firebase token hash)
// ─────────────────────────────────────────────────────────────────────────────
const revokedTokens = new Map<string, RevokedEntry>();
let revokedHydrated = false;

function hydrateRevokedTokens(): void {
  if (revokedHydrated) return;
  revokedHydrated = true;
  try {
    if (!fs.existsSync(REVOKED_TOKENS_FILE)) return;
    const raw = JSON.parse(fs.readFileSync(REVOKED_TOKENS_FILE, 'utf8'));
    const now = Date.now();
    if (raw && typeof raw === 'object') {
      for (const [k, v] of Object.entries<any>(raw)) {
        if (v && typeof v.expiresAt === 'number' && v.expiresAt > now) {
          revokedTokens.set(k, {
            expiresAt: v.expiresAt,
            effectiveAt: typeof v.effectiveAt === 'number' ? v.effectiveAt : 0,
          });
        }
      }
    }
  } catch {
    // Ignore corrupted revocation file
  }
}

function persistRevokedTokens(): void {
  const now = Date.now();
  const out: Record<string, RevokedEntry> = {};
  for (const [k, v] of revokedTokens.entries()) {
    if (v.expiresAt > now) {
      out[k] = v;
    } else {
      revokedTokens.delete(k);
    }
  }
  atomicWriteJson(REVOKED_TOKENS_FILE, out);
}

function revokeTokenIdentifier(id: string, expiresAt: number, graceMs = 0): void {
  if (!id) return;
  hydrateRevokedTokens();
  const now = Date.now();
  revokedTokens.set(id, {
    expiresAt: Math.max(expiresAt, now + 60_000),
    effectiveAt: now + graceMs,
  });
  persistRevokedTokens();
}

function isTokenIdentifierRevoked(id: string): boolean {
  if (!id) return false;
  hydrateRevokedTokens();
  const entry = revokedTokens.get(id);
  if (!entry) return false;
  const now = Date.now();
  if (entry.expiresAt <= now) {
    revokedTokens.delete(id);
    return false;
  }
  return now >= entry.effectiveAt;
}

// ─────────────────────────────────────────────────────────────────────────────
// CRYPTO & CONFIG HELPERS
// ─────────────────────────────────────────────────────────────────────────────
function safeEqualString(a: string, b: string): boolean {
  const hashA = crypto.createHash('sha256').update(String(a)).digest();
  const hashB = crypto.createHash('sha256').update(String(b)).digest();
  return crypto.timingSafeEqual(hashA, hashB);
}

function hashScrypt(password: string, salt: string): string {
  return crypto.scryptSync(password, salt, 64).toString('hex');
}

function verifyScryptHash(password: string, salt: string, expectedHex: string): boolean {
  try {
    const derived = crypto.scryptSync(password, salt, 64);
    const expected = Buffer.from(expectedHex, 'hex');
    if (derived.length !== expected.length) return false;
    return crypto.timingSafeEqual(derived, expected);
  } catch {
    return false;
  }
}

function readBootstrapRecord(): BootstrapRecord | null {
  if (process.env.NODE_ENV === 'production') return null;
  try {
    if (!fs.existsSync(BOOTSTRAP_FILE)) return null;
    const parsed = JSON.parse(fs.readFileSync(BOOTSTRAP_FILE, 'utf8'));
    if (
      parsed &&
      typeof parsed.email === 'string' &&
      typeof parsed.salt === 'string' &&
      typeof parsed.passwordHash === 'string' &&
      parsed.email.trim() &&
      parsed.salt.trim() &&
      parsed.passwordHash.trim()
    ) {
      return {
        email: parsed.email.toLowerCase().trim(),
        salt: parsed.salt,
        passwordHash: parsed.passwordHash,
        createdAt: Number(parsed.createdAt) || 0,
      };
    }
  } catch {
    // Ignore malformed bootstrap file
  }
  return null;
}

function getAdminConfig() {
  const envEmail = (
    process.env.ADMIN_EMAIL ||
    process.env.VITE_ADMIN_EMAIL ||
    ''
  ).toLowerCase().trim();

  // Never read passwords from VITE_* client-exposed environment variables
  const envPassword = (process.env.ADMIN_PASSWORD || '').trim();
  const envPasswordHash = (process.env.ADMIN_PASSWORD_HASH || '').trim();

  const hasEnvCredentials = Boolean(envEmail && (envPassword || envPasswordHash));
  const bootstrap = hasEnvCredentials ? null : readBootstrapRecord();

  const activeEmail = hasEnvCredentials ? envEmail : (bootstrap?.email || envEmail);

  const sessionSecret = (
    process.env.ADMIN_JWT_SECRET ||
    process.env.JWT_SECRET ||
    process.env.ADMIN_SESSION_SECRET ||
    process.env.SESSION_SECRET ||
    (envPassword
      ? crypto.createHash('sha256').update(`${envPassword}:adm_jwt_v2`).digest('hex')
      : envPasswordHash
      ? crypto.createHash('sha256').update(`${envPasswordHash}:adm_jwt_v2`).digest('hex')
      : bootstrap
      ? crypto.createHash('sha256').update(`${bootstrap.passwordHash}:${bootstrap.salt}:adm_jwt_v2`).digest('hex')
      : EPHEMERAL_SESSION_SECRET)
  );

  const totpSecret = (process.env.ADMIN_TOTP_SECRET || process.env.TOTP_SECRET || '').trim();
  const firebaseApiKey = (
    process.env.FIREBASE_API_KEY ||
    process.env.VITE_FIREBASE_API_KEY ||
    ''
  ).replace(/^["']|["']$/g, '').trim();

  const setupRequired =
    process.env.NODE_ENV !== 'production' &&
    !envEmail &&
    !envPassword &&
    !envPasswordHash &&
    !bootstrap;

  return {
    envEmail,
    envPassword,
    envPasswordHash,
    bootstrap,
    activeEmail,
    hasEnvCredentials,
    setupRequired,
    sessionSecret,
    totpSecret,
    firebaseApiKey,
  };
}

function getClientIp(req: Request): string {
  const cfIp = req.headers['cf-connecting-ip'];
  if (typeof cfIp === 'string' && cfIp.trim()) {
    return normalizeLockoutIp(cfIp);
  }
  const forwarded = req.headers['x-forwarded-for'];
  if (typeof forwarded === 'string' && forwarded.trim()) {
    return normalizeLockoutIp(forwarded);
  }
  return normalizeLockoutIp(req.ip || req.socket?.remoteAddress || '');
}

function parseRawCookie(cookieHeader: string | undefined, name: string): string {
  if (!cookieHeader) return '';
  const pairs = cookieHeader.split(';');
  for (const pair of pairs) {
    const idx = pair.indexOf('=');
    if (idx === -1) continue;
    const key = pair.slice(0, idx).trim();
    if (key === name) {
      return decodeURIComponent(pair.slice(idx + 1).trim());
    }
  }
  return '';
}

function extractRequestToken(
  req: Request,
  allowBody = false
): { token: string; source: 'bearer' | 'cookie' | 'body' | 'none' } {
  const authHeader = String(req.headers.authorization || '');
  const bearer = authHeader.replace(/^Bearer\s+/i, '').trim();
  if (bearer && bearer !== 'undefined' && bearer !== 'null') {
    return { token: bearer, source: 'bearer' };
  }

  const cookieVal =
    (req as any).cookies?.[SESSION_COOKIE_NAME] ||
    parseRawCookie(req.headers.cookie, SESSION_COOKIE_NAME);
  if (cookieVal && typeof cookieVal === 'string' && cookieVal.trim()) {
    return { token: cookieVal.trim(), source: 'cookie' };
  }

  if (allowBody) {
    const bodyToken = String((req.body as any)?.idToken || (req.body as any)?.token || '').trim();
    if (bodyToken) {
      return { token: bodyToken, source: 'body' };
    }
  }

  return { token: '', source: 'none' };
}

function isRequestHttps(req: Request): boolean {
  const xfProto = String(req.headers['x-forwarded-proto'] || '').split(',')[0].trim().toLowerCase();
  return req.secure || xfProto === 'https';
}

function setAdminSessionCookie(req: Request, res: Response, token: string): void {
  const secure = isRequestHttps(req) || process.env.NODE_ENV === 'production';
  const parts = [
    `${SESSION_COOKIE_NAME}=${encodeURIComponent(token)}`,
    'Path=/',
    `Max-Age=${SESSION_LIFETIME_SECONDS}`,
    'HttpOnly',
  ];
  if (secure) {
    parts.push('Secure', 'SameSite=None', 'Partitioned');
  } else {
    parts.push('SameSite=Lax');
  }
  res.append('Set-Cookie', parts.join('; '));
}

function clearAdminSessionCookie(req: Request, res: Response): void {
  const secure = isRequestHttps(req) || process.env.NODE_ENV === 'production';
  const parts = [
    `${SESSION_COOKIE_NAME}=`,
    'Path=/',
    'Max-Age=0',
    'Expires=Thu, 01 Jan 1970 00:00:00 GMT',
    'HttpOnly',
  ];
  if (secure) {
    parts.push('Secure', 'SameSite=None', 'Partitioned');
  } else {
    parts.push('SameSite=Lax');
  }
  res.append('Set-Cookie', parts.join('; '));
}

function isSameOriginMutation(req: Request): boolean {
  const rawHost = String(req.headers['x-forwarded-host'] || req.get('host') || '')
    .split(',')[0]
    .trim()
    .toLowerCase();
  if (!rawHost) return false;
  const expectedHost = rawHost.split(':')[0];

  const originHeader = String(req.headers.origin || '').trim();
  if (originHeader) {
    try {
      const originHost = new URL(originHeader).hostname.toLowerCase();
      return originHost === expectedHost;
    } catch {
      return false;
    }
  }

  const refererHeader = String(req.headers.referer || '').trim();
  if (refererHeader) {
    try {
      const refHost = new URL(refererHeader).hostname.toLowerCase();
      return refHost === expectedHost;
    } catch {
      return false;
    }
  }

  return false;
}

async function applyFailureDelay(): Promise<void> {
  await new Promise((resolve) => setTimeout(resolve, FAILURE_DELAY_MS));
}

function sendLockoutResponse(res: Response, retryAfterSeconds: number, lockedUntil: number) {
  res.setHeader('Retry-After', String(retryAfterSeconds));
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
  return res.status(429).json({
    ok: false,
    locked: true,
    retryAfterSeconds,
    lockoutUntil: lockedUntil,
    error: 'Too many failed attempts. Please wait before trying again.',
  });
}

// ─────────────────────────────────────────────────────────────────────────────
// TOKEN GENERATION & CRYPTOGRAPHIC VERIFICATION
// ─────────────────────────────────────────────────────────────────────────────
function generateToken(email: string): { token: string; jti: string; expiresAt: number } {
  const { sessionSecret } = getAdminConfig();
  const now = Date.now();
  const expiresAt = now + SESSION_LIFETIME_MS;
  const jti = crypto.randomBytes(16).toString('hex');
  const payload = {
    email: email.toLowerCase().trim(),
    role: 'admin',
    jti,
    iat: now,
    exp: expiresAt,
  };
  const payloadB64 = Buffer.from(JSON.stringify(payload)).toString('base64url');
  const signature = crypto.createHmac('sha256', sessionSecret).update(payloadB64).digest('base64url');
  return {
    token: `adm_v1.${payloadB64}.${signature}`,
    jti,
    expiresAt,
  };
}

function parseLocalTokenMetadata(token: string): { jti?: string; exp?: number } {
  try {
    const raw = token.startsWith('Bearer ') ? token.slice(7).trim() : token.trim();
    if (!raw.startsWith('adm_v1.')) return {};
    const parts = raw.split('.');
    if (parts.length !== 3) return {};
    const payload = JSON.parse(Buffer.from(parts[1], 'base64url').toString('utf-8'));
    return {
      jti: typeof payload?.jti === 'string' ? payload.jti : undefined,
      exp: typeof payload?.exp === 'number' ? payload.exp : undefined,
    };
  } catch {
    return {};
  }
}

// Verifies a Firebase ID token against Google Identity Toolkit server-side
async function verifyFirebaseIdToken(
  idToken: string
): Promise<{ valid: boolean; email?: string; tokenId?: string; exp?: number }> {
  if (!idToken || !idToken.startsWith('eyJ') || idToken.split('.').length !== 3) {
    return { valid: false };
  }
  const { firebaseApiKey, activeEmail } = getAdminConfig();
  if (!firebaseApiKey || !activeEmail) {
    return { valid: false };
  }

  const cacheKey = crypto.createHash('sha256').update(idToken).digest('hex');
  if (isTokenIdentifierRevoked(`fb:${cacheKey}`)) {
    return { valid: false };
  }

  const cached = verifiedFirebaseTokenCache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) {
    if (safeEqualString(cached.email, activeEmail)) {
      return { valid: true, email: cached.email, tokenId: `fb:${cacheKey}`, exp: cached.expiresAt };
    }
    return { valid: false };
  }

  try {
    const res = await fetch(
      `https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${encodeURIComponent(firebaseApiKey)}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ idToken }),
        signal: AbortSignal.timeout(5000),
      }
    );
    if (!res.ok) return { valid: false };
    const data: any = await res.json().catch(() => null);
    const user = Array.isArray(data?.users) ? data.users[0] : null;
    const verifiedEmail = String(user?.email || '').toLowerCase().trim();
    if (!verifiedEmail || user?.disabled === true) {
      return { valid: false };
    }

    if (verifiedFirebaseTokenCache.size > 100) verifiedFirebaseTokenCache.clear();
    const exp = Date.now() + 2 * 60 * 1000;
    verifiedFirebaseTokenCache.set(cacheKey, { email: verifiedEmail, expiresAt: exp });

    if (safeEqualString(verifiedEmail, activeEmail)) {
      return { valid: true, email: verifiedEmail, tokenId: `fb:${cacheKey}`, exp };
    }
  } catch {
    // Verification error fails closed
  }

  return { valid: false };
}

// Strict cryptographic verification for server-signed adm_v1 HMAC-SHA256 tokens ONLY
function verifyLocalAdminToken(
  token: string
): { valid: boolean; email?: string; jti?: string; exp?: number } {
  if (!token || typeof token !== 'string') return { valid: false };
  try {
    const raw = token.startsWith('Bearer ') ? token.slice(7).trim() : token.trim();
    if (!raw || !raw.startsWith('adm_v1.')) return { valid: false };

    const { sessionSecret, activeEmail } = getAdminConfig();
    if (!activeEmail) return { valid: false };

    const parts = raw.split('.');
    if (parts.length !== 3) return { valid: false };
    const [, payloadB64, sig] = parts;
    const expectedSig = crypto.createHmac('sha256', sessionSecret).update(payloadB64).digest('base64url');

    const sigBuf = Buffer.from(sig);
    const expSigBuf = Buffer.from(expectedSig);
    if (sigBuf.length !== expSigBuf.length || !crypto.timingSafeEqual(sigBuf, expSigBuf)) {
      return { valid: false };
    }

    const payload = JSON.parse(Buffer.from(payloadB64, 'base64url').toString('utf-8'));
    const payloadEmail = String(payload?.email || '').toLowerCase().trim();
    const payloadExp = Number(payload?.exp || 0);
    const payloadJti = typeof payload?.jti === 'string' ? payload.jti : '';

    if (payloadJti && isTokenIdentifierRevoked(`jti:${payloadJti}`)) {
      return { valid: false };
    }

    if (
      payload &&
      payloadExp > Date.now() &&
      payload.role === 'admin' &&
      payloadEmail &&
      safeEqualString(payloadEmail, activeEmail)
    ) {
      return { valid: true, email: payloadEmail, jti: payloadJti, exp: payloadExp };
    }
  } catch {
    // Fail closed
  }
  return { valid: false };
}

export async function verifyAdminTokenAsync(
  token: string
): Promise<{ valid: boolean; email?: string; jti?: string; tokenId?: string; exp?: number }> {
  if (!token || typeof token !== 'string') return { valid: false };
  const raw = token.startsWith('Bearer ') ? token.slice(7).trim() : token.trim();
  if (!raw) return { valid: false };

  const localCheck = verifyLocalAdminToken(raw);
  if (localCheck.valid) return localCheck;

  if (raw.startsWith('eyJ')) {
    return verifyFirebaseIdToken(raw);
  }

  return { valid: false };
}

function verifyConfiguredPassword(
  inputPass: string,
  envPassword: string,
  envPasswordHash: string,
  bootstrap: BootstrapRecord | null
): boolean {
  if (envPassword || envPasswordHash) {
    let matched = false;
    const inputSha256 = crypto.createHash('sha256').update(inputPass).digest('hex');

    if (envPassword) {
      const directMatch = safeEqualString(inputPass, envPassword);
      const shaMatch =
        /^[0-9a-f]{64}$/i.test(envPassword) &&
        safeEqualString(inputSha256, envPassword.toLowerCase());
      if (directMatch || shaMatch) matched = true;
    }

    if (envPasswordHash) {
      if (envPasswordHash.startsWith('scrypt:')) {
        const parts = envPasswordHash.split(':');
        if (parts.length === 3 && verifyScryptHash(inputPass, parts[1], parts[2])) {
          matched = true;
        }
      } else if (safeEqualString(inputSha256, envPasswordHash.toLowerCase())) {
        matched = true;
      }
    }

    return matched;
  }

  if (bootstrap) {
    return verifyScryptHash(inputPass, bootstrap.salt, bootstrap.passwordHash);
  }

  return false;
}

// Public auth-lifecycle paths that handle their own authentication or return public client SDK config
const ADMIN_AUTH_EXEMPT_PATHS = new Set([
  '/api/v1/admin/login',
  '/api/v1/admin/auth/login',
  '/api/v1/admin/auth/status',
  '/api/v1/admin/auth/setup',
  '/api/v1/admin/google-login',
  '/api/v1/admin/verify',
  '/api/v1/admin/verify-session',
  '/api/v1/admin/auth/me',
  '/api/v1/admin/auth/check-session',
  '/api/v1/admin/refresh-token',
  '/api/v1/admin/logout',
  '/api/v1/admin/auth/logout',
  '/api/v1/admin/runtime-config',
]);

/**
 * Express middleware protecting all /api/v1/admin/* and /api/github-sync/* routes.
 * Requires a cryptographically valid server-signed session token (Bearer or HttpOnly cookie)
 * or server-verified Firebase ID token, plus same-origin CSRF checks on cookie mutations.
 */
export async function requireAdminAuth(req: Request, res: Response, next: NextFunction) {
  if (req.method === 'OPTIONS') {
    return next();
  }
  const fullPath = `${req.baseUrl || ''}${req.path || ''}`.replace(/\/+$/, '') || '/';
  if (ADMIN_AUTH_EXEMPT_PATHS.has(fullPath)) {
    return next();
  }

  const { token, source } = extractRequestToken(req, false);
  if (!token) {
    return res.status(401).json({
      ok: false,
      authorized: false,
      error: 'Administrator authentication required.',
    });
  }

  // Enforce same-origin check on state-changing requests authenticated solely by cookie
  const isMutation = !['GET', 'HEAD', 'OPTIONS'].includes(req.method.toUpperCase());
  if (isMutation && source === 'cookie' && !isSameOriginMutation(req)) {
    return res.status(403).json({
      ok: false,
      authorized: false,
      error: 'Cross-origin request rejected.',
    });
  }

  const verified = await verifyAdminTokenAsync(token);
  if (!verified.valid) {
    return res.status(401).json({
      ok: false,
      authorized: false,
      error: 'Invalid or expired administrator session.',
    });
  }

  (req as any).adminEmail = verified.email;
  return next();
}

// ─────────────────────────────────────────────────────────────────────────────
// AUTH STATUS (Lockout countdown + first-run setup indicator — zero sensitive leakage)
// ─────────────────────────────────────────────────────────────────────────────
adminAuthRouter.get('/api/v1/admin/auth/status', (req, res) => {
  const clientIp = getClientIp(req);
  const status = lockoutStore.check(clientIp);
  const { setupRequired } = getAdminConfig();
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
  return res.json({
    locked: status.locked,
    retryAfterSeconds: status.retryAfterSeconds,
    lockoutUntil: status.lockedUntil,
    setupRequired,
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// ONE-TIME INITIAL ADMIN SETUP (Local preview only when env credentials unset)
// ─────────────────────────────────────────────────────────────────────────────
adminAuthRouter.post('/api/v1/admin/auth/setup', async (req, res) => {
  const config = getAdminConfig();
  if (!config.setupRequired) {
    return res.status(403).json({ ok: false, error: 'Setup is not available.' });
  }

  const clientIp = getClientIp(req);
  const preCheck = lockoutStore.check(clientIp);
  if (preCheck.locked) {
    return sendLockoutResponse(res, preCheck.retryAfterSeconds, preCheck.lockedUntil);
  }

  const email = String(req.body?.email || '').toLowerCase().trim();
  const password = String(req.body?.password || '').trim();

  if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return res.status(400).json({ ok: false, error: 'Enter a valid email address.' });
  }
  if (!password || password.length < 10) {
    return res.status(400).json({ ok: false, error: 'Password must be at least 10 characters.' });
  }

  try {
    ensureDataDir();
    const salt = crypto.randomBytes(16).toString('hex');
    const passwordHash = hashScrypt(password, salt);
    const record: BootstrapRecord = {
      email,
      salt,
      passwordHash,
      createdAt: Date.now(),
    };
    // Atomic exclusive creation prevents any overwrite or race condition
    fs.writeFileSync(BOOTSTRAP_FILE, JSON.stringify(record), {
      encoding: 'utf8',
      flag: 'wx',
      mode: 0o600,
    });
  } catch (err: any) {
    if (err?.code === 'EEXIST') {
      return res.status(403).json({ ok: false, error: 'Setup has already been completed.' });
    }
    return res.status(500).json({ ok: false, error: 'Unable to initialize administrator credentials.' });
  }

  lockoutStore.recordSuccess(clientIp, email);
  const { token, expiresAt } = generateToken(email);
  setAdminSessionCookie(req, res, token);

  return res.status(201).json({
    ok: true,
    success: true,
    token,
    session: {
      idToken: token,
      refreshToken: 'SERVER_SESSION',
      email,
      expiresAt,
    },
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// LOGIN ENDPOINTS (Progressive lockout + constant-time check + zero enumeration)
// ─────────────────────────────────────────────────────────────────────────────
const handleLogin = async (req: Request, res: Response) => {
  const { email, password, code } = req.body || {};
  const clientIp = getClientIp(req);
  const normalizedEmail = String(email || '').toLowerCase().trim();
  const inputPass = String(password || '').trim();

  // 1. Check active lockout BEFORE validating credentials (cannot be bypassed)
  const preLock = lockoutStore.check(clientIp, normalizedEmail || undefined);
  if (preLock.locked) {
    return sendLockoutResponse(res, preLock.retryAfterSeconds, preLock.lockedUntil);
  }

  if (!normalizedEmail || !inputPass) {
    return res.status(400).json({ ok: false, error: 'Email and password are required.' });
  }

  const config = getAdminConfig();
  if (config.setupRequired) {
    return res.status(403).json({
      ok: false,
      setupRequired: true,
      error: 'Administrator setup is required.',
    });
  }

  if (!config.activeEmail || (!config.envPassword && !config.envPasswordHash && !config.bootstrap)) {
    await applyFailureDelay();
    return res.status(503).json({
      ok: false,
      error: 'Authentication service is not configured.',
    });
  }

  // 2. Evaluate BOTH email and password unconditionally (prevents account enumeration & timing leaks)
  const emailMatches = safeEqualString(normalizedEmail, config.activeEmail);
  const passwordMatches = verifyConfiguredPassword(
    inputPass,
    config.envPassword,
    config.envPasswordHash,
    config.bootstrap
  );

  if (!emailMatches || !passwordMatches) {
    const postLock = lockoutStore.recordFailure(clientIp, normalizedEmail);
    await applyFailureDelay();
    if (postLock.locked) {
      return sendLockoutResponse(res, postLock.retryAfterSeconds, postLock.lockedUntil);
    }
    return res.status(401).json({
      ok: false,
      locked: false,
      error: 'Invalid credentials.',
    });
  }

  // 3. Verify TOTP / 2FA (if configured)
  if (config.totpSecret) {
    if (!code) {
      return res.json({ ok: true, mfaRequired: true });
    }
    const isValidTotp = verifyTOTPToken(String(code).trim(), config.totpSecret);
    if (!isValidTotp) {
      const postLock = lockoutStore.recordFailure(clientIp, normalizedEmail);
      await applyFailureDelay();
      if (postLock.locked) {
        return sendLockoutResponse(res, postLock.retryAfterSeconds, postLock.lockedUntil);
      }
      return res.status(401).json({
        ok: false,
        locked: false,
        error: 'Invalid verification code.',
      });
    }
  }

  // 4. Success: clear lockout counters and issue signed session + HttpOnly cookie
  lockoutStore.recordSuccess(clientIp, normalizedEmail);
  const { token, expiresAt } = generateToken(config.activeEmail);
  setAdminSessionCookie(req, res, token);

  return res.json({
    ok: true,
    success: true,
    token,
    session: {
      idToken: token,
      refreshToken: 'SERVER_SESSION',
      email: config.activeEmail,
      expiresAt,
    },
  });
};

adminAuthRouter.post('/api/v1/admin/login', handleLogin);
adminAuthRouter.post('/api/v1/admin/auth/login', handleLogin);

// ─────────────────────────────────────────────────────────────────────────────
// VERIFY ENDPOINTS
// ─────────────────────────────────────────────────────────────────────────────
const handleVerify = async (req: Request, res: Response) => {
  const { token } = extractRequestToken(req, true);
  const verified = await verifyAdminTokenAsync(token);

  if (verified.valid && verified.email) {
    return res.json({
      authorized: true,
      valid: true,
      authenticated: true,
      role: 'admin',
      email: verified.email,
      expiresAt: verified.exp || Date.now() + SESSION_LIFETIME_MS,
    });
  }

  return res.status(401).json({ authorized: false, valid: false, error: 'Unauthorized session.' });
};

adminAuthRouter.get('/api/v1/admin/verify', handleVerify);
adminAuthRouter.post('/api/v1/admin/verify', handleVerify);
adminAuthRouter.post('/api/v1/admin/verify-session', handleVerify);
adminAuthRouter.get('/api/v1/admin/auth/me', handleVerify);
adminAuthRouter.get('/api/v1/admin/auth/check-session', handleVerify);

// ─────────────────────────────────────────────────────────────────────────────
// GOOGLE AUTH VERIFICATION ENDPOINT (Server-side Firebase ID token check + Lockout)
// ─────────────────────────────────────────────────────────────────────────────
adminAuthRouter.post('/api/v1/admin/google-login', async (req, res) => {
  const clientIp = getClientIp(req);
  const preLock = lockoutStore.check(clientIp);
  if (preLock.locked) {
    return sendLockoutResponse(res, preLock.retryAfterSeconds, preLock.lockedUntil);
  }

  const { activeEmail } = getAdminConfig();
  const authHeader = String(req.headers.authorization || '');
  const idToken = String(req.body?.idToken || authHeader.replace(/^Bearer\s+/i, '') || '').trim();

  if (!activeEmail || !idToken) {
    const postLock = lockoutStore.recordFailure(clientIp);
    await applyFailureDelay();
    if (postLock.locked) {
      return sendLockoutResponse(res, postLock.retryAfterSeconds, postLock.lockedUntil);
    }
    return res.status(401).json({ ok: false, locked: false, error: 'Invalid credentials.' });
  }

  const verified = await verifyFirebaseIdToken(idToken);
  if (!verified.valid || !verified.email || !safeEqualString(verified.email, activeEmail)) {
    const postLock = lockoutStore.recordFailure(clientIp, verified.email);
    await applyFailureDelay();
    if (postLock.locked) {
      return sendLockoutResponse(res, postLock.retryAfterSeconds, postLock.lockedUntil);
    }
    return res.status(401).json({ ok: false, locked: false, error: 'Invalid credentials.' });
  }

  lockoutStore.recordSuccess(clientIp, activeEmail);
  const { token, expiresAt } = generateToken(activeEmail);
  setAdminSessionCookie(req, res, token);

  return res.json({
    ok: true,
    success: true,
    token,
    email: activeEmail,
    expiresAt,
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// REFRESH & LOGOUT (Token rotation + server-side JTI revocation + cookie clear)
// ─────────────────────────────────────────────────────────────────────────────
adminAuthRouter.post('/api/v1/admin/refresh-token', async (req, res) => {
  const { token, source } = extractRequestToken(req, true);
  if (source === 'cookie' && !isSameOriginMutation(req)) {
    return res.status(403).json({ ok: false, error: 'Cross-origin request rejected.' });
  }

  const verified = await verifyAdminTokenAsync(token);
  if (!verified.valid || !verified.email) {
    clearAdminSessionCookie(req, res);
    return res.status(401).json({ ok: false, error: 'Cannot refresh invalid token.' });
  }

  const { token: newToken, expiresAt } = generateToken(verified.email);

  // Gracefully rotate old token (10s overlap prevents race errors on concurrent dashboard calls)
  if (verified.jti) {
    revokeTokenIdentifier(`jti:${verified.jti}`, verified.exp || Date.now() + SESSION_LIFETIME_MS, 10_000);
  }

  setAdminSessionCookie(req, res, newToken);
  return res.json({ ok: true, token: newToken, email: verified.email, expiresAt });
});

const handleLogout = (req: Request, res: Response) => {
  const { token } = extractRequestToken(req, true);
  if (token) {
    const meta = parseLocalTokenMetadata(token);
    if (meta.jti) {
      revokeTokenIdentifier(`jti:${meta.jti}`, meta.exp || Date.now() + SESSION_LIFETIME_MS, 0);
    } else if (token.startsWith('eyJ')) {
      const hash = crypto.createHash('sha256').update(token).digest('hex');
      revokeTokenIdentifier(`fb:${hash}`, Date.now() + SESSION_LIFETIME_MS, 0);
      verifiedFirebaseTokenCache.delete(hash);
    }
  }
  clearAdminSessionCookie(req, res);
  return res.json({ success: true, ok: true });
};

adminAuthRouter.post('/api/v1/admin/logout', handleLogout);
adminAuthRouter.post('/api/v1/admin/auth/logout', handleLogout);
