'use client';

import { useState, type FormEvent } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { Percent, Save } from 'lucide-react';
import { toast } from 'sonner';
import { api } from '@/lib/api';
import { formatCedis } from '@/lib/money';
import { CardFooter, Field, SettingsCard, primaryButton } from './ui';

const MAX_RATE = 50;
const EXAMPLE_SALE = 100; // cedis

export default function CommissionCard({ commissionRate }: { commissionRate: number }) {
  const queryClient = useQueryClient();
  const [value, setValue] = useState(String(commissionRate));
  const [saving, setSaving] = useState(false);
  const rate = Number(value);
  const valid = value.trim() !== '' && Number.isFinite(rate) && rate >= 0 && rate <= MAX_RATE;
  const changed = valid && rate !== commissionRate;
  const shown = valid ? rate : commissionRate;
  const platformShare = Math.round(EXAMPLE_SALE * shown) / 100;

  const save = async (e: FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const res = await api.updateAdminConfig({ commissionRate: rate });
      if (!res.success) {
        toast.error(res.message || 'Failed to save the commission');
        return;
      }
      toast.success('Default commission saved');
      void queryClient.invalidateQueries({ queryKey: ['admin', 'settings', 'config'] });
    } finally {
      setSaving(false);
    }
  };

  return (
    <SettingsCard
      title="Default commission"
      description="What the platform keeps from each sale by a newly approved seller."
      icon={Percent}
      footer={
        <CardFooter note={`Now ${commissionRate}%`}>
          <button type="submit" form="commission-form" disabled={saving || !changed} className={primaryButton}>
            <Save className="w-4 h-4" /> {saving ? 'Saving…' : 'Save commission'}
          </button>
        </CardFooter>
      }
    >
      <form id="commission-form" onSubmit={save} className="grid gap-5 sm:grid-cols-2 sm:items-start">
        <Field
          id="commission-rate"
          label="Commission (%)"
          type="number"
          inputMode="decimal"
          min={0}
          max={MAX_RATE}
          step="0.1"
          required
          value={value}
          error={value.trim() !== '' && !valid ? `Use a number from 0 to ${MAX_RATE}.` : undefined}
          onChange={(e) => setValue(e.target.value)}
          hint="Existing sellers keep their own rate, which you can change on the seller's page."
        />
        <div className="rounded-xl bg-slate-900/50 p-4" aria-live="polite">
          <p className="text-xs text-slate-500">On a {formatCedis(EXAMPLE_SALE)} sale</p>
          <div className="mt-3 flex h-2 gap-0.5" aria-hidden="true">
            {shown > 0 && <div className="h-full rounded-full bg-blue-500 transition-[width] duration-300" style={{ width: `${shown}%` }} />}
            <div className="h-full flex-1 rounded-full bg-emerald-500" />
          </div>
          <dl className="mt-3 grid grid-cols-2 gap-3 text-sm">
            <div>
              <dt className="flex items-center gap-1.5 text-slate-400">
                <span className="h-2 w-2 rounded-full bg-blue-500" aria-hidden="true" /> Platform keeps
              </dt>
              <dd className="mt-0.5 font-semibold text-white">{formatCedis(platformShare)}</dd>
            </div>
            <div>
              <dt className="flex items-center gap-1.5 text-slate-400">
                <span className="h-2 w-2 rounded-full bg-emerald-500" aria-hidden="true" /> Seller gets
              </dt>
              <dd className="mt-0.5 font-semibold text-white">{formatCedis(EXAMPLE_SALE - platformShare)}</dd>
            </div>
          </dl>
        </div>
      </form>
    </SettingsCard>
  );
}
