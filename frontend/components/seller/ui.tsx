import { useEffect, useRef, type ReactNode } from "react";
import { Loader2, X, type LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";

export const buttonPrimary =
  "inline-flex items-center justify-center gap-2 rounded-lg bg-blue-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-blue-700 transition disabled:opacity-50 disabled:cursor-not-allowed";
export const buttonSecondary =
  "inline-flex items-center justify-center gap-2 rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 transition disabled:opacity-50";

export function Card({ title, description, children, className }: { title: string; description?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <section className={cn(panelClass, "p-5 sm:p-6", className)}>
      <h2 className="text-base font-semibold text-slate-900">{title}</h2>
      {description && <p className="mt-1 text-sm text-slate-600">{description}</p>}
      <div className="mt-5">{children}</div>
    </section>
  );
}

export const buttonDanger =
  "inline-flex items-center justify-center gap-2 rounded-lg bg-red-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-red-700 transition disabled:opacity-50 disabled:cursor-not-allowed";
/** White box most dashboard content sits in. */
export const panelClass = "rounded-xl border border-slate-200 bg-white";

export function PageHeader({ title, description, actions }: { title: string; description?: ReactNode; actions?: ReactNode }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
      <h1 className="min-w-0 break-words text-2xl font-bold tracking-tight text-slate-900">{title}</h1>
      {actions}
      {description && <p className="basis-full text-sm text-slate-600">{description}</p>}
    </div>
  );
}

const TONES = {
  neutral: "bg-slate-100 text-slate-700",
  blue: "bg-blue-100 text-blue-800",
  amber: "bg-amber-100 text-amber-900",
  green: "bg-green-100 text-green-800",
  red: "bg-red-100 text-red-800",
};
export type Tone = keyof typeof TONES;

export function Badge({ tone = "neutral", children }: { tone?: Tone; children: ReactNode }) {
  return <span className={cn("inline-block whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-medium", TONES[tone])}>{children}</span>;
}

/** Tabs that don't fit a phone scroll sideways, to the edge of the screen, and fade out where there are more. */
export const tabStripClass =
  "relative -mx-4 flex gap-1 overflow-x-auto border-b border-slate-200 px-4 [scrollbar-width:none] sm:-mx-6 sm:px-6 md:mx-0 md:px-0 max-md:pr-12 max-md:[mask-image:linear-gradient(to_right,black_calc(100%-3rem),transparent)]";

/** A row of choices that narrow a list. */
export function FilterTabs<F extends string>({ options, value, onChange, label = "Show" }: {
  /** `count`: how many things wait there */
  options: { value: F; label: string; count?: number }[];
  value: F;
  onChange: (value: F) => void;
  label?: string;
}) {
  const strip = useRef<HTMLDivElement>(null);
  // Arriving through a link, the chosen tab may be past the edge of a phone.
  useEffect(() => {
    const chosen = strip.current?.querySelector<HTMLElement>("[aria-pressed=true]");
    if (chosen) strip.current?.scrollTo({ left: chosen.offsetLeft - 64 });
  }, [value]);

  return (
    <div ref={strip} role="group" aria-label={label} className={tabStripClass}>
      {options.map((option) => (
        <button
          key={option.value}
          type="button"
          aria-pressed={value === option.value}
          onClick={() => onChange(option.value)}
          className={cn(
            "-mb-px whitespace-nowrap border-b-2 px-3 py-2.5 text-sm font-medium transition-colors",
            value === option.value ? "border-blue-600 text-blue-700" : "border-transparent text-slate-600 hover:text-slate-900",
          )}
        >
          {option.label}
          {!!option.count && <span className="ml-1.5 rounded-full bg-amber-400 px-1.5 py-0.5 text-xs font-bold text-blue-950">{option.count}</span>}
        </button>
      ))}
    </div>
  );
}

export function Loading() {
  return (
    <div role="status" className="flex justify-center py-20">
      <Loader2 className="h-8 w-8 animate-spin text-blue-600" />
      <span className="sr-only">Loading</span>
    </div>
  );
}

/** Grey rows in the shape of a list, so the page doesn't jump when it arrives. */
export function ListLoading() {
  return (
    <div role="status" className={cn(panelClass, "divide-y divide-slate-200")}>
      {[0, 1, 2, 3].map((row) => (
        <div key={row} className="flex animate-pulse items-center gap-4 px-4 py-5 motion-reduce:animate-none sm:px-5">
          <span className="h-12 w-12 shrink-0 rounded-lg bg-slate-200" />
          <span className="flex-1 space-y-2.5">
            <span className="block h-4 w-2/5 rounded bg-slate-200" />
            <span className="block h-3.5 w-3/5 rounded bg-slate-100" />
          </span>
        </div>
      ))}
      <span className="sr-only">Loading</span>
    </div>
  );
}

export function EmptyState({ icon: Icon, title, children, action }: { icon: LucideIcon; title: string; children?: ReactNode; action?: ReactNode }) {
  return (
    <div className={cn(panelClass, "px-6 py-14 text-center")}>
      <Icon className="mx-auto h-9 w-9 text-slate-400" aria-hidden="true" />
      <p className="mt-3 font-semibold text-slate-900">{title}</p>
      {children && <p className="mx-auto mt-1 max-w-md text-sm text-slate-600">{children}</p>}
      {action && <div className="mt-5">{action}</div>}
    </div>
  );
}

export function LoadError({ what, onRetry }: { what: string; onRetry: () => void }) {
  return (
    <div role="alert" className={cn(panelClass, "px-6 py-12 text-center")}>
      <p className="font-semibold text-slate-900">We couldn&apos;t load {what}</p>
      <p className="mt-1 text-sm text-slate-600">Check your connection, then try again.</p>
      <button type="button" onClick={onRetry} className={cn(buttonSecondary, "mt-4")}>Try again</button>
    </div>
  );
}

/** A window over the page; on a phone it sits at the bottom, near the thumb. The browser keeps the keyboard inside it, and Escape closes it. */
export function Dialog({ title, onClose, busy = false, children }: { title: string; onClose: () => void; busy?: boolean; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = ref.current;
    dialog?.showModal();
    return () => dialog?.close();
  }, []);

  return (
    <dialog
      ref={ref}
      aria-label={title}
      onCancel={(e) => {
        e.preventDefault();
        if (!busy) onClose();
      }}
      onMouseDown={(e) => e.target === ref.current && !busy && onClose()}
      className="m-auto max-h-[90dvh] w-[calc(100%-2rem)] max-w-lg overflow-y-auto rounded-2xl bg-white p-0 text-slate-900 shadow-xl backdrop:bg-slate-900/50 max-sm:mb-0 max-sm:w-full max-sm:max-w-none max-sm:rounded-b-none max-sm:pb-[env(safe-area-inset-bottom)]"
    >
      <div className="p-5 sm:p-6">
        <div className="mb-4 flex items-start justify-between gap-4">
          <h2 className="text-lg font-bold">{title}</h2>
          <button type="button" onClick={onClose} disabled={busy} aria-label="Close" className="-m-2 rounded-lg p-2 text-slate-500 hover:bg-slate-100 disabled:opacity-50">
            <X className="h-5 w-5" />
          </button>
        </div>
        {children}
      </div>
    </dialog>
  );
}

/** Asks before something that can't be undone. `error` keeps the question open when it failed. */
export function ConfirmBox({ title, children, confirmText, danger, busy, error, onConfirm, onClose }: {
  title: string;
  children: ReactNode;
  confirmText: string;
  danger?: boolean;
  busy: boolean;
  error?: string | null;
  onConfirm: () => void;
  onClose: () => void;
}) {
  return (
    <Dialog title={title} onClose={onClose} busy={busy}>
      <div className="text-sm text-slate-600">{children}</div>
      <FormError>{error}</FormError>
      <DialogButtons>
        <button type="button" onClick={onClose} disabled={busy} className={buttonSecondary}>Go back</button>
        <button type="button" onClick={onConfirm} disabled={busy} className={danger ? buttonDanger : buttonPrimary}>
          {busy && <Loader2 className="h-4 w-4 animate-spin" />}
          {confirmText}
        </button>
      </DialogButtons>
    </Dialog>
  );
}

export const DialogButtons = ({ children }: { children: ReactNode }) => <div className="mt-6 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">{children}</div>;

export const FormError = ({ children }: { children?: ReactNode }) =>
  children ? <p role="alert" className="mt-4 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-800">{children}</p> : null;

/** Holds a form's save button in view: on a phone right on top of the bottom bar, elsewhere floating. */
export const stickyBarClass =
  "sticky bottom-[calc(4rem+env(safe-area-inset-bottom))] z-20 -mx-4 border-t border-slate-200 bg-white px-4 py-3 shadow-lg sm:-mx-6 sm:px-6 md:bottom-4 md:mx-0 md:rounded-xl md:border md:px-4";

/** Appears once something changed, and stays in view until it's saved or undone. */
export function SaveBar({ dirty, saving, onReset }: { dirty: boolean; saving: boolean; onReset: () => void }) {
  useEffect(() => {
    if (!dirty) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);

  if (!dirty) return null;
  return (
    <div className={cn(stickyBarClass, "flex flex-wrap items-center justify-between gap-3")}>
      <p className="text-sm font-medium text-slate-700">You have unsaved changes</p>
      <div className="flex gap-2">
        <button type="button" onClick={onReset} disabled={saving} className={buttonSecondary}>Undo</button>
        <button type="submit" disabled={saving} className={buttonPrimary}>
          {saving && <Loader2 className="h-4 w-4 animate-spin" />}
          Save
        </button>
      </div>
    </div>
  );
}

export function Switch({ label, description, checked, onChange, disabled }: {
  label: string;
  description?: ReactNode;
  checked: boolean;
  onChange: (checked: boolean) => void;
  disabled?: boolean;
}) {
  return (
    <label className={cn("relative flex items-start justify-between gap-4", disabled ? "opacity-60" : "cursor-pointer")}>
      <span>
        <span className="block text-sm font-medium text-slate-900">{label}</span>
        {description && <span className="mt-0.5 block text-sm text-slate-500">{description}</span>}
      </span>
      <input type="checkbox" role="switch" checked={checked} disabled={disabled} onChange={(e) => onChange(e.target.checked)} className="peer sr-only" />
      <span
        aria-hidden
        className="relative mt-0.5 h-6 w-11 shrink-0 rounded-full bg-slate-300 transition peer-checked:bg-blue-600 peer-focus-visible:ring-2 peer-focus-visible:ring-blue-500 peer-focus-visible:ring-offset-2 after:absolute after:left-0.5 after:top-0.5 after:h-5 after:w-5 after:rounded-full after:bg-white after:shadow after:transition-transform peer-checked:after:translate-x-5"
      />
    </label>
  );
}

const field =
  "w-full rounded-md border border-slate-300 bg-white px-3 text-base placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent transition sm:text-sm";
export const selectClass = cn(field, "h-10");
export const textareaClass = cn(field, "py-2 resize-y");
export const labelClass = "text-sm font-medium leading-none";
