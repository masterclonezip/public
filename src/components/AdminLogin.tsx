import React, { useState, useEffect, useCallback } from 'react';
import { auth, isFirebaseReal } from '../lib/firebase';
import {
  GoogleAuthProvider,
  signInWithPopup,
  getRedirectResult,
  signInWithRedirect,
} from 'firebase/auth';
import {
  signInAdmin,
  signInAdminWithGoogle,
  getAuthStatus,
  setupInitialAdmin,
} from '../services/adminAuthService';
import { Lock, Loader2, AlertCircle, Eye, EyeOff, Clock, ArrowLeft } from 'lucide-react';

function formatCountdown(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(totalSeconds));
  const hrs = Math.floor(safe / 3600);
  const mins = Math.floor((safe % 3600) / 60);
  const secs = safe % 60;
  const mm = String(mins).padStart(2, '0');
  const ss = String(secs).padStart(2, '0');
  if (hrs > 0) {
    return `${String(hrs).padStart(2, '0')}:${mm}:${ss}`;
  }
  return `${mm}:${ss}`;
}

export default function AdminLogin({
  onSuccess,
}: {
  onSuccess: (idToken: string, refreshToken: string, email: string) => void;
}) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);

  const [showMfa, setShowMfa] = useState(false);
  const [mfaCode, setMfaCode] = useState('');

  const [setupRequired, setSetupRequired] = useState(false);
  const [statusLoaded, setStatusLoaded] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [lockoutUntil, setLockoutUntil] = useState<number>(0);
  const [remainingSeconds, setRemainingSeconds] = useState<number>(0);

  const applyLockout = useCallback((retryAfterSeconds?: number, untilEpoch?: number) => {
    const now = Date.now();
    const targetUntil =
      untilEpoch && untilEpoch > now
        ? untilEpoch
        : now + Math.max(1, Number(retryAfterSeconds) || 180) * 1000;
    setLockoutUntil(targetUntil);
    setRemainingSeconds(Math.max(1, Math.ceil((targetUntil - now) / 1000)));
  }, []);

  // Hydrate server-side lockout status & first-run setup indicator on mount
  useEffect(() => {
    let active = true;
    getAuthStatus()
      .then((status) => {
        if (!active) return;
        setSetupRequired(Boolean(status.setupRequired));
        if (status.locked && (status.retryAfterSeconds > 0 || status.lockoutUntil > Date.now())) {
          applyLockout(status.retryAfterSeconds, status.lockoutUntil);
        }
      })
      .finally(() => {
        if (active) setStatusLoaded(true);
      });
    return () => {
      active = false;
    };
  }, [applyLockout]);

  // Live 1-second countdown timer synced to lockoutUntil
  useEffect(() => {
    if (!lockoutUntil) {
      setRemainingSeconds(0);
      return;
    }

    const tick = () => {
      const diffSec = Math.ceil((lockoutUntil - Date.now()) / 1000);
      if (diffSec <= 0) {
        setLockoutUntil(0);
        setRemainingSeconds(0);
        setError(null);
      } else {
        setRemainingSeconds(diffSec);
      }
    };

    tick();
    const timer = window.setInterval(tick, 1000);
    return () => window.clearInterval(timer);
  }, [lockoutUntil]);

  // Handle Google OAuth redirect return (strictly server-verified, zero client fallback)
  useEffect(() => {
    if (!isFirebaseReal || !auth) return;
    let active = true;
    const checkRedirect = async () => {
      try {
        const result = await getRedirectResult(auth);
        if (!result?.user || !active) return;
        setIsLoading(true);
        setError(null);
        const idToken = await result.user.getIdToken();
        const verifyRes = await signInAdminWithGoogle(idToken);
        if (!active) return;

        if (verifyRes.locked) {
          applyLockout(verifyRes.retryAfterSeconds, verifyRes.lockoutUntil);
          setError(null);
        } else if (verifyRes.ok && verifyRes.session) {
          onSuccess(verifyRes.session.idToken, verifyRes.session.refreshToken, verifyRes.session.email);
          return;
        } else {
          setError(verifyRes.error || 'Invalid credentials.');
        }
      } catch {
        if (active) setError('Authentication failed.');
      } finally {
        if (active) setIsLoading(false);
      }
    };
    checkRedirect();
    return () => {
      active = false;
    };
  }, [onSuccess, applyLockout]);

  const isLocked = remainingSeconds > 0;

  const handlePasswordSignIn = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isLocked || isLoading) return;

    const cleanEmail = email.trim();
    if (!cleanEmail || !password) {
      setError('Enter your email and password.');
      return;
    }

    setIsLoading(true);
    setError(null);

    try {
      const res = await signInAdmin(cleanEmail, password, undefined, showMfa ? mfaCode.trim() : undefined);

      if (res.locked) {
        applyLockout(res.retryAfterSeconds, res.lockoutUntil);
        setPassword('');
        setMfaCode('');
        setShowMfa(false);
        setError(null);
        return;
      }

      if (res.setupRequired) {
        setSetupRequired(true);
        setError(null);
        return;
      }

      if (res.mfaRequired) {
        setShowMfa(true);
        setMfaCode('');
        return;
      }

      if (res.ok && res.session) {
        onSuccess(res.session.idToken, res.session.refreshToken, res.session.email);
        return;
      }

      setError(res.error || 'Invalid credentials.');
    } catch {
      setError('Unable to connect to authentication server.');
    } finally {
      setIsLoading(false);
    }
  };

  const handleInitialSetup = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isLocked || isLoading) return;

    const cleanEmail = email.trim();
    if (!cleanEmail || !password) {
      setError('Enter an email and password.');
      return;
    }
    if (password.length < 10) {
      setError('Password must be at least 10 characters.');
      return;
    }
    if (password !== confirmPassword) {
      setError('Passwords do not match.');
      return;
    }

    setIsLoading(true);
    setError(null);

    try {
      const res = await setupInitialAdmin(cleanEmail, password);
      if (res.locked) {
        applyLockout(res.retryAfterSeconds, res.lockoutUntil);
        setError(null);
        return;
      }
      if (res.ok && res.session) {
        setSetupRequired(false);
        onSuccess(res.session.idToken, res.session.refreshToken, res.session.email);
        return;
      }
      setError(res.error || 'Setup could not be completed.');
    } catch {
      setError('Unable to connect to authentication server.');
    } finally {
      setIsLoading(false);
    }
  };

  const handleGoogleSignIn = async () => {
    if (isLocked || isLoading || !isFirebaseReal || !auth) return;
    setIsLoading(true);
    setError(null);

    try {
      const provider = new GoogleAuthProvider();
      provider.setCustomParameters({ prompt: 'select_account' });
      try {
        const popupResult = await signInWithPopup(auth, provider);
        if (popupResult?.user) {
          const idToken = await popupResult.user.getIdToken();
          const verifyRes = await signInAdminWithGoogle(idToken);
          if (verifyRes.locked) {
            applyLockout(verifyRes.retryAfterSeconds, verifyRes.lockoutUntil);
            setError(null);
          } else if (verifyRes.ok && verifyRes.session) {
            onSuccess(
              verifyRes.session.idToken,
              verifyRes.session.refreshToken,
              verifyRes.session.email
            );
            return;
          } else {
            setError(verifyRes.error || 'Invalid credentials.');
          }
        }
      } catch (popupErr: any) {
        if (
          popupErr?.code === 'auth/popup-blocked' ||
          popupErr?.code === 'auth/cancelled-popup-request'
        ) {
          await signInWithRedirect(auth, provider);
          return;
        }
        if (popupErr?.code === 'auth/popup-closed-by-user') {
          return;
        }
        setError('Authentication failed.');
      }
    } catch {
      setError('Authentication failed.');
    } finally {
      setIsLoading(false);
    }
  };

  const heading = setupRequired
    ? 'Create account'
    : showMfa
    ? 'Verification'
    : 'Sign in';

  return (
    <div className="min-h-screen w-full flex items-center justify-center bg-[#09090b] text-zinc-100 px-4 py-8 selection:bg-zinc-700 selection:text-white">
      <div className="w-full max-w-[380px]">
        <div className="bg-zinc-900/90 border border-zinc-800/90 rounded-2xl p-7 sm:p-8 shadow-[0_24px_60px_-20px_rgba(0,0,0,0.85)]">
          {/* Minimal Header */}
          <div className="flex flex-col items-center mb-7">
            <div className="w-11 h-11 rounded-xl bg-zinc-800/90 border border-zinc-700/70 flex items-center justify-center mb-4">
              <Lock className="w-5 h-5 text-zinc-200" strokeWidth={1.85} />
            </div>
            <h1 className="text-xl font-semibold tracking-tight text-white">
              {heading}
            </h1>
          </div>

          {/* Active Lockout Timer */}
          {isLocked && (
            <div
              role="alert"
              aria-live="polite"
              className="mb-5 rounded-xl bg-rose-950/40 border border-rose-500/25 px-4 py-3.5 text-center"
            >
              <div className="flex items-center justify-center gap-2 text-rose-300 text-xs font-medium mb-1.5">
                <Clock className="w-3.5 h-3.5 shrink-0" />
                <span>Temporarily locked</span>
              </div>
              <div className="font-mono tabular-nums text-2xl font-semibold tracking-wider text-white">
                {formatCountdown(remainingSeconds)}
              </div>
            </div>
          )}

          {/* Error Notice */}
          {!isLocked && error && (
            <div
              role="alert"
              className="mb-5 rounded-xl bg-rose-950/35 border border-rose-500/25 px-3.5 py-3 text-xs text-rose-300 flex items-center gap-2.5"
            >
              <AlertCircle className="w-4 h-4 shrink-0 text-rose-400" />
              <span className="leading-snug">{error}</span>
            </div>
          )}

          {/* First-Run Local Setup Form */}
          {setupRequired ? (
            <form onSubmit={handleInitialSetup} className="space-y-4" noValidate>
              <div>
                <label htmlFor="setup-email" className="sr-only">
                  Email
                </label>
                <input
                  id="setup-email"
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  disabled={isLocked || isLoading}
                  autoComplete="username"
                  required
                  placeholder="Email"
                  className="w-full h-11 bg-zinc-950/90 border border-zinc-800 rounded-xl px-3.5 text-sm text-white placeholder-zinc-500 focus:outline-none focus:border-zinc-500 focus:ring-1 focus:ring-zinc-500/50 transition-colors disabled:opacity-45 disabled:cursor-not-allowed"
                />
              </div>

              <div className="relative">
                <label htmlFor="setup-password" className="sr-only">
                  Password
                </label>
                <input
                  id="setup-password"
                  type={showPassword ? 'text' : 'password'}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  disabled={isLocked || isLoading}
                  autoComplete="new-password"
                  required
                  placeholder="Password (min. 10 characters)"
                  className="w-full h-11 bg-zinc-950/90 border border-zinc-800 rounded-xl pl-3.5 pr-10 text-sm text-white placeholder-zinc-500 focus:outline-none focus:border-zinc-500 focus:ring-1 focus:ring-zinc-500/50 transition-colors disabled:opacity-45 disabled:cursor-not-allowed"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((prev) => !prev)}
                  disabled={isLocked || isLoading}
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-zinc-500 hover:text-zinc-300 transition-colors cursor-pointer disabled:opacity-40"
                >
                  {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>

              <div>
                <label htmlFor="setup-confirm" className="sr-only">
                  Confirm password
                </label>
                <input
                  id="setup-confirm"
                  type={showPassword ? 'text' : 'password'}
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  disabled={isLocked || isLoading}
                  autoComplete="new-password"
                  required
                  placeholder="Confirm password"
                  className="w-full h-11 bg-zinc-950/90 border border-zinc-800 rounded-xl px-3.5 text-sm text-white placeholder-zinc-500 focus:outline-none focus:border-zinc-500 focus:ring-1 focus:ring-zinc-500/50 transition-colors disabled:opacity-45 disabled:cursor-not-allowed"
                />
              </div>

              <button
                type="submit"
                disabled={isLocked || isLoading || !statusLoaded}
                className="w-full h-11 mt-1 rounded-xl bg-white hover:bg-zinc-200 text-zinc-950 text-sm font-semibold flex items-center justify-center gap-2 transition-colors active:scale-[0.99] disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
              >
                {isLoading && <Loader2 className="w-4 h-4 animate-spin" />}
                <span>{isLoading ? 'Creating...' : 'Continue'}</span>
              </button>
            </form>
          ) : (
            /* Standard Sign-In Form */
            <form onSubmit={handlePasswordSignIn} className="space-y-3.5" noValidate>
              {!showMfa ? (
                <>
                  <div>
                    <label htmlFor="login-email" className="sr-only">
                      Email
                    </label>
                    <input
                      id="login-email"
                      type="email"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      disabled={isLocked || isLoading}
                      autoComplete="username"
                      autoCapitalize="none"
                      autoCorrect="off"
                      spellCheck={false}
                      required
                      placeholder="Email"
                      className="w-full h-11 bg-zinc-950/90 border border-zinc-800 rounded-xl px-3.5 text-sm text-white placeholder-zinc-500 focus:outline-none focus:border-zinc-500 focus:ring-1 focus:ring-zinc-500/50 transition-colors disabled:opacity-45 disabled:cursor-not-allowed"
                    />
                  </div>

                  <div className="relative">
                    <label htmlFor="login-password" className="sr-only">
                      Password
                    </label>
                    <input
                      id="login-password"
                      type={showPassword ? 'text' : 'password'}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      disabled={isLocked || isLoading}
                      autoComplete="current-password"
                      required
                      placeholder="Password"
                      className="w-full h-11 bg-zinc-950/90 border border-zinc-800 rounded-xl pl-3.5 pr-10 text-sm text-white placeholder-zinc-500 focus:outline-none focus:border-zinc-500 focus:ring-1 focus:ring-zinc-500/50 transition-colors disabled:opacity-45 disabled:cursor-not-allowed"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((prev) => !prev)}
                      disabled={isLocked || isLoading}
                      aria-label={showPassword ? 'Hide password' : 'Show password'}
                      className="absolute right-3 top-1/2 -translate-y-1/2 text-zinc-500 hover:text-zinc-300 transition-colors cursor-pointer disabled:opacity-40"
                    >
                      {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                </>
              ) : (
                <div className="space-y-3">
                  <div>
                    <label htmlFor="login-mfa" className="sr-only">
                      Verification code
                    </label>
                    <input
                      id="login-mfa"
                      type="text"
                      inputMode="numeric"
                      autoComplete="one-time-code"
                      maxLength={8}
                      value={mfaCode}
                      onChange={(e) => setMfaCode(e.target.value.replace(/\s+/g, ''))}
                      disabled={isLocked || isLoading}
                      required
                      autoFocus
                      placeholder="6-digit code"
                      className="w-full h-11 bg-zinc-950/90 border border-zinc-800 rounded-xl px-3.5 text-center font-mono text-base tracking-[0.35em] text-white placeholder-zinc-500 placeholder:tracking-normal placeholder:font-sans placeholder:text-sm focus:outline-none focus:border-zinc-500 focus:ring-1 focus:ring-zinc-500/50 transition-colors disabled:opacity-45 disabled:cursor-not-allowed"
                    />
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setShowMfa(false);
                      setMfaCode('');
                      setError(null);
                    }}
                    disabled={isLoading}
                    className="inline-flex items-center gap-1.5 text-xs text-zinc-400 hover:text-zinc-200 transition-colors cursor-pointer"
                  >
                    <ArrowLeft className="w-3.5 h-3.5" />
                    <span>Back</span>
                  </button>
                </div>
              )}

              <button
                type="submit"
                disabled={isLocked || isLoading || !statusLoaded}
                className="w-full h-11 mt-1 rounded-xl bg-white hover:bg-zinc-200 text-zinc-950 text-sm font-semibold flex items-center justify-center gap-2 transition-colors active:scale-[0.99] disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
              >
                {isLoading && <Loader2 className="w-4 h-4 animate-spin" />}
                <span>{isLoading ? 'Verifying...' : 'Continue'}</span>
              </button>
            </form>
          )}

          {/* Optional Google Auth (Server-Verified Only) */}
          {!setupRequired && !showMfa && isFirebaseReal && auth && (
            <>
              <div className="relative my-5 flex items-center">
                <div className="flex-1 border-t border-zinc-800" />
                <span className="px-3 text-[11px] text-zinc-500 uppercase tracking-wider">
                  or
                </span>
                <div className="flex-1 border-t border-zinc-800" />
              </div>

              <button
                type="button"
                onClick={handleGoogleSignIn}
                disabled={isLocked || isLoading || !statusLoaded}
                className="w-full h-11 rounded-xl bg-zinc-950/90 hover:bg-zinc-800/80 border border-zinc-800 text-zinc-200 text-sm font-medium flex items-center justify-center gap-2.5 transition-colors active:scale-[0.99] disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
              >
                <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
                  <path
                    fill="#4285F4"
                    d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v3.92h6.61c-.29 1.5-1.14 2.78-2.4 3.63v3.02h3.88c2.27-2.1 3.65-5.18 3.65-8.5z"
                  />
                  <path
                    fill="#34A853"
                    d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.02c-1.08.72-2.45 1.16-4.05 1.16-3.11 0-5.74-2.11-6.68-4.96H1.21v3.11C3.18 21.88 7.39 24 12 24z"
                  />
                  <path
                    fill="#FBBC05"
                    d="M5.32 14.27c-.24-.72-.38-1.49-.38-2.27s.14-1.55.38-2.27V6.62H1.21C.44 8.24 0 10.07 0 12s.44 3.76 1.21 5.38l4.11-3.11z"
                  />
                  <path
                    fill="#EA4335"
                    d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.39 0 3.18 2.12 1.21 5.38l4.11 3.11c.94-2.85 3.57-4.96 6.68-4.96z"
                  />
                </svg>
                <span>Continue with Google</span>
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
