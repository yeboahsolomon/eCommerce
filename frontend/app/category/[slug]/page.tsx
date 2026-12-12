import type { Metadata, ResolvingMetadata } from 'next';
import { Suspense } from 'react';
import CategoryClient from "./CategoryClient";

import { SITE } from "@/lib/site";
type Props = {
  params: Promise<{ slug: string }>
}

export async function generateMetadata(
  { params }: Props,
  parent: ResolvingMetadata
): Promise<Metadata> {
  const { slug } = await params;

  // Format slug into a human-readable name for the metadata
  const categoryName = slug
    .split('-')
    .map(word => word.charAt(0).toUpperCase() + word.slice(1))
    .join(' ');

  return {
    title: `${categoryName} | ${SITE.name}`,
    description: `Browse ${categoryName} products on ${SITE.name}. Find the best deals and quality items from verified Ghanaian sellers.`,
    openGraph: {
      title: `${categoryName} | ${SITE.name}`,
      description: `Browse ${categoryName} products on ${SITE.name}. Find the best deals and quality items from verified Ghanaian sellers.`,
    },
  };
}

export default function CategoryPage() {
  // CategoryClient reads ?collection= / price filters via useSearchParams
  return (
    <Suspense fallback={null}>
      <CategoryClient />
    </Suspense>
  );
}
