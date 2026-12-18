'use client';

import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Laptop, LogOut, Monitor, Smartphone } from 'lucide-react';
import { toast } from 'sonner';
import { adminQueries } from '@/lib/admin-queries';
import { adminAuthApi } from '@/lib/api/adminAuth';
import { QueryErrorBanner } from '@/components/admin/AdminUI';
import ConfirmationModal from '@/components/admin/ConfirmationModal';
import type { AdminSessionInfo } from '@/types/admin';
import { CardFooter, SettingsCard, secondaryButton } from './ui';

const MOBILE_OS = /android|ios|iphone|ipad/i;
const when = (iso: string) =>
  new Date(iso).toLocaleString(undefined, { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });

const deviceName = (s: AdminSessionInfo) => [s.browser, s.os].filter(Boolean).join(' on ') || 'Unknown device';

/** Where this account is signed in. Ending a session takes effect at once. */
export default function SessionsCard() {
  const queryClient = useQueryClient();
  const query = useQuery(adminQueries.sessions());
  const sessions = query.data ?? [];
  const [ending, setEnding] = useState<AdminSessionInfo | 'others' | null>(null);

  const end = async (target: AdminSessionInfo | 'others') => {
    setEnding(null);
    const res = target === 'others' ? await adminAuthApi.endOtherSessions() : await adminAuthApi.endSession(target.id);
    if (res.success) toast.success(target === 'others' ? 'Signed out everywhere else' : 'Session signed out');
    else toast.error(res.message || 'Failed to sign out the session');
    void queryClient.invalidateQueries({ queryKey: ['admin', 'settings', 'sessions'] });
  };

  const others = sessions.filter((s) => !s.isCurrent).length;

  return (
    <SettingsCard
      title="Where you're signed in"
      description="Sign out any browser you don't recognise. It then needs your password and a code to get back in."
      icon={Monitor}
      footer={
        <CardFooter note={query.isPending ? undefined : `${others} other ${others === 1 ? 'session' : 'sessions'}`}>
          <button type="button" onClick={() => setEnding('others')} disabled={others === 0} className={secondaryButton}>
            <LogOut className="w-4 h-4" /> Sign out all other sessions
          </button>
        </CardFooter>
      }
    >
      {query.isError && <QueryErrorBanner error={query.error} onRetry={() => query.refetch()} />}
      {query.isPending && <p className="py-4 text-sm text-slate-500">Loading sessions…</p>}
      <ul className="-my-3 divide-y divide-slate-700/50">
        {sessions.map((session) => {
          const DeviceIcon = MOBILE_OS.test(session.os ?? '') ? Smartphone : Laptop;
          return (
            <li key={session.id} className="flex flex-wrap items-center gap-x-4 gap-y-3 py-3.5">
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-slate-900/60 text-slate-300">
                <DeviceIcon className="h-5 w-5" aria-hidden="true" />
              </span>
              <div className="min-w-0 flex-1 basis-48">
                <p className="flex flex-wrap items-center gap-2 font-medium text-white">
                  {deviceName(session)}
                  {session.isCurrent && (
                    <span className="rounded-md bg-emerald-500/10 px-1.5 py-0.5 text-xs font-medium text-emerald-400 ring-1 ring-inset ring-emerald-500/25">
                      This browser
                    </span>
                  )}
                </p>
                <p className="mt-0.5 flex flex-wrap gap-x-4 gap-y-0.5 text-xs text-slate-400">
                  <span>
                    IP <span className="font-mono text-slate-300">{session.ipAddress || 'unknown'}</span>
                  </span>
                  <span>Active {when(session.lastSeenAt)}</span>
                  <span>Signed in {when(session.createdAt)}</span>
                </p>
              </div>
              {!session.isCurrent && (
                <button
                  type="button"
                  onClick={() => setEnding(session)}
                  aria-label={`Sign out ${deviceName(session)}`}
                  className="inline-flex min-h-10 w-full items-center justify-center rounded-lg bg-red-500/10 px-3 text-sm font-medium text-red-400 hover:bg-red-500/20 hover:text-red-300 transition-colors sm:w-auto"
                >
                  Sign out
                </button>
              )}
            </li>
          );
        })}
      </ul>

      <ConfirmationModal
        isOpen={ending !== null}
        title={ending === 'others' ? 'Sign out all other sessions' : 'Sign out this session'}
        message={
          ending === 'others'
            ? 'Every other browser signed in to this admin account is signed out now. This one stays signed in.'
            : `${ending ? deviceName(ending) : ''} is signed out now and needs the password and a code to come back.`
        }
        confirmLabel="Sign out"
        onConfirm={() => ending && void end(ending)}
        onCancel={() => setEnding(null)}
        isDangerous
      />
    </SettingsCard>
  );
}
