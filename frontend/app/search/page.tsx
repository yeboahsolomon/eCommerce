import { Suspense } from "react";
import type { Metadata } from "next";
import SearchResults from "@/components/listing/SearchResults";
import { SITE } from "@/lib/site";

type Props = { searchParams: Promise<{ q?: string | string[] }> };

export async function generateMetadata({ searchParams }: Props): Promise<Metadata> {
  const q = [(await searchParams).q].flat()[0]?.trim();
  return {
    title: q ? `${q} | Search | ${SITE.name}` : `Search | ${SITE.name}`,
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
