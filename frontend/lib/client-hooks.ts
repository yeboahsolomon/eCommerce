"use client";

import { useSyncExternalStore } from "react";

const noopSubscribe = () => () => {};

/**
 * True in the browser, false during server rendering and hydration.
 * Use it to render client-only content without a hydration mismatch
 * (instead of a `mounted` flag set in an effect).
 */
export function useIsClient(): boolean {
  return useSyncExternalStore(noopSubscribe, () => true, () => false);
}

/**
 * Current time in ms, refreshed every `intervalMs`. Null during server
 * rendering and hydration, so time-dependent text never mismatches.
 * The value is rounded to the interval so React sees a stable snapshot.
 */
export function useNow(intervalMs = 1000): number | null {
  return useSyncExternalStore(
    (onChange) => {
      const id = setInterval(onChange, intervalMs);
      return () => clearInterval(id);
    },
    () => Math.floor(Date.now() / intervalMs) * intervalMs,
    () => null
  );
}
