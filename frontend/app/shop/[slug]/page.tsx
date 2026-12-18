import { cache, Suspense } from "react";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import Breadcrumbs from "@/components/shared/Breadcrumbs";
import StoreCoupons from "@/components/store/StoreCoupons";
import StoreHeader from "@/components/store/StoreHeader";
import StoreProducts from "@/components/store/StoreProducts";
import StoreReviews from "@/components/store/StoreReviews";
import { serverGet } from "@/lib/server-api";
import type { Pagination, Product } from "@/types";
import type { PublicStore } from "@/types/seller";
import { jsonLd } from "@/lib/json-ld";
import { SITE } from "@/lib/site";
import { getSite } from "@/lib/site-server";

type Props = {
  params: Promise<{ slug: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

// Metadata and the page both need the store: ask the API once per request.
const getStore = cache(async (slug: string) => {
  const res = await serverGet<{ store: PublicStore }>(`/stores/${encodeURIComponent(slug)}`, 60);
  if (res.data?.store) return res.data.store;
  // Only a store that really isn't there is "not found". Anything else goes to
  // the error page, which lets the shopper try again.
  if (res.status === 404) notFound();
  throw new Error(res.message || "The store couldn't be loaded");
});

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const site = await getSite();
  const store = await getStore((await params).slug);
  const title = `${store.businessName} | ${site.name}`;
  const description = store.description?.substring(0, 160) || `Shop from ${store.businessName} on ${site.name}.`;
  const image = store.bannerUrl ?? store.logoUrl;
  return {
    title,
    description,
    alternates: { canonical: `/shop/${store.slug}` },
    openGraph: { title, description, images: image ? [image] : [] },
  };
}

export default async function StorePage({ params, searchParams }: Props) {
  const store = await getStore((await params).slug);
  // The plain store page comes with its first products (as StoreProducts asks for them)
  const plain = Object.keys(await searchParams).length === 0;
  const firstPage = plain
    ? await serverGet<{ products: Product[]; pagination: Pagination }>(`/products?page=1&seller=${encodeURIComponent(store.slug)}&limit=24`, 60)
    : null;
  const { rating } = store;

  return (
    <div className="space-y-6 pb-6">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={jsonLd({
          "@context": "https://schema.org",
          "@type": "Store",
          name: store.businessName,
          url: `${SITE.url}/shop/${store.slug}`,
          ...(store.description ? { description: store.description } : {}),
          ...(store.logoUrl ? { logo: store.logoUrl, image: store.logoUrl } : {}),
          ...(store.ghanaRegion ? { address: { "@type": "PostalAddress", addressRegion: store.ghanaRegion, addressCountry: "GH" } } : {}),
          ...(rating.totalReviews > 0
            ? { aggregateRating: { "@type": "AggregateRating", ratingValue: Number(rating.averageRating.toFixed(1)), reviewCount: rating.totalReviews } }
            : {}),
        })}
      />
      <Breadcrumbs items={[{ label: "Stores", href: "/stores" }, { label: store.businessName }]} />
      <StoreHeader store={store} />
      {store.coupons.length > 0 && <StoreCoupons coupons={store.coupons} />}
      <Suspense fallback={null}>
        <StoreProducts slug={store.slug} name={store.businessName} isPaused={store.isPaused} initialData={firstPage?.success ? firstPage.data : null} />
      </Suspense>
      <StoreReviews storeId={store.id} />
    </div>
  );
}
