"use client";

import { useRef, useState, type ChangeEvent } from "react";
import Image from "next/image";
import Link from "next/link";
import { Controller, useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import * as z from "zod";
import { Copy, ExternalLink, ImagePlus, Loader2, Store, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Input } from "@/components/ui/Input";
import { api } from "@/lib/api";
import { GHANA_REGIONS } from "@/lib/constants";
import OptionPicker from "@/components/ui/OptionPicker";
import { SOCIAL_SITES, socialHandle, type SocialSite } from "@/lib/social";
import type { SellerProfile } from "@/types/seller";
import { Card, SaveBar, buttonSecondary, labelClass, textareaClass } from "@/components/seller/ui";
import { useSaveStore } from "@/components/seller/useStore";

const IMAGE_TYPES = ["image/jpeg", "image/png", "image/webp", "image/gif"];
const MAX_DESCRIPTION = 1000;

const handle = z.string().transform(socialHandle).pipe(z.string().regex(/^[\w.-]{0,60}$/, "Enter the username only, like my_shop"));

const GHANA_PHONE = /^(\+233|0)(23|24|25|54|55|59|27|57|26|56|20|50)\d{7}$/;

const schemaFor = (savedPhone: string) => z.object({
  businessName: z.string().trim().min(3, "Use at least 3 characters").max(60, "Use at most 60 characters"),
  description: z.string().trim().max(MAX_DESCRIPTION, `Use at most ${MAX_DESCRIPTION} characters`),
  businessPhone: z
    .string()
    .trim()
    // A missing or old number mustn't stop the seller from saving something else.
    .refine((v) => v === savedPhone || GHANA_PHONE.test(v), "Enter a Ghana number, like 0244123456"),
  businessEmail: z.union([z.literal(""), z.string().trim().email("Enter a valid email address")]),
  businessAddress: z.string().trim().max(200, "Use at most 200 characters"),
  ghanaRegion: z.string(),
  website: z
    .string()
    .trim()
    .transform((v) => (v && !/^https?:\/\//i.test(v) ? `https://${v}` : v))
    .pipe(z.union([z.literal(""), z.url("Enter a web address, like myshop.com").regex(/\.[a-z]{2,}/i, "Enter a web address, like myshop.com")])),
  instagram: handle,
  facebook: handle,
  twitter: handle,
});
type Values = z.infer<ReturnType<typeof schemaFor>>;

const toValues = (p: SellerProfile): Values => ({
  businessName: p.businessName,
  description: p.description ?? "",
  businessPhone: p.businessPhone,
  businessEmail: p.businessEmail ?? "",
  businessAddress: p.businessAddress ?? "",
  ghanaRegion: p.ghanaRegion ?? "",
  website: p.website ?? "",
  instagram: socialHandle(p.instagram ?? ""),
  facebook: socialHandle(p.facebook ?? ""),
  twitter: socialHandle(p.twitter ?? ""),
});

export default function StoreSection({ profile }: { profile: SellerProfile }) {
  const save = useSaveStore();
  const { register, control, handleSubmit, reset, watch, formState: { errors, isDirty, isSubmitting, dirtyFields } } = useForm<Values>({
    resolver: zodResolver(schemaFor(profile.businessPhone)),
    defaultValues: toValues(profile),
  });
  // eslint-disable-next-line react-hooks/incompatible-library -- the counter follows what's typed
  const description = watch("description");

  const onSubmit = async (values: Values) => {
    // Only what changed, so an old value the new rules don't accept can't block the rest.
    const changed = Object.fromEntries(Object.entries(values).filter(([key]) => dirtyFields[key as keyof Values]));
    const error = await save(changed);
    if (error) {
      toast.error(error);
      return;
    }
    reset(values);
    toast.success("Store details saved");
  };

  return (
    <form onSubmit={handleSubmit(onSubmit)} className="space-y-6" noValidate>
      <Pictures profile={profile} />

      <Card title="Store details" description="Shoppers see these on your store page.">
        <div className="space-y-5">
          <Input label="Store name" {...register("businessName")} error={errors.businessName?.message} />
          <ShopLink slug={profile.slug} />
          <div>
            <label htmlFor="description" className={labelClass}>About your store</label>
            <textarea
              id="description"
              rows={4}
              placeholder="What you sell, and what makes your store worth a visit"
              aria-invalid={!!errors.description}
              aria-describedby="description-count"
              className={textareaClass}
              {...register("description")}
            />
            <p id="description-count" className={`mt-1 text-xs ${errors.description ? "text-red-500" : "text-slate-500"}`}>
              {errors.description?.message ?? `${description.length} of ${MAX_DESCRIPTION} characters`}
            </p>
          </div>
          <div className="grid gap-5 sm:grid-cols-2">
            <div>
              <Controller
                name="ghanaRegion"
                control={control}
                render={({ field }) => (
                  <OptionPicker
                    ref={field.ref}
                    name={field.name}
                    label="Region"
                    placeholder="Choose a region"
                    // A region saved before the list changed stays choosable
                    options={profile.ghanaRegion && !(GHANA_REGIONS as readonly string[]).includes(profile.ghanaRegion) ? [profile.ghanaRegion, ...GHANA_REGIONS] : GHANA_REGIONS}
                    value={field.value ?? ""}
                    onChange={field.onChange}
                    onBlur={field.onBlur}
                    error={errors.ghanaRegion?.message}
                    labelClassName={labelClass}
                  />
                )}
              />
              <p className="mt-1 text-xs text-slate-500">Delivery fees are worked out from here.</p>
            </div>
            <Input label="Business address" placeholder="Street, area, city" {...register("businessAddress")} error={errors.businessAddress?.message} />
          </div>
        </div>
      </Card>

      <Card title="Business contact" description="Not shown on your store page. We use these to reach you about your store.">
        <div className="grid gap-5 sm:grid-cols-2">
          <Input label="Business phone" type="tel" {...register("businessPhone")} error={errors.businessPhone?.message} />
          <Input label="Business email" type="email" {...register("businessEmail")} error={errors.businessEmail?.message} />
        </div>
      </Card>

      <Card title="Website and social media" description="Optional. Shown as links on your store page.">
        <div className="grid gap-5 sm:grid-cols-2">
          <Input label="Website" inputMode="url" placeholder="myshop.com" {...register("website")} error={errors.website?.message} />
          {(Object.keys(SOCIAL_SITES) as SocialSite[]).map((site) => (
            <Input key={site} label={SOCIAL_SITES[site].label} placeholder="my_shop" autoCapitalize="none" {...register(site)} error={errors[site]?.message} />
          ))}
        </div>
      </Card>

      <SaveBar dirty={isDirty} saving={isSubmitting} onReset={() => reset()} />
    </form>
  );
}

function ShopLink({ slug }: { slug: string }) {
  const path = `/shop/${slug}`;
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(`${window.location.origin}${path}`);
      toast.success("Store link copied");
    } catch {
      toast.error("Couldn't copy the link");
    }
  };
  return (
    <div>
      <p className={`${labelClass} mb-2`}>Store link</p>
      <div className="flex flex-wrap items-center gap-2">
        <code className="min-w-0 flex-1 basis-40 truncate rounded-md bg-slate-100 px-3 py-2 text-sm text-slate-700">{path}</code>
        <button type="button" onClick={copy} className={buttonSecondary}><Copy className="h-4 w-4" /> Copy</button>
        <Link href={path} target="_blank" className={buttonSecondary}><ExternalLink className="h-4 w-4" /> View</Link>
      </div>
    </div>
  );
}

/** Logo and banner save as soon as they're uploaded. */
function Pictures({ profile }: { profile: SellerProfile }) {
  return (
    <Card title="Logo and banner" description="Saved as soon as you choose them. JPG, PNG, WEBP or GIF, up to 5 MB.">
      <div className="space-y-5">
        <Picture field="bannerUrl" name="banner" url={profile.bannerUrl} hint="A wide picture works best, about 1600 × 500." />
        <Picture field="logoUrl" name="logo" url={profile.logoUrl} hint="Use a square picture." />
      </div>
    </Card>
  );
}

function Picture({ field, name, url, hint }: { field: "logoUrl" | "bannerUrl"; name: "logo" | "banner"; url: string | null; hint: string }) {
  const save = useSaveStore();
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const banner = name === "banner";

  const apply = async (next: string) => {
    const error = await save({ [field]: next });
    if (error) toast.error(error);
    else toast.success(next ? `Store ${name} updated` : `Store ${name} removed`);
  };

  const choose = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = ""; // so choosing the same file again still counts
    if (!file) return;
    if (!IMAGE_TYPES.includes(file.type)) return void toast.error("Choose a JPG, PNG, WEBP or GIF picture");
    if (file.size > 5 * 1024 * 1024) return void toast.error("The picture must be smaller than 5 MB");
    setBusy(true);
    const res = await api.uploadImage(file, banner ? "banner" : "avatar");
    if (res.success && res.data) await apply(res.data.url);
    else toast.error(res.message || "The upload failed. Please try again.");
    setBusy(false);
  };

  return (
    <div className={banner ? "space-y-3" : "flex items-center gap-4"}>
      <div className={`relative overflow-hidden rounded-xl border border-slate-200 bg-slate-100 flex items-center justify-center text-slate-400 ${banner ? "w-full aspect-[16/5]" : "h-20 w-20 shrink-0"}`}>
        {url
          ? <Image src={url} alt={`Store ${name}`} fill sizes={banner ? "(max-width: 1024px) 100vw, 700px" : "80px"} className="object-cover" unoptimized />
          : banner ? <ImagePlus className="h-7 w-7" /> : <Store className="h-7 w-7" />}
        {busy && <span className="absolute inset-0 flex items-center justify-center bg-slate-900/50 text-white"><Loader2 className="h-6 w-6 animate-spin" /></span>}
      </div>
      <div>
        <div className="flex flex-wrap gap-2">
          <input ref={input} type="file" accept={IMAGE_TYPES.join(",")} onChange={choose} className="hidden" aria-label={`Choose store ${name}`} />
          <button type="button" onClick={() => input.current?.click()} disabled={busy} className={buttonSecondary}>
            {url ? `Change ${name}` : `Upload ${name}`}
          </button>
          {url && (
            <button type="button" disabled={busy} aria-label={`Remove ${name}`} onClick={async () => { setBusy(true); await apply(""); setBusy(false); }} className={`${buttonSecondary} text-red-600`}>
              <Trash2 className="h-4 w-4" />
            </button>
          )}
        </div>
        <p className="mt-1.5 text-xs text-slate-500">{hint}</p>
      </div>
    </div>
  );
}
