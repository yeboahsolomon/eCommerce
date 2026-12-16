import { cache } from 'react';
import type { Metadata } from 'next';
import { api } from "@/lib/api";
import ProductClient from "./ProductClientComponent";

import { SITE } from "@/lib/site";
import type { Product } from "@/types";
type Props = {
  params: Promise<{ id: string }>
}

// Metadata and the page both need the product: ask the API once per request.
const getProduct = cache(async (id: string) => (await api.getProduct(id)).data?.product ?? null);

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { id } = await params;
  
  try {
    const product = await getProduct(id);
    if (product) {
       return {
         alternates: { canonical: `/product/${product.slug}` },
         title: product.metaTitle || `${product.name} | ${SITE.name}`,
         description: product.metaDescription || product.description?.substring(0, 160) || `Buy ${product.name} on ${SITE.name}`,
         openGraph: {
           title: product.metaTitle || `${product.name} | ${SITE.name}`,
           description: product.metaDescription || product.description?.substring(0, 160) || `Buy ${product.name} on ${SITE.name}`,
           images: product.images?.[0]?.url ? [product.images[0].url] : [],
         },
       };
    }
  } catch (error) {
    console.error("Failed to generate metadata for product", error);
  }

  return {
    title: `Product | ${SITE.name}`,
    description: `View product details on ${SITE.name}.`,
  };
}

/** Structured data: lets search engines show the price, stock and rating. */
function productJsonLd(product: Product) {
  const rating = Number(product.averageRating);
  return JSON.stringify({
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
    // Sellers write these texts: "<" must not be able to close the script tag.
  }).replace(/</g, '\\u003c');
}

export default async function ProductPage({ params }: Props) {
  const product = await getProduct((await params).id);
  return (
    <>
      {product && <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: productJsonLd(product) }} />}
      <ProductClient params={params} />
    </>
  );
}

