'use client';

import { useEffect, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { KeyRound, ShieldCheck, ShieldAlert, RefreshCw, Loader2, Smartphone } from 'lucide-react';
import { toast } from 'sonner';
import { QueryErrorBanner } from '@/components/admin/AdminUI';
import { adminAuthApi } from '@/lib/api/adminAuth';
import AuthenticatorQrCode from '@/components/admin/AuthenticatorQrCode';
import RecoveryCodesList from '@/components/admin/RecoveryCodesList';
import type { TwoFactorSetup, TwoFactorStatus } from '@/types/admin';
import { SettingsCard, inputClass, linkButton, primaryButton, secondaryButton } from './ui';

const labelClass = 'block text-sm font-medium text-slate-300 mb-1.5';

/**
 * idle     → the two buttons
 * codes    → password + code, to replace the recovery codes
 * change   → password + code (or a recovery code), to start moving to a new phone
 * scan     → the new phone scans the QR code; the old one works until this is finished
 * newCodes → the new recovery codes, shown once
 */
type Step = 'idle' | 'codes' | 'change' | 'scan' | 'newCodes';

function CodeInput({ id, value, onChange }: { id: string; value: string; onChange: (value: string) => void }) {
  return (
    <input
      id={id}
      type="text"
      inputMode="numeric"
      autoComplete="one-time-code"
      maxLength={6}
      value={value}
      onChange={(e) => onChange(e.target.value.replace(/\D/g, '').slice(0, 6))}
      className={`${inputClass} font-mono tracking-widest`}
      placeholder="000000"
      required
    />
  );
}

/**
 * Two-step verification status for the signed-in admin, and ways to move it
 * to a new phone and to replace the recovery codes.
 */
export default function TwoFactorCard() {
  const queryClient = useQueryClient();
  const [status, setStatus] = useState<TwoFactorStatus | null>(null);
  const [loadError, setLoadError] = useState<Error | null>(null);
  const [attempt, setAttempt] = useState(0); // a new number loads the status again
  const [step, setStep] = useState<Step>('idle');
  const [password, setPassword] = useState('');
  const [code, setCode] = useState('');
  const [recoveryCode, setRecoveryCode] = useState('');
  const [noOldPhone, setNoOldPhone] = useState(false);
  const [setup, setSetup] = useState<TwoFactorSetup | null>(null);
  const [newCodes, setNewCodes] = useState<string[]>([]);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    let cancelled = false;
    adminAuthApi.getTwoFactorStatus().then((res) => {
      if (cancelled) return;
      if (res.success && res.data) setStatus(res.data);
      else setLoadError(new Error(res.message || 'Failed to load two-step verification'));
    });
    return () => {
      cancelled = true;
    };
  }, [attempt]);

  /** Every step starts with empty fields. */
  const goTo = (next: Step) => {
    setStep(next);
    setPassword('');
    setCode('');
    setRecoveryCode('');
    setNoOldPhone(false);
    if (next !== 'scan') setSetup(null);
    if (next !== 'newCodes') setNewCodes([]);
  };

  const showNewCodes = (codes: string[], message: string) => {
    goTo('newCodes');
    setNewCodes(codes);
    setAttempt((n) => n + 1);
    toast.success(message);
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    setSubmitting(true);
    try {
      if (step === 'codes') {
        const res = await adminAuthApi.regenerateRecoveryCodes({ password, code });
        if (res.success && res.data) {
          showNewCodes(res.data.recoveryCodes, 'New recovery codes created. The old ones no longer work.');
          return;
        }
        toast.error(res.message || 'Could not create new recovery codes');
      } else if (step === 'change') {
        const res = await adminAuthApi.startAuthenticatorChange(
          noOldPhone ? { password, recoveryCode: recoveryCode.trim() } : { password, code },
        );
        if (res.success && res.data) {
          goTo('scan');
          setSetup(res.data);
          if (noOldPhone) setAttempt((n) => n + 1); // one recovery code fewer
          return;
        }
        toast.error(res.message || 'Could not start the change');
      } else if (step === 'scan') {
        const res = await adminAuthApi.confirmAuthenticatorChange(code);
        if (res.success && res.data) {
          showNewCodes(res.data.recoveryCodes, 'Your new phone is set up. The old one no longer works.');
          void queryClient.invalidateQueries({ queryKey: ['admin', 'settings', 'sessions'] });
          return;
        }
        toast.error(res.message || 'That code is not valid');
      }
      setCode('');
    } finally {
      setSubmitting(false);
    }
  };

  const lowOnCodes = status?.enabled && status.recoveryCodesRemaining <= 3;
  const proofReady = noOldPhone ? recoveryCode.trim().length >= 10 : code.length === 6;
  const ready = step === 'scan' ? code.length === 6 : !!password && proofReady;

  const formButtons = (label: string) => (
    <div className="flex flex-col-reverse gap-2 pt-1 sm:flex-row">
      <button type="button" onClick={() => goTo('idle')} disabled={submitting} className={secondaryButton}>
        Cancel
      </button>
      <button type="submit" disabled={submitting || !ready} className={primaryButton}>
        {submitting && <Loader2 className="w-4 h-4 animate-spin" />}
        {label}
      </button>
    </div>
  );

  return (
    <SettingsCard
      title="Two-step verification"
      description="Every admin sign-in needs a code from your authenticator app."
      icon={ShieldCheck}
      action={
        status &&
        (status.enabled ? (
          <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-500/10 px-2.5 py-1 text-xs font-medium text-emerald-400 ring-1 ring-inset ring-emerald-500/25">
            <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" aria-hidden="true" /> On
          </span>
        ) : (
          <span className="inline-flex items-center gap-1.5 rounded-full bg-orange-500/10 px-2.5 py-1 text-xs font-medium text-orange-400 ring-1 ring-inset ring-orange-500/25">
            <span className="h-1.5 w-1.5 rounded-full bg-orange-400" aria-hidden="true" /> Not set up
          </span>
        ))
      }
    >
      {/* Never replaces the steps: a failed refresh must not hide codes that are shown once. */}
      {loadError && (
        <div className={status ? 'mb-5' : ''}>
          <QueryErrorBanner
            error={loadError}
            onRetry={() => {
              setLoadError(null);
              setAttempt((n) => n + 1);
            }}
          />
        </div>
      )}
      {!status && !loadError && <Loader2 className="w-5 h-5 animate-spin text-slate-400" aria-label="Loading" />}
      {status && (
        <div className="grid gap-5 md:grid-cols-2 md:items-start">
          <div className="space-y-3 text-sm">
            {status.enabled && (
              <dl className="grid grid-cols-2 gap-3">
                <div className="rounded-xl bg-slate-900/50 px-4 py-3">
                  <dt className="text-xs text-slate-500">Set up on</dt>
                  <dd className="mt-0.5 font-medium text-white">
                    {status.enabledAt ? new Date(status.enabledAt).toLocaleDateString(undefined, { dateStyle: 'medium' }) : 'Unknown'}
                  </dd>
                </div>
                <div className="rounded-xl bg-slate-900/50 px-4 py-3">
                  <dt className="flex items-center gap-1.5 text-xs text-slate-500">
                    <KeyRound className="h-3.5 w-3.5" aria-hidden="true" /> Recovery codes left
                  </dt>
                  <dd className={`mt-0.5 font-medium tabular-nums ${lowOnCodes ? 'text-orange-400' : 'text-white'}`}>{status.recoveryCodesRemaining}</dd>
                </div>
              </dl>
            )}
            {lowOnCodes && (
              <p className="flex items-start gap-2 rounded-lg bg-orange-500/10 p-3 text-orange-300 text-xs">
                <ShieldAlert className="w-4 h-4 flex-shrink-0" aria-hidden="true" />
                You are running low on recovery codes. Create a new set and keep it somewhere safe.
              </p>
            )}
          </div>

          {status.enabled && (
            <div>
              {step === 'idle' && (
                <div className="space-y-3">
                  <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap">
                  <button type="button" onClick={() => goTo('change')} className={secondaryButton}>
                    <Smartphone className="w-4 h-4" /> Move to a new phone
                  </button>
                  <button type="button" onClick={() => goTo('codes')} className={secondaryButton}>
                    <RefreshCw className="w-4 h-4" /> Create new recovery codes
                  </button>
                  </div>
                  <p className="text-xs text-slate-500">Either one makes your old recovery codes stop working.</p>
                </div>
              )}

              {(step === 'codes' || step === 'change') && (
                <form onSubmit={submit} className="space-y-3 max-w-sm">
                  <div>
                    <label htmlFor="twofa-password" className={labelClass}>Current password</label>
                    <input
                      id="twofa-password"
                      type="password"
                      autoComplete="current-password"
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      className={inputClass}
                      required
                    />
                  </div>
                  {noOldPhone ? (
                    <div>
                      <label htmlFor="twofa-recovery" className={labelClass}>Recovery code</label>
                      <input
                        id="twofa-recovery"
                        type="text"
                        autoComplete="off"
                        value={recoveryCode}
                        onChange={(e) => setRecoveryCode(e.target.value)}
                        className={`${inputClass} font-mono tracking-widest`}
                        placeholder="xxxxx-xxxxx"
                        required
                      />
                    </div>
                  ) : (
                    <div>
                      <label htmlFor="twofa-code" className={labelClass}>
                        {step === 'change' ? 'Code from your current phone' : 'Authenticator code'}
                      </label>
                      <CodeInput id="twofa-code" value={code} onChange={setCode} />
                    </div>
                  )}
                  {step === 'change' && (
                    <button
                      type="button"
                      onClick={() => {
                        setNoOldPhone(!noOldPhone);
                        setCode('');
                        setRecoveryCode('');
                      }}
                      className={linkButton}
                    >
                      {noOldPhone ? 'I have the old phone' : "I don't have the old phone"}
                    </button>
                  )}
                  {formButtons(step === 'change' ? 'Continue' : 'Create new codes')}
                </form>
              )}

              {step === 'scan' && setup && (
                <form onSubmit={submit} className="space-y-4 max-w-sm text-sm">
                  <div>
                    <p className="font-medium text-white">1. Scan this QR code with the app on your new phone</p>
                    <AuthenticatorQrCode setup={setup} />
                  </div>
                  <div>
                    <label htmlFor="twofa-new-code" className="block font-medium text-white mb-2">
                      2. Enter the 6-digit code the new phone shows
                    </label>
                    <CodeInput id="twofa-new-code" value={code} onChange={setCode} />
                    <p className="text-xs text-slate-500 mt-2">
                      Your old phone keeps working until you finish. Your other devices are then signed out.
                    </p>
                  </div>
                  {formButtons('Finish')}
                </form>
              )}

              {step === 'newCodes' && (
                <div className="space-y-3">
                  <p className="text-sm text-slate-300">Your new recovery codes. You will only see them once.</p>
                  <RecoveryCodesList codes={newCodes} />
                  <button type="button" onClick={() => goTo('idle')} className={linkButton}>
                    I have saved them
                  </button>
                </div>
              )}
            </div>
          )}

          <p className="border-t border-slate-700/60 pt-4 text-slate-500 text-xs md:col-span-2">
            Lost your phone? Sign in with a recovery code and set up the new phone here. Lost your recovery codes too?
            Someone with server access can reset it with <code className="text-slate-300">npm run admin:reset-2fa</code>.
          </p>
        </div>
      )}
    </SettingsCard>
  );
}
