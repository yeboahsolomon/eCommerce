'use client';

import { useState, type FormEvent } from 'react';
import { useRouter } from 'next/navigation';
import { useQueryClient } from '@tanstack/react-query';
import { RotateCcw, Save, Store } from 'lucide-react';
import { toast } from 'sonner';
import { api } from '@/lib/api';
import type { PlatformSettings } from '@/types/admin';
import { Field, SettingsCard, primaryButton, secondaryButton } from './ui';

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

  return (
    <SettingsCard title="Name and tagline" icon={Store}>
      <form onSubmit={save} noValidate className="space-y-5 max-w-md">
        <div>
          <Field
            id="platform-name"
            label="Name"
            maxLength={NAME_MAX}
            required
            autoComplete="off"
            value={nameValue}
            aria-invalid={!!errors.name}
            onChange={(e) => {
              setNameValue(e.target.value);
              setErrors((x) => ({ ...x, name: undefined, form: undefined }));
            }}
            hint="Shown in the header and footer, page titles, search results, emails and payment notes. The official store is renamed with it."
          />
          {errors.name && (
            <p role="alert" className="text-sm text-red-400 mt-2">
              {errors.name}
            </p>
          )}
        </div>
        <div>
          <Field
            id="platform-tagline"
            label="Tagline"
            maxLength={TAGLINE_MAX}
            required
            autoComplete="off"
            value={taglineValue}
            aria-invalid={!!errors.tagline}
            onChange={(e) => {
              setTaglineValue(e.target.value);
              setErrors((x) => ({ ...x, tagline: undefined, form: undefined }));
            }}
            hint="A short phrase shown under the name in the header, footer and sign-in pages, and in the home page title."
          />
          {errors.tagline && (
            <p role="alert" className="text-sm text-red-400 mt-2">
              {errors.tagline}
            </p>
          )}
        </div>
        {errors.form && (
          <p role="alert" className="text-sm text-red-400">
            {errors.form}
          </p>
        )}
        <div className="flex flex-wrap gap-3">
          <button type="submit" disabled={saving || !changed} className={primaryButton}>
            <Save className="w-4 h-4" /> {saving ? 'Saving…' : 'Save'}
          </button>
          {customName && (
            <button
              type="button"
              disabled={saving}
              onClick={() => void submit({ platformName: null }, (s) => `The platform is now called ${s.defaultPlatformName}`)}
              className={secondaryButton}
            >
              <RotateCcw className="w-4 h-4" /> Use the name {settings.defaultPlatformName}
            </button>
          )}
          {customTagline && (
            <button
              type="button"
              disabled={saving}
              onClick={() => void submit({ platformTagline: null }, () => 'Tagline back to the default')}
              className={secondaryButton}
            >
              <RotateCcw className="w-4 h-4" /> Use the tagline {settings.defaultPlatformTagline}
            </button>
          )}
        </div>
      </form>
    </SettingsCard>
  );
}
