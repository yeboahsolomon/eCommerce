"use client";

import { useState, type FormEvent } from "react";
import { toast } from "sonner";
import { useAuth } from "@/context/AuthContext";
import type { SellerProfile } from "@/types/seller";
import { Card, SaveBar, Switch, labelClass, textareaClass } from "@/components/seller/ui";
import { useSaveStore } from "@/components/seller/useStore";

const MAX_MESSAGE = 200;

/** Pausing the store, and which emails the seller gets. */
export default function PreferencesSection({ profile }: { profile: SellerProfile }) {
  const { user } = useAuth();
  const save = useSaveStore();
  const saved = {
    isPaused: profile.isPaused,
    pauseMessage: profile.pauseMessage ?? "",
    emailNewOrders: profile.emailNewOrders,
    emailLowStock: profile.emailLowStock,
  };
  const [values, setValues] = useState(saved);
  const [saving, setSaving] = useState(false);
  const set = (changes: Partial<typeof values>) => setValues((v) => ({ ...v, ...changes }));
  const dirty = (Object.keys(saved) as (keyof typeof saved)[]).some((key) => values[key] !== saved[key]);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setSaving(true);
    const pauseMessage = values.pauseMessage.trim();
    const error = await save({ ...values, pauseMessage });
    setSaving(false);
    if (error) return void toast.error(error);
    set({ pauseMessage });
    toast.success(
      values.isPaused === saved.isPaused ? "Preferences saved" : values.isPaused ? "Your store is paused" : "Your store is open again",
    );
  };

  return (
    <form onSubmit={submit} className="space-y-6">
      <Card title="Store status">
        <Switch
          label="Pause my store"
          description="For holidays, or when you can't take orders. Your products leave the site until you switch this off. You still need to deliver the orders you already have."
          checked={values.isPaused}
          onChange={(isPaused) => set({ isPaused })}
        />
        {values.isPaused && (
          <div className="mt-5">
            <label htmlFor="pause-message" className={labelClass}>Message for shoppers (optional)</label>
            <textarea
              id="pause-message"
              rows={2}
              maxLength={MAX_MESSAGE}
              placeholder="We're back on 5 January"
              value={values.pauseMessage}
              onChange={(e) => set({ pauseMessage: e.target.value })}
              className={textareaClass}
            />
            <p className="mt-1 text-xs text-slate-500">Shown on your store page.</p>
          </div>
        )}
      </Card>

      <Card title="Emails">
        <div className="space-y-5">
          <Switch
            label="New orders"
            description={<>Sent to {user?.email} when an order is ready for you to prepare.</>}
            checked={values.emailNewOrders}
            onChange={(emailNewOrders) => set({ emailNewOrders })}
          />
          <Switch
            label="Low stock"
            description={profile.businessEmail
              ? <>Sent to {profile.businessEmail} when a product is running out.</>
              : "Add a business email under Store to get these."}
            checked={values.emailLowStock && !!profile.businessEmail}
            disabled={!profile.businessEmail}
            onChange={(emailLowStock) => set({ emailLowStock })}
          />
        </div>
      </Card>

      <SaveBar dirty={dirty} saving={saving} onReset={() => setValues(saved)} />
    </form>
  );
}
