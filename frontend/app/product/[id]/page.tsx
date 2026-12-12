import type { Metadata, ResolvingMetadata } from 'next';
import { api } from "@/lib/api";
import ProductClient from "./ProductClientComponent";

import { SITE } from "@/lib/site";
type Props = {
  params: Promise<{ id: string }>
}

export async function generateMetadata(
  { params }: Props,
  parent: ResolvingMetadata
): Promise<Metadata> {
  const { id } = await params;
  
  try {
    const res = await api.getProduct(id);
    if (res.success && res.data?.product) {
       const product = res.data.product;
       return {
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

export default function ProductPage({ params }: Props) {
  return <ProductClient params={params} />;
}

