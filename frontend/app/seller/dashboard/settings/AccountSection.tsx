"use client";

import { useState, type FormEvent } from "react";
import { CheckCircle2, Loader2 } from "lucide-react";
import { toast } from "sonner";
import AccountData from "@/components/account/AccountData";
import PhoneVerificationModal from "@/components/auth/PhoneVerificationModal";
import { Input } from "@/components/ui/Input";
import { PasswordInput } from "@/components/ui/PasswordInput";
import { useAuth } from "@/context/AuthContext";
import { api } from "@/lib/api";
import type { User } from "@/types";
import { Card, buttonPrimary, buttonSecondary } from "@/components/seller/ui";

const MIN_PASSWORD = 6; // matches passwordSchema in the backend

export default function AccountSection({ user, hasPassword }: { user: User; hasPassword: boolean }) {
  return (
    <div className="space-y-6">
      <NameCard user={user} />
      <ContactCard user={user} />
      <PasswordCard email={user.email} hasPassword={hasPassword} />
      <AccountData />
    </div>
  );
}

function NameCard({ user }: { user: User }) {
  const { updateProfile } = useAuth();
  const [firstName, setFirstName] = useState(user.firstName);
  const [lastName, setLastName] = useState(user.lastName);
  const [saving, setSaving] = useState(false);
  const changed = firstName.trim() !== user.firstName || lastName.trim() !== user.lastName;

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setSaving(true);
    const res = await updateProfile({ firstName: firstName.trim(), lastName: lastName.trim() });
    setSaving(false);
    if (res.success) toast.success("Name saved");
    else toast.error(res.message || "Could not save your name");
  };

  return (
    <Card title="Your name" description="Your own name, not your store's.">
      <form onSubmit={submit} className="space-y-5">
        <div className="grid gap-5 sm:grid-cols-2">
          <Input label="First name" value={firstName} onChange={(e) => setFirstName(e.target.value)} autoComplete="given-name" minLength={2} maxLength={50} required />
          <Input label="Last name" value={lastName} onChange={(e) => setLastName(e.target.value)} autoComplete="family-name" minLength={2} maxLength={50} required={!!user.lastName} />
        </div>
        <button type="submit" disabled={saving || !changed} className={buttonPrimary}>
          {saving && <Loader2 className="h-4 w-4 animate-spin" />}
          Save name
        </button>
      </form>
    </Card>
  );
}

function Verified({ yes }: { yes: boolean }) {
  return yes ? (
    <span className="inline-flex items-center gap-1 text-xs font-medium text-green-700"><CheckCircle2 className="h-3.5 w-3.5" /> Verified</span>
  ) : (
    <span className="text-xs font-medium text-amber-700">Not verified</span>
  );
}

function ContactCard({ user }: { user: User }) {
  const { checkAuth } = useAuth();
  const [editing, setEditing] = useState(false);
  const [phone, setPhone] = useState(user.phone ?? "");
  const [verifying, setVerifying] = useState(false);
  const [sending, setSending] = useState(false);

  const resendEmail = async () => {
    setSending(true);
    const res = await api.resendVerification();
    setSending(false);
    if (res.success) toast.success("We sent you an email. Open the link in it to verify.");
    else toast.error(res.message || "Could not send the email");
  };

  const showField = editing || !user.phone;

  return (
    <Card title="Sign-in email and phone">
      <div className="divide-y divide-slate-100">
        <div className="flex flex-wrap items-center justify-between gap-3 pb-5">
          <div className="min-w-0">
            <p className="text-sm font-medium text-slate-900 break-all">{user.email}</p>
            <Verified yes={user.emailVerified} />
          </div>
          {!user.emailVerified && (
            <button type="button" onClick={resendEmail} disabled={sending} className={buttonSecondary}>
              {sending && <Loader2 className="h-4 w-4 animate-spin" />}
              Verify email
            </button>
          )}
        </div>

        <div className="pt-5">
          {showField ? (
            <form
              onSubmit={(e) => { e.preventDefault(); setVerifying(true); }}
              className="space-y-3 max-w-sm"
            >
              <Input
                label="Phone number"
                type="tel"
                autoComplete="tel"
                placeholder="0244123456"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                autoFocus={editing}
                required
              />
              <p className="text-sm text-slate-500">We&apos;ll send a code to this number on WhatsApp.</p>
              <div className="flex gap-2">
                <button type="submit" disabled={phone.replace(/\D/g, "").length < 9} className={buttonPrimary}>Send code</button>
                {user.phone && (
                  <button type="button" onClick={() => { setEditing(false); setPhone(user.phone ?? ""); }} className={buttonSecondary}>Cancel</button>
                )}
              </div>
            </form>
          ) : (
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <p className="text-sm font-medium text-slate-900">{user.phone}</p>
                <Verified yes={!!user.phoneVerified} />
              </div>
              <div className="flex gap-2">
                {!user.phoneVerified && <button type="button" onClick={() => setVerifying(true)} className={buttonPrimary}>Verify on WhatsApp</button>}
                <button type="button" onClick={() => setEditing(true)} className={buttonSecondary}>Change</button>
              </div>
            </div>
          )}
        </div>
      </div>

      {verifying && (
        <PhoneVerificationModal
          phoneNumber={phone}
          onClose={() => { setVerifying(false); if (!user.phoneVerified) setEditing(true); }}
          onVerified={async () => {
            await checkAuth({ silent: true });
            setVerifying(false);
            setEditing(false);
          }}
        />
      )}
    </Card>
  );
}

function PasswordCard({ email, hasPassword }: { email: string; hasPassword: boolean }) {
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [confirm, setConfirm] = useState("");
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);

  if (!hasPassword) {
    return (
      <Card title="Password">
        <p className="text-sm text-slate-600">
          You sign in with Google, so there is no password to change. To add one, choose “Forgot password” on the sign-in page and enter {email}.
        </p>
      </Card>
    );
  }

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (next !== confirm) return setError("The new passwords don't match.");
    setError("");
    setSaving(true);
    const res = await api.changePassword(current, next);
    setSaving(false);
    if (!res.success) return setError(res.message || "Could not change your password.");
    setCurrent("");
    setNext("");
    setConfirm("");
    toast.success("Password changed. Other devices were signed out.");
  };

  return (
    <Card title="Password" description="Changing it signs you out on your other devices.">
      <form onSubmit={submit} className="space-y-5 max-w-sm">
        <input type="email" autoComplete="username" value={email} readOnly hidden />
        <PasswordInput label="Current password" value={current} onChange={(e) => setCurrent(e.target.value)} autoComplete="current-password" required />
        <PasswordInput label={`New password (at least ${MIN_PASSWORD} characters)`} value={next} onChange={(e) => setNext(e.target.value)} autoComplete="new-password" minLength={MIN_PASSWORD} required />
        <PasswordInput label="New password again" value={confirm} onChange={(e) => setConfirm(e.target.value)} autoComplete="new-password" required error={error} />
        <button type="submit" disabled={saving || !current || !next || !confirm} className={buttonPrimary}>
          {saving && <Loader2 className="h-4 w-4 animate-spin" />}
          Change password
        </button>
      </form>
    </Card>
  );
}
