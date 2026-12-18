'use client';

import { useState, type FormEvent } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { Check, Edit2, Shield, User } from 'lucide-react';
import { toast } from 'sonner';
import { api } from '@/lib/api';
import { useAdminAuthStore } from '@/store/useAdminAuthStore';
import type { AdminAccount } from '@/types/admin';
import { CardFooter, Field, SettingsCard, primaryButton, secondaryButton } from './ui';

export default function ProfileCard({ account }: { account: AdminAccount }) {
  const [editing, setEditing] = useState(false);

  if (editing) return <ProfileForm account={account} onDone={() => setEditing(false)} />;

  return (
    <SettingsCard
      title="Profile"
      description="Your name and how to reach you. You sign in with this email."
      icon={User}
      action={
        <button type="button" onClick={() => setEditing(true)} className={secondaryButton}>
          <Edit2 className="w-4 h-4" /> Edit
        </button>
      }
    >
      <div className="flex flex-col gap-5 sm:flex-row sm:items-center">
        <div className="flex items-center gap-4 sm:w-64 sm:shrink-0">
          <div
            className="h-14 w-14 bg-gradient-to-br from-emerald-400 to-emerald-600 rounded-2xl flex items-center justify-center text-white text-lg font-bold flex-shrink-0 shadow-lg shadow-emerald-900/30"
            aria-hidden="true"
          >
            {initials(account.name)}
          </div>
          <div className="min-w-0">
            <p className="font-semibold text-white truncate">{account.name}</p>
            <span className="inline-flex items-center gap-1 mt-1 px-2 py-0.5 rounded-md text-xs font-medium bg-blue-500/10 text-blue-300 ring-1 ring-inset ring-blue-500/25">
              <Shield className="w-3 h-3" aria-hidden="true" /> Super admin
            </span>
          </div>
        </div>
        <dl className="grid flex-1 gap-3 text-sm sm:grid-cols-2 sm:border-l sm:border-slate-700/60 sm:pl-6">
          {[
            ['Email', account.email],
            ['Phone', account.phone || 'Not added'],
          ].map(([label, value]) => (
            <div key={label} className="min-w-0 rounded-lg bg-slate-900/40 px-3.5 py-2.5">
              <dt className="text-xs text-slate-500">{label}</dt>
              <dd className="text-white font-medium break-all mt-0.5">{value}</dd>
            </div>
          ))}
        </dl>
      </div>
    </SettingsCard>
  );
}

const initials = (name: string) =>
  name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part[0])
    .join('')
    .toUpperCase() || '?';

function ProfileForm({ account, onDone }: { account: AdminAccount; onDone: () => void }) {
  const queryClient = useQueryClient();
  const checkAuth = useAdminAuthStore((state) => state.checkAuth);
  const [name, setName] = useState(account.name);
  const [email, setEmail] = useState(account.email);
  const [phone, setPhone] = useState(account.phone ?? '');
  const [currentPassword, setCurrentPassword] = useState('');
  const [saving, setSaving] = useState(false);
  const emailChanged = email.trim().toLowerCase() !== account.email.toLowerCase();

  const save = async (e: FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const res = await api.updateAdminProfile({
        name: name.trim(),
        email: email.trim(),
        phone: phone.trim(),
        ...(emailChanged && { currentPassword }),
      });
      if (!res.success) {
        toast.error(res.message || 'Failed to update your profile');
        return;
      }
      toast.success('Profile updated');
      void queryClient.invalidateQueries({ queryKey: ['admin', 'settings', 'profile'] });
      void checkAuth(); // the name in the top bar
      onDone();
    } finally {
      setSaving(false);
    }
  };

  return (
    <SettingsCard
      title="Edit profile"
      description="Changes show in the top bar and on audit log entries."
      icon={User}
      footer={
        <CardFooter note={emailChanged ? 'Changing the email needs your password.' : undefined}>
          <button type="button" onClick={onDone} disabled={saving} className={secondaryButton}>
            Cancel
          </button>
          <button type="submit" form="profile-form" disabled={saving} className={primaryButton}>
            <Check className="w-4 h-4" /> {saving ? 'Saving…' : 'Save profile'}
          </button>
        </CardFooter>
      }
    >
      <form id="profile-form" onSubmit={save} className="grid gap-4 sm:grid-cols-2">
        <div className="sm:col-span-2">
          <Field id="profile-name" label="Name" value={name} onChange={(e) => setName(e.target.value)} required maxLength={100} autoComplete="name" />
        </div>
        <Field id="profile-email" label="Email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} required autoComplete="email" />
        <Field id="profile-phone" label="Phone" type="tel" value={phone} onChange={(e) => setPhone(e.target.value)} maxLength={20} autoComplete="tel" />
        {emailChanged && (
          <div className="sm:col-span-2">
            <Field
              id="profile-password"
              label="Current password"
              type="password"
              value={currentPassword}
              onChange={(e) => setCurrentPassword(e.target.value)}
              required
              autoComplete="current-password"
              hint="You sign in with your email, so changing it needs your password."
            />
          </div>
        )}
      </form>
    </SettingsCard>
  );
}
