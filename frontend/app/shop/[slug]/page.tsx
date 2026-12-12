import type { Metadata, ResolvingMetadata } from 'next';
import { api } from "@/lib/api";
import ShopClient from "./ShopClient";

import { SITE } from "@/lib/site";
type Props = {
  params: Promise<{ slug: string }>
}

export async function generateMetadata(
  { params }: Props,
  parent: ResolvingMetadata
): Promise<Metadata> {
  const { slug } = await params;
  
  try {
    const res = await api.getSellerBySlug(slug);
    if (res.success && res.data?.profile) {
       const profile = res.data.profile;
       return {
         title: `${profile.businessName} Shop | ${SITE.name}`,
         description: profile.description?.substring(0, 160) || `Shop from ${profile.businessName} on ${SITE.name}.`,
         openGraph: {
           title: `${profile.businessName} Shop | ${SITE.name}`,
           description: profile.description?.substring(0, 160) || `Shop from ${profile.businessName} on ${SITE.name}.`,
           images: profile.logoUrl ? [profile.logoUrl] : [],
         },
       };
    }
  } catch (error) {
    console.error("Failed to generate metadata for shop", error);
  }

  return {
    title: `Seller Shop | ${SITE.name}`,
    description: `Shop verified sellers on ${SITE.name}.`,
  };
}

export default function ShopPage() {
  return <ShopClient />;
}
