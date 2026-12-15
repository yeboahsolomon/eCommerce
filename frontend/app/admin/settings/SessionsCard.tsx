'use client';

import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Monitor } from 'lucide-react';
import { toast } from 'sonner';
import { adminQueries } from '@/lib/admin-queries';
import { adminAuthApi } from '@/lib/api/adminAuth';
import { QueryErrorBanner } from '@/components/admin/AdminUI';
import ConfirmationModal from '@/components/admin/ConfirmationModal';
import type { AdminSessionInfo } from '@/types/admin';
import { SettingsCard, secondaryButton } from './ui';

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

  return (
    <SettingsCard
      title="Active Sessions"
      icon={Monitor}
      action={
        <button type="button" onClick={() => setEnding('others')} disabled={!sessions.some((s) => !s.isCurrent)} className={secondaryButton}>
          Sign out all other sessions
        </button>
      }
    >
      {query.isError && <QueryErrorBanner error={query.error} onRetry={() => query.refetch()} />}
      <div className="overflow-x-auto">
        <table className="w-full text-sm text-left">
          <thead className="bg-slate-700/30 text-slate-400 text-xs uppercase tracking-wider">
            <tr>
              <th className="py-3 px-4 font-medium">Device</th>
              <th className="py-3 px-4 font-medium">IP address</th>
              <th className="py-3 px-4 font-medium">Signed in</th>
              <th className="py-3 px-4 font-medium">Last active</th>
              <th className="py-3 px-4 font-medium text-right">Action</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-700/30">
            {query.isPending && (
              <tr><td colSpan={5} className="py-6 text-center text-slate-500">Loading sessions…</td></tr>
            )}
            {sessions.map((session) => (
              <tr key={session.id}>
                <td className="py-3 px-4 text-white font-medium whitespace-nowrap">
                  {deviceName(session)}
                  {session.isCurrent && (
                    <span className="ml-2 text-[10px] bg-green-500/20 text-green-400 px-1.5 py-0.5 rounded font-bold uppercase tracking-wider">
                      This one
                    </span>
                  )}
                </td>
                <td className="py-3 px-4 text-slate-400 font-mono text-xs">{session.ipAddress || 'Unknown'}</td>
                <td className="py-3 px-4 text-slate-400 whitespace-nowrap">{new Date(session.createdAt).toLocaleString()}</td>
                <td className="py-3 px-4 text-slate-400 whitespace-nowrap">{new Date(session.lastSeenAt).toLocaleString()}</td>
                <td className="py-3 px-4 text-right">
                  {!session.isCurrent && (
                    <button
                      type="button"
                      onClick={() => setEnding(session)}
                      className="text-xs text-red-400 hover:text-red-300 font-medium px-2 py-1 rounded bg-red-500/10 hover:bg-red-500/20 transition-colors"
                    >
                      Sign out
                    </button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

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
