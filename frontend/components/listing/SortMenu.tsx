"use client";

import { useEffect, useId, useRef, useState, type KeyboardEvent } from "react";
import { ArrowUpDown, Check, ChevronDown } from "lucide-react";
import { cn } from "@/lib/utils";

export interface SortOption<T extends string> {
  value: T;
  label: string;
}

const PHONE = "(max-width: 639px)";

/**
 * The order of a list of products. A sheet from the bottom on phones, with rows big enough
 * to tap; a small menu under the button on larger screens. Native selects are avoided
 * because their option list can't be sized for small screens.
 */
export default function SortMenu<T extends string>({
  options,
  value,
  onChange,
}: {
  options: SortOption<T>[];
  value: T;
  onChange: (value: T) => void;
}) {
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const rootRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const listRef = useRef<HTMLUListElement>(null);
  const id = useId();
  const current = options.find((o) => o.value === value) ?? options[0];

  const close = (focusButton = true) => {
    setOpen(false);
    if (focusButton) buttonRef.current?.focus();
  };
  const choose = (option: SortOption<T>) => {
    close();
    if (option.value !== value) onChange(option.value);
  };
  const openMenu = () => {
    setActive(Math.max(0, options.findIndex((o) => o.value === value)));
    setOpen(true);
  };

  useEffect(() => {
    if (!open) return;
    listRef.current?.focus();
    const onPointer = (e: PointerEvent) => {
      if (!rootRef.current?.contains(e.target as Node)) setOpen(false);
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
  }, [open]);

  const onListKey = (e: KeyboardEvent) => {
    const last = options.length - 1;
    const moves: Record<string, number> = { ArrowDown: Math.min(active + 1, last), ArrowUp: Math.max(active - 1, 0), Home: 0, End: last };
    if (e.key in moves) {
      e.preventDefault();
      setActive(moves[e.key]);
    } else if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      choose(options[active]);
    } else if (e.key === "Escape" || e.key === "Tab") {
      if (e.key === "Escape") e.preventDefault();
      close(e.key === "Escape");
    }
  };

  return (
    <div ref={rootRef} className="relative min-w-0">
      <button
        ref={buttonRef}
        type="button"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={open ? `${id}-list` : undefined}
        onClick={() => (open ? close(false) : openMenu())}
        onKeyDown={(e) => {
          if (!open && (e.key === "ArrowDown" || e.key === "ArrowUp")) {
            e.preventDefault();
            openMenu();
          }
        }}
        className="inline-flex h-10 max-w-full items-center gap-2 rounded-lg border border-slate-200 bg-white px-3 text-sm font-medium text-slate-800 outline-none hover:bg-slate-50 focus-visible:border-blue-500 focus-visible:ring-2 focus-visible:ring-blue-100"
      >
        <ArrowUpDown className="h-4 w-4 shrink-0 text-slate-500" aria-hidden="true" />
        <span className="truncate">
          <span className="sr-only">Sort by: </span>
          <span className="hidden text-slate-500 sm:inline">Sort: </span>
          {current.label}
        </span>
        <ChevronDown className={cn("h-4 w-4 shrink-0 text-slate-500 transition-transform", open && "rotate-180")} aria-hidden="true" />
      </button>

      {open && (
        <>
          <div aria-hidden="true" className="fixed inset-0 z-[60] bg-black/40 sm:hidden" />
          <div
            className={cn(
              "z-[61] bg-white",
              // Phones: a sheet along the bottom of the screen, above the tab bar
              "fixed inset-x-0 bottom-0 rounded-t-2xl pb-[max(0.5rem,env(safe-area-inset-bottom))] shadow-2xl",
              // Larger screens: a menu under the button
              "sm:absolute sm:inset-x-auto sm:bottom-auto sm:right-0 sm:top-full sm:mt-2 sm:w-60 sm:rounded-xl sm:border sm:border-slate-200 sm:pb-0 sm:shadow-lg",
            )}
          >
            <div className="flex items-center justify-between border-b border-slate-100 px-5 py-3 sm:hidden">
              <p className="font-semibold text-slate-900">Sort by</p>
              <button type="button" onClick={() => close()} className="-mr-2 h-10 rounded-lg px-3 text-sm font-medium text-blue-600">
                Done
              </button>
            </div>
            <ul
              ref={listRef}
              id={`${id}-list`}
              role="listbox"
              tabIndex={-1}
              aria-label="Sort by"
              aria-activedescendant={`${id}-${active}`}
              onKeyDown={onListKey}
              className="max-h-[60vh] overflow-y-auto py-1 outline-none"
            >
              {options.map((option, i) => {
                const selected = option.value === value;
                return (
                  <li
                    key={option.value}
                    id={`${id}-${i}`}
                    role="option"
                    aria-selected={selected}
                    onClick={() => choose(option)}
                    onPointerMove={() => setActive(i)}
                    className={cn(
                      "flex min-h-12 cursor-pointer items-center justify-between gap-3 px-5 text-base sm:min-h-10 sm:px-4 sm:text-sm",
                      i === active ? "bg-slate-100" : "bg-white",
                      selected ? "font-semibold text-blue-700" : "text-slate-700",
                    )}
                  >
                    {option.label}
                    {selected && <Check className="h-4 w-4 shrink-0" aria-hidden="true" />}
                  </li>
                );
              })}
            </ul>
          </div>
        </>
      )}
    </div>
  );
}
