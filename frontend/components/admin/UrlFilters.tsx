"use client";

import { Fragment, Suspense, type ReactNode } from "react";
import { useSearchParams, type ReadonlyURLSearchParams } from "next/navigation";

/**
 * Lets a link open a list already filtered (/admin/orders?status=PENDING).
 * The page starts again whenever the address changes, so this also works
 * from a link clicked while that same page is open.
 */
export default function UrlFilters({ children }: { children: (params: ReadonlyURLSearchParams) => ReactNode }) {
  // useSearchParams needs a Suspense boundary so the rest of the page can prerender.
  return (
    <Suspense fallback={null}>
      <Keyed>{children}</Keyed>
    </Suspense>
  );
}

function Keyed({ children }: { children: (params: ReadonlyURLSearchParams) => ReactNode }) {
  const params = useSearchParams();
  return <Fragment key={params.toString()}>{children(params)}</Fragment>;
}
