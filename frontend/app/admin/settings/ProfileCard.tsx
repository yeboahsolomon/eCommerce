'use client';

import { useState, type FormEvent } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { Edit2, Shield, User } from 'lucide-react';
import { toast } from 'sonner';
import { api } from '@/lib/api';
import { useAdminAuthStore } from '@/store/useAdminAuthStore';
import type { AdminAccount } from '@/types/admin';
import { Field, SettingsCard, primaryButton, secondaryButton } from './ui';

export default function ProfileCard({ account }: { account: AdminAccount }) {
  const [editing, setEditing] = useState(false);

  return (
    <SettingsCard title="Admin Profile" icon={User}>
      <div className="flex items-center gap-4 mb-6">
        <div className="h-16 w-16 bg-gradient-to-br from-green-400 to-emerald-600 rounded-full flex items-center justify-center text-white text-xl font-bold flex-shrink-0">
          {account.name.slice(0, 2).toUpperCase()}
        </div>
        <div className="min-w-0">
          <h3 className="font-bold text-white truncate">{account.name}</h3>
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-bold bg-blue-500/15 text-blue-400 border border-blue-500/30 uppercase mt-1">
            <Shield className="w-3 h-3" /> Super admin
          </span>
        </div>
      </div>

      {editing ? (
        <ProfileForm account={account} onDone={() => setEditing(false)} />
      ) : (
        <>
          <dl className="space-y-3 text-sm">
            {[
              ['Email', account.email],
              ['Phone', account.phone || 'Not set'],
            ].map(([label, value]) => (
              <div key={label} className="flex justify-between gap-4 border-b border-slate-700/50 pb-2">
                <dt className="text-slate-400">{label}</dt>
                <dd className="text-white font-medium break-all text-right">{value}</dd>
              </div>
            ))}
          </dl>
          <button type="button" onClick={() => setEditing(true)} className={`${secondaryButton} w-full mt-5`}>
            <Edit2 className="w-4 h-4" /> Edit Profile
          </button>
        </>
      )}
    </SettingsCard>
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
    <form onSubmit={save} className="space-y-4">
      <Field id="profile-name" label="Name" value={name} onChange={(e) => setName(e.target.value)} required maxLength={100} autoComplete="name" />
      <Field id="profile-email" label="Email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} required autoComplete="email" />
      <Field id="profile-phone" label="Phone" type="tel" value={phone} onChange={(e) => setPhone(e.target.value)} maxLength={20} autoComplete="tel" />
      {emailChanged && (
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
      )}
      <div className="flex gap-3 justify-end pt-1">
        <button type="button" onClick={onDone} className={secondaryButton}>Cancel</button>
        <button type="submit" disabled={saving} className={primaryButton}>{saving ? 'Saving…' : 'Save'}</button>
      </div>
    </form>
  );
}
