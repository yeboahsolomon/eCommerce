import { Suspense } from "react";
import type { Metadata } from "next";
import SearchResults from "@/components/listing/SearchResults";
import { getSite } from "@/lib/site-server";

type Props = { searchParams: Promise<{ q?: string | string[] }> };

export async function generateMetadata({ searchParams }: Props): Promise<Metadata> {
  const site = await getSite();
  const q = [(await searchParams).q].flat()[0]?.trim();
  return {
    title: q ? `${q} | Search | ${site.name}` : `Search | ${site.name}`,
    // Endless combinations of the same products: not for search engines
    robots: { index: false, follow: true },
  };
}

export default function SearchPage() {
  return (
    <Suspense fallback={null}>
      <SearchResults />
    </Suspense>
  );
}
