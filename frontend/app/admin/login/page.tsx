'use client';

import { useState, useEffect } from 'react';
import Image from 'next/image';
import { useRouter } from 'next/navigation';
import { useAdminAuthStore } from '@/store/useAdminAuthStore';
import { adminAuthApi } from '@/lib/api/adminAuth';
import RecoveryCodesList from '@/components/admin/RecoveryCodesList';
import type { AdminUser, TwoFactorSetup } from '@/types/admin';
import { Eye, EyeOff, ShieldAlert, ShieldCheck, Smartphone, Loader2, Copy, ArrowLeft, KeyRound } from 'lucide-react';
import { toast } from 'sonner';

// Admin sign-in has two required steps: the password, then a code from an
// authenticator app (Google Authenticator or similar). An admin with no
// authenticator yet sets one up right after the password, and is shown
// one-time recovery codes before reaching the dashboard.

type Step = 'password' | 'verify' | 'setup' | 'recovery-codes';

const inputClass =
  'w-full px-4 py-3 bg-slate-900 border border-slate-700 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500 text-white placeholder-slate-500';
const primaryButtonClass =
  'w-full py-3 px-4 bg-blue-600 hover:bg-blue-700 disabled:bg-blue-600/50 disabled:cursor-not-allowed text-white rounded-lg font-medium transition-colors flex items-center justify-center';

/** The backend's answer when the password step must be done again. */
function needsPasswordAgain(message?: string) {
  return !!message && (message.startsWith('Your sign-in has expired') || message.startsWith('Account locked'));
}

function CodeInput({ value, onChange, autoFocus }: { value: string; onChange: (v: string) => void; autoFocus?: boolean }) {
  return (
    <input
      type="text"
      inputMode="numeric"
      autoComplete="one-time-code"
      pattern="[0-9]{6}"
      maxLength={6}
      autoFocus={autoFocus}
      value={value}
      onChange={(e) => onChange(e.target.value.replace(/\D/g, '').slice(0, 6))}
      className={`${inputClass} text-center text-2xl tracking-[0.5em] font-mono`}
      placeholder="000000"
      aria-label="6-digit authenticator code"
      required
    />
  );
}

export default function AdminLoginPage() {
  const router = useRouter();
  const { login, setSignedIn, isAuthenticated, isLoading } = useAdminAuthStore();
  const [step, setStep] = useState<Step>('password');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [code, setCode] = useState('');
  const [recoveryCode, setRecoveryCode] = useState('');
  const [useRecoveryCode, setUseRecoveryCode] = useState(false);
  const [setup, setSetup] = useState<TwoFactorSetup | null>(null);
  const [recoveryCodes, setRecoveryCodes] = useState<string[]>([]);
  const [savedCodes, setSavedCodes] = useState(false);
  const [pendingAdmin, setPendingAdmin] = useState<AdminUser | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // An already signed-in admin never reaches this page: proxy.ts redirects
  // them to /admin. So skip the /admin/auth/me probe (it only produced a 401).
  useEffect(() => {
    useAdminAuthStore.setState({ isLoading: false });
  }, []);

  useEffect(() => {
    if (!isLoading && isAuthenticated) {
      router.push('/admin');
    }
  }, [isLoading, isAuthenticated, router]);

  const restart = (message?: string) => {
    setStep('password');
    setPassword('');
    setCode('');
    setRecoveryCode('');
    setUseRecoveryCode(false);
    setSetup(null);
    setError(message ?? null);
  };

  const fail = (message?: string, fallback = 'Something went wrong. Please try again.') => {
    if (needsPasswordAgain(message)) {
      restart(message);
    } else {
      setError(message || fallback);
    }
    toast.error(message || fallback);
  };

  // ── Step 1: password ────────────────────────────────────────
  const handlePasswordSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setError(null);
    try {
      const res = await login(email, password);
      if (!res.success) {
        fail(res.message, 'Login failed');
        return;
      }
      setPassword('');
      if (!res.setupRequired) {
        setStep('verify');
        return;
      }
      const setupRes = await adminAuthApi.startTwoFactorSetup();
      if (!setupRes.success || !setupRes.data) {
        fail(setupRes.message, 'Could not start authenticator setup');
        return;
      }
      setSetup(setupRes.data);
      setStep('setup');
    } finally {
      setSubmitting(false);
    }
  };

  // ── Step 2a: code from an existing authenticator ───────────
  // `typedCode` is passed by the auto-submit, which runs before `code` state updates.
  const handleVerifySubmit = async (e?: React.FormEvent, typedCode = code) => {
    e?.preventDefault();
    if (submitting) return;
    setSubmitting(true);
    setError(null);
    try {
      const res = await adminAuthApi.verifyTwoFactor(useRecoveryCode ? { recoveryCode } : { code: typedCode });
      if (!res.success || !res.admin) {
        setCode('');
        fail(res.message, 'That code is not valid');
        return;
      }
      if (res.data?.method === 'recovery') {
        const left = res.data.recoveryCodesRemaining;
        toast.warning(
          left === 0
            ? 'You have used your last recovery code. Create new ones in Settings now.'
            : `Recovery code used. ${left} left; you can create a new set in Settings.`
        );
      } else {
        toast.success('Signed in');
      }
      setSignedIn(res.admin);
    } finally {
      setSubmitting(false);
    }
  };

  // ── Step 2b: first sign-in, confirm the new authenticator ──
  const handleEnableSubmit = async (e?: React.FormEvent, typedCode = code) => {
    e?.preventDefault();
    if (submitting) return;
    setSubmitting(true);
    setError(null);
    try {
      const res = await adminAuthApi.enableTwoFactor(typedCode);
      if (!res.success || !res.admin || !res.data) {
        setCode('');
        fail(res.message, 'That code is not valid');
        return;
      }
      setPendingAdmin(res.admin);
      setRecoveryCodes(res.data.recoveryCodes);
      setStep('recovery-codes');
    } finally {
      setSubmitting(false);
    }
  };

  // Submit as soon as the sixth digit is typed.
  const onCodeChange = (value: string, submit: (typedCode: string) => void) => {
    setCode(value);
    if (value.length === 6 && !submitting) submit(value);
  };

  const copyKey = async () => {
    if (!setup) return;
    try {
      await navigator.clipboard.writeText(setup.manualEntryKey.replace(/\s/g, ''));
      toast.success('Key copied');
    } catch {
      toast.error('Could not copy the key');
    }
  };

  // Show loading while checking auth
  if (isLoading || isAuthenticated) {
    return (
      <div className="min-h-screen bg-slate-900 flex items-center justify-center">
        <Loader2 className="h-8 w-8 animate-spin text-blue-500" />
      </div>
    );
  }

  const heading: Record<Step, { title: string; subtitle: string }> = {
    password: { title: 'Admin Portal', subtitle: 'Secure Access Gateway' },
    verify: {
      title: 'Two-step verification',
      subtitle: useRecoveryCode
        ? 'Enter one of your recovery codes.'
        : 'Enter the 6-digit code from your authenticator app.',
    },
    setup: { title: 'Set up two-step verification', subtitle: 'Required for every admin account.' },
    'recovery-codes': { title: 'Save your recovery codes', subtitle: 'You will only see these once.' },
  };
  const Icon = step === 'password' ? ShieldAlert : step === 'setup' ? Smartphone : step === 'verify' ? KeyRound : ShieldCheck;

  return (
    <div className="w-full max-w-md bg-slate-800 rounded-2xl shadow-2xl overflow-hidden border border-slate-700 mx-auto mt-20 mb-10">
      <div className="p-8">
        <div className="flex flex-col items-center justify-center mb-8">
          <div className="w-16 h-16 bg-blue-600/20 rounded-full flex items-center justify-center mb-4">
            <Icon className="w-8 h-8 text-blue-500" />
          </div>
          <h1 className="text-2xl font-bold text-white text-center">{heading[step].title}</h1>
          <p className="text-slate-400 text-sm mt-2 text-center">{heading[step].subtitle}</p>
        </div>

        {error && (
          <div role="alert" className="mb-6 p-4 bg-red-500/10 border border-red-500/20 rounded-lg text-red-400 text-sm">
            {error}
          </div>
        )}

        {step === 'password' && (
          <form onSubmit={handlePasswordSubmit} className="space-y-6">
            <div>
              <label htmlFor="admin-email" className="block text-sm font-medium text-slate-300 mb-2">
                Email Address
              </label>
              <input
                id="admin-email"
                type="email"
                autoComplete="username"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className={inputClass}
                placeholder="admin@example.com"
                required
              />
            </div>

            <div>
              <label htmlFor="admin-password" className="block text-sm font-medium text-slate-300 mb-2">
                Password
              </label>
              <div className="relative">
                <input
                  id="admin-password"
                  type={showPassword ? 'text' : 'password'}
                  autoComplete="current-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className={`${inputClass} pr-12`}
                  placeholder="••••••••"
                  required
                />
                <button
                  type="button"
                  onClick={() => setShowPassword(!showPassword)}
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                  className="absolute right-4 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-300 transition-colors"
                >
                  {showPassword ? <EyeOff className="w-5 h-5" /> : <Eye className="w-5 h-5" />}
                </button>
              </div>
            </div>

            <button type="submit" disabled={submitting || !email || !password} className={primaryButtonClass}>
              {submitting ? <Loader2 className="w-5 h-5 animate-spin" /> : 'Continue'}
            </button>
          </form>
        )}

        {step === 'verify' && (
          <form onSubmit={handleVerifySubmit} className="space-y-6">
            {useRecoveryCode ? (
              <input
                type="text"
                autoComplete="off"
                autoFocus
                value={recoveryCode}
                onChange={(e) => setRecoveryCode(e.target.value)}
                className={`${inputClass} text-center text-lg tracking-widest font-mono`}
                placeholder="xxxxx-xxxxx"
                aria-label="Recovery code"
                required
              />
            ) : (
              <CodeInput value={code} onChange={(v) => onCodeChange(v, (typed) => handleVerifySubmit(undefined, typed))} autoFocus />
            )}

            <button
              type="submit"
              disabled={submitting || (useRecoveryCode ? recoveryCode.trim().length < 10 : code.length !== 6)}
              className={primaryButtonClass}
            >
              {submitting ? <Loader2 className="w-5 h-5 animate-spin" /> : 'Verify'}
            </button>

            <div className="flex items-center justify-between text-sm">
              <button type="button" onClick={() => restart()} className="flex items-center gap-1 text-slate-400 hover:text-slate-200">
                <ArrowLeft className="w-4 h-4" /> Back
              </button>
              <button
                type="button"
                onClick={() => {
                  setUseRecoveryCode(!useRecoveryCode);
                  setCode('');
                  setRecoveryCode('');
                  setError(null);
                }}
                className="text-blue-400 hover:text-blue-300"
              >
                {useRecoveryCode ? 'Use authenticator app' : 'Use a recovery code'}
              </button>
            </div>
          </form>
        )}

        {step === 'setup' && setup && (
          <form onSubmit={handleEnableSubmit} className="space-y-6">
            <ol className="space-y-5 text-sm text-slate-300">
              <li>
                <p className="font-medium text-white">1. Install an authenticator app</p>
                <p className="text-slate-400 mt-1">Google Authenticator, Microsoft Authenticator or similar, on your phone.</p>
              </li>
              <li>
                <p className="font-medium text-white">2. Scan this QR code with the app</p>
                <div className="mt-3 flex justify-center">
                  <div className="bg-white p-2 rounded-lg">
                    <Image
                      src={setup.qrCodeDataUrl}
                      alt={`QR code to add ${setup.accountName} to your authenticator app`}
                      width={200}
                      height={200}
                      unoptimized
                    />
                  </div>
                </div>
                <p className="text-slate-400 mt-3">Can&apos;t scan it? Enter this key in the app instead:</p>
                <div className="mt-2 flex items-center gap-2">
                  <code className="flex-1 px-3 py-2 bg-slate-900 border border-slate-700 rounded-lg font-mono text-xs text-slate-100 break-all select-all">
                    {setup.manualEntryKey}
                  </code>
                  <button
                    type="button"
                    onClick={copyKey}
                    aria-label="Copy key"
                    className="p-2 bg-slate-700 hover:bg-slate-600 rounded-lg text-white transition-colors"
                  >
                    <Copy className="w-4 h-4" />
                  </button>
                </div>
              </li>
              <li>
                <p className="font-medium text-white mb-3">3. Enter the 6-digit code the app shows</p>
                <CodeInput value={code} onChange={(v) => onCodeChange(v, (typed) => handleEnableSubmit(undefined, typed))} />
              </li>
            </ol>

            <button type="submit" disabled={submitting || code.length !== 6} className={primaryButtonClass}>
              {submitting ? <Loader2 className="w-5 h-5 animate-spin" /> : 'Turn on and sign in'}
            </button>

            <button type="button" onClick={() => restart()} className="flex items-center gap-1 text-sm text-slate-400 hover:text-slate-200">
              <ArrowLeft className="w-4 h-4" /> Back
            </button>
          </form>
        )}

        {step === 'recovery-codes' && (
          <div className="space-y-6">
            <p className="text-sm text-slate-300">
              If you lose your phone, each of these codes lets you sign in once instead of an authenticator code. Store
              them somewhere safe, such as a password manager.
            </p>
            <RecoveryCodesList codes={recoveryCodes} accountLabel={pendingAdmin?.email} />
            <label className="flex items-start gap-3 text-sm text-slate-300 cursor-pointer">
              <input
                type="checkbox"
                checked={savedCodes}
                onChange={(e) => setSavedCodes(e.target.checked)}
                className="mt-0.5 h-4 w-4 rounded border-slate-600 bg-slate-900 text-blue-600 focus:ring-blue-500"
              />
              I have saved these recovery codes.
            </label>
            <button
              type="button"
              disabled={!savedCodes || !pendingAdmin}
              onClick={() => {
                if (!pendingAdmin) return;
                toast.success('Two-step verification is on');
                setSignedIn(pendingAdmin);
              }}
              className={primaryButtonClass}
            >
              Continue to dashboard
            </button>
          </div>
        )}
      </div>

      <div className="bg-slate-900/50 px-8 py-4 border-t border-slate-700">
        <p className="text-xs text-slate-500 text-center font-medium uppercase tracking-wider">
          This is a restricted area. Authorized personnel only.
        </p>
      </div>
    </div>
  );
}
