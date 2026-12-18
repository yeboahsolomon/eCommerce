"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useSyncExternalStore } from "react";
import { useQueryClient } from "@tanstack/react-query";
import {
  LayoutDashboard,
  BarChart3,
  FileText,
  Store,
  ShoppingCart,
  Package,
  Layers,
  Star,
  Users,
  CreditCard,
  ShieldAlert,
  Wallet,
  Ticket,
  AlertTriangle,
  Megaphone,
  Activity,
  Settings,
  ChevronLeft,
  Menu,
  type LucideIcon,
} from "lucide-react";

import { adminPagePrefetch } from "@/lib/admin-queries";
import type { AdminBadges } from "@/types/admin";

import { useSite } from "@/context/SiteContext";
interface NavLink {
  href: string;
  label: string;
  icon: LucideIcon;
  badge?: keyof AdminBadges;
}

const sections: { title: string; links: NavLink[] }[] = [
  {
    title: "Overview",
    links: [
      { href: "/admin", label: "Dashboard", icon: LayoutDashboard },
      { href: "/admin/analytics", label: "Analytics", icon: BarChart3 },
    ],
  },
  {
    title: "Marketplace",
    links: [
      { href: "/admin/applications", label: "Applications", icon: FileText, badge: "pendingApplications" },
      { href: "/admin/sellers", label: "Sellers", icon: Store },
      { href: "/admin/products", label: "Products", icon: Package },
      { href: "/admin/categories", label: "Categories", icon: Layers },
      { href: "/admin/orders", label: "Orders", icon: ShoppingCart },
      { href: "/admin/users", label: "Users", icon: Users },
    ],
  },
  {
    title: "Money",
    links: [
      { href: "/admin/transactions", label: "Transactions", icon: CreditCard },
      { href: "/admin/payment-alerts", label: "Payment alerts", icon: ShieldAlert, badge: "paymentAlerts" },
      { href: "/admin/payouts", label: "Payouts", icon: Wallet, badge: "pendingPayouts" },
      { href: "/admin/coupons", label: "Coupons", icon: Ticket },
    ],
  },
  {
    title: "Trust & Comms",
    links: [
      { href: "/admin/disputes", label: "Disputes", icon: AlertTriangle, badge: "openDisputes" },
      { href: "/admin/reviews", label: "Reviews", icon: Star, badge: "reportedReviews" },
      { href: "/admin/announcements", label: "Announcements", icon: Megaphone },
    ],
  },
  {
    title: "System",
    links: [
      { href: "/admin/audit-logs", label: "Audit Logs", icon: Activity },
      { href: "/admin/settings", label: "Settings", icon: Settings },
    ],
  },
];

// The collapsed/expanded choice is remembered in localStorage. Read through
// useSyncExternalStore so the server render (always expanded) and the first
// client render agree, and the stored choice applies right after.
const COLLAPSED_KEY = "admin-sidebar-collapsed";
const collapsedListeners = new Set<() => void>();
function subscribeCollapsed(onChange: () => void) {
  collapsedListeners.add(onChange);
  return () => collapsedListeners.delete(onChange);
}
function readCollapsed() {
  try {
    return localStorage.getItem(COLLAPSED_KEY) === "1";
  } catch {
    return false;
  }
}
function writeCollapsed(value: boolean) {
  try {
    localStorage.setItem(COLLAPSED_KEY, value ? "1" : "0");
  } catch {
    // Private mode or storage full: the choice just isn't remembered.
  }
  collapsedListeners.forEach((fn) => fn());
}

interface SidebarProps {
  isMobileMenuOpen: boolean;
  badges?: AdminBadges;
}

export default function Sidebar({ isMobileMenuOpen, badges }: SidebarProps) {
  const site = useSite();
  const pathname = usePathname();
  const queryClient = useQueryClient();
  const storedCollapsed = useSyncExternalStore(subscribeCollapsed, readCollapsed, () => false);
  // The mobile drawer always shows labels.
  const collapsed = storedCollapsed && !isMobileMenuOpen;

  // Start loading a page's data while the pointer is on its link: by the
  // time the click lands it is often already there. Fresh data isn't refetched.
  const prefetch = (href: string) => {
    adminPagePrefetch[href]?.().forEach((options) => {
      void queryClient.prefetchQuery(options as Parameters<typeof queryClient.prefetchQuery>[0]);
    });
  };

  return (
    <aside
      className={`${
        isMobileMenuOpen ? "translate-x-0" : "-translate-x-full"
      } md:translate-x-0 fixed inset-y-0 left-0 z-50 md:relative md:z-20 ${
        collapsed ? "w-[80px]" : "w-72"
      } h-full bg-[#0f1117] flex flex-col transition-all duration-300 ease-in-out flex-shrink-0 shadow-[4px_0_24px_rgba(0,0,0,0.5)] overflow-hidden`}
      aria-label="Admin navigation"
    >
      {/* Logo & Toggle */}
      <div className="p-5 flex items-center justify-between min-h-[88px]">
        {!collapsed && (
          <Link href="/admin" className="flex items-center gap-3 group">
            <div className="h-10 w-10 bg-gradient-to-br from-green-400 to-emerald-600 rounded-xl flex items-center justify-center flex-shrink-0 shadow-lg shadow-green-500/20 group-hover:scale-105 transition-transform duration-300">
              <Store className="h-5 w-5 text-white" />
            </div>
            <div className="overflow-hidden">
              <h1 className="font-bold text-white text-base tracking-tight whitespace-nowrap">
                {site.name}
              </h1>
              <p className="text-[10px] text-green-400 uppercase tracking-widest font-semibold mt-0.5 whitespace-nowrap">
                Admin Portal
              </p>
            </div>
          </Link>
        )}
        <button
          type="button"
          onClick={() => writeCollapsed(!storedCollapsed)}
          className={`hidden md:block p-2 text-slate-400 hover:text-white hover:bg-slate-800 rounded-xl transition-all duration-200 flex-shrink-0 ${
            collapsed ? "mx-auto" : ""
          }`}
          aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
          title={collapsed ? "Expand sidebar" : "Collapse sidebar"}
        >
          {collapsed ? <Menu className="h-5 w-5" /> : <ChevronLeft className="h-5 w-5" />}
        </button>
      </div>

      {/* Navigation */}
      <nav className="flex-1 px-3 pb-4 overflow-y-auto scrollbar-hide">
        {sections.map((section) => (
          <div key={section.title} className="mb-4">
            {collapsed ? (
              <div className="mx-3 mb-2 border-t border-slate-800" aria-hidden="true" />
            ) : (
              <p className="px-3 mb-1.5 text-[10px] font-semibold uppercase tracking-widest text-slate-600">
                {section.title}
              </p>
            )}
            <div className="space-y-0.5">
              {section.links.map((link) => {
                const isActive =
                  link.href === "/admin" ? pathname === "/admin" : pathname.startsWith(link.href);
                const count = link.badge ? badges?.[link.badge] ?? 0 : 0;

                return (
                  <Link
                    key={link.href}
                    href={link.href}
                    onMouseEnter={() => prefetch(link.href)}
                    onFocus={() => prefetch(link.href)}
                    aria-current={isActive ? "page" : undefined}
                    className={`relative flex items-center gap-3.5 px-3 py-2.5 rounded-lg text-sm font-medium transition-colors duration-200 group ${
                      isActive
                        ? "text-white bg-slate-800 border-l-4 border-green-400 rounded-l-none"
                        : "text-slate-400 hover:bg-slate-800 hover:text-white border-l-4 border-transparent rounded-l-none"
                    } ${collapsed ? "justify-center border-l-0 rounded-lg px-2" : ""}`}
                    title={collapsed ? `${link.label}${count ? ` (${count})` : ""}` : undefined}
                  >
                    <link.icon
                      className={`h-5 w-5 flex-shrink-0 transition-colors duration-200 ${
                        isActive ? "text-green-400" : "text-slate-500 group-hover:text-slate-300"
                      }`}
                    />
                    {!collapsed && (
                      <>
                        <span className="flex-1 whitespace-nowrap">{link.label}</span>
                        {count > 0 && (
                          <span
                            className="bg-red-500 text-white text-[10px] font-bold rounded-full h-5 min-w-[20px] flex items-center justify-center px-1.5"
                            aria-label={`${count} waiting`}
                          >
                            {count > 99 ? "99+" : count}
                          </span>
                        )}
                      </>
                    )}
                    {collapsed && count > 0 && (
                      <span className="absolute top-1.5 right-1.5 bg-red-500 rounded-full h-2 w-2" aria-hidden="true" />
                    )}
                  </Link>
                );
              })}
            </div>
          </div>
        ))}
      </nav>
    </aside>
  );
}
