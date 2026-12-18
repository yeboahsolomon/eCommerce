'use client';

import { useState, type FormEvent } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { api } from '@/lib/api';
import { formatCedis } from '@/lib/money';
import { Field, SaveBar, SettingRow } from './ui';

const MAX_RATE = 50;
const EXAMPLE_SALE = 100; // cedis

/** The commission new sellers start with, and what it means on a sale. */
export default function CommissionCard({ commissionRate }: { commissionRate: number }) {
  const queryClient = useQueryClient();
  const [value, setValue] = useState(String(commissionRate));
  const [saving, setSaving] = useState(false);
  const rate = Number(value);
  const valid = value.trim() !== '' && Number.isFinite(rate) && rate >= 0 && rate <= MAX_RATE;
  const dirty = value.trim() !== String(commissionRate);
  const shown = valid ? rate : commissionRate;
  const platformShare = Math.round(EXAMPLE_SALE * shown) / 100;

  const save = async (e: FormEvent) => {
    e.preventDefault();
    if (!valid || !dirty) return;
    setSaving(true);
    try {
      const res = await api.updateAdminConfig({ commissionRate: rate });
      if (!res.success) {
        toast.error(res.message || "The commission wasn't saved. Try again.");
        return;
      }
      toast.success(`New sellers now start at ${rate}%`);
      void queryClient.invalidateQueries({ queryKey: ['admin', 'settings', 'config'] });
    } finally {
      setSaving(false);
    }
  };

  return (
    <SettingRow
      id="commission"
      title="Default commission"
      description="What the platform keeps from each sale by a seller you approve from now on. Sellers already approved keep their own rate, set on the seller's page."
    >
      <form id="commission-form" onSubmit={save} className="grid gap-5 sm:grid-cols-[9rem_minmax(0,1fr)] sm:items-start">
        <Field
          id="commission-rate"
          label="Commission"
          type="number"
          inputMode="decimal"
          min={0}
          max={MAX_RATE}
          step="0.1"
          required
          suffix="%"
          value={value}
          error={value.trim() !== '' && !valid ? `0 to ${MAX_RATE}` : undefined}
          onChange={(e) => setValue(e.target.value)}
        />
        <div className="sm:pt-7" aria-live="polite">
          <div className="flex h-2 gap-0.5 overflow-hidden rounded-full" aria-hidden="true">
            {shown > 0 && <div className="h-full rounded-full bg-blue-500 transition-[width] duration-300 motion-reduce:transition-none" style={{ width: `${shown}%` }} />}
            <div className="h-full flex-1 rounded-full bg-emerald-500/80" />
          </div>
          <p className="mt-2.5 text-sm text-slate-400">
            On a {formatCedis(EXAMPLE_SALE)} sale the platform keeps{' '}
            <span className="font-semibold text-blue-300">{formatCedis(platformShare)}</span> and the seller gets{' '}
            <span className="font-semibold text-emerald-300">{formatCedis(EXAMPLE_SALE - platformShare)}</span>.
          </p>
        </div>
      </form>
      <SaveBar
        dirty={dirty}
        saving={saving}
        disabled={!valid}
        form="commission-form"
        onDiscard={() => setValue(String(commissionRate))}
        label="Save commission"
      />
    </SettingRow>
  );
}
