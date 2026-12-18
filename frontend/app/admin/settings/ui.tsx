import type { InputHTMLAttributes, ReactNode } from 'react';
import { Loader2 } from 'lucide-react';

/*
 * The settings page's building blocks.
 *
 *   SettingsPanel  one group of related settings on a single surface, with a heading
 *   SettingRow     one setting: what it is on the left, its control on the right
 *                  (stacked on phones)
 *   SaveBar        appears in a row once something in it changed: discard or save
 *   FormActions    Cancel and submit, for forms opened on purpose (password, profile)
 */

const focusRing =
  'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-400 focus-visible:ring-offset-2 focus-visible:ring-offset-[#0B0F19]';

export const inputClass =
  'w-full bg-slate-950/60 border border-slate-700/80 rounded-lg px-3.5 py-2.5 text-base sm:text-sm text-white placeholder:text-slate-600 focus:outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-500/30 disabled:opacity-50 aria-[invalid=true]:border-red-500/70 transition-colors';

const button = `inline-flex min-h-10 items-center justify-center gap-2 px-4 py-2 text-sm font-medium rounded-lg transition-colors disabled:opacity-50 disabled:cursor-not-allowed ${focusRing}`;
export const primaryButton = `${button} bg-blue-600 hover:bg-blue-500 text-white disabled:hover:bg-blue-600`;
export const secondaryButton = `${button} bg-slate-800 hover:bg-slate-700 border border-slate-700 text-white`;
export const ghostButton = `${button} text-slate-300 hover:text-white hover:bg-slate-800`;
export const dangerButton = `${button} bg-red-600 hover:bg-red-500 text-white`;
export const dangerOutlineButton = `${button} border border-red-500/40 text-red-300 hover:bg-red-500/10 hover:text-red-200`;
export const linkButton = `text-sm font-medium text-blue-400 hover:text-blue-300 rounded ${focusRing}`;

export function SettingsPanel({
  id,
  title,
  description,
  action,
  tone = 'default',
  children,
}: {
  id: string;
  title: string;
  description?: ReactNode;
  /** A button for the whole group, beside the heading */
  action?: ReactNode;
  tone?: 'default' | 'danger';
  children: ReactNode;
}) {
  return (
    <section id={id} aria-labelledby={`${id}-title`} className="scroll-mt-24">
      <div className="mb-3 flex flex-wrap items-end justify-between gap-x-4 gap-y-2 px-1">
        <div className="min-w-0">
          <h2 id={`${id}-title`} className={`text-base font-semibold ${tone === 'danger' ? 'text-red-300' : 'text-white'}`}>
            {title}
          </h2>
          {description && <p className="mt-0.5 text-sm text-slate-400">{description}</p>}
        </div>
        {action}
      </div>
      <div
        className={`divide-y rounded-2xl border ${
          tone === 'danger'
            ? 'divide-red-500/15 border-red-500/30 bg-red-950/10'
            : 'divide-slate-800 border-slate-800 bg-slate-900/50'
        }`}
      >
        {children}
      </div>
    </section>
  );
}

export function SettingRow({
  id,
  title,
  description,
  children,
}: {
  id: string;
  title: string;
  description?: ReactNode;
  children: ReactNode;
}) {
  return (
    <div
      id={id}
      role="group"
      aria-labelledby={`${id}-title`}
      className="grid scroll-mt-24 gap-4 px-5 py-6 sm:px-6 md:grid-cols-[minmax(0,15rem)_minmax(0,1fr)] md:gap-10"
    >
      <div>
        <h3 id={`${id}-title`} className="text-sm font-semibold text-white">
          {title}
        </h3>
        {description && <div className="mt-1 text-sm leading-relaxed text-slate-400">{description}</div>}
      </div>
      <div className="min-w-0">{children}</div>
    </div>
  );
}

/** Shown once a row has changes: discard them, or save (submits the form `form`). */
export function SaveBar({
  dirty,
  saving,
  form,
  onDiscard,
  label = 'Save',
  disabled = false,
}: {
  dirty: boolean;
  saving: boolean;
  form: string;
  onDiscard: () => void;
  label?: string;
  /** Changed, but not valid yet */
  disabled?: boolean;
}) {
  if (!dirty && !saving) return null;
  return (
    <div className="mt-5 flex flex-col gap-3 rounded-xl border border-blue-500/25 bg-blue-500/[0.06] px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
      <p className="text-sm text-blue-100" role="status">
        {saving ? 'Saving…' : 'You have unsaved changes.'}
      </p>
      <div className="flex gap-2 [&>*]:flex-1 sm:[&>*]:flex-none">
        <button type="button" onClick={onDiscard} disabled={saving} className={ghostButton}>
          Discard
        </button>
        <button type="submit" form={form} disabled={saving || disabled} className={primaryButton}>
          {saving && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
          {label}
        </button>
      </div>
    </div>
  );
}

/** Cancel and submit, for a form the admin opened (password, profile, sample data). */
export function FormActions({
  form,
  saving,
  onCancel,
  label,
  disabled = false,
  tone = 'default',
}: {
  form: string;
  saving: boolean;
  onCancel: () => void;
  label: string;
  disabled?: boolean;
  tone?: 'default' | 'danger';
}) {
  return (
    <div className="mt-5 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
      <button type="button" onClick={onCancel} disabled={saving} className={ghostButton}>
        Cancel
      </button>
      <button type="submit" form={form} disabled={saving || disabled} className={tone === 'danger' ? dangerButton : primaryButton}>
        {saving && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
        {label}
      </button>
    </div>
  );
}

/** A small label for the state a setting is in. */
export function StatusPill({ tone, children }: { tone: 'on' | 'off' | 'warn'; children: ReactNode }) {
  const styles = {
    on: 'bg-emerald-500/10 text-emerald-300 ring-emerald-500/25',
    off: 'bg-slate-500/10 text-slate-300 ring-slate-500/25',
    warn: 'bg-amber-500/10 text-amber-300 ring-amber-500/25',
  }[tone];
  const dot = { on: 'bg-emerald-400', off: 'bg-slate-400', warn: 'bg-amber-400' }[tone];
  return (
    <span className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-medium ring-1 ring-inset ${styles}`}>
      <span className={`h-1.5 w-1.5 rounded-full ${dot}`} aria-hidden="true" />
      {children}
    </span>
  );
}

export function Field({
  id,
  label,
  hint,
  error,
  prefix,
  suffix,
  ...input
}: {
  id: string;
  label: string;
  hint?: ReactNode;
  error?: string;
  /** Shown inside the box before the value, such as ₵ */
  prefix?: string;
  /** Shown inside the box after the value, such as % */
  suffix?: string;
} & Omit<InputHTMLAttributes<HTMLInputElement>, 'prefix'>) {
  const describedBy = [hint && `${id}-hint`, error && `${id}-error`].filter(Boolean).join(' ') || undefined;
  return (
    <div>
      <label htmlFor={id} className="mb-1.5 block text-sm font-medium text-slate-300">
        {label}
      </label>
      <div className="relative">
        {prefix && (
          <span className="pointer-events-none absolute inset-y-0 left-3.5 flex items-center text-sm text-slate-500" aria-hidden="true">
            {prefix}
          </span>
        )}
        <input
          id={id}
          aria-describedby={describedBy}
          aria-invalid={error ? true : undefined}
          className={`${inputClass} ${prefix ? 'pl-8' : ''} ${suffix ? 'pr-9' : ''}`}
          {...input}
        />
        {suffix && (
          <span className="pointer-events-none absolute inset-y-0 right-3.5 flex items-center text-sm text-slate-500" aria-hidden="true">
            {suffix}
          </span>
        )}
      </div>
      {error && (
        <p id={`${id}-error`} role="alert" className="mt-2 text-sm text-red-400">
          {error}
        </p>
      )}
      {hint && (
        <p id={`${id}-hint`} className="mt-1.5 text-xs text-slate-500">
          {hint}
        </p>
      )}
    </div>
  );
}

/** An on/off switch with its label beside it. */
export function Switch({
  id,
  checked,
  onChange,
  label,
  hint,
}: {
  id: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
  label: string;
  hint?: string;
}) {
  return (
    <div className="flex items-start justify-between gap-4">
      <div>
        <p id={`${id}-label`} className="text-sm font-medium text-slate-200">
          {label}
        </p>
        {hint && (
          <p id={`${id}-hint`} className="mt-0.5 text-xs text-slate-500">
            {hint}
          </p>
        )}
      </div>
      <button
        id={id}
        type="button"
        role="switch"
        aria-checked={checked}
        aria-labelledby={`${id}-label`}
        aria-describedby={hint ? `${id}-hint` : undefined}
        onClick={() => onChange(!checked)}
        className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors ${focusRing} ${
          checked ? 'bg-emerald-500' : 'bg-slate-700'
        }`}
      >
        <span
          className={`inline-block h-5 w-5 rounded-full bg-white shadow transition-transform motion-reduce:transition-none ${
            checked ? 'translate-x-5' : 'translate-x-0.5'
          }`}
        />
      </button>
    </div>
  );
}
