"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ChevronRight, Flame, Loader2, Sparkles, Star, Tag, TrendingUp, Trophy } from "lucide-react";
import { api } from "@/lib/api";
import type { CategoryMenu } from "@/lib/api/products";
import { categoryHref } from "@/lib/category-links";

interface MenuCategory {
  id: string;
  name: string;
  slug: string;
  parentId?: string | null;
}

interface MegaMenuProps {
  categories: MenuCategory[];
  isVisible: boolean;
  onClose: () => void;
}

/** Delay before a hovered category takes over the panel (hover intent). */
const HOVER_INTENT_MS = 90;

const COLLECTION_ICONS: Record<string, typeof Sparkles> = {
  "new-arrivals": Sparkles,
  "best-sellers": Trophy,
  "top-rated": Star,
  trending: TrendingUp,
  deals: Tag,
};

const menuQuery = (slug: string) => ({
  queryKey: ["category-menu", slug],
  queryFn: async (): Promise<CategoryMenu> => {
    const res = await api.getCategoryMenu(slug);
    if (!res.success || !res.data) throw new Error(res.message || "Failed to load menu");
    return res.data;
  },
  staleTime: 10 * 60 * 1000,
});

export default function MegaMenu({ categories, isVisible, onClose }: MegaMenuProps) {
  const queryClient = useQueryClient();
  const topLevel = useMemo(() => categories.filter((c) => !c.parentId), [categories]);
  const [activeSlug, setActiveSlug] = useState<string | null>(null);
  const intentTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const active = topLevel.find((c) => c.slug === activeSlug) || topLevel[0];

  // Prefetch every category's menu when the panel opens so hovering is instant
  useEffect(() => {
    if (!isVisible) return;
    topLevel.forEach((c) => queryClient.prefetchQuery(menuQuery(c.slug)));
  }, [isVisible, topLevel, queryClient]);

  useEffect(() => () => {
    if (intentTimer.current) clearTimeout(intentTimer.current);
  }, []);

  const { data: menu, isLoading, isError } = useQuery({
    ...menuQuery(active?.slug || ""),
    enabled: isVisible && Boolean(active),
  });

  if (!isVisible || topLevel.length === 0) return null;

  const activateWithIntent = (slug: string) => {
    if (intentTimer.current) clearTimeout(intentTimer.current);
    intentTimer.current = setTimeout(() => setActiveSlug(slug), HOVER_INTENT_MS);
  };
  const activateNow = (slug: string) => {
    if (intentTimer.current) clearTimeout(intentTimer.current);
    setActiveSlug(slug);
  };

  return (
    <div
      className="absolute top-full left-0 right-0 z-50 border-y border-slate-100 bg-white shadow-xl animate-in fade-in slide-in-from-top-2 duration-200"
      onMouseLeave={onClose}
      onKeyDown={(e) => e.key === "Escape" && onClose()}
    >
      <div className="mx-auto max-w-store px-4 py-6 lg:px-6">
        <div className="grid grid-cols-12 gap-6">
          {/* Top categories */}
          <nav aria-label="Categories" className="col-span-3 border-r border-slate-100 pr-4">
            <h3 className="mb-3 px-3 text-xs font-bold uppercase tracking-wider text-slate-400">Top Categories</h3>
            <ul className="space-y-0.5">
              {topLevel.map((cat) => {
                const isActive = cat.slug === active?.slug;
                return (
                  <li key={cat.id}>
                    <Link prefetch={false}
                      href={categoryHref(cat.slug)}
                      onClick={onClose}
                      onMouseEnter={() => activateWithIntent(cat.slug)}
                      onFocus={() => activateNow(cat.slug)}
                      aria-current={isActive ? "true" : undefined}
                      className={`group flex items-center justify-between rounded-lg px-3 py-2 text-sm transition-colors ${
                        isActive ? "bg-blue-50 font-semibold text-blue-700" : "text-slate-600 hover:bg-slate-50 hover:text-blue-600"
                      }`}
                    >
                      {cat.name}
                      <ChevronRight className={`h-4 w-4 transition-opacity ${isActive ? "opacity-100" : "opacity-0 group-hover:opacity-100"}`} />
                    </Link>
                  </li>
                );
              })}
              <li>
                <Link prefetch={false} href="/categories" onClick={onClose} className="mt-2 flex items-center gap-2 px-3 py-2 text-sm font-semibold text-blue-600 hover:underline">
                  View All Categories
                </Link>
              </li>
            </ul>
          </nav>

          {/* Collections, subcategories and price bands for the active category */}
          <div className="col-span-6 px-2">
            {active && (
              <div className="mb-4 flex items-baseline justify-between">
                <h3 className="text-lg font-bold text-slate-900">{active.name}</h3>
                <Link prefetch={false} href={categoryHref(active.slug)} onClick={onClose} className="text-sm font-medium text-blue-600 hover:underline">
                  Shop all {active.name} →
                </Link>
              </div>
            )}

            {isLoading ? (
              <div className="flex h-40 items-center justify-center">
                <Loader2 className="h-5 w-5 animate-spin text-slate-400" />
              </div>
            ) : isError || !menu ? (
              <p className="py-10 text-center text-sm text-slate-500">
                Couldn&apos;t load this category.{" "}
                <Link prefetch={false} href={categoryHref(active?.slug || "")} onClick={onClose} className="font-medium text-blue-600 hover:underline">
                  Browse it instead
                </Link>
              </p>
            ) : (
              <div className="grid grid-cols-2 gap-6">
                <section>
                  <h4 className="mb-3 text-xs font-bold uppercase tracking-wider text-slate-400">Featured Collections</h4>
                  {menu.collections.length > 0 ? (
                    <ul className="space-y-1">
                      {menu.collections.map((col) => {
                        const Icon = COLLECTION_ICONS[col.key] || Sparkles;
                        return (
                          <li key={col.key}>
                            <Link prefetch={false}
                              href={categoryHref(menu.category.slug, { collection: col.key })}
                              onClick={onClose}
                              className="group flex items-center gap-3 rounded-lg px-2 py-1.5 text-sm text-slate-600 hover:bg-slate-50 hover:text-blue-600"
                            >
                              <Icon className="h-4 w-4 text-slate-400 group-hover:text-blue-500" />
                              <span className="flex-1">{col.label}</span>
                              <span className="text-xs text-slate-400">{col.count}</span>
                            </Link>
                          </li>
                        );
                      })}
                    </ul>
                  ) : (
                    <p className="text-sm text-slate-400">No featured collections yet.</p>
                  )}
                </section>

                <section className="space-y-5">
                  {menu.subcategories.length > 0 && (
                    <div>
                      <h4 className="mb-3 text-xs font-bold uppercase tracking-wider text-slate-400">Subcategories</h4>
                      <ul className="space-y-1">
                        {menu.subcategories.map((sub) => (
                          <li key={sub.id}>
                            <Link prefetch={false}
                              href={categoryHref(sub.slug)}
                              onClick={onClose}
                              className="flex items-center justify-between rounded-lg px-2 py-1.5 text-sm text-slate-600 hover:bg-slate-50 hover:text-blue-600"
                            >
                              {sub.name}
                              <span className="text-xs text-slate-400">{sub.productCount}</span>
                            </Link>
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}

                  {menu.priceBands.length > 0 && (
                    <div>
                      <h4 className="mb-3 text-xs font-bold uppercase tracking-wider text-slate-400">Shop by Price</h4>
                      <ul className="space-y-1">
                        {menu.priceBands.map((band) => (
                          <li key={band.label}>
                            <Link prefetch={false}
                              href={categoryHref(menu.category.slug, { minPrice: band.minPrice, maxPrice: band.maxPrice })}
                              onClick={onClose}
                              className="flex items-center justify-between rounded-lg px-2 py-1.5 text-sm text-slate-600 hover:bg-slate-50 hover:text-blue-600"
                            >
                              {band.label}
                              <span className="text-xs text-slate-400">{band.count}</span>
                            </Link>
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}
                </section>
              </div>
            )}
          </div>

          {/* Promo */}
          <div className="col-span-3 border-l border-slate-100 pl-6">
            <div className="flex h-full min-h-56 flex-col justify-end overflow-hidden rounded-2xl bg-gradient-to-br from-orange-500 via-red-500 to-rose-600 p-6 text-white">
              <Flame className="mb-auto h-8 w-8 opacity-80" />
              <span className="mb-2 text-xs font-bold uppercase tracking-wider text-orange-100">Limited time</span>
              <h4 className="mb-3 text-xl font-bold leading-snug">Flash deals across every category</h4>
              <Link prefetch={false}
                href="/flash-sales"
                onClick={onClose}
                className="inline-flex w-fit items-center rounded-full bg-white px-4 py-2 text-sm font-bold text-slate-900 transition-colors hover:bg-orange-50"
              >
                Shop deals
              </Link>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
