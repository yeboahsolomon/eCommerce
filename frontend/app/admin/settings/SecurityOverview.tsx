'use client';

import type { ReactNode } from 'react';
import { useQuery } from '@tanstack/react-query';
import { adminQueries } from '@/lib/admin-queries';

type Tone = 'good' | 'warn' | 'neutral';

/**
 * The account's security at a glance. Each figure links to the setting that
 * changes it.
 */
export default function SecurityOverview() {
  const twoFactor = useQuery(adminQueries.twoFactor());
  const sessions = useQuery(adminQueries.sessions());
  const tf = twoFactor.data;
  const browsers = sessions.data?.length;

  const codesLeft = tf?.enabled ? tf.recoveryCodesRemaining : undefined;

  return (
    <section aria-label="Security at a glance" className="grid overflow-hidden rounded-2xl border border-slate-800 bg-slate-900/50 sm:grid-cols-3">
      <Figure
        label="Two-step verification"
        href="#two-step"
        tone={!tf ? 'neutral' : tf.enabled ? 'good' : 'warn'}
        value={!tf ? '…' : tf.enabled ? 'On' : 'Not set up'}
        note={!tf ? undefined : tf.enabled ? 'A code is needed at every sign-in' : 'Set it up at your next sign-in'}
      />
      <Figure
        label="Recovery codes"
        href="#two-step"
        tone={codesLeft === undefined ? 'neutral' : codesLeft <= 3 ? 'warn' : 'good'}
        value={codesLeft === undefined ? '…' : `${codesLeft} left`}
        note={codesLeft === undefined ? undefined : codesLeft <= 3 ? 'Running low: create a new set' : 'For when your phone is lost'}
      />
      <Figure
        label="Signed in"
        href="#sessions"
        tone={browsers === undefined ? 'neutral' : browsers > 1 ? 'warn' : 'good'}
        value={browsers === undefined ? '…' : `${browsers} ${browsers === 1 ? 'browser' : 'browsers'}`}
        note={browsers === undefined ? undefined : browsers > 1 ? 'Check you know each one' : 'Only this one'}
      />
    </section>
  );
}

function Figure({ label, value, note, tone, href }: { label: string; value: ReactNode; note?: string; tone: Tone; href: string }) {
  const dot = { good: 'bg-emerald-400', warn: 'bg-amber-400', neutral: 'bg-slate-600' }[tone];
  return (
    <a
      href={href}
      className="group border-slate-800 px-5 py-4 transition-colors hover:bg-slate-800/40 focus-visible:bg-slate-800/40 focus-visible:outline-none [&:not(:first-child)]:border-t sm:[&:not(:first-child)]:border-l sm:[&:not(:first-child)]:border-t-0"
    >
      <span className="block text-xs text-slate-400">{label}</span>
      <span className="mt-1 flex items-center gap-2 text-lg font-semibold text-white">
        <span className={`h-2 w-2 rounded-full ${dot}`} aria-hidden="true" />
        {value}
      </span>
      {note && <span className="mt-0.5 block text-xs text-slate-500 group-hover:text-slate-400">{note}</span>}
    </a>
  );
}
