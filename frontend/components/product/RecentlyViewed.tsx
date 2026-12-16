"use client";

import { useMemo, useSyncExternalStore } from "react";
import { History } from "lucide-react";
import ProductCarousel from "@/components/ui/ProductCarousel";
import type { Product } from "@/types";

// Kept in this browser only, so it works without an account.
const KEY = "recently-viewed";
const CHANGED = "recently-viewed-changed";
const MAX = 12;

function read(): string {
  try {
    return localStorage.getItem(KEY) || "[]";
  } catch {
    return "[]";
  }
}

function parse(raw: string): Product[] {
  try {
    const list: unknown = JSON.parse(raw);
    return Array.isArray(list) ? (list as Product[]).filter((p) => p && typeof p.id === "string") : [];
  } catch {
    return [];
  }
}

/** Remember a product the shopper opened; only what a product card needs is kept. */
export function rememberProduct(p: Product) {
  const card = {
    id: p.id, name: p.name, slug: p.slug, image: p.image,
    priceInPesewas: p.priceInPesewas, comparePriceInPesewas: p.comparePriceInPesewas,
    averageRating: Number(p.averageRating) || 0, reviewCount: p.reviewCount, inStock: p.inStock,
    hasVariants: p.hasVariants, stockQuantity: p.stockQuantity, isFeatured: p.isFeatured,
    category: p.category && { id: p.category.id, name: p.category.name, slug: p.category.slug },
    seller: p.seller && { id: p.seller.id, businessName: p.seller.businessName, ghanaRegion: p.seller.ghanaRegion },
  };
  try {
    localStorage.setItem(KEY, JSON.stringify([card, ...parse(read()).filter((x) => x.id !== p.id)].slice(0, MAX)));
    window.dispatchEvent(new Event(CHANGED));
  } catch {
    /* storage full or disabled: the row just stays as it was */
  }
}

const subscribe = (onChange: () => void) => {
  window.addEventListener(CHANGED, onChange);
  window.addEventListener("storage", onChange);
  return () => {
    window.removeEventListener(CHANGED, onChange);
    window.removeEventListener("storage", onChange);
  };
};

export default function RecentlyViewed({ excludeId }: { excludeId?: string }) {
  const raw = useSyncExternalStore(subscribe, read, () => "[]");
  const products = useMemo(() => parse(raw).filter((p) => p.id !== excludeId), [raw, excludeId]);
  if (products.length === 0) return null;
  return (
    <ProductCarousel
      title="Recently Viewed"
      subtitle="Pick up where you left off"
      icon={History}
      products={products}
    />
  );
}
