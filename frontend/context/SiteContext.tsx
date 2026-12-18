"use client";

import { createContext, useContext, useMemo } from "react";
import { SITE, siteBrand, type SiteBrand } from "@/lib/site";

const SiteContext = createContext<SiteBrand>(siteBrand(SITE.defaultName, SITE.defaultTagline));

/** Shares the platform's name and tagline, which the root layout reads on the server, with the browser. */
export function SiteProvider({ name, tagline, children }: { name: string; tagline: string; children: React.ReactNode }) {
  const value = useMemo(() => siteBrand(name, tagline), [name, tagline]);
  return <SiteContext.Provider value={value}>{children}</SiteContext.Provider>;
}

/** The platform's name, tagline, logo letter and official store name. */
export const useSite = () => useContext(SiteContext);
