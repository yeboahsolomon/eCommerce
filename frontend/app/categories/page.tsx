"use client";

import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { ChevronRight, LayoutGrid } from "lucide-react";
import { api } from "@/lib/api";
import CategoryCard from "@/components/ui/CategoryCard";
import Breadcrumbs from "@/components/shared/Breadcrumbs";
import { categoryHref } from "@/lib/category-links";
import type { Category } from "@/types";

type ApiCategory = Category & { parentId?: string | null; _count?: { products: number } };

export default function AllCategoriesPage() {
  const { data: categories = [], isLoading } = useQuery({
    queryKey: ["categories"],
    queryFn: async () => {
      const res = await api.getCategories();
      return res.success && res.data?.categories ? res.data.categories : [];
    },
  });

  const all = categories as ApiCategory[];
  const topLevel = all.filter((c) => !c.parentId);
  const childrenOf = (id: string) => all.filter((c) => c.parentId === id);
  const countOf = (c: ApiCategory) => c.productCount ?? c._count?.products;

  return (
    <div className="mx-auto max-w-store px-4 pb-16">
      <div className="py-4">
        <Breadcrumbs items={[{ label: "All Categories" }]} />
      </div>

      <div className="mb-8 flex items-center gap-3">
        <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-indigo-50">
          <LayoutGrid className="h-5 w-5 text-indigo-600" />
        </div>
        <div>
          <h1 className="text-2xl font-bold text-slate-900 sm:text-3xl">All Categories</h1>
          <p className="text-sm text-slate-500">Browse everything on sale, by department</p>
        </div>
      </div>

      {isLoading ? (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {Array.from({ length: 8 }).map((_, i) => (
            <div key={i} className="h-44 animate-pulse rounded-2xl bg-slate-100" />
          ))}
        </div>
      ) : topLevel.length === 0 ? (
        <p className="rounded-2xl border border-slate-200 bg-white py-16 text-center text-slate-500">No categories yet.</p>
      ) : (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {topLevel.map((cat, index) => {
            const children = childrenOf(cat.id);
            return (
              <section key={cat.id} className="flex flex-col rounded-2xl border border-slate-100 bg-white p-2 shadow-sm">
                <CategoryCard name={cat.name} slug={cat.slug} productCount={countOf(cat)} index={index} />
                {children.length > 0 && (
                  <ul className="mt-1 border-t border-slate-100 px-3 py-2">
                    {children.map((child) => (
                      <li key={child.id}>
                        <Link
                          href={categoryHref(child.slug)}
                          className="flex items-center justify-between py-1.5 text-sm text-slate-600 hover:text-blue-600"
                        >
                          {child.name}
                          <ChevronRight className="h-3.5 w-3.5 text-slate-300" />
                        </Link>
                      </li>
                    ))}
                  </ul>
                )}
              </section>
            );
          })}
        </div>
      )}
    </div>
  );
}
