'use client';

import { useState, type FormEvent } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { Check, Circle, Eye, EyeOff, Lock } from 'lucide-react';
import { toast } from 'sonner';
import { adminAuthApi } from '@/lib/api/adminAuth';
import { CardFooter, Field, SettingsCard, primaryButton } from './ui';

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

  const checks = [
    { ok: next.length >= MIN_LENGTH, label: `At least ${MIN_LENGTH} characters` },
    { ok: !!next && next === confirm, label: 'Both new passwords match' },
    { ok: !!next && next !== current, label: 'Different from the current one' },
  ];

  return (
    <SettingsCard
      title="Password"
      description="Changing it signs you out everywhere else."
      icon={Lock}
      action={
        <button
          type="button"
          onClick={() => setVisible(!visible)}
          aria-pressed={visible}
          className="inline-flex min-h-10 items-center gap-1.5 rounded-lg px-2.5 text-sm font-medium text-slate-400 hover:text-white hover:bg-slate-700/50 transition-colors"
        >
          {visible ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
          {visible ? 'Hide' : 'Show'}
          <span className="sr-only"> passwords</span>
        </button>
      }
      footer={
        <CardFooter note="A few unrelated words make a strong password.">
          <button type="submit" form="password-form" disabled={saving || !current || !next || !confirm} className={primaryButton}>
            <Check className="w-4 h-4" /> {saving ? 'Saving…' : 'Change password'}
          </button>
        </CardFooter>
      }
    >
      <form id="password-form" onSubmit={save} className="grid max-w-2xl gap-4 sm:grid-cols-2">
        <div className="sm:col-span-2">
          <Field id="current-password" label="Current password" type={type} value={current} onChange={(e) => setCurrent(e.target.value)} required autoComplete="current-password" />
        </div>
        <Field
          id="new-password"
          label="New password"
          type={type}
          value={next}
          onChange={(e) => setNext(e.target.value)}
          required
          minLength={MIN_LENGTH}
          autoComplete="new-password"
          aria-describedby="password-checks"
        />
        <Field id="confirm-password" label="Confirm new password" type={type} value={confirm} onChange={(e) => setConfirm(e.target.value)} required autoComplete="new-password" />
        <ul id="password-checks" className="sm:col-span-2 grid gap-1.5 text-xs sm:grid-cols-3">
          {checks.map((c) => (
            <li key={c.label} className={`flex items-center gap-1.5 ${c.ok ? 'text-emerald-400' : 'text-slate-500'}`}>
              {c.ok ? <Check className="w-3.5 h-3.5" aria-hidden="true" /> : <Circle className="w-3.5 h-3.5" aria-hidden="true" />}
              {c.label}
              <span className="sr-only">{c.ok ? ': done' : ': not yet'}</span>
            </li>
          ))}
        </ul>
      </form>
    </SettingsCard>
  );
}
