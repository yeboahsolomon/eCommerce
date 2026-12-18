import type { InputHTMLAttributes, ReactNode } from 'react';
import type { LucideIcon } from 'lucide-react';

export const inputClass =
  'w-full bg-slate-900/80 border border-slate-700 rounded-lg px-3.5 py-2.5 text-base sm:text-sm text-white placeholder:text-slate-600 focus:outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-500/30 aria-[invalid=true]:border-red-500/70 transition-colors';

export const primaryButton =
  'inline-flex min-h-10 items-center justify-center gap-2 px-4 py-2 bg-blue-600 hover:bg-blue-500 text-white text-sm font-medium rounded-lg transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-400 focus-visible:ring-offset-2 focus-visible:ring-offset-slate-800 disabled:opacity-50 disabled:cursor-not-allowed disabled:hover:bg-blue-600';
export const secondaryButton =
  'inline-flex min-h-10 items-center justify-center gap-2 px-4 py-2 bg-slate-700/70 hover:bg-slate-700 border border-slate-600/60 text-white text-sm font-medium rounded-lg transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-400 focus-visible:ring-offset-2 focus-visible:ring-offset-slate-800 disabled:opacity-50 disabled:cursor-not-allowed';
export const dangerButton =
  'inline-flex min-h-10 items-center justify-center gap-2 px-4 py-2 bg-red-600 hover:bg-red-500 text-white text-sm font-medium rounded-lg transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-400 focus-visible:ring-offset-2 focus-visible:ring-offset-slate-800 disabled:opacity-50 disabled:cursor-not-allowed';
export const linkButton = 'text-sm font-medium text-blue-400 hover:text-blue-300 rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-400';

/** One group of cards on the settings page, a target of the section menu. */
export function SettingsSection({
  id,
  title,
  description,
  children,
}: {
  id: string;
  title: string;
  description: string;
  children: ReactNode;
}) {
  return (
    <section id={id} aria-labelledby={`${id}-title`} className="scroll-mt-36 lg:scroll-mt-24">
      <div className="mb-4">
        <h2 id={`${id}-title`} className="text-lg font-semibold text-white">
          {title}
        </h2>
        <p className="text-sm text-slate-400 mt-0.5">{description}</p>
      </div>
      <div className="grid gap-5">{children}</div>
    </section>
  );
}

/**
 * A settings card: icon, title and a line on what it does; the content; and,
 * when given, a footer bar for the card's actions.
 */
export function SettingsCard({
  id,
  title,
  description,
  icon: Icon,
  tone = 'default',
  action,
  footer,
  className = '',
  children,
}: {
  id?: string;
  title: string;
  description?: ReactNode;
  icon: LucideIcon;
  tone?: 'default' | 'danger';
  action?: ReactNode;
  footer?: ReactNode;
  className?: string;
  children: ReactNode;
}) {
  const tile =
    tone === 'danger'
      ? 'bg-red-500/10 text-red-400 ring-red-500/20'
      : 'bg-blue-500/10 text-blue-400 ring-blue-500/20';
  return (
    <div
      id={id}
      className={`flex flex-col rounded-2xl border border-slate-700/60 bg-slate-800/90 shadow-lg shadow-black/10 scroll-mt-36 lg:scroll-mt-24 ${className}`}
    >
      <div className="flex items-start justify-between gap-3 px-5 pt-5 sm:gap-4 sm:px-6 sm:pt-6">
        <div className="flex min-w-0 flex-1 items-start gap-3.5">
          <span className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ring-1 ring-inset ${tile}`}>
            <Icon className="h-5 w-5" aria-hidden="true" />
          </span>
          <div className="min-w-0">
            <h3 className="text-base font-semibold text-white leading-6">{title}</h3>
            {description && <p className="text-sm text-slate-400 mt-0.5">{description}</p>}
          </div>
        </div>
        {action && <div className="shrink-0">{action}</div>}
      </div>
      <div className="flex-1 px-5 py-5 sm:px-6">{children}</div>
      {footer && (
        <div className="flex flex-col-reverse gap-3 rounded-b-2xl border-t border-slate-700/60 bg-slate-900/40 px-5 py-4 sm:flex-row sm:items-center sm:justify-between sm:px-6">
          {footer}
        </div>
      )}
    </div>
  );
}

/** A footer's note on the left (below the buttons on a phone) and its buttons on the right. */
export function CardFooter({ note, children }: { note?: ReactNode; children: ReactNode }) {
  return (
    <>
      <div className="text-xs text-slate-500">{note}</div>
      <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end [&>*]:w-full sm:[&>*]:w-auto">{children}</div>
    </>
  );
}

export function Field({
  id,
  label,
  hint,
  error,
  ...input
}: { id: string; label: string; hint?: ReactNode; error?: string } & InputHTMLAttributes<HTMLInputElement>) {
  const describedBy = [hint && `${id}-hint`, error && `${id}-error`].filter(Boolean).join(' ') || undefined;
  return (
    <div>
      <label htmlFor={id} className="block text-sm font-medium text-slate-300 mb-1.5">
        {label}
      </label>
      <input id={id} aria-describedby={describedBy} aria-invalid={error ? true : undefined} className={inputClass} {...input} />
      {error && (
        <p id={`${id}-error`} role="alert" className="text-sm text-red-400 mt-2">
          {error}
        </p>
      )}
      {hint && (
        <p id={`${id}-hint`} className="text-xs text-slate-500 mt-1.5">
          {hint}
        </p>
      )}
    </div>
  );
}
