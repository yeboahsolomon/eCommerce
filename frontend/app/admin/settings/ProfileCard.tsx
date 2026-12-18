'use client';

import { useState, type FormEvent } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { Pencil, Shield } from 'lucide-react';
import { toast } from 'sonner';
import { api } from '@/lib/api';
import { useAdminAuthStore } from '@/store/useAdminAuthStore';
import type { AdminAccount } from '@/types/admin';
import { Field, FormActions, SettingRow, secondaryButton } from './ui';

const initials = (name: string) =>
  name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part[0])
    .join('')
    .toUpperCase() || '?';

/** The admin's name, email and phone: read, and edited in place. */
export default function ProfileCard({ account }: { account: AdminAccount }) {
  const [editing, setEditing] = useState(false);

  return (
    <SettingRow id="profile-row" title="Name and contact" description="You sign in with this email.">
      {editing ? (
        <ProfileForm account={account} onDone={() => setEditing(false)} />
      ) : (
        <div className="flex flex-col gap-5 sm:flex-row sm:items-start sm:justify-between">
          <div className="flex min-w-0 items-start gap-4">
            <span
              className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-emerald-400 to-emerald-600 text-base font-bold text-white"
              aria-hidden="true"
            >
              {initials(account.name)}
            </span>
            <div className="min-w-0">
              <p className="flex flex-wrap items-center gap-2 font-semibold text-white">
                {account.name}
                <span className="inline-flex items-center gap-1 rounded-md bg-blue-500/10 px-1.5 py-0.5 text-xs font-medium text-blue-300 ring-1 ring-inset ring-blue-500/25">
                  <Shield className="h-3 w-3" aria-hidden="true" /> Super admin
                </span>
              </p>
              <dl className="mt-2 space-y-1 text-sm">
                <div className="flex gap-2">
                  <dt className="w-12 shrink-0 text-slate-500">Email</dt>
                  <dd className="min-w-0 break-all text-slate-200">{account.email}</dd>
                </div>
                <div className="flex gap-2">
                  <dt className="w-12 shrink-0 text-slate-500">Phone</dt>
                  <dd className={account.phone ? 'text-slate-200' : 'text-slate-500'}>{account.phone || 'Not added'}</dd>
                </div>
              </dl>
            </div>
          </div>
          <button type="button" onClick={() => setEditing(true)} className={`${secondaryButton} shrink-0`}>
            <Pencil className="h-4 w-4" aria-hidden="true" /> Edit profile
          </button>
        </div>
      )}
    </SettingRow>
  );
}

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
        toast.error(res.message || "Your profile wasn't saved. Try again.");
        return;
      }
      toast.success('Profile saved');
      void queryClient.invalidateQueries({ queryKey: ['admin', 'settings', 'profile'] });
      void checkAuth(); // the name in the top bar
      onDone();
    } finally {
      setSaving(false);
    }
  };

  return (
    <form id="profile-form" onSubmit={save}>
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="sm:col-span-2">
          <Field id="profile-name" label="Name" value={name} onChange={(e) => setName(e.target.value)} required maxLength={100} autoComplete="name" autoFocus />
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
      </div>
      <FormActions form="profile-form" saving={saving} onCancel={onDone} label="Save profile" />
    </form>
  );
}
