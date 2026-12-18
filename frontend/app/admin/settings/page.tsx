'use client';

import { useEffect, useState, type MouseEvent } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Database, Globe, ShieldCheck, User, type LucideIcon } from 'lucide-react';
import { CardSkeleton, QueryErrorBanner } from '@/components/admin/AdminUI';
import { adminQueries } from '@/lib/admin-queries';
import BrandingCard from './BrandingCard';
import CommissionCard from './CommissionCard';
import PasswordCard from './PasswordCard';
import ProfileCard from './ProfileCard';
import SampleDataCard, { hasSampleData } from './SampleDataCard';
import SessionsCard from './SessionsCard';
import TwoFactorCard from './TwoFactorCard';
import { SettingsSection } from './ui';

type SectionId = 'account' | 'security' | 'platform' | 'sample-data';

const SECTIONS: { id: SectionId; label: string; icon: LucideIcon }[] = [
  { id: 'account', label: 'Account', icon: User },
  { id: 'security', label: 'Security', icon: ShieldCheck },
  { id: 'platform', label: 'Platform', icon: Globe },
  { id: 'sample-data', label: 'Sample data', icon: Database },
];

export default function SettingsPage() {
  const profile = useQuery(adminQueries.profile());
  const config = useQuery(adminQueries.config());
  const sampleData = useQuery(adminQueries.sampleData());
  const showSampleData = !!sampleData.data && hasSampleData(sampleData.data);
  const sections = SECTIONS.filter((s) => s.id !== 'sample-data' || showSampleData);
  const active = useActiveSection(sections.map((s) => s.id));

  const loadError = profile.error ?? config.error ?? sampleData.error;

  return (
    <div className="max-w-6xl mx-auto pb-10">
      <header className="mb-6 lg:mb-8">
        <h1 className="text-2xl font-bold text-white tracking-tight">Settings</h1>
        <p className="text-sm text-slate-400 mt-1">
          Your admin account and its security, and how the platform presents itself.
        </p>
      </header>

      {loadError && (
        <QueryErrorBanner
          error={loadError}
          onRetry={() => {
            void profile.refetch();
            void config.refetch();
            void sampleData.refetch();
          }}
        />
      )}

      <div className="lg:grid lg:grid-cols-[12rem_minmax(0,1fr)] lg:gap-10">
        <SectionNav sections={sections} active={active} />

        <div className="space-y-10">
          <SettingsSection id="account" title="Account" description="Who you are on this dashboard.">
            {profile.data ? <ProfileCard account={profile.data} /> : profile.isPending && <CardSkeleton className="h-40" />}
          </SettingsSection>

          <SettingsSection id="security" title="Security" description="How you sign in, and where you are signed in.">
            <PasswordCard />
            <TwoFactorCard />
            <SessionsCard />
          </SettingsSection>

          <SettingsSection id="platform" title="Platform" description="What shoppers and sellers see across the store.">
            {config.data ? (
              <>
                <BrandingCard
                  key={`${config.data.platformName ?? ''}|${config.data.platformTagline ?? ''}`}
                  settings={config.data}
                />
                <CommissionCard key={config.data.commissionRate} commissionRate={config.data.commissionRate} />
              </>
            ) : (
              config.isPending && (
                <>
                  <CardSkeleton className="h-80" />
                  <CardSkeleton className="h-64" />
                </>
              )
            )}
          </SettingsSection>

          {showSampleData && (
            <SettingsSection id="sample-data" title="Sample data" description="The demo catalogue the store opened with.">
              <SampleDataCard data={sampleData.data} />
            </SettingsSection>
          )}
        </div>
      </div>
    </div>
  );
}

/** Jump to a section: a menu beside the cards on a wide screen, a row of chips under the top bar on a phone. */
function SectionNav({ sections, active }: { sections: typeof SECTIONS; active: SectionId | null }) {
  const go = (e: MouseEvent<HTMLAnchorElement>, id: SectionId) => {
    const target = document.getElementById(id);
    if (!target) return;
    e.preventDefault();
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    target.scrollIntoView({ behavior: reduce ? 'auto' : 'smooth', block: 'start' });
    history.replaceState(null, '', `#${id}`);
  };

  return (
    <nav aria-label="Settings sections" className="sticky top-[4.25rem] z-20 -mx-4 mb-6 md:-mx-6 lg:top-24 lg:mx-0 lg:mb-0 lg:self-start">
      <ul className="flex gap-2 overflow-x-auto border-y border-slate-800 bg-[#0B0F19]/90 px-4 py-2.5 backdrop-blur md:px-6 lg:flex-col lg:gap-1 lg:overflow-visible lg:border-0 lg:bg-transparent lg:p-0 lg:backdrop-blur-none [scrollbar-width:none]">
        {sections.map(({ id, label, icon: Icon }) => {
          const current = active === id;
          return (
            <li key={id} className="shrink-0">
              <a
                href={`#${id}`}
                onClick={(e) => go(e, id)}
                aria-current={current ? 'location' : undefined}
                className={`flex min-h-10 items-center gap-2.5 rounded-full px-3.5 text-sm font-medium transition-colors lg:rounded-lg lg:px-3 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-400 ${
                  current
                    ? 'bg-blue-600 text-white lg:bg-blue-500/10 lg:text-blue-300 lg:ring-1 lg:ring-inset lg:ring-blue-500/25'
                    : 'bg-slate-800 text-slate-300 hover:text-white lg:bg-transparent lg:hover:bg-slate-800/70'
                }`}
              >
                <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                {label}
              </a>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}

/** The section near the top of the screen, followed as the page scrolls. */
function useActiveSection(ids: SectionId[]) {
  const [active, setActive] = useState<SectionId | null>(null);
  const key = ids.join(',');

  useEffect(() => {
    const order = key.split(',');
    const visible = new Map<string, boolean>();
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) visible.set(entry.target.id, entry.isIntersecting);
        const first = order.find((id) => visible.get(id));
        if (first) setActive(first as SectionId);
      },
      // A section counts while it crosses a band about a quarter of the way down
      { rootMargin: '-20% 0px -70% 0px' },
    );
    for (const id of order) {
      const el = document.getElementById(id);
      if (el) observer.observe(el);
    }
    return () => observer.disconnect();
  }, [key]);

  return active ?? ids[0] ?? null;
}
