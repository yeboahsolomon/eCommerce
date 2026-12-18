"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";

/**
 * Builds its content only when the shopper scrolls near it. Long pages (the home page has
 * about 80 product cards) then arrive smaller and start faster on slow phones. Until then
 * a box of about the same height holds the place, so nothing below it jumps.
 */
export default function WhenVisible({ children, minHeight, margin = "800px" }: { children: ReactNode; minHeight: number; margin?: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const [shown, setShown] = useState(false);

  useEffect(() => {
    const box = ref.current;
    if (!box || shown) return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          setShown(true);
          observer.disconnect();
        }
      },
      { rootMargin: `${margin} 0px` },
    );
    observer.observe(box);
    return () => observer.disconnect();
  }, [shown, margin]);

  return shown ? <>{children}</> : <div ref={ref} style={{ minHeight }} aria-hidden="true" />;
}
