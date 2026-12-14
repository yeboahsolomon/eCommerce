"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useState, useRef, useEffect } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Menu, User, Key, LogOut, Shield, ExternalLink } from "lucide-react";
import { useAdminAuthStore } from "@/store/useAdminAuthStore";
import AdminNotificationCenter from "@/components/admin/AdminNotificationCenter";

// Page titles by route segment.
const titleMap: Record<string, string> = {
  admin: "Dashboard",
  analytics: "Analytics",
  applications: "Seller Applications",
  sellers: "Sellers",
  orders: "Orders",
  products: "Products",
  users: "Users",
  transactions: "Transactions",
  payouts: "Payouts",
  coupons: "Coupons",
  disputes: "Disputes",
  announcements: "Announcements",
  "audit-logs": "Audit Logs",
  settings: "Settings",
};

// Detail pages (/admin/sellers/<id>) are titled after their section.
const detailTitles: Record<string, string> = {
  applications: "Application Review",
  sellers: "Seller Details",
  users: "User Details",
  orders: "Order Details",
};

function pageTitle(pathname: string): string {
  const segments = pathname.split("/").filter(Boolean);
  const last = segments[segments.length - 1];
  if (titleMap[last]) return titleMap[last];
  const parent = segments[segments.length - 2];
  return detailTitles[parent] ?? titleMap[parent] ?? "Dashboard";
}

interface TopbarProps {
  setIsMobileMenuOpen: (val: boolean) => void;
}

export default function Topbar({ setIsMobileMenuOpen }: TopbarProps) {
  const pathname = usePathname();
  const router = useRouter();
  const queryClient = useQueryClient();
  const { admin, logout } = useAdminAuthStore();
  const [dropdownOpen, setDropdownOpen] = useState(false);
  const dropdownRef = useRef<HTMLDivElement>(null);

  // Close the profile menu on an outside click or Escape.
  useEffect(() => {
    if (!dropdownOpen) return;
    function handleClickOutside(event: MouseEvent) {
      if (dropdownRef.current && !dropdownRef.current.contains(event.target as Node)) {
        setDropdownOpen(false);
      }
    }
    function handleKey(event: KeyboardEvent) {
      if (event.key === "Escape") setDropdownOpen(false);
    }
    document.addEventListener("mousedown", handleClickOutside);
    document.addEventListener("keydown", handleKey);
    return () => {
      document.removeEventListener("mousedown", handleClickOutside);
      document.removeEventListener("keydown", handleKey);
    };
  }, [dropdownOpen]);

  const getInitials = () => {
    if (!admin?.name) return "SA";
    const parts = admin.name.trim().split(/\s+/);
    if (parts.length >= 2) return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
    return parts[0].slice(0, 2).toUpperCase();
  };

  const handleLogout = async () => {
    setDropdownOpen(false);
    await logout();
    // Cached admin data must not outlive the session.
    queryClient.removeQueries({ queryKey: ["admin"] });
    router.push("/admin/login");
  };

  const menuItemClass =
    "w-full text-left px-4 py-2 text-sm text-slate-300 hover:bg-slate-800 hover:text-white flex items-center gap-2 transition-colors";

  return (
    <header className="bg-[#0f1117]/95 backdrop-blur px-4 md:px-8 py-3.5 sticky top-0 z-30 border-b border-slate-800">
      <div className="flex items-center justify-between gap-4">
        {/* Left: Mobile Toggle & Page Title */}
        <div className="flex items-center gap-3 min-w-0">
          <button
            type="button"
            className="md:hidden p-2 -ml-2 text-slate-400 hover:text-white"
            onClick={() => setIsMobileMenuOpen(true)}
            aria-label="Open menu"
          >
            <Menu className="h-6 w-6" />
          </button>
          <h2 className="text-lg md:text-xl font-semibold text-white truncate">{pageTitle(pathname)}</h2>
        </div>

        {/* Right: Actions & Profile */}
        <div className="flex items-center gap-2 sm:gap-4 flex-shrink-0">
          <Link
            href="/"
            target="_blank"
            className="hidden lg:inline-flex items-center gap-1.5 text-xs text-slate-400 hover:text-white px-3 py-1.5 rounded-lg hover:bg-slate-800 transition-colors"
          >
            View store <ExternalLink className="h-3.5 w-3.5" />
          </Link>

          <AdminNotificationCenter />

          <span className="hidden sm:inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold bg-green-600 text-white shadow-lg shadow-green-600/20 tracking-wide">
            <Shield className="w-3.5 h-3.5" />
            SUPERADMIN
          </span>

          {/* User Profile Dropdown */}
          <div className="relative" ref={dropdownRef}>
            <button
              type="button"
              onClick={() => setDropdownOpen(!dropdownOpen)}
              aria-label="Account menu"
              aria-haspopup="menu"
              aria-expanded={dropdownOpen}
              className="h-9 w-9 bg-gradient-to-br from-green-500 to-emerald-700 rounded-full flex items-center justify-center text-white font-bold text-sm shadow-md border border-slate-700 hover:border-slate-500 transition-all focus:outline-none focus:ring-2 focus:ring-green-500 focus:ring-offset-2 focus:ring-offset-[#0f1117]"
            >
              {getInitials()}
            </button>

            {dropdownOpen && (
              <div
                role="menu"
                className="absolute right-0 mt-2 w-56 bg-slate-900 border border-slate-800 rounded-xl shadow-xl py-1 z-50 animate-in fade-in slide-in-from-top-2 duration-200"
              >
                <div className="px-4 py-2 border-b border-slate-800">
                  <p className="text-sm font-medium text-white truncate">{admin?.name || "Admin"}</p>
                  <p className="text-xs text-slate-400 truncate">{admin?.email}</p>
                </div>

                <Link href="/admin/settings" role="menuitem" onClick={() => setDropdownOpen(false)} className={menuItemClass}>
                  <User className="h-4 w-4" /> Profile & settings
                </Link>
                <Link
                  href="/admin/settings#security"
                  role="menuitem"
                  onClick={() => setDropdownOpen(false)}
                  className={menuItemClass}
                >
                  <Key className="h-4 w-4" /> Password & 2-step
                </Link>
                <div className="border-t border-slate-800 my-1"></div>
                <button
                  type="button"
                  role="menuitem"
                  onClick={handleLogout}
                  className="w-full text-left px-4 py-2 text-sm text-red-400 hover:bg-red-500/10 flex items-center gap-2 transition-colors"
                >
                  <LogOut className="h-4 w-4" /> Sign Out
                </button>
              </div>
            )}
          </div>
        </div>
      </div>
    </header>
  );
}
