'use client';

import { useState, type FormEvent } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { Save, Truck } from 'lucide-react';
import { toast } from 'sonner';
import { api } from '@/lib/api';
import { formatCedis } from '@/lib/money';
import { CardFooter, Field, SettingsCard, primaryButton } from './ui';

const MAX_LIMIT = 1_000_000; // cedis, as the server allows

/** Whether buyers may pay on delivery, and up to which order total. */
export default function PayOnDeliveryCard({ enabled, maxInPesewas }: { enabled: boolean; maxInPesewas: number | null }) {
  const queryClient = useQueryClient();
  const [on, setOn] = useState(enabled);
  const [limit, setLimit] = useState(maxInPesewas === null ? '' : String(maxInPesewas / 100));
  const [saving, setSaving] = useState(false);

  const cedis = Number(limit);
  const limitValid = limit.trim() === '' || (Number.isFinite(cedis) && cedis >= 1 && cedis <= MAX_LIMIT);
  const newMax = limit.trim() === '' ? null : Math.round(cedis * 100);
  const changed = limitValid && (on !== enabled || newMax !== maxInPesewas);

  const now = !enabled ? 'Off' : maxInPesewas === null ? 'On, for any order' : `On, up to ${formatCedis(maxInPesewas / 100)}`;

  const save = async (e: FormEvent) => {
    e.preventDefault();
    if (!changed) return;
    setSaving(true);
    try {
      const res = await api.updateAdminConfig({ payOnDeliveryEnabled: on, payOnDeliveryMaxInPesewas: newMax });
      if (!res.success) {
        toast.error(res.message || "Pay on delivery wasn't saved. Try again.");
        return;
      }
      toast.success('Pay on delivery saved');
      void queryClient.invalidateQueries({ queryKey: ['admin', 'settings', 'config'] });
    } finally {
      setSaving(false);
    }
  };

  return (
    <SettingsCard
      title="Pay on delivery"
      description="Buyers pay the rider in cash or mobile money when the order arrives. Nothing is collected up front, so a refused delivery costs the seller the trip."
      icon={Truck}
      footer={
        <CardFooter note={`Now: ${now}`}>
          <button type="submit" form="pay-on-delivery-form" disabled={saving || !changed} className={primaryButton}>
            <Save className="w-4 h-4" /> {saving ? 'Saving…' : 'Save'}
          </button>
        </CardFooter>
      }
    >
      <form id="pay-on-delivery-form" onSubmit={save} className="space-y-5">
        <div className="flex items-start justify-between gap-4">
          <div>
            <p id="pod-label" className="text-sm font-medium text-slate-200">Offer pay on delivery at checkout</p>
            <p id="pod-hint" className="text-xs text-slate-500 mt-1">
              When off, buyers pay with mobile money or card. Orders already placed aren&apos;t affected.
            </p>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={on}
            aria-labelledby="pod-label"
            aria-describedby="pod-hint"
            onClick={() => setOn((v) => !v)}
            className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 focus-visible:ring-offset-2 focus-visible:ring-offset-slate-900 ${
              on ? 'bg-emerald-500' : 'bg-slate-600'
            }`}
          >
            <span className={`inline-block h-5 w-5 rounded-full bg-white shadow transition-transform ${on ? 'translate-x-5' : 'translate-x-0.5'}`} />
          </button>
        </div>

        <div className={on ? '' : 'opacity-50'}>
          <Field
            id="pod-limit"
            label="Largest order total (₵)"
            type="number"
            inputMode="decimal"
            min={1}
            max={MAX_LIMIT}
            step="0.01"
            placeholder="No limit"
            disabled={!on}
            value={limit}
            error={!limitValid ? `Use an amount from ₵1 to ${formatCedis(MAX_LIMIT)}, or leave it empty for no limit.` : undefined}
            onChange={(e) => setLimit(e.target.value)}
            hint="Bigger orders must be paid online. Leave empty for no limit."
          />
        </div>
      </form>
    </SettingsCard>
  );
}
