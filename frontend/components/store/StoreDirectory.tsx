"use client";

import Image from "next/image";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { BadgeCheck, MapPin, Star, Store } from "lucide-react";
import Pagination from "@/components/listing/Pagination";
import SearchBox from "@/components/seller/SearchBox";
import { useAuth } from "@/context/AuthContext";
import { api } from "@/lib/api";
import { GHANA_REGIONS } from "@/lib/constants";
import OptionPicker from "@/components/ui/OptionPicker";
import { cn } from "@/lib/utils";
import type { StoreCard } from "@/types/seller";
import StoreLogo from "./StoreLogo";

const SORTS = [
  { value: "", label: "Popular" },
  { value: "newest", label: "Newest" },
  { value: "name", label: "Name: A–Z" },
];
const gridClass = "grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4";

function Card({ store }: { store: StoreCard }) {
  const products = store._count.products;
  return (
    <Link href={`/shop/${store.slug}`} className="group flex h-full flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white hover:border-slate-300 hover:shadow-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500">
      <div className="relative h-20 bg-blue-950">
        {store.bannerUrl && <Image src={store.bannerUrl} alt="" fill sizes="(min-width: 1280px) 25vw, (min-width: 640px) 50vw, 100vw" className="object-cover" />}
      </div>
      <div className="flex flex-1 flex-col px-4 pb-4">
        <StoreLogo store={store} className="-mt-7 h-14 w-14 rounded-xl text-xl ring-4 ring-white" />
        <h2 className="mt-2 flex items-center gap-1.5 font-bold text-slate-900 group-hover:text-blue-700">
          <span className="truncate">{store.businessName}</span>
          {store.isVerified && <BadgeCheck className="h-4 w-4 shrink-0 text-green-700" role="img" aria-label="Verified seller" />}
        </h2>
        {store.description && <p className="mt-1 line-clamp-2 break-words text-sm text-slate-600">{store.description}</p>}
        <div className="mt-auto flex flex-wrap items-center gap-x-4 gap-y-1 pt-3 text-sm text-slate-600">
          {store.rating.totalReviews > 0 && (
            <span className="inline-flex items-center gap-1">
              <Star className="h-4 w-4 fill-amber-400 text-amber-400" aria-hidden="true" />
              {store.rating.averageRating.toFixed(1)} ({store.rating.totalReviews})
            </span>
          )}
          <span>{store.isPaused ? "On a break" : `${products} ${products === 1 ? "product" : "products"}`}</span>
          {store.ghanaRegion && <span className="inline-flex items-center gap-1"><MapPin className="h-4 w-4 text-slate-500" aria-hidden="true" /> {store.ghanaRegion}</span>}
        </div>
      </div>
    </Link>
  );
}

/** Every store with something for sale, or only the ones the shopper follows. */
export default function StoreDirectory() {
  const searchParams = useSearchParams();
  const { isAuthenticated } = useAuth();
  const search = searchParams.get("q")?.trim() ?? "";
  const region = searchParams.get("region") ?? "";
  const sort = searchParams.get("sort") ?? "";
  const following = isAuthenticated && searchParams.get("following") === "true";
  const page = Math.max(1, parseInt(searchParams.get("page") ?? "", 10) || 1);

  const set = (changes: Record<string, string>, how: "pushState" | "replaceState" = "pushState") => {
    const params = new URLSearchParams(window.location.search);
    for (const [key, value] of Object.entries({ page: "", ...changes })) {
      if (value) params.set(key, value);
      else params.delete(key);
    }
    window.history[how](null, "", params.size ? `?${params}` : window.location.pathname);
  };

  const { data, isLoading, isError, refetch, isPlaceholderData } = useQuery({
    queryKey: ["stores", { search, region, sort, following, page }],
    queryFn: async () => {
      const res = await api.getStores({ page, search: search || undefined, region: region || undefined, sort: sort || undefined, following: following || undefined });
      if (!res.success || !res.data) throw new Error(res.message);
      return res.data;
    },
    placeholderData: keepPreviousData,
  });
  const stores = data?.stores ?? [];
  const isFiltered = !!search || !!region;

  return (
    <section>
      <h1 className="text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl">{following ? "Stores you follow" : "Stores"}</h1>

      <div className="my-5 flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-center">
        <SearchBox value={search} onSearch={(q) => set({ q }, "replaceState")} placeholder="Search stores" />
        <div className="flex gap-3">
          <OptionPicker
            label="Region"
            hideLabel
            emptyLabel="All regions"
            options={GHANA_REGIONS}
            value={region}
            onChange={(value) => set({ region: value })}
            className="min-w-0 flex-1 sm:w-44 sm:flex-none"
            buttonClassName="rounded-lg text-slate-900"
          />
          <OptionPicker
            label="Sort by"
            hideLabel
            options={SORTS}
            value={sort}
            onChange={(value) => set({ sort: value })}
            className="min-w-0 flex-1 sm:w-44 sm:flex-none"
            buttonClassName="rounded-lg text-slate-900"
          />
        </div>
        {isAuthenticated && (
          <button
            type="button"
            aria-pressed={following}
            onClick={() => set({ following: following ? "" : "true" })}
            className={cn("h-10 rounded-lg border px-4 text-sm font-medium", following ? "border-slate-900 bg-slate-900 text-white" : "border-slate-300 bg-white text-slate-700 hover:bg-slate-50")}
          >
            Only stores I follow
          </button>
        )}
      </div>

      {isLoading ? (
        <div className={gridClass} aria-label="Loading stores">
          {Array.from({ length: 8 }, (_, i) => <div key={i} className="h-56 animate-pulse rounded-2xl bg-slate-200" />)}
        </div>
      ) : isError || stores.length === 0 ? (
        <div className="rounded-2xl border border-slate-200 bg-white px-4 py-16 text-center">
          <Store className="mx-auto h-10 w-10 text-slate-400" aria-hidden="true" />
          <p className="mt-3 text-lg font-semibold text-slate-900">
            {isError ? "The stores couldn't be loaded" : isFiltered ? "No stores match" : following ? "You don't follow any stores yet" : "No stores yet"}
          </p>
          {isError ? (
            <button type="button" onClick={() => void refetch()} className="mt-4 h-11 rounded-xl bg-slate-900 px-6 text-sm font-semibold text-white hover:bg-slate-800">Try again</button>
          ) : (
            <p className="mt-1 text-sm text-slate-600">
              {isFiltered ? "Try another name or region." : following ? "Follow a store from its page to hear about its new products." : "Come back soon."}
            </p>
          )}
        </div>
      ) : (
        <ul className={cn(gridClass, "transition-opacity", isPlaceholderData && "opacity-70")}>
          {stores.map((store) => <li key={store.id}><Card store={store} /></li>)}
        </ul>
      )}

      <Pagination
        page={page}
        totalPages={data?.pagination.pages ?? 1}
        onChange={(n) => {
          set({ page: n > 1 ? String(n) : "" });
          window.scrollTo({ top: 0, behavior: "smooth" });
        }}
      />
    </section>
  );
}
