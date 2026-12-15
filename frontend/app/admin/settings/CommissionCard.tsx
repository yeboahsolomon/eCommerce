'use client';

import { useState, type FormEvent } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { Percent, Save } from 'lucide-react';
import { toast } from 'sonner';
import { api } from '@/lib/api';
import { Field, SettingsCard, primaryButton } from './ui';

export default function CommissionCard({ commissionRate }: { commissionRate: number }) {
  const queryClient = useQueryClient();
  const [value, setValue] = useState(String(commissionRate));
  const [saving, setSaving] = useState(false);
  const rate = Number(value);
  const changed = value.trim() !== '' && rate !== commissionRate;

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
    <SettingsCard title="Commission" icon={Percent}>
      <form onSubmit={save} className="space-y-5 max-w-md">
        <Field
          id="commission-rate"
          label="Default commission for new sellers (%)"
          type="number"
          min={0}
          max={50}
          step="0.1"
          required
          value={value}
          onChange={(e) => setValue(e.target.value)}
          hint="Used when you approve a seller application. Existing sellers keep their own rate, which you can change on the seller's page."
        />
        <button type="submit" disabled={saving || !changed} className={primaryButton}>
          <Save className="w-4 h-4" /> {saving ? 'Saving…' : 'Save'}
        </button>
      </form>
    </SettingsCard>
  );
}
