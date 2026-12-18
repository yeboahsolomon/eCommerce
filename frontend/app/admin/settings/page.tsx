'use client';

import { useQuery } from '@tanstack/react-query';
import { CardSkeleton, QueryErrorBanner } from '@/components/admin/AdminUI';
import { adminQueries } from '@/lib/admin-queries';
import BrandingCard from './BrandingCard';
import CommissionCard from './CommissionCard';
import PayOnDeliveryCard from './PayOnDeliveryCard';
import PasswordCard from './PasswordCard';
import ProfileCard from './ProfileCard';
import SampleDataCard, { hasSampleData } from './SampleDataCard';
import SessionsCard from './SessionsCard';
import TwoFactorCard from './TwoFactorCard';
import { SettingsSection } from './ui';

export default function SettingsPage() {
  const profile = useQuery(adminQueries.profile());
  const config = useQuery(adminQueries.config());
  const sampleData = useQuery(adminQueries.sampleData());
  const showSampleData = !!sampleData.data && hasSampleData(sampleData.data);

  const loadError = profile.error ?? config.error ?? sampleData.error;

  return (
    <div className="max-w-5xl mx-auto pb-10">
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
              <PayOnDeliveryCard
                key={`${config.data.payOnDeliveryEnabled}|${config.data.payOnDeliveryMaxInPesewas}`}
                enabled={config.data.payOnDeliveryEnabled}
                maxInPesewas={config.data.payOnDeliveryMaxInPesewas}
              />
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
  );
}
