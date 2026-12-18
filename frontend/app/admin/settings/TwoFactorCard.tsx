'use client';

import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Loader2, RefreshCw, ShieldAlert, Smartphone } from 'lucide-react';
import { toast } from 'sonner';
import { QueryErrorBanner } from '@/components/admin/AdminUI';
import { adminQueries } from '@/lib/admin-queries';
import { adminAuthApi } from '@/lib/api/adminAuth';
import AuthenticatorQrCode from '@/components/admin/AuthenticatorQrCode';
import RecoveryCodesList from '@/components/admin/RecoveryCodesList';
import type { TwoFactorSetup } from '@/types/admin';
import { FormActions, SettingRow, StatusPill, inputClass, linkButton, secondaryButton } from './ui';

const labelClass = 'mb-1.5 block text-sm font-medium text-slate-300';

/**
 * idle     → status and the two actions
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
 * Two-step verification for the signed-in admin: its state, moving it to a
 * new phone, and replacing the recovery codes.
 */
export default function TwoFactorCard() {
  const queryClient = useQueryClient();
  const query = useQuery(adminQueries.twoFactor());
  const status = query.data;
  const [step, setStep] = useState<Step>('idle');
  const [password, setPassword] = useState('');
  const [code, setCode] = useState('');
  const [recoveryCode, setRecoveryCode] = useState('');
  const [noOldPhone, setNoOldPhone] = useState(false);
  const [setup, setSetup] = useState<TwoFactorSetup | null>(null);
  const [newCodes, setNewCodes] = useState<string[]>([]);
  const [submitting, setSubmitting] = useState(false);

  const refreshStatus = () => queryClient.invalidateQueries({ queryKey: ['admin', 'settings', 'two-factor'] });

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
    void refreshStatus();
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
        toast.error(res.message || "New recovery codes weren't created. Check the password and code.");
      } else if (step === 'change') {
        const res = await adminAuthApi.startAuthenticatorChange(
          noOldPhone ? { password, recoveryCode: recoveryCode.trim() } : { password, code },
        );
        if (res.success && res.data) {
          goTo('scan');
          setSetup(res.data);
          if (noOldPhone) void refreshStatus(); // one recovery code fewer
          return;
        }
        toast.error(res.message || "The change didn't start. Check the password and code.");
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

  const lowOnCodes = !!status?.enabled && status.recoveryCodesRemaining <= 3;
  const proofReady = noOldPhone ? recoveryCode.trim().length >= 10 : code.length === 6;
  const ready = step === 'scan' ? code.length === 6 : !!password && proofReady;

  return (
    <SettingRow
      id="two-step"
      title="Two-step verification"
      description="Every sign-in needs a code from the authenticator app on your phone."
    >
      {/* A failed refresh never replaces the steps: codes shown once must stay on screen */}
      {query.isError && (
        <div className="mb-4">
          <QueryErrorBanner error={query.error} onRetry={() => query.refetch()} />
        </div>
      )}
      {query.isPending && <Loader2 className="h-5 w-5 animate-spin text-slate-400" aria-label="Loading" />}
      {status && (
        <div className="space-y-5">
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-sm">
            {status.enabled ? <StatusPill tone="on">On</StatusPill> : <StatusPill tone="warn">Not set up</StatusPill>}
            {status.enabled && status.enabledAt && (
              <span className="text-slate-400">Since {new Date(status.enabledAt).toLocaleDateString(undefined, { dateStyle: 'medium' })}</span>
            )}
            {status.enabled && (
              <span className={lowOnCodes ? 'font-medium text-amber-300' : 'text-slate-400'}>
                {status.recoveryCodesRemaining} recovery {status.recoveryCodesRemaining === 1 ? 'code' : 'codes'} left
              </span>
            )}
          </div>

          {lowOnCodes && step === 'idle' && (
            <p className="flex items-start gap-2 rounded-lg border border-amber-500/25 bg-amber-500/10 p-3 text-sm text-amber-200">
              <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
              You are running low on recovery codes. Create a new set and keep it somewhere safe.
            </p>
          )}

          {status.enabled && step === 'idle' && (
            <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap">
              <button type="button" onClick={() => goTo('change')} className={secondaryButton}>
                <Smartphone className="h-4 w-4" aria-hidden="true" /> Move to a new phone
              </button>
              <button type="button" onClick={() => goTo('codes')} className={secondaryButton}>
                <RefreshCw className="h-4 w-4" aria-hidden="true" /> Create new recovery codes
              </button>
            </div>
          )}

          {(step === 'codes' || step === 'change') && (
            <form id="two-step-form" onSubmit={submit} className="rounded-xl border border-slate-800 bg-slate-950/40 p-4 sm:p-5">
              <p className="text-sm font-medium text-white">
                {step === 'change' ? 'Move two-step verification to a new phone' : 'Create new recovery codes'}
              </p>
              <p className="mt-1 text-xs text-slate-500">Your old recovery codes stop working when you finish.</p>
              <div className="mt-4 grid gap-4 sm:grid-cols-2">
                <div>
                  <label htmlFor="twofa-password" className={labelClass}>
                    Current password
                  </label>
                  <input
                    id="twofa-password"
                    type="password"
                    autoComplete="current-password"
                    autoFocus
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    className={inputClass}
                    required
                  />
                </div>
                {noOldPhone ? (
                  <div>
                    <label htmlFor="twofa-recovery" className={labelClass}>
                      Recovery code
                    </label>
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
              </div>
              {step === 'change' && (
                <button
                  type="button"
                  onClick={() => {
                    setNoOldPhone(!noOldPhone);
                    setCode('');
                    setRecoveryCode('');
                  }}
                  className={`${linkButton} mt-3`}
                >
                  {noOldPhone ? 'I have the old phone' : "I don't have the old phone"}
                </button>
              )}
              <FormActions
                form="two-step-form"
                saving={submitting}
                disabled={!ready}
                onCancel={() => goTo('idle')}
                label={step === 'change' ? 'Continue' : 'Create new codes'}
              />
            </form>
          )}

          {step === 'scan' && setup && (
            <form id="two-step-scan" onSubmit={submit} className="rounded-xl border border-slate-800 bg-slate-950/40 p-4 text-sm sm:p-5">
              <div className="grid gap-5 sm:grid-cols-[auto_minmax(0,1fr)]">
                <div>
                  <p className="font-medium text-white">Scan this with the app on your new phone</p>
                  <AuthenticatorQrCode setup={setup} />
                </div>
                <div>
                  <label htmlFor="twofa-new-code" className="mb-2 block font-medium text-white">
                    Then enter the 6-digit code it shows
                  </label>
                  <CodeInput id="twofa-new-code" value={code} onChange={setCode} />
                  <p className="mt-2 text-xs text-slate-500">
                    Your old phone keeps working until you finish. Your other browsers are then signed out.
                  </p>
                </div>
              </div>
              <FormActions form="two-step-scan" saving={submitting} disabled={!ready} onCancel={() => goTo('idle')} label="Finish" />
            </form>
          )}

          {step === 'newCodes' && (
            <div className="space-y-3 rounded-xl border border-emerald-500/25 bg-emerald-500/5 p-4 sm:p-5">
              <p className="text-sm font-medium text-white">Your new recovery codes. You will only see them once.</p>
              <RecoveryCodesList codes={newCodes} />
              <button type="button" onClick={() => goTo('idle')} className={linkButton}>
                I have saved them
              </button>
            </div>
          )}

          <p className="text-xs leading-relaxed text-slate-500">
            Lost your phone? Sign in with a recovery code, then move to the new phone here. Lost the recovery codes too? Someone with
            server access can reset it with <code className="text-slate-300">npm run admin:reset-2fa</code>.
          </p>
        </div>
      )}
    </SettingRow>
  );
}
