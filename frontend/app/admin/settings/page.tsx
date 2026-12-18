'use client';

import { Suspense, useRef, type KeyboardEvent } from 'react';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { useQuery } from '@tanstack/react-query';
import { CardSkeleton, QueryErrorBanner } from '@/components/admin/AdminUI';
import { adminQueries } from '@/lib/admin-queries';
import BrandingCard from './BrandingCard';
import CommissionCard from './CommissionCard';
import PayOnDeliveryCard from './PayOnDeliveryCard';
import PasswordCard from './PasswordCard';
import ProfileCard from './ProfileCard';
import SampleDataCard, { hasSampleData } from './SampleDataCard';
import SecurityOverview from './SecurityOverview';
import SessionsCard from './SessionsCard';
import TwoFactorCard from './TwoFactorCard';
import { SettingsPanel } from './ui';

/*
 * Two tabs, because they serve different jobs: the store (what shoppers and
 * sellers get) and the admin's own account. The tab is kept in the address
 * (?tab=account), so links, reloads and the back button land on it.
 */
const TABS = [
  { id: 'store', label: 'Store', description: 'What shoppers and sellers see and get.' },
  { id: 'account', label: 'Your account', description: 'Who you are here, and how you sign in.' },
] as const;
type Tab = (typeof TABS)[number]['id'];

export default function SettingsPage() {
  // useSearchParams needs a Suspense boundary so the page can prerender
  return (
    <Suspense fallback={null}>
      <Settings />
    </Suspense>
  );
}

function Settings() {
  const params = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();
  const tab: Tab = params.get('tab') === 'account' ? 'account' : 'store';
  const tabRefs = useRef<(HTMLButtonElement | null)[]>([]);

  const select = (next: Tab) => {
    if (next === tab) return;
    router.replace(next === 'store' ? pathname : `${pathname}?tab=${next}`, { scroll: false });
  };

  // Arrow keys move between tabs, as in any tab list
  const onKeyDown = (e: KeyboardEvent<HTMLButtonElement>, index: number) => {
    const step = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0;
    if (!step) return;
    e.preventDefault();
    const next = (index + step + TABS.length) % TABS.length;
    select(TABS[next].id);
    tabRefs.current[next]?.focus();
  };

  return (
    <div className="pb-16">
      <header>
        <h1 className="text-2xl font-bold tracking-tight text-white">Settings</h1>
        <p className="mt-1 text-sm text-slate-400">{TABS.find((t) => t.id === tab)!.description}</p>
      </header>

      <div role="tablist" aria-label="Settings" className="mt-6 flex gap-6 border-b border-slate-800">
        {TABS.map((t, index) => {
          const selected = t.id === tab;
          return (
            <button
              key={t.id}
              ref={(el) => {
                tabRefs.current[index] = el;
              }}
              id={`tab-${t.id}`}
              type="button"
              role="tab"
              aria-selected={selected}
              aria-controls={`panel-${t.id}`}
              tabIndex={selected ? 0 : -1}
              onClick={() => select(t.id)}
              onKeyDown={(e) => onKeyDown(e, index)}
              className={`-mb-px border-b-2 px-0.5 pb-3 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:text-white focus-visible:underline ${
                selected ? 'border-blue-500 text-white' : 'border-transparent text-slate-400 hover:text-slate-200'
              }`}
            >
              {t.label}
            </button>
          );
        })}
      </div>

      <div id={`panel-${tab}`} role="tabpanel" aria-labelledby={`tab-${tab}`} className="mt-8 space-y-10">
        {tab === 'store' ? <StoreSettings /> : <AccountSettings />}
      </div>
    </div>
  );
}

function StoreSettings() {
  const config = useQuery(adminQueries.config());
  const sampleData = useQuery(adminQueries.sampleData());
  const error = config.error ?? sampleData.error;

  return (
    <>
      {error && (
        <QueryErrorBanner
          error={error}
          onRetry={() => {
            void config.refetch();
            void sampleData.refetch();
          }}
        />
      )}
      {config.data ? (
        <>
          <BrandingCard key={`${config.data.platformName ?? ''}|${config.data.platformTagline ?? ''}`} settings={config.data} />
          <SettingsPanel id="selling" title="Selling" description="The platform's cut, and how buyers may pay.">
            <CommissionCard key={config.data.commissionRate} commissionRate={config.data.commissionRate} />
            <PayOnDeliveryCard
              key={`${config.data.payOnDeliveryEnabled}|${config.data.payOnDeliveryMaxInPesewas}`}
              enabled={config.data.payOnDeliveryEnabled}
              maxInPesewas={config.data.payOnDeliveryMaxInPesewas}
            />
          </SettingsPanel>
        </>
      ) : (
        config.isPending && (
          <>
            <CardSkeleton className="h-96" />
            <CardSkeleton className="h-72" />
          </>
        )
      )}
      {sampleData.data && hasSampleData(sampleData.data) && <SampleDataCard data={sampleData.data} />}
    </>
  );
}

function AccountSettings() {
  const profile = useQuery(adminQueries.profile());

  return (
    <>
      <SecurityOverview />
      {profile.isError && <QueryErrorBanner error={profile.error} onRetry={() => profile.refetch()} />}
      <SettingsPanel id="profile" title="Profile" description="Shown in the top bar and on audit log entries.">
        {profile.data ? <ProfileCard account={profile.data} /> : <div className="h-32 animate-pulse" aria-hidden="true" />}
      </SettingsPanel>
      <SettingsPanel id="sign-in" title="Signing in" description="What it takes to get into this account.">
        <PasswordCard />
        <TwoFactorCard />
      </SettingsPanel>
      <SessionsCard />
    </>
  );
}
