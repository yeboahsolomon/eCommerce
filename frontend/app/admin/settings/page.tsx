'use client';

import { useQuery } from '@tanstack/react-query';
import { CardSkeleton, QueryErrorBanner } from '@/components/admin/AdminUI';
import TwoFactorCard from '@/components/admin/TwoFactorCard';
import { adminQueries } from '@/lib/admin-queries';
import CommissionCard from './CommissionCard';
import BrandingCard from './BrandingCard';
import PasswordCard from './PasswordCard';
import ProfileCard from './ProfileCard';
import SampleDataCard from './SampleDataCard';
import SessionsCard from './SessionsCard';

export default function SettingsPage() {
  const profile = useQuery(adminQueries.profile());
  const config = useQuery(adminQueries.config());

  return (
    <div className="space-y-6 max-w-7xl mx-auto pb-10">
      <div className="mb-8">
        <h1 className="text-2xl font-bold text-white tracking-tight">Settings</h1>
        <p className="text-sm text-slate-400 mt-1">Your admin account, its security, the platform&apos;s name and tagline, and the default seller commission.</p>
      </div>

      {(profile.isError || config.isError) && (
        <QueryErrorBanner
          error={profile.error ?? config.error}
          onRetry={() => {
            void profile.refetch();
            void config.refetch();
          }}
        />
      )}

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {profile.data ? <ProfileCard account={profile.data} /> : profile.isPending && <CardSkeleton className="h-72" />}
        {config.data ? (
          <CommissionCard commissionRate={config.data.commissionRate} />
        ) : (
          config.isPending && <CardSkeleton className="h-72" />
        )}
        {config.data ? (
          <BrandingCard
            key={`${config.data.platformName ?? ''}|${config.data.platformTagline ?? ''}`}
            settings={config.data}
          />
        ) : (
          config.isPending && <CardSkeleton className="h-72" />
        )}
        <PasswordCard />
        <TwoFactorCard />
      </div>

      <SessionsCard />
      <SampleDataCard />
    </div>
  );
}
