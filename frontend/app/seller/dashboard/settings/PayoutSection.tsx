"use client";

import { useState, type FormEvent } from "react";
import Link from "next/link";
import GoogleButton from "@/components/auth/GoogleButton";
import { useQueryClient } from "@tanstack/react-query";
import { BadgeCheck, Clock, Info, Loader2, Smartphone } from "lucide-react";
import { formatWhen, payoutsAllowedFrom, PAYOUT_ACCOUNT_HOLD_HOURS } from "@/lib/payment";
import { toast } from "sonner";
import { Input } from "@/components/ui/Input";
import { PasswordInput } from "@/components/ui/PasswordInput";
import { api } from "@/lib/api";
import { MOMO_NETWORKS, momoNetwork } from "@/lib/momo";
import type { MobileMoneyProvider, SellerProfile } from "@/types/seller";
import { Card, buttonPrimary, buttonSecondary, labelClass, selectClass } from "@/components/seller/ui";

export default function PayoutSection({ profile, hasPassword }: { profile: SellerProfile; hasPassword: boolean }) {
  const ready = !!profile.mobileMoneyNumber && !!profile.mobileMoneyProvider;
  const [editing, setEditing] = useState(false);
  const allowedFrom = payoutsAllowedFrom(profile.payoutAccountChangedAt);

  return (
    <div className="space-y-6">
      <Card title="Payout account" description="The mobile money account we send your earnings to.">
        {ready && !editing ? (
          <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-slate-200 bg-slate-50 p-4">
            <div className="flex items-center gap-3">
              <span className="flex h-10 w-10 items-center justify-center rounded-full bg-white border border-slate-200 text-slate-500"><Smartphone className="h-5 w-5" /></span>
              <div>
                <p className="text-sm font-semibold text-slate-900">
                  {momoNetwork(profile.mobileMoneyProvider)} · {profile.mobileMoneyNumber}
                </p>
                <p className="text-sm text-slate-500">{profile.mobileMoneyName || "Add the account holder's name"}</p>
              </div>
            </div>
            <button type="button" onClick={() => setEditing(true)} className={buttonSecondary}>Change</button>
            <div className="basis-full space-y-1.5 border-t border-slate-200 pt-3 text-sm">
              <NameCheck profile={profile} />
              {allowedFrom && (
                <p className="flex items-start gap-2 text-slate-700">
                  <Clock className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" aria-hidden="true" />
                  <span>New account: payouts can be requested from {formatWhen(allowedFrom)}.</span>
                </p>
              )}
            </div>
          </div>
        ) : (
          <AccountForm profile={profile} hasPassword={hasPassword} onDone={() => setEditing(false)} onCancel={ready ? () => setEditing(false) : undefined} />
        )}
      </Card>

      <Card title="Platform fee" description="Taken from each sale before it reaches your wallet.">
        <p className="text-2xl font-bold text-slate-900">{Number(profile.commissionRate)}%</p>
        <Link href="/seller/dashboard/payouts" className="mt-2 inline-block text-sm font-medium text-blue-600 hover:underline">View your wallet and payouts</Link>
      </Card>
    </div>
  );
}

function AccountForm({ profile, hasPassword, onDone, onCancel }: { profile: SellerProfile; hasPassword: boolean; onDone: () => void; onCancel?: () => void }) {
  const queryClient = useQueryClient();
  const [network, setNetwork] = useState(profile.mobileMoneyProvider ?? "");
  // Applications could also give the number as +233…
  const [number, setNumber] = useState((profile.mobileMoneyNumber ?? "").replace(/^\+233/, "0"));
  const [name, setName] = useState(profile.mobileMoneyName ?? "");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);

  const numberOk = /^0[25]\d{8}$/.test(number);
  const complete = !!network && numberOk && name.trim().length >= 2;

  const save = async (proof: { password: string } | { googleCredential: string }) => {
    setError("");
    setSaving(true);
    const res = await api.updatePayoutAccount({
      mobileMoneyProvider: network as MobileMoneyProvider,
      mobileMoneyNumber: number,
      mobileMoneyName: name.trim(),
      ...proof,
    });
    setSaving(false);
    if (!res.success) {
      setError(res.errors?.[0]?.message || res.message || "Could not save. Please try again.");
      return;
    }
    await queryClient.invalidateQueries({ queryKey: ["my-store"] });
    toast.success("Payout account saved");
    onDone();
  };

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (hasPassword && complete && password && !saving) void save({ password });
  };

  return (
    <form onSubmit={submit} className="space-y-5 max-w-lg">
      <div className="grid gap-5 sm:grid-cols-2">
        <div>
          <label htmlFor="network" className={labelClass}>Network</label>
          <select id="network" value={network} onChange={(e) => setNetwork(e.target.value)} className={selectClass} required>
            <option value="" disabled>Choose a network</option>
            {Object.entries(MOMO_NETWORKS).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
          </select>
        </div>
        <Input
          label="Mobile money number"
          type="tel"
          inputMode="numeric"
          placeholder="0241234567"
          value={number}
          onChange={(e) => setNumber(e.target.value.replace(/\D/g, "").slice(0, 10))}
          error={number.length === 10 && !numberOk ? "Enter a mobile number starting with 02 or 05" : undefined}
          required
        />
      </div>
      <Input label="Name on the account" placeholder="As registered with the network" value={name} onChange={(e) => setName(e.target.value)} maxLength={100} required />
      <p className="-mt-2 text-sm text-slate-600">
        We check the name with the network. To protect you if someone gets into your account, payouts start {PAYOUT_ACCOUNT_HOLD_HOURS} hours after a new number is saved.
      </p>

      <div className="border-t border-slate-100 pt-5">
        {hasPassword ? (
          <PasswordInput
            label="Your password, to confirm it's you"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            autoComplete="current-password"
            error={error}
            required
          />
        ) : (
          <div className="space-y-2 text-sm text-slate-600">
            {!process.env.NEXT_PUBLIC_GOOGLE_CLIENT_ID ? (
              <p className="text-red-600">Google sign-in isn&apos;t available. Contact support to change this account.</p>
            ) : complete ? (
              <>
                <p>Sign in with Google once more to confirm it&apos;s you. The account is saved as soon as you do.</p>
                <GoogleButton
                  key={`${network}${number}${name}`}
                  onSuccess={({ credential }) => credential && save({ googleCredential: credential })}
                  onError={() => setError("Google sign-in was cancelled or failed.")}
                  text="continue_with"
                />
              </>
            ) : (
              <p>Fill in the details above, then confirm with Google.</p>
            )}
            {error && <p role="alert" className="font-medium text-red-600">{error}</p>}
          </div>
        )}
      </div>

      <div className="flex gap-2">
        {hasPassword && (
          <button type="submit" disabled={saving || !complete || !password} className={buttonPrimary}>
            {saving && <Loader2 className="h-4 w-4 animate-spin" />}
            Save account
          </button>
        )}
        {onCancel && <button type="button" onClick={onCancel} disabled={saving} className={buttonSecondary}>Cancel</button>}
      </div>
    </form>
  );
}

/** What the network said about the name on the account. */
function NameCheck({ profile }: { profile: SellerProfile }) {
  if (profile.payoutAccountVerified) {
    return (
      <p className="flex items-start gap-2 text-emerald-700">
        <BadgeCheck className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
        <span>Name confirmed with the network.</span>
      </p>
    );
  }
  return (
    <p className="flex items-start gap-2 text-slate-600">
      <Info className="mt-0.5 h-4 w-4 shrink-0 text-slate-400" aria-hidden="true" />
      <span>
        {profile.mobileMoneyVerifiedName
          ? `The network has this number as ${profile.mobileMoneyVerifiedName}. Payouts are checked by hand until the names match.`
          : "The name couldn't be checked with the network, so payouts are checked by hand."}
      </span>
    </p>
  );
}
