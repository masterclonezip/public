/**
 * Progressive Admin Login Lockout Engine
 *
 * Enforces exponential backoff across IP, account, and global buckets:
 * - Initial window: 6 failed attempts -> 3-minute lockout (180s)
 * - Subsequent windows: 3 failed attempts -> 2x previous lockout duration
 *   (3m -> 6m -> 12m -> 24m -> 48m -> ... capped at 24h)
 * - Successful authentication clears active lockout records cleanly.
 *
 * Pure Web/Node compatible with zero global-scope side effects so it runs
 * identically on both Express (Node.js) and Cloudflare Pages Functions.
 */

export const INITIAL_MAX_ATTEMPTS = 6;
export const SUBSEQUENT_MAX_ATTEMPTS = 3;
export const BASE_LOCKOUT_MS = 3 * 60 * 1000; // 3 minutes
export const MAX_LOCKOUT_MS = 24 * 60 * 60 * 1000; // 24 hours cap

export const GLOBAL_INITIAL_MAX_ATTEMPTS = 18;
export const GLOBAL_SUBSEQUENT_MAX_ATTEMPTS = 9;
const STALE_RECORD_TTL_MS = 24 * 60 * 60 * 1000;
const MAX_BUCKETS = 4000;

export interface LockoutBucketRecord {
  failedAttempts: number;
  lockoutLevel: number;
  lockedUntil: number;
  lastAttemptAt: number;
}

export interface LockoutCheckResult {
  locked: boolean;
  lockedUntil: number;
  retryAfterSeconds: number;
}

export interface LockoutPersistenceAdapter {
  load: () => Record<string, LockoutBucketRecord> | null;
  save: (state: Record<string, LockoutBucketRecord>) => void;
}

export function computeLockoutDurationMs(lockoutLevel: number): number {
  const safeLevel = Math.max(1, Math.floor(lockoutLevel));
  const multiplier = Math.pow(2, safeLevel - 1);
  return Math.min(BASE_LOCKOUT_MS * multiplier, MAX_LOCKOUT_MS);
}

export function normalizeLockoutIp(rawIp: string | undefined | null): string {
  const cleaned = String(rawIp || '').split(',')[0].trim().toLowerCase();
  if (!cleaned) return 'unknown';
  return cleaned.replace(/^::ffff:/, '').slice(0, 96);
}

export function normalizeLockoutEmail(rawEmail: string | undefined | null): string {
  const cleaned = String(rawEmail || '').trim().toLowerCase();
  return cleaned ? cleaned.slice(0, 160) : '';
}

export class AdminLockoutStore {
  private buckets = new Map<string, LockoutBucketRecord>();
  private hydrated = false;
  private persistence: LockoutPersistenceAdapter | null;

  constructor(persistence?: LockoutPersistenceAdapter | null) {
    this.persistence = persistence || null;
  }

  private ensureHydrated(now: number): void {
    if (this.hydrated) return;
    this.hydrated = true;
    if (!this.persistence) return;
    try {
      const loaded = this.persistence.load();
      if (loaded && typeof loaded === 'object') {
        for (const [key, rec] of Object.entries(loaded)) {
          if (
            rec &&
            typeof rec.failedAttempts === 'number' &&
            typeof rec.lockoutLevel === 'number' &&
            typeof rec.lockedUntil === 'number' &&
            typeof rec.lastAttemptAt === 'number'
          ) {
            if (!this.isStale(rec, now)) {
              this.buckets.set(key, rec);
            }
          }
        }
      }
    } catch {
      // Ignore corrupted state file and start with clean in-memory state
    }
  }

  private isStale(rec: LockoutBucketRecord, now: number): boolean {
    const activeLock = rec.lockedUntil > now;
    if (activeLock) return false;
    const referenceTime = Math.max(rec.lastAttemptAt, rec.lockedUntil);
    return referenceTime > 0 && now - referenceTime > STALE_RECORD_TTL_MS;
  }

  private prune(now: number): void {
    for (const [key, rec] of this.buckets.entries()) {
      if (this.isStale(rec, now)) {
        this.buckets.delete(key);
      }
    }
    if (this.buckets.size > MAX_BUCKETS) {
      const entries = Array.from(this.buckets.entries()).sort(
        (a, b) => a[1].lastAttemptAt - b[1].lastAttemptAt
      );
      const excess = this.buckets.size - MAX_BUCKETS;
      for (let i = 0; i < excess; i++) {
        this.buckets.delete(entries[i][0]);
      }
    }
  }

  private persist(now: number): void {
    this.prune(now);
    if (!this.persistence) return;
    try {
      const out: Record<string, LockoutBucketRecord> = {};
      for (const [key, rec] of this.buckets.entries()) {
        out[key] = rec;
      }
      this.persistence.save(out);
    } catch {
      // Never fail an auth check due to disk persistence error
    }
  }

  private getBucketKeys(ip: string, email?: string): { ipKey: string; acctKey: string | null; globalKey: string } {
    const cleanIp = normalizeLockoutIp(ip);
    const cleanEmail = normalizeLockoutEmail(email);
    return {
      ipKey: `ip:${cleanIp}`,
      acctKey: cleanEmail ? `acct:${cleanEmail}` : null,
      globalKey: 'global:admin',
    };
  }

  public check(ip: string, email?: string, now: number = Date.now()): LockoutCheckResult {
    this.ensureHydrated(now);
    const { ipKey, acctKey, globalKey } = this.getBucketKeys(ip, email);
    const keys = acctKey ? [ipKey, acctKey, globalKey] : [ipKey, globalKey];

    let maxLockedUntil = 0;
    for (const key of keys) {
      const rec = this.buckets.get(key);
      if (!rec) continue;
      if (this.isStale(rec, now)) {
        this.buckets.delete(key);
        continue;
      }
      if (rec.lockedUntil > now && rec.lockedUntil > maxLockedUntil) {
        maxLockedUntil = rec.lockedUntil;
      }
    }

    if (maxLockedUntil > now) {
      return {
        locked: true,
        lockedUntil: maxLockedUntil,
        retryAfterSeconds: Math.max(1, Math.ceil((maxLockedUntil - now) / 1000)),
      };
    }

    return {
      locked: false,
      lockedUntil: 0,
      retryAfterSeconds: 0,
    };
  }

  private incrementBucket(
    key: string,
    initialThreshold: number,
    subsequentThreshold: number,
    now: number
  ): LockoutBucketRecord {
    const existing = this.buckets.get(key);
    let rec: LockoutBucketRecord;

    if (!existing || this.isStale(existing, now)) {
      rec = {
        failedAttempts: 0,
        lockoutLevel: 0,
        lockedUntil: 0,
        lastAttemptAt: now,
      };
    } else {
      rec = { ...existing };
    }

    // If already locked, preserve current lock window without extending prematurely
    if (rec.lockedUntil > now) {
      rec.lastAttemptAt = now;
      this.buckets.set(key, rec);
      return rec;
    }

    rec.failedAttempts += 1;
    rec.lastAttemptAt = now;

    const threshold = rec.lockoutLevel === 0 ? initialThreshold : subsequentThreshold;
    if (rec.failedAttempts >= threshold) {
      rec.lockoutLevel += 1;
      rec.failedAttempts = 0;
      rec.lockedUntil = now + computeLockoutDurationMs(rec.lockoutLevel);
    }

    this.buckets.set(key, rec);
    return rec;
  }

  public recordFailure(ip: string, email?: string, now: number = Date.now()): LockoutCheckResult {
    this.ensureHydrated(now);
    const { ipKey, acctKey, globalKey } = this.getBucketKeys(ip, email);

    this.incrementBucket(ipKey, INITIAL_MAX_ATTEMPTS, SUBSEQUENT_MAX_ATTEMPTS, now);
    if (acctKey) {
      this.incrementBucket(acctKey, INITIAL_MAX_ATTEMPTS, SUBSEQUENT_MAX_ATTEMPTS, now);
    }
    this.incrementBucket(globalKey, GLOBAL_INITIAL_MAX_ATTEMPTS, GLOBAL_SUBSEQUENT_MAX_ATTEMPTS, now);

    this.persist(now);
    return this.check(ip, email, now);
  }

  public recordSuccess(ip: string, email?: string, now: number = Date.now()): void {
    this.ensureHydrated(now);
    const { ipKey, acctKey, globalKey } = this.getBucketKeys(ip, email);
    this.buckets.delete(ipKey);
    if (acctKey) {
      this.buckets.delete(acctKey);
    }
    this.buckets.delete(globalKey);
    this.persist(now);
  }
}
