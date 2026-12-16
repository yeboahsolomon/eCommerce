'use client';

import { useEffect, useState } from 'react';
import { ShieldCheck, ShieldAlert, RefreshCw, Loader2 } from 'lucide-react';
import { toast } from 'sonner';
import { QueryErrorBanner } from '@/components/admin/AdminUI';
import { adminAuthApi } from '@/lib/api/adminAuth';
import RecoveryCodesList from '@/components/admin/RecoveryCodesList';
import type { TwoFactorStatus } from '@/types/admin';

const inputClass =
  'w-full bg-slate-900 border border-slate-700 rounded-lg px-4 py-2 text-sm text-white focus:outline-none focus:border-blue-500 focus:ring-1 focus:ring-blue-500 transition-colors';

/**
 * Two-step verification status for the signed-in admin, and a way to replace
 * the recovery codes (needs the password and a current authenticator code).
 */
export default function TwoFactorCard() {
  const [status, setStatus] = useState<TwoFactorStatus | null>(null);
  const [loadError, setLoadError] = useState<Error | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [formOpen, setFormOpen] = useState(false);
  const [password, setPassword] = useState('');
  const [code, setCode] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [newCodes, setNewCodes] = useState<string[] | null>(null);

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

  const regenerate = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      const res = await adminAuthApi.regenerateRecoveryCodes({ password, code });
      if (!res.success || !res.data) {
        toast.error(res.message || 'Could not create new recovery codes');
        setCode('');
        return;
      }
      setNewCodes(res.data.recoveryCodes);
      setStatus((prev) => (prev ? { ...prev, recoveryCodesRemaining: res.data!.recoveryCodes.length } : prev));
      setFormOpen(false);
      setPassword('');
      setCode('');
      toast.success('New recovery codes created. The old ones no longer work.');
    } finally {
      setSubmitting(false);
    }
  };

  const lowOnCodes = status?.enabled && status.recoveryCodesRemaining <= 3;

  return (
    <div className="bg-slate-800 rounded-xl border border-slate-700/50 p-6 shadow-sm">
      <h2 className="text-lg font-semibold text-white mb-5 flex items-center gap-2">
        <ShieldCheck className="w-5 h-5 text-green-400" />
        Two-Step Verification
      </h2>

      {loadError ? (
        <QueryErrorBanner
          error={loadError}
          onRetry={() => {
            setLoadError(null);
            setAttempt(attempt + 1);
          }}
        />
      ) : !status ? (
        <Loader2 className="w-5 h-5 animate-spin text-slate-400" />
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <div className="space-y-3 text-sm">
            <div className="flex items-center gap-2">
              <span className="text-slate-400">Authenticator app:</span>
              {status.enabled ? (
                <span className="px-2 py-0.5 rounded-full text-xs font-medium bg-green-500/10 text-green-400 border border-green-500/20">
                  On
                </span>
              ) : (
                <span className="px-2 py-0.5 rounded-full text-xs font-medium bg-orange-500/10 text-orange-400 border border-orange-500/20">
                  Not set up
                </span>
              )}
            </div>
            {status.enabledAt && (
              <p className="text-slate-400">
                Set up on <span className="text-slate-200">{new Date(status.enabledAt).toLocaleDateString()}</span>
              </p>
            )}
            {status.enabled && (
              <p className="text-slate-400">
                Recovery codes left: <span className="text-slate-200 font-medium">{status.recoveryCodesRemaining}</span>
              </p>
            )}
            {lowOnCodes && (
              <p className="flex items-start gap-2 text-orange-400 text-xs">
                <ShieldAlert className="w-4 h-4 flex-shrink-0" />
                You are running low on recovery codes. Create a new set and keep it somewhere safe.
              </p>
            )}
            <p className="text-slate-500 text-xs">
              Every admin sign-in needs a code from your authenticator app. Lost your phone and your recovery codes?
              Someone with server access can reset it with <code className="text-slate-300">npm run admin:reset-2fa</code>.
            </p>
          </div>

          {status.enabled && (
            <div>
              {newCodes ? (
                <div className="space-y-3">
                  <p className="text-sm text-slate-300">Your new recovery codes. You will only see them once.</p>
                  <RecoveryCodesList codes={newCodes} />
                  <button type="button" onClick={() => setNewCodes(null)} className="text-sm text-blue-400 hover:text-blue-300">
                    I have saved them
                  </button>
                </div>
              ) : formOpen ? (
                <form onSubmit={regenerate} className="space-y-3 max-w-sm">
                  <div>
                    <label htmlFor="twofa-password" className="block text-sm font-medium text-slate-300 mb-1.5">
                      Current password
                    </label>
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
                  <div>
                    <label htmlFor="twofa-code" className="block text-sm font-medium text-slate-300 mb-1.5">
                      Authenticator code
                    </label>
                    <input
                      id="twofa-code"
                      type="text"
                      inputMode="numeric"
                      autoComplete="one-time-code"
                      maxLength={6}
                      value={code}
                      onChange={(e) => setCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                      className={`${inputClass} font-mono tracking-widest`}
                      placeholder="000000"
                      required
                    />
                  </div>
                  <div className="flex gap-2">
                    <button
                      type="submit"
                      disabled={submitting || !password || code.length !== 6}
                      className="flex items-center gap-2 px-4 py-2 bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white text-sm font-medium rounded-lg transition-colors"
                    >
                      {submitting ? <Loader2 className="w-4 h-4 animate-spin" /> : <RefreshCw className="w-4 h-4" />}
                      Create new codes
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setFormOpen(false);
                        setPassword('');
                        setCode('');
                      }}
                      className="px-4 py-2 bg-slate-700 hover:bg-slate-600 text-white text-sm font-medium rounded-lg transition-colors"
                    >
                      Cancel
                    </button>
                  </div>
                </form>
              ) : (
                <div className="space-y-2">
                  <p className="text-sm text-slate-400">
                    Creating new recovery codes makes all the old ones stop working.
                  </p>
                  <button
                    type="button"
                    onClick={() => setFormOpen(true)}
                    className="flex items-center gap-2 px-4 py-2 bg-slate-700 hover:bg-slate-600 text-white text-sm font-medium rounded-lg transition-colors"
                  >
                    <RefreshCw className="w-4 h-4" /> Create new recovery codes
                  </button>
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
