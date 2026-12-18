import { cache } from "react";
import { serverGet } from "./server-api";
import { SITE, siteBrand, type SiteBrand } from "./site";

/** Cache tag of the platform's name and tagline: refreshed when the super admin changes them */
export const SITE_TAG = "site";

/** Kept for 5 minutes; a change in Settings refreshes it at once (see /site-refresh) */
export const SITE_REVALIDATE = 300;

/** The platform's name and tagline, and what follows from them, for server components and metadata. */
export const getSite = cache(async (): Promise<SiteBrand> => {
  const res = await serverGet<{ name: string; tagline?: string }>("/site", SITE_REVALIDATE, [SITE_TAG]);
  const data = res.success ? res.data : undefined;
  return siteBrand(data?.name?.trim() || SITE.defaultName, data?.tagline?.trim() || SITE.defaultTagline);
});
