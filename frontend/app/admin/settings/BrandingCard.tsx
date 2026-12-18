'use client';

import { useState, type FormEvent } from 'react';
import { useRouter } from 'next/navigation';
import { useQueryClient } from '@tanstack/react-query';
import { RotateCcw, Save, Store } from 'lucide-react';
import { toast } from 'sonner';
import { api } from '@/lib/api';
import type { PlatformSettings } from '@/types/admin';
import { CardFooter, Field, SettingsCard, linkButton, primaryButton } from './ui';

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

/** The platform's name and tagline, shown in the header, page titles, emails and payment notes. */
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

  const submit = async (changes: Changes, done: (saved: PlatformSettings) => string) => {
    setSaving(true);
    setErrors({});
    try {
      const res = await api.updateAdminConfig(changes);
      if (!res.success || !res.data) {
        const issue = res.errors?.[0];
        const message = issue?.message || res.message || "The changes couldn't be saved.";
        setErrors(issue?.path?.includes('platformTagline') ? { tagline: message } : issue?.path?.includes('platformName') ? { name: message } : { form: message });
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
      changes.platformName !== undefined
        ? `The platform is now called ${saved.platformName ?? saved.defaultPlatformName}`
        : 'Tagline saved',
    );
  };

  const customName = settings.platformName !== null && settings.platformName !== settings.defaultPlatformName;
  const customTagline = settings.platformTagline !== null && settings.platformTagline !== settings.defaultPlatformTagline;

  const resetButtons = (customName || customTagline) && (
    <div className="flex flex-wrap gap-x-4 gap-y-2">
      {customName && (
        <button
          type="button"
          disabled={saving}
          onClick={() => void submit({ platformName: null }, (s) => `The platform is now called ${s.defaultPlatformName}`)}
          className={`${linkButton} inline-flex items-center gap-1.5 disabled:opacity-50`}
        >
          <RotateCcw className="w-3.5 h-3.5" /> Use the name {settings.defaultPlatformName}
        </button>
      )}
      {customTagline && (
        <button
          type="button"
          disabled={saving}
          onClick={() => void submit({ platformTagline: null }, () => 'Tagline back to the default')}
          className={`${linkButton} inline-flex items-center gap-1.5 disabled:opacity-50`}
        >
          <RotateCcw className="w-3.5 h-3.5" /> Use the tagline {settings.defaultPlatformTagline}
        </button>
      )}
    </div>
  );

  // What shoppers would see; an empty box shows the saved value
  const previewName = name || currentName;
  const previewTagline = tagline || currentTagline;

  return (
    <SettingsCard
      title="Name and tagline"
      description="Shown in the store header and footer, page titles, search results, emails and payment notes."
      icon={Store}
      footer={
        <CardFooter note={resetButtons || (changed ? 'Not saved yet.' : undefined)}>
          <button type="submit" form="branding-form" disabled={saving || !changed} className={primaryButton}>
            <Save className="w-4 h-4" /> {saving ? 'Saving…' : 'Save name and tagline'}
          </button>
        </CardFooter>
      }
    >
      <div className="grid gap-6 lg:grid-cols-2 lg:items-start">
        <form id="branding-form" onSubmit={save} noValidate className="space-y-5">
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
            hint={`Up to ${NAME_MAX} characters. The official store is renamed with it.`}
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
            hint={`Up to ${TAGLINE_MAX} characters. A short phrase under the name.`}
          />
          {errors.form && (
            <p role="alert" className="text-sm text-red-400">
              {errors.form}
            </p>
          )}
        </form>

        <figure className="min-w-0">
          <figcaption className="text-sm font-medium text-slate-300 mb-1.5">Preview</figcaption>
          <div className="overflow-hidden rounded-xl ring-1 ring-slate-700/60" aria-hidden="true">
            <div className="flex items-center gap-2 bg-slate-950/70 px-3 py-2">
              <span className="flex gap-1">
                <span className="h-2 w-2 rounded-full bg-slate-700" />
                <span className="h-2 w-2 rounded-full bg-slate-700" />
                <span className="h-2 w-2 rounded-full bg-slate-700" />
              </span>
              <span className="min-w-0 truncate rounded-md bg-slate-800 px-2.5 py-1 text-xs text-slate-300">
                {previewName} | {previewTagline}
              </span>
            </div>
            <div className="flex items-center gap-2.5 bg-white px-4 py-3.5">
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-blue-600 text-xl font-bold text-white shadow-lg shadow-blue-600/20">
                {previewName.charAt(0).toUpperCase()}
              </span>
              <span className="flex min-w-0 flex-col leading-none">
                <span className="truncate text-lg font-bold tracking-tight text-slate-900">{previewName}</span>
                <span className="mt-1 truncate text-[10px] font-medium uppercase tracking-wider text-slate-500">{previewTagline}</span>
              </span>
            </div>
          </div>
          <p className="mt-2 text-xs text-slate-500">The store header and the browser tab title.</p>
        </figure>
      </div>
    </SettingsCard>
  );
}
