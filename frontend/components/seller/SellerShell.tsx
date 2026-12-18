"use client";

import { Suspense, useEffect, useState, type ReactNode } from "react";
import Image from "next/image";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { ArrowLeft, ExternalLink, LogOut, Menu, X } from "lucide-react";
import AnnouncementBanner from "@/components/shared/AnnouncementBanner";
import { NotificationBell } from "@/components/dashboard/NotificationBell";
import { useAuth } from "@/context/AuthContext";
import { loginHref } from "@/lib/auth-redirect";
import { cn } from "@/lib/utils";
import { BOTTOM_NAV, DASHBOARD, NAV_GROUPS, isCurrent, type NavItem } from "./nav";
import { useTasks } from "./queries";
import { Loading } from "./ui";
import { useStore } from "./useStore";

import { useSite } from "@/context/SiteContext";
/** The seller dashboard's own frame: menu, top bar and, on phones, a bottom bar. */
export default function SellerShell({ children }: { children: ReactNode }) {
  const { user, isAuthenticated, isLoading } = useAuth();
  const router = useRouter();
  const pathname = usePathname();
  // Open only on the page where it was opened, so it closes by itself on navigation.
  const [menuOpenOn, setMenuOpenOn] = useState<string | null>(null);
  const menuOpen = menuOpenOn === pathname;
  const isSeller = isAuthenticated && user?.role === "SELLER";

  useEffect(() => {
    if (isLoading || isSeller) return;
    router.replace(isAuthenticated ? "/seller/apply" : loginHref(pathname));
  }, [isLoading, isSeller, isAuthenticated, router, pathname]);

  useEffect(() => {
    if (!menuOpen) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setMenuOpenOn(null);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [menuOpen]);

  if (!isSeller) return <div className="min-h-dvh bg-slate-50"><Loading /></div>;

  return (
    <div className="min-h-dvh bg-slate-50 text-slate-900 md:pl-22 lg:pl-64">
      <a href="#main" className="sr-only z-[60] rounded-lg bg-white px-4 py-2 font-medium focus:not-sr-only focus:fixed focus:left-4 focus:top-4">
        Skip to the page
      </a>
      {menuOpen && <div className="fixed inset-0 z-40 bg-slate-900/50 md:hidden" onClick={() => setMenuOpenOn(null)} aria-hidden="true" />}
      <Sidebar open={menuOpen} onClose={() => setMenuOpenOn(null)} pathname={pathname} />

      <div className="flex min-h-dvh min-w-0 flex-col">
        <header className="sticky top-0 z-30 flex h-16 items-center justify-between gap-3 border-b border-slate-200 bg-white px-4 sm:px-6 lg:px-8">
          <StoreName />
          <div className="flex shrink-0 items-center gap-1 sm:gap-2">
            <ViewStoreLink />
            <NotificationBell allHref={`${DASHBOARD}/notifications`} />
          </div>
        </header>
        <AnnouncementBanner />
        <main id="main" className="mx-auto w-full max-w-6xl flex-1 overflow-x-clip px-4 pb-28 pt-5 sm:px-6 md:pb-10 md:pt-6 lg:px-8 lg:py-8 2xl:max-w-[88rem]">
          <Suspense fallback={<Loading />}>{children}</Suspense>
        </main>
      </div>

      <BottomBar pathname={pathname} menuOpen={menuOpen} onMenu={() => setMenuOpenOn(menuOpen ? null : pathname)} />
    </div>
  );
}

function StoreName() {
  const { user } = useAuth();
  const store = useStore().data?.profile;
  const name = store?.businessName ?? "My store";
  return (
    <div className="flex min-w-0 items-center gap-3">
      <span className="relative flex h-9 w-9 shrink-0 items-center justify-center overflow-hidden rounded-lg bg-blue-100 font-bold text-blue-800">
        {store?.logoUrl ? <Image src={store.logoUrl} alt="" fill sizes="36px" className="object-cover" unoptimized /> : (store?.businessName ?? user?.firstName)?.[0]}
      </span>
      <span className="min-w-0">
        <span className="block truncate font-semibold">{name}</span>
        {store?.isPaused && (
          <Link href={`${DASHBOARD}/settings?tab=preferences`} className="block text-xs font-medium text-amber-800 underline">Paused: hidden from shoppers</Link>
        )}
      </span>
    </div>
  );
}

function ViewStoreLink() {
  const slug = useStore().data?.profile.slug;
  if (!slug) return null;
  return (
    <a
      href={`/shop/${slug}`}
      target="_blank"
      rel="noopener"
      aria-label="View my store (opens in a new tab)"
      className="inline-flex items-center gap-2 rounded-lg p-2 text-sm font-medium text-slate-700 hover:bg-slate-100 sm:px-3"
    >
      <ExternalLink className="h-5 w-5 sm:h-4 sm:w-4" aria-hidden="true" />
      <span className="hidden sm:inline">View my store</span>
    </a>
  );
}

function Sidebar({ open, onClose, pathname }: { open: boolean; onClose: () => void; pathname: string }) {
  const site = useSite();
  const { logout } = useAuth();
  const footerLink = "flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium text-blue-100 hover:bg-white/10 hover:text-white rail:flex-col rail:gap-1 rail:px-1 rail:py-2 rail:text-[11px]";
  return (
    <aside
      aria-label="Seller menu"
      className={cn(
        // "invisible" also keeps the closed menu out of the Tab order
        "fixed inset-y-0 left-0 z-50 flex w-64 flex-col bg-blue-950 transition-[translate,visibility] duration-200 motion-reduce:transition-none md:visible md:w-22 md:translate-x-0 lg:w-64",
        open ? "visible translate-x-0" : "invisible -translate-x-full",
      )}
    >
      <div className="flex h-16 shrink-0 items-center justify-between px-5 rail:justify-center rail:px-0">
        <Link href={DASHBOARD} aria-label={`${site.name} seller dashboard`} className="rounded text-white">
          <span className="hidden h-10 w-10 items-center justify-center rounded-lg bg-amber-400 text-lg font-bold text-blue-950 rail:flex">{site.name[0]}</span>
          <span className="block font-bold leading-tight rail:hidden">{site.name}</span>
          <span className="block text-sm text-amber-400 rail:hidden">Seller dashboard</span>
        </Link>
        <button type="button" onClick={onClose} aria-label="Close menu" className="rounded-lg p-2 text-blue-100 hover:bg-white/10 md:hidden">
          <X className="h-5 w-5" />
        </button>
      </div>

      <nav aria-label="Dashboard" className="flex-1 space-y-5 overflow-y-auto px-3 py-4 rail:space-y-0.5 rail:px-1.5 rail:py-2">
        {NAV_GROUPS.map((group, i) => (
          <div key={group.title ?? i}>
            {group.title && <p className="px-3 pb-1.5 text-xs font-medium text-blue-300 rail:hidden">{group.title}</p>}
            <ul className="space-y-0.5">
              {group.items.map((item) => <li key={item.href}><SidebarLink item={item} current={isCurrent(item.href, pathname)} /></li>)}
            </ul>
          </div>
        ))}
      </nav>

      <div className="shrink-0 space-y-0.5 border-t border-white/10 p-3 rail:p-1.5">
        <Link href="/" className={footerLink}><ArrowLeft className="h-5 w-5 text-blue-300" /> <span>Back<span className="rail:hidden"> to the shop</span></span></Link>
        <button type="button" onClick={logout} className={footerLink}><LogOut className="h-5 w-5 text-blue-300" /> Sign out</button>
      </div>
    </aside>
  );
}

function useWaiting(item: NavItem) {
  const { data } = useTasks();
  return data && item.waiting ? item.waiting(data) : 0;
}

const shortCount = (count: number) => (count > 99 ? "99+" : count);

function SidebarLink({ item, current }: { item: NavItem; current: boolean }) {
  const waiting = useWaiting(item);
  return (
    <Link
      href={item.href}
      aria-current={current ? "page" : undefined}
      className={cn(
        "relative flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium transition-colors rail:flex-col rail:gap-1 rail:px-1 rail:py-2 rail:text-[11px]",
        current ? "bg-white text-blue-950" : "text-blue-100 hover:bg-white/10 hover:text-white",
      )}
    >
      <item.icon className={cn("h-5 w-5", current ? "text-blue-700" : "text-blue-300")} aria-hidden="true" />
      <span className="flex-1">{item.name}</span>
      {waiting > 0 && (
        <span className="rounded-full bg-amber-400 px-2 py-0.5 text-xs font-bold text-blue-950 rail:absolute rail:right-2.5 rail:top-1 rail:px-1.5 rail:py-0 rail:text-[10px] rail:leading-4">
          {shortCount(waiting)}<span className="sr-only"> waiting</span>
        </span>
      )}
    </Link>
  );
}

function BottomBar({ pathname, menuOpen, onMenu }: { pathname: string; menuOpen: boolean; onMenu: () => void }) {
  return (
    <nav aria-label="Quick links" className="fixed inset-x-0 bottom-0 z-30 grid grid-cols-5 border-t border-slate-200 bg-white pb-[env(safe-area-inset-bottom)] md:hidden">
      {BOTTOM_NAV.map((item) => <BottomLink key={item.href} item={item} current={isCurrent(item.href, pathname)} />)}
      <button type="button" onClick={onMenu} aria-expanded={menuOpen} className="flex h-16 flex-col items-center justify-center gap-1 text-xs font-medium text-slate-600">
        <Menu className="h-5 w-5" aria-hidden="true" /> Menu
      </button>
    </nav>
  );
}

function BottomLink({ item, current }: { item: NavItem; current: boolean }) {
  const waiting = useWaiting(item);
  return (
    <Link
      href={item.href}
      aria-current={current ? "page" : undefined}
      className={cn("flex h-16 flex-col items-center justify-center gap-1 text-xs font-medium", current ? "text-blue-700" : "text-slate-600")}
    >
      <span className="relative">
        <item.icon className="h-5 w-5" aria-hidden="true" />
        {waiting > 0 && (
          <span className="absolute -right-3 -top-2 min-w-4 rounded-full bg-amber-400 px-1 text-center text-[10px] font-bold leading-4 text-blue-950">
            {shortCount(waiting)}<span className="sr-only"> waiting</span>
          </span>
        )}
      </span>
      {item.name}
    </Link>
  );
}
