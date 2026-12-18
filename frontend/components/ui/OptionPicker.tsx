"use client";

import { forwardRef, useEffect, useId, useImperativeHandle, useRef, useState, type KeyboardEvent } from "react";
import { Check, ChevronDown, X } from "lucide-react";
import { cn } from "@/lib/utils";

const PHONE = "(max-width: 639px)";

/** A choice whose shown text differs from its value, or plain text that is both. */
export type PickerOption = string | { value: string; label: string };

interface OptionPickerProps {
  label: string;
  options: readonly PickerOption[];
  value: string;
  onChange: (value: string) => void;
  onBlur?: () => void;
  placeholder?: string;
  error?: string;
  name?: string;
  /** A first choice meaning "none", such as "All regions" in a filter. Its value is "". */
  emptyLabel?: string;
  /** Keep the label for screen readers only, as in a toolbar of filters. */
  hideLabel?: boolean;
  className?: string;
  buttonClassName?: string;
  labelClassName?: string;
}

/**
 * A form field for picking one of a list. Opens as a sheet from the bottom on phones, with
 * rows big enough to tap, and as a list under the field on larger screens. Used in place of
 * a native select, whose option list can't be sized for small screens and whose 14px text
 * makes an iPhone zoom the page in.
 */
const OptionPicker = forwardRef<HTMLButtonElement, OptionPickerProps>(function OptionPicker(
  { label, options, value, onChange, onBlur, placeholder = "Select", error, name, emptyLabel, hideLabel, className, buttonClassName, labelClassName },
  ref,
) {
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const rootRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const listRef = useRef<HTMLUListElement>(null);
  const id = useId();
  const items = [
    ...(emptyLabel === undefined ? [] : [{ value: "", label: emptyLabel }]),
    ...options.map((o) => (typeof o === "string" ? { value: o, label: o } : o)),
  ];
  const current = items.find((item) => item.value === value);
  // The form focuses the field when it fails validation
  useImperativeHandle(ref, () => buttonRef.current as HTMLButtonElement);

  const close = (focusButton = true) => {
    setOpen(false);
    onBlur?.();
    if (focusButton) buttonRef.current?.focus();
  };
  const choose = (option: string) => {
    if (option !== value) onChange(option);
    close();
  };
  const openList = () => {
    setActive(Math.max(0, items.findIndex((item) => item.value === value)));
    setOpen(true);
  };

  useEffect(() => {
    if (!open) return;
    listRef.current?.focus({ preventScroll: true });
    const onPointer = (e: PointerEvent) => {
      if (!rootRef.current?.contains(e.target as Node)) {
        setOpen(false);
        onBlur?.();
      }
    };
    document.addEventListener("pointerdown", onPointer);
    // The sheet covers the page on phones: the page behind it must not scroll
    const phone = window.matchMedia(PHONE).matches;
    const prev = document.body.style.overflow;
    if (phone) document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("pointerdown", onPointer);
      if (phone) document.body.style.overflow = prev;
    };
  }, [open, onBlur]);

  // Keep the highlighted row in view, also when the list first opens on the chosen value.
  // Only the list scrolls: scrollIntoView would move the page as well.
  useEffect(() => {
    const list = listRef.current;
    const row = open ? document.getElementById(`${id}-${active}`) : null;
    if (!list || !row) return;
    const r = row.getBoundingClientRect();
    const l = list.getBoundingClientRect();
    if (r.top < l.top) list.scrollTop -= l.top - r.top;
    else if (r.bottom > l.bottom) list.scrollTop += r.bottom - l.bottom;
  }, [open, active, id]);

  const onListKey = (e: KeyboardEvent) => {
    const last = items.length - 1;
    const moves: Record<string, number> = { ArrowDown: Math.min(active + 1, last), ArrowUp: Math.max(active - 1, 0), Home: 0, End: last };
    if (e.key in moves) {
      e.preventDefault();
      setActive(moves[e.key]);
    } else if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      choose(items[active].value);
    } else if (e.key === "Escape" || e.key === "Tab") {
      if (e.key === "Escape") e.preventDefault();
      close(e.key === "Escape");
    }
  };

  return (
    <div ref={rootRef} className={cn("relative w-full", className)}>
      <span id={`${id}-label`} className={cn(hideLabel ? "sr-only" : "mb-2 block text-sm font-medium leading-none", labelClassName)}>
        {label}
      </span>
      <button
        ref={buttonRef}
        type="button"
        name={name}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={open ? `${id}-list` : undefined}
        aria-labelledby={`${id}-label ${id}-value`}
        aria-describedby={error ? `${id}-error` : undefined}
        onClick={() => (open ? close(false) : openList())}
        onKeyDown={(e) => {
          if (!open && (e.key === "ArrowDown" || e.key === "ArrowUp")) {
            e.preventDefault();
            openList();
          }
        }}
        className={cn(
          "flex h-10 w-full items-center justify-between gap-2 rounded-md border border-slate-300 bg-white px-3 text-left text-base outline-none transition sm:text-sm",
          "focus-visible:border-transparent focus-visible:ring-2 focus-visible:ring-blue-500",
          open && "border-transparent ring-2 ring-blue-500",
          error && "border-red-500 focus-visible:ring-red-500",
          buttonClassName,
        )}
      >
        <span id={`${id}-value`} className={cn("truncate", !current && "text-slate-400")}>
          {current?.label ?? (value || placeholder)}
        </span>
        <ChevronDown className={cn("h-4 w-4 shrink-0 text-slate-500 transition-transform", open && "rotate-180")} aria-hidden="true" />
      </button>

      {open && (
        <>
          <div aria-hidden="true" className="fixed inset-0 z-[60] bg-black/40 sm:hidden" />
          <div
            className={cn(
              "z-[61] bg-white",
              // Phones: a sheet along the bottom of the screen
              "fixed inset-x-0 bottom-0 flex max-h-[80dvh] flex-col rounded-t-2xl pb-[max(0.5rem,env(safe-area-inset-bottom))] shadow-2xl",
              // Larger screens: a list under the field, at least as wide as it
              "sm:absolute sm:left-0 sm:right-auto sm:w-max sm:min-w-full sm:max-w-[20rem] sm:bottom-auto sm:top-full sm:mt-1 sm:max-h-none sm:rounded-lg sm:border sm:border-slate-200 sm:pb-0 sm:shadow-lg",
            )}
          >
            <div className="flex shrink-0 items-center justify-between border-b border-slate-100 py-2 pl-5 pr-2 sm:hidden">
              <p className="font-semibold text-slate-900">{label}</p>
              <button type="button" onClick={() => close()} aria-label="Close" className="flex h-11 w-11 items-center justify-center rounded-full text-slate-500 hover:bg-slate-100">
                <X className="h-5 w-5" />
              </button>
            </div>
            <ul
              ref={listRef}
              id={`${id}-list`}
              role="listbox"
              tabIndex={-1}
              aria-labelledby={`${id}-label`}
              aria-activedescendant={`${id}-${active}`}
              onKeyDown={onListKey}
              className="min-h-0 flex-1 overflow-y-auto overscroll-contain py-1 outline-none sm:max-h-72 sm:flex-none"
            >
              {items.map((item, i) => {
                const selected = item.value === value;
                return (
                  <li
                    key={item.value || "-"}
                    id={`${id}-${i}`}
                    role="option"
                    aria-selected={selected}
                    onClick={() => choose(item.value)}
                    onPointerMove={() => setActive(i)}
                    className={cn(
                      "flex min-h-12 cursor-pointer items-center justify-between gap-3 px-5 text-base sm:min-h-10 sm:px-3 sm:text-sm",
                      i === active ? "bg-slate-100" : "bg-white",
                      selected ? "font-semibold text-blue-700" : "text-slate-700",
                    )}
                  >
                    {item.label}
                    {selected && <Check className="h-4 w-4 shrink-0" aria-hidden="true" />}
                  </li>
                );
              })}
            </ul>
          </div>
        </>
      )}

      {error && (
        <p id={`${id}-error`} role="alert" className="mt-2 text-xs font-medium text-red-600">
          {error}
        </p>
      )}
    </div>
  );
});

export default OptionPicker;
