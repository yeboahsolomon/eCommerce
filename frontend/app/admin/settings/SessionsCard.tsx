'use client';

import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Laptop, LogOut, Smartphone } from 'lucide-react';
import { toast } from 'sonner';
import { adminQueries } from '@/lib/admin-queries';
import { adminAuthApi } from '@/lib/api/adminAuth';
import { QueryErrorBanner } from '@/components/admin/AdminUI';
import ConfirmationModal from '@/components/admin/ConfirmationModal';
import type { AdminSessionInfo } from '@/types/admin';
import { SettingsPanel, ghostButton } from './ui';

const MOBILE_OS = /android|ios|iphone|ipad/i;
const when = (iso: string) => new Date(iso).toLocaleString(undefined, { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });
const deviceName = (s: AdminSessionInfo) => [s.browser, s.os].filter(Boolean).join(' on ') || 'Unknown device';

/** Where this account is signed in. Signing one out takes effect at once. */
export default function SessionsCard() {
  const queryClient = useQueryClient();
  const query = useQuery(adminQueries.sessions());
  // This browser first
  const sessions = [...(query.data ?? [])].sort((a, b) => Number(b.isCurrent) - Number(a.isCurrent));
  const [ending, setEnding] = useState<AdminSessionInfo | 'others' | null>(null);
  const others = sessions.filter((s) => !s.isCurrent).length;

  const end = async (target: AdminSessionInfo | 'others') => {
    setEnding(null);
    const res = target === 'others' ? await adminAuthApi.endOtherSessions() : await adminAuthApi.endSession(target.id);
    if (res.success) toast.success(target === 'others' ? 'Signed out on every other browser' : `${deviceName(target)} signed out`);
    else toast.error(res.message || "That browser wasn't signed out. Try again.");
    void queryClient.invalidateQueries({ queryKey: ['admin', 'settings', 'sessions'] });
  };

  return (
    <SettingsPanel
      id="sessions"
      title="Where you're signed in"
      description="Sign out any browser you don't recognise. It then needs your password and a code to get back in."
      action={
        others > 0 && (
          <button type="button" onClick={() => setEnding('others')} className={`${ghostButton} text-red-300 hover:text-red-200`}>
            <LogOut className="h-4 w-4" aria-hidden="true" /> Sign out all others
          </button>
        )
      }
    >
      {query.isError && (
        <div className="p-4">
          <QueryErrorBanner error={query.error} onRetry={() => query.refetch()} />
        </div>
      )}
      {query.isPending && <p className="px-6 py-5 text-sm text-slate-500">Loading…</p>}
      {sessions.map((session) => {
        const DeviceIcon = MOBILE_OS.test(session.os ?? '') ? Smartphone : Laptop;
        return (
          <div key={session.id} className="flex flex-wrap items-center gap-x-4 gap-y-3 px-5 py-4 sm:px-6">
            <DeviceIcon className="h-5 w-5 shrink-0 text-slate-400" aria-hidden="true" />
            <div className="min-w-0 flex-1 basis-56">
              <p className="flex flex-wrap items-center gap-2 text-sm font-medium text-white">
                {deviceName(session)}
                {session.isCurrent && (
                  <span className="rounded-md bg-emerald-500/10 px-1.5 py-0.5 text-xs font-medium text-emerald-300 ring-1 ring-inset ring-emerald-500/25">
                    This browser
                  </span>
                )}
              </p>
              <p className="mt-0.5 flex flex-wrap gap-x-4 gap-y-0.5 text-xs text-slate-400">
                <span>
                  IP <span className="font-mono text-slate-300">{session.ipAddress || 'unknown'}</span>
                </span>
                <span>Last active {when(session.lastSeenAt)}</span>
                <span>Signed in {when(session.createdAt)}</span>
              </p>
            </div>
            {!session.isCurrent && (
              <button
                type="button"
                onClick={() => setEnding(session)}
                aria-label={`Sign out ${deviceName(session)}`}
                className={`${ghostButton} w-full text-red-300 hover:text-red-200 sm:w-auto`}
              >
                Sign out
              </button>
            )}
          </div>
        );
      })}

      <ConfirmationModal
        isOpen={ending !== null}
        title={ending === 'others' ? 'Sign out all other browsers' : 'Sign out this browser'}
        message={
          ending === 'others'
            ? 'Every other browser signed in to this account is signed out now. This one stays signed in.'
            : `${ending ? deviceName(ending) : ''} is signed out now and needs the password and a code to come back.`
        }
        confirmLabel="Sign out"
        onConfirm={() => ending && void end(ending)}
        onCancel={() => setEnding(null)}
        isDangerous
      />
    </SettingsPanel>
  );
}
