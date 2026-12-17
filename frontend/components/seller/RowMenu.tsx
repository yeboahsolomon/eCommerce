"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { MoreVertical } from "lucide-react";
import { cn } from "@/lib/utils";

/** For the links and buttons inside a RowMenu. */
export const menuItemClass =
  "flex w-full items-center gap-3 px-4 py-3 text-left text-sm font-medium text-slate-800 hover:bg-slate-100 disabled:cursor-not-allowed disabled:opacity-40 sm:py-2.5";

/** Pixels needed below the button, for the menu and the phone's bottom bar. */
const ROOM = 270;

/** The less common actions of a row, behind a three-dot button. Choosing one closes it. */
export default function RowMenu({ label, children }: { label: string; children: ReactNode }) {
  const [place, setPlace] = useState<"above" | "below" | null>(null);
  const box = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!place) return;
    const onPointer = (e: PointerEvent) => {
      if (!box.current?.contains(e.target as Node)) setPlace(null);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      setPlace(null);
      button.current?.focus();
    };
    document.addEventListener("pointerdown", onPointer);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onPointer);
      document.removeEventListener("keydown", onKey);
    };
  }, [place]);

  const toggle = () => {
    const bottom = button.current?.getBoundingClientRect().bottom ?? 0;
    setPlace(place ? null : window.innerHeight - bottom < ROOM ? "above" : "below");
  };

  return (
    <div
      ref={box}
      className="relative"
      onBlur={(e) => {
        if (e.relatedTarget && !e.currentTarget.contains(e.relatedTarget)) setPlace(null);
      }}
    >
      <button ref={button} type="button" onClick={toggle} aria-expanded={!!place} aria-label={label} className="rounded-lg p-2.5 text-slate-600 hover:bg-slate-100 hover:text-slate-900">
        <MoreVertical className="h-5 w-5" />
      </button>
      {place && (
        <div
          onClick={() => setPlace(null)}
          className={cn("absolute right-0 z-20 w-56 overflow-hidden rounded-xl border border-slate-200 bg-white py-1 shadow-lg", place === "below" ? "top-full mt-1" : "bottom-full mb-1")}
        >
          {children}
        </div>
      )}
    </div>
  );
}
