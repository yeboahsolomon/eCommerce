'use client';

import { useState, type FormEvent } from 'react';
import { useRouter } from 'next/navigation';
import { useQueryClient } from '@tanstack/react-query';
import { RotateCcw, Search, ShoppingCart } from 'lucide-react';
import { toast } from 'sonner';
import { api } from '@/lib/api';
import type { PlatformSettings } from '@/types/admin';
import { Field, SaveBar, SettingsPanel, linkButton } from './ui';

// Same rules as the server
const NAME_MAX = 40;
const NAME_PATTERN = /^[\p{L}\p{N}][\p{L}\p{N} .&'’-]*$/u;
const TAGLINE_MAX = 60;
const TAGLINE_PATTERN = /^[\p{L}\p{N}][\p{L}\p{N} .,&'’!?:;/()+-]*$/u;
const tidy = (v: string) => v.trim().replace(/\s+/g, ' ');

function nameProblem(name: string): string | null {
  if (name.length < 2) return 'Use at least 2 characters.';
  if (name.length > NAME_MAX) return `Use at most ${NAME_MAX} characters.`;
  if (!NAME_PATTERN.test(name)) return "Use letters, numbers and spaces, with . & ' - inside the name.";
  return null;
}

function taglineProblem(tagline: string): string | null {
  if (tagline.length < 2) return 'Use at least 2 characters.';
  if (tagline.length > TAGLINE_MAX) return `Use at most ${TAGLINE_MAX} characters.`;
  if (!TAGLINE_PATTERN.test(tagline)) return 'Use letters, numbers, spaces and everyday punctuation.';
  return null;
}

type Changes = Partial<Pick<PlatformSettings, 'platformName' | 'platformTagline'>>;

/** Pages keep the name and tagline for a few minutes: ask the site to show the new ones now. */
async function refreshSite() {
  const ask = () => fetch('/site-refresh', { method: 'POST' }).then((r) => r.json()).catch(() => null);
  const answer = await ask();
  // Two saves within 2 seconds: the second refresh is turned away, so ask once more
  if (answer?.throttled) {
    await new Promise((resolve) => setTimeout(resolve, 2100));
    await ask();
  }
}

/**
 * The platform's name and tagline, with a preview of the places shoppers meet
 * them: the browser tab, the store header and the emails they get.
 */
export default function BrandingCard({ settings }: { settings: PlatformSettings }) {
  const router = useRouter();
  const queryClient = useQueryClient();
  const currentName = settings.platformName ?? settings.defaultPlatformName;
  const currentTagline = settings.platformTagline ?? settings.defaultPlatformTagline;
  const [nameValue, setNameValue] = useState(currentName);
  const [taglineValue, setTaglineValue] = useState(currentTagline);
  const [errors, setErrors] = useState<{ name?: string; tagline?: string; form?: string }>({});
  const [saving, setSaving] = useState(false);
  const name = tidy(nameValue);
  const tagline = tidy(taglineValue);
  const changed = name !== currentName || tagline !== currentTagline;

  const discard = () => {
    setNameValue(currentName);
    setTaglineValue(currentTagline);
    setErrors({});
  };

  const submit = async (changes: Changes, done: (saved: PlatformSettings) => string) => {
    setSaving(true);
    setErrors({});
    try {
      const res = await api.updateAdminConfig(changes);
      if (!res.success || !res.data) {
        const issue = res.errors?.[0];
        const message = issue?.message || res.message || "The changes couldn't be saved.";
        setErrors(
          issue?.path?.includes('platformTagline')
            ? { tagline: message }
            : issue?.path?.includes('platformName')
              ? { name: message }
              : { form: message },
        );
        return;
      }
      const saved = res.data;
      setNameValue(saved.platformName ?? saved.defaultPlatformName);
      setTaglineValue(saved.platformTagline ?? saved.defaultPlatformTagline);
      await refreshSite();
      void queryClient.invalidateQueries({ queryKey: ['admin', 'settings', 'config'] });
      router.refresh();
      toast.success(done(saved));
    } finally {
      setSaving(false);
    }
  };

  const save = (e: FormEvent) => {
    e.preventDefault();
    const found = { name: nameProblem(name) ?? undefined, tagline: taglineProblem(tagline) ?? undefined };
    if (found.name || found.tagline) {
      setErrors(found);
      return;
    }
    // Only what changed; the default value is saved as "use the default"
    const changes: Changes = {};
    if (name !== currentName) changes.platformName = name === settings.defaultPlatformName ? null : name;
    if (tagline !== currentTagline) changes.platformTagline = tagline === settings.defaultPlatformTagline ? null : tagline;
    void submit(changes, (saved) =>
      changes.platformName !== undefined ? `The store is now called ${saved.platformName ?? saved.defaultPlatformName}` : 'Tagline saved',
    );
  };

  const customName = settings.platformName !== null && settings.platformName !== settings.defaultPlatformName;
  const customTagline = settings.platformTagline !== null && settings.platformTagline !== settings.defaultPlatformTagline;

  // What shoppers would see; an empty box shows the saved value
  const previewName = name || currentName;
  const previewTagline = tagline || currentTagline;

  return (
    <SettingsPanel
      id="identity"
      title="Store name"
      description="Shown in the store header and footer, page titles, search results, emails and payment notes."
    >
      <Preview name={previewName} tagline={previewTagline} />

      <form id="branding-form" onSubmit={save} noValidate className="px-5 py-6 sm:px-6">
        <div className="grid gap-5 sm:grid-cols-2">
          <Field
            id="platform-name"
            label="Name"
            maxLength={NAME_MAX}
            required
            autoComplete="off"
            value={nameValue}
            error={errors.name}
            onChange={(e) => {
              setNameValue(e.target.value);
              setErrors((x) => ({ ...x, name: undefined, form: undefined }));
            }}
            hint={
              <>
                {name.length}/{NAME_MAX}. The official store is renamed with it.
                {customName && (
                  <ResetLink
                    disabled={saving}
                    onClick={() => void submit({ platformName: null }, (s) => `The store is now called ${s.defaultPlatformName}`)}
                  >
                    Use {settings.defaultPlatformName}
                  </ResetLink>
                )}
              </>
            }
          />
          <Field
            id="platform-tagline"
            label="Tagline"
            maxLength={TAGLINE_MAX}
            required
            autoComplete="off"
            value={taglineValue}
            error={errors.tagline}
            onChange={(e) => {
              setTaglineValue(e.target.value);
              setErrors((x) => ({ ...x, tagline: undefined, form: undefined }));
            }}
            hint={
              <>
                {tagline.length}/{TAGLINE_MAX}. A short phrase under the name.
                {customTagline && (
                  <ResetLink disabled={saving} onClick={() => void submit({ platformTagline: null }, () => 'Tagline back to the default')}>
                    Use the default tagline
                  </ResetLink>
                )}
              </>
            }
          />
        </div>
        {errors.form && (
          <p role="alert" className="mt-4 text-sm text-red-400">
            {errors.form}
          </p>
        )}
        <SaveBar dirty={changed} saving={saving} form="branding-form" onDiscard={discard} label="Save name and tagline" />
      </form>
    </SettingsPanel>
  );
}

function ResetLink({ onClick, disabled, children }: { onClick: () => void; disabled: boolean; children: React.ReactNode }) {
  return (
    <button type="button" onClick={onClick} disabled={disabled} className={`${linkButton} ml-2 inline-flex items-center gap-1 text-xs disabled:opacity-50`}>
      <RotateCcw className="h-3 w-3" aria-hidden="true" />
      {children}
    </button>
  );
}

/** The browser tab, the store header and an email, at the size shoppers see them. */
function Preview({ name, tagline }: { name: string; tagline: string }) {
  const initial = name.charAt(0).toUpperCase();
  return (
    <figure className="rounded-t-2xl bg-gradient-to-b from-slate-950/80 to-slate-900/30 px-5 pb-6 pt-6 sm:px-8 sm:pt-8">
      <div aria-hidden="true" className="space-y-4">
        <div className="overflow-hidden rounded-xl shadow-2xl shadow-black/40 ring-1 ring-white/10">
          {/* Browser tab */}
          <div className="flex items-end gap-2 bg-[#1c2130] px-3 pt-2.5">
            <span className="mb-2.5 flex gap-1.5">
              <span className="h-2.5 w-2.5 rounded-full bg-slate-600" />
              <span className="h-2.5 w-2.5 rounded-full bg-slate-600" />
              <span className="h-2.5 w-2.5 rounded-full bg-slate-600" />
            </span>
            <span className="ml-2 flex min-w-0 max-w-xs items-center gap-2 rounded-t-lg bg-white px-3 py-2">
              <span className="flex h-4 w-4 shrink-0 items-center justify-center rounded bg-blue-600 text-[10px] font-bold text-white">{initial}</span>
              <span className="truncate text-xs text-slate-700">
                {name} | {tagline}
              </span>
            </span>
          </div>
          {/* Store header */}
          <div className="flex items-center gap-4 bg-white px-4 py-4 sm:px-6">
            <span className="flex min-w-0 items-center gap-2.5">
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-blue-600 text-xl font-bold text-white shadow-lg shadow-blue-600/25">
                {initial}
              </span>
              <span className="flex min-w-0 flex-col leading-none">
                <span className="truncate text-lg font-bold tracking-tight text-slate-900 sm:text-xl">{name}</span>
                <span className="mt-1 truncate text-[10px] font-medium uppercase tracking-wider text-slate-500">{tagline}</span>
              </span>
            </span>
            <span className="ml-auto hidden h-10 max-w-xs flex-1 items-center gap-2 rounded-full bg-slate-100 px-4 text-sm text-slate-400 md:flex">
              <Search className="h-4 w-4" /> Search products
            </span>
            <ShoppingCart className="ml-auto h-5 w-5 shrink-0 text-slate-600 md:ml-0" />
          </div>
        </div>

        {/* An email in the customer's inbox */}
        <div className="flex items-center gap-3 rounded-xl bg-white px-4 py-3 shadow-lg shadow-black/30 ring-1 ring-white/10">
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-blue-600 text-sm font-bold text-white">{initial}</span>
          <span className="min-w-0 flex-1">
            <span className="flex items-baseline justify-between gap-3">
              <span className="truncate text-sm font-semibold text-slate-900">{name}</span>
              <span className="shrink-0 text-xs text-slate-400">9:41</span>
            </span>
            <span className="block truncate text-sm text-slate-600">
              Your order is confirmed <span className="text-slate-400">Thanks for shopping at {name}.</span>
            </span>
          </span>
        </div>
      </div>
      <figcaption className="mt-4 text-xs text-slate-500">
        Preview: the browser tab, the store header and an email to a customer. It follows what you type.
      </figcaption>
    </figure>
  );
}
