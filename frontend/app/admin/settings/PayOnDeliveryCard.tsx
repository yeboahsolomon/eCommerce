'use client';

import { useState, type FormEvent } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { api } from '@/lib/api';
import { formatCedis } from '@/lib/money';
import { Field, SaveBar, SettingRow, Switch } from './ui';

const MAX_LIMIT = 1_000_000; // cedis, as the server allows

/** Whether buyers may pay on delivery, and up to which order total. */
export default function PayOnDeliveryCard({ enabled, maxInPesewas }: { enabled: boolean; maxInPesewas: number | null }) {
  const queryClient = useQueryClient();
  const savedLimit = maxInPesewas === null ? '' : String(maxInPesewas / 100);
  const [on, setOn] = useState(enabled);
  const [limit, setLimit] = useState(savedLimit);
  const [saving, setSaving] = useState(false);

  const cedis = Number(limit);
  const limitValid = limit.trim() === '' || (Number.isFinite(cedis) && cedis >= 1 && cedis <= MAX_LIMIT);
  const newMax = limit.trim() === '' ? null : Math.round(cedis * 100);
  const dirty = on !== enabled || limit.trim() !== savedLimit;

  const save = async (e: FormEvent) => {
    e.preventDefault();
    if (!limitValid || !dirty) return;
    setSaving(true);
    try {
      const res = await api.updateAdminConfig({ payOnDeliveryEnabled: on, payOnDeliveryMaxInPesewas: newMax });
      if (!res.success) {
        toast.error(res.message || "Pay on delivery wasn't saved. Try again.");
        return;
      }
      toast.success(!on ? 'Pay on delivery turned off' : newMax === null ? 'Pay on delivery on for any order' : `Pay on delivery on, up to ${formatCedis(newMax / 100)}`);
      void queryClient.invalidateQueries({ queryKey: ['admin', 'settings', 'config'] });
    } finally {
      setSaving(false);
    }
  };

  return (
    <SettingRow
      id="pay-on-delivery"
      title="Pay on delivery"
      description="Buyers pay the rider in cash or mobile money when the order arrives. Nothing is collected up front, so a refused delivery costs the seller the trip."
    >
      <form id="pay-on-delivery-form" onSubmit={save} className="space-y-5">
        <Switch
          id="pod-switch"
          checked={on}
          onChange={setOn}
          label="Offer pay on delivery at checkout"
          hint="When off, buyers pay with mobile money or card. Orders already placed aren't affected."
        />
        {on && (
          <div className="max-w-xs">
            <Field
              id="pod-limit"
              label="Largest order total"
              type="number"
              inputMode="decimal"
              min={1}
              max={MAX_LIMIT}
              step="0.01"
              placeholder="No limit"
              prefix="₵"
              value={limit}
              error={!limitValid ? `Use ₵1 to ${formatCedis(MAX_LIMIT)}, or leave it empty.` : undefined}
              onChange={(e) => setLimit(e.target.value)}
              hint="Bigger orders must be paid online. Empty: any order."
            />
          </div>
        )}
      </form>
      <SaveBar
        dirty={dirty}
        saving={saving}
        disabled={!limitValid}
        form="pay-on-delivery-form"
        onDiscard={() => {
          setOn(enabled);
          setLimit(savedLimit);
        }}
      />
    </SettingRow>
  );
}
