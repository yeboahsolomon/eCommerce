import Image from "next/image";
import { BadgeCheck, CalendarDays, MapPin, Package, Star, Users } from "lucide-react";
import { shortDate } from "@/lib/date";
import { SOCIAL_SITES, socialUrl, type SocialSite } from "@/lib/social";
import { cn } from "@/lib/utils";
import type { PublicStore } from "@/types/seller";
import FollowButton from "./FollowButton";
import ShareButton from "./ShareButton";
import StoreLogo from "./StoreLogo";

const count = (n: number, one: string, many: string) => `${n.toLocaleString("en-US")} ${n === 1 ? one : many}`;

export default function StoreHeader({ store }: { store: PublicStore }) {
  const links = [
    // Only real web addresses: older stores could save anything here.
    ...(store.website && /^https?:\/\//i.test(store.website) ? [{ label: "Website", href: store.website }] : []),
    ...(Object.keys(SOCIAL_SITES) as SocialSite[]).flatMap((site) =>
      store[site] ? [{ label: SOCIAL_SITES[site].label, href: socialUrl(site, store[site]) }] : []),
  ];
  const facts = [
    { icon: Package, text: count(store._count.products, "product", "products") },
    { icon: Users, text: count(store._count.followers, "follower", "followers") },
    ...(store.ghanaRegion ? [{ icon: MapPin, text: store.ghanaRegion }] : []),
    { icon: CalendarDays, text: `Selling since ${shortDate(store.createdAt).replace(/^\d+ /, "")}` },
  ];

  return (
    <header className="overflow-hidden rounded-2xl border border-slate-200 bg-white">
      <div className={cn("relative bg-blue-950", store.bannerUrl ? "h-28 sm:h-40 lg:h-52" : "h-20 sm:h-24")}>
        {store.bannerUrl && <Image src={store.bannerUrl} alt="" fill priority sizes="(min-width: 1536px) 1536px, 100vw" className="object-cover" />}
      </div>

      <div className="px-4 pb-5 sm:px-6 sm:pb-6">
        <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-3">
          <StoreLogo store={store} className="-mt-10 h-20 w-20 text-3xl ring-4 ring-white sm:-mt-12 sm:h-24 sm:w-24" />
          <div className="flex gap-2 pt-3">
            <FollowButton slug={store.slug} />
            <ShareButton title={store.businessName} />
          </div>
        </div>

        <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1">
          <h1 className="min-w-0 break-words text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl">{store.businessName}</h1>
          {store.isVerified && (
            <span className="inline-flex items-center gap-1 text-sm font-medium text-green-700">
              <BadgeCheck className="h-5 w-5" aria-hidden="true" /> Verified seller
            </span>
          )}
        </div>

        <ul className="mt-3 flex flex-wrap items-center gap-x-5 gap-y-1 text-sm text-slate-600">
          {store.rating.totalReviews > 0 && (
            <li>
              <a href="#store-reviews" className="inline-flex items-center gap-1.5 py-1 hover:text-blue-700 hover:underline">
                <Star className="h-4 w-4 fill-amber-400 text-amber-400" aria-hidden="true" />
                <span className="font-semibold text-slate-900">{store.rating.averageRating.toFixed(1)}</span>
                {count(store.rating.totalReviews, "rating", "ratings")}
              </a>
            </li>
          )}
          {facts.map(({ icon: Icon, text }) => (
            <li key={text} className="inline-flex items-center gap-1.5 py-1">
              <Icon className="h-4 w-4 text-slate-500" aria-hidden="true" /> {text}
            </li>
          ))}
        </ul>

        {store.description && <p className="mt-3 max-w-3xl whitespace-pre-line break-words text-slate-700">{store.description}</p>}

        {links.length > 0 && (
          <div className="mt-2 flex flex-wrap gap-x-5 text-sm">
            {links.map(({ label, href }) => (
              <a key={label} href={href} target="_blank" rel="noopener noreferrer nofollow" className="py-1.5 font-medium text-blue-700 hover:underline">
                {label}
              </a>
            ))}
          </div>
        )}
      </div>

      {store.isPaused && (
        <div role="status" className="border-t border-amber-200 bg-amber-50 px-4 py-4 text-sm text-amber-900 sm:px-6">
          <p className="font-semibold">This store is taking a break and isn&apos;t accepting orders right now.</p>
          {store.pauseMessage && <p className="mt-1 break-words">{store.pauseMessage}</p>}
        </div>
      )}
    </header>
  );
}
