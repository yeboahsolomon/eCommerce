"use client";

import { useMemo, useSyncExternalStore } from "react";
import { toast } from "sonner";

// Kept in this browser only, so it works without an account.
const KEY = "compare-products";
const CHANGED = "compare-products-changed";
export const MAX_COMPARE = 4;

/** Enough to show the product in the bar; the compare page loads the rest fresh. */
export interface ComparedProduct {
  id: string;
  name: string;
  image: string | null;
}

function read(): string {
  try {
    return localStorage.getItem(KEY) || "[]";
  } catch {
    return "[]";
  }
}

function parse(raw: string): ComparedProduct[] {
  try {
    const list: unknown = JSON.parse(raw);
    return Array.isArray(list)
      ? (list as ComparedProduct[]).filter((p) => p && typeof p.id === "string").slice(0, MAX_COMPARE)
      : [];
  } catch {
    return [];
  }
}

function write(list: ComparedProduct[]) {
  try {
    localStorage.setItem(KEY, JSON.stringify(list));
    window.dispatchEvent(new Event(CHANGED));
  } catch {
    toast.error("Your browser is blocking storage, so products can't be compared");
  }
}

export const removeFromCompare = (id: string) => write(parse(read()).filter((p) => p.id !== id));
export const clearCompare = () => write([]);

export function toggleCompare({ id, name, image }: ComparedProduct) {
  const list = parse(read());
  if (list.some((p) => p.id === id)) return removeFromCompare(id);
  if (list.length >= MAX_COMPARE) {
    toast.error(`You can compare up to ${MAX_COMPARE} products. Remove one first.`);
    return;
  }
  write([...list, { id, name, image }]);
}

const subscribe = (onChange: () => void) => {
  window.addEventListener(CHANGED, onChange);
  window.addEventListener("storage", onChange);
  return () => {
    window.removeEventListener(CHANGED, onChange);
    window.removeEventListener("storage", onChange);
  };
};

export function useCompare(): ComparedProduct[] {
  const raw = useSyncExternalStore(subscribe, read, () => "[]");
  return useMemo(() => parse(raw), [raw]);
}
