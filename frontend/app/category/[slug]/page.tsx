import type { Metadata } from 'next';
import { cache } from 'react';
import { notFound } from 'next/navigation';
import CategoryClient, { type CategoryPageData } from "./CategoryClient";
import { serverGet } from "@/lib/server-api";
import { getSite } from "@/lib/site-server";

type Props = {
  params: Promise<{ slug: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

/** What CategoryClient asks for first (PAGE_SIZE there): the server answer fills that request */
const FIRST_PAGE = "?page=1&limit=24";

// The category and its first page: kept for a minute, shared by every visitor
const getCategory = cache(async (slug: string) => {
  const res = await serverGet<CategoryPageData>(`/categories/${encodeURIComponent(slug)}${FIRST_PAGE}`, 60);
  if (res.status === 404) notFound();
  return res.success ? res.data ?? null : null;
});

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const site = await getSite();
  const { slug } = await params;
  const data = await getCategory(slug);
  const name = data?.category.name ?? slug.split('-').map((w) => w.charAt(0).toUpperCase() + w.slice(1)).join(' ');
  const title = `${name} | ${site.name}`;
  const description = data?.category.description?.slice(0, 160)
    || `Shop ${name} on ${site.name}: the best prices from trusted Ghanaian sellers, delivered across Ghana.`;
  return {
    title,
    description,
    alternates: { canonical: `/category/${slug}` },
    openGraph: { title, description, url: `/category/${slug}` },
  };
}

export default async function CategoryPage({ params, searchParams }: Props) {
  const { slug } = await params;
  const query = await searchParams;
  const data = await getCategory(slug);

  // The plain category page (no filters, page 1) comes with its products in it. Filtered
  // views fetch in the browser as before.
  return <CategoryClient initialData={Object.keys(query).length === 0 ? data : null} />;
}
