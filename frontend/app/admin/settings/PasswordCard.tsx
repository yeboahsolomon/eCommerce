'use client';

import { useState, type FormEvent } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { Check, Eye, EyeOff, Lock } from 'lucide-react';
import { toast } from 'sonner';
import { adminAuthApi } from '@/lib/api/adminAuth';
import { Field, SettingsCard, primaryButton } from './ui';

const MIN_LENGTH = 12; // matches adminPasswordSchema in the backend

export default function PasswordCard() {
  const queryClient = useQueryClient();
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [confirm, setConfirm] = useState('');
  const [visible, setVisible] = useState(false);
  const [saving, setSaving] = useState(false);
  const type = visible ? 'text' : 'password';

  const save = async (e: FormEvent) => {
    e.preventDefault();
    if (next !== confirm) {
      toast.error("The new passwords don't match");
      return;
    }
    if (next === current) {
      toast.error('The new password must be different from the current one');
      return;
    }
    setSaving(true);
    try {
      const res = await adminAuthApi.changePassword({ currentPassword: current, newPassword: next });
      if (!res.success) {
        toast.error(res.message || 'Failed to change the password');
        return;
      }
      toast.success('Password changed. Your other sessions were signed out.');
      setCurrent('');
      setNext('');
      setConfirm('');
      void queryClient.invalidateQueries({ queryKey: ['admin', 'settings', 'sessions'] });
    } finally {
      setSaving(false);
    }
  };

  return (
    <SettingsCard
      id="security"
      title="Password"
      icon={Lock}
      action={
        <button
          type="button"
          onClick={() => setVisible(!visible)}
          className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-400 hover:text-white transition-colors"
        >
          {visible ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
          {visible ? 'Hide passwords' : 'Show passwords'}
        </button>
      }
    >
      <form onSubmit={save} className="space-y-4 max-w-md">
        <Field id="current-password" label="Current password" type={type} value={current} onChange={(e) => setCurrent(e.target.value)} required autoComplete="current-password" />
        <Field
          id="new-password"
          label="New password"
          type={type}
          value={next}
          onChange={(e) => setNext(e.target.value)}
          required
          minLength={MIN_LENGTH}
          autoComplete="new-password"
          hint={`At least ${MIN_LENGTH} characters. A few unrelated words work well.`}
        />
        <Field id="confirm-password" label="Confirm new password" type={type} value={confirm} onChange={(e) => setConfirm(e.target.value)} required autoComplete="new-password" />
        <button type="submit" disabled={saving || !current || !next || !confirm} className={primaryButton}>
          <Check className="w-4 h-4" /> {saving ? 'Saving…' : 'Change password'}
        </button>
      </form>
    </SettingsCard>
  );
}
