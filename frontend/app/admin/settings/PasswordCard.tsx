'use client';

import { useState, type FormEvent } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { Check, Circle, Eye, EyeOff, KeyRound } from 'lucide-react';
import { toast } from 'sonner';
import { adminAuthApi } from '@/lib/api/adminAuth';
import { Field, FormActions, SettingRow, ghostButton, secondaryButton } from './ui';

const MIN_LENGTH = 12; // matches adminPasswordSchema in the backend

/** Changing the password: a button until the admin asks for the form. */
export default function PasswordCard() {
  const [open, setOpen] = useState(false);

  return (
    <SettingRow id="password" title="Password" description="Changing it signs you out on every other browser.">
      {open ? (
        <PasswordForm onDone={() => setOpen(false)} />
      ) : (
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <p className="text-sm text-slate-400">At least {MIN_LENGTH} characters. A few unrelated words make a strong one.</p>
          <button type="button" onClick={() => setOpen(true)} className={`${secondaryButton} shrink-0`}>
            <KeyRound className="h-4 w-4" aria-hidden="true" /> Change password
          </button>
        </div>
      )}
    </SettingRow>
  );
}

function PasswordForm({ onDone }: { onDone: () => void }) {
  const queryClient = useQueryClient();
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [confirm, setConfirm] = useState('');
  const [visible, setVisible] = useState(false);
  const [saving, setSaving] = useState(false);
  const type = visible ? 'text' : 'password';

  const checks = [
    { ok: next.length >= MIN_LENGTH, label: `At least ${MIN_LENGTH} characters` },
    { ok: !!next && next === confirm, label: 'Both new passwords match' },
    { ok: !!next && next !== current, label: 'Different from the current one' },
  ];
  const ready = !!current && checks.every((c) => c.ok);

  const save = async (e: FormEvent) => {
    e.preventDefault();
    if (!ready) return;
    setSaving(true);
    try {
      const res = await adminAuthApi.changePassword({ currentPassword: current, newPassword: next });
      if (!res.success) {
        toast.error(res.message || "Your password wasn't changed. Try again.");
        return;
      }
      toast.success('Password changed. Your other browsers were signed out.');
      void queryClient.invalidateQueries({ queryKey: ['admin', 'settings', 'sessions'] });
      onDone();
    } finally {
      setSaving(false);
    }
  };

  return (
    <form id="password-form" onSubmit={save}>
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="sm:col-span-2">
          <Field
            id="current-password"
            label="Current password"
            type={type}
            value={current}
            onChange={(e) => setCurrent(e.target.value)}
            required
            autoFocus
            autoComplete="current-password"
          />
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
      </div>
      <div className="mt-4 flex flex-wrap items-start justify-between gap-3">
        <ul id="password-checks" className="space-y-1 text-xs">
          {checks.map((c) => (
            <li key={c.label} className={`flex items-center gap-1.5 ${c.ok ? 'text-emerald-400' : 'text-slate-500'}`}>
              {c.ok ? <Check className="h-3.5 w-3.5" aria-hidden="true" /> : <Circle className="h-3.5 w-3.5" aria-hidden="true" />}
              {c.label}
              <span className="sr-only">{c.ok ? ': done' : ': not yet'}</span>
            </li>
          ))}
        </ul>
        <button type="button" onClick={() => setVisible(!visible)} aria-pressed={visible} className={`${ghostButton} !min-h-8 !px-2.5`}>
          {visible ? <EyeOff className="h-4 w-4" aria-hidden="true" /> : <Eye className="h-4 w-4" aria-hidden="true" />}
          {visible ? 'Hide passwords' : 'Show passwords'}
        </button>
      </div>
      <FormActions form="password-form" saving={saving} disabled={!ready} onCancel={onDone} label="Change password" />
    </form>
  );
}
