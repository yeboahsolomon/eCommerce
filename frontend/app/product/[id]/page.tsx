import { cache } from 'react';
import type { Metadata } from 'next';
import { serverGet } from "@/lib/server-api";
import ProductClient from "./ProductClientComponent";

import { jsonLd } from "@/lib/json-ld";
import { SITE } from "@/lib/site";
import { getSite } from "@/lib/site-server";
import type { Product } from "@/types";
type Props = {
  params: Promise<{ id: string }>
}

// Metadata and the page both need the product: ask the API once per request.
// Kept for a minute and shared by every visitor (lib/server-api.ts).
const getProduct = cache(async (id: string) => (await serverGet<{ product: Product }>(`/products/${encodeURIComponent(id)}`, 60)).data?.product ?? null);

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const site = await getSite();
  const { id } = await params;
  
  try {
    const product = await getProduct(id);
    if (product) {
       return {
         alternates: { canonical: `/product/${product.slug}` },
         title: product.metaTitle || `${product.name} | ${site.name}`,
         description: product.metaDescription || product.description?.substring(0, 160) || `Buy ${product.name} on ${site.name}`,
         openGraph: {
           title: product.metaTitle || `${product.name} | ${site.name}`,
           description: product.metaDescription || product.description?.substring(0, 160) || `Buy ${product.name} on ${site.name}`,
           images: product.images?.[0]?.url ? [product.images[0].url] : [],
         },
       };
    }
  } catch (error) {
    console.error("Failed to generate metadata for product", error);
  }

  return {
    title: `Product | ${site.name}`,
    description: `View product details on ${site.name}.`,
    // Missing or hidden: nothing here for search engines
    robots: { index: false },
  };
}

/** Structured data: lets search engines show the price, stock and rating. */
function productJsonLd(product: Product) {
  const rating = Number(product.averageRating);
  return jsonLd({
    '@context': 'https://schema.org',
    '@type': 'Product',
    name: product.name,
    description: product.description,
    image: product.images?.map((image) => image.url),
    offers: {
      '@type': 'Offer',
      url: `${SITE.url}/product/${product.slug}`,
      priceCurrency: 'GHS',
      price: (product.priceInPesewas / 100).toFixed(2),
      availability: `https://schema.org/${product.inStock ? 'InStock' : 'OutOfStock'}`,
      ...(product.seller ? { seller: { '@type': 'Organization', name: product.seller.businessName } } : {}),
    },
    ...(product.reviewCount > 0 && rating > 0
      ? { aggregateRating: { '@type': 'AggregateRating', ratingValue: rating, reviewCount: product.reviewCount } }
      : {}),
  });
}

export default async function ProductPage({ params }: Props) {
  const product = await getProduct((await params).id);
  return (
    <>
      {product && <script type="application/ld+json" dangerouslySetInnerHTML={productJsonLd(product)} />}
      <ProductClient params={params} initialProduct={product} />
    </>
  );
}

