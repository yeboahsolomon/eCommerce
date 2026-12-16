"use client";

import { useAdminAuthStore } from "@/store/useAdminAuthStore";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import Sidebar from "@/components/admin/Sidebar";
import Topbar from "@/components/admin/Topbar";
import { adminQueries } from "@/lib/admin-queries";

export default function AdminLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const { isAuthenticated, isLoading, checkAuth } = useAdminAuthStore();
  const pathname = usePathname();
  const router = useRouter();
  // The mobile menu stays open only on the page where it was opened, so it
  // closes by itself on navigation (no effect needed).
  const [menuOpenOn, setMenuOpenOn] = useState<string | null>(null);
  const isMobileMenuOpen = menuOpenOn === pathname;
  const setIsMobileMenuOpen = (open: boolean) => setMenuOpenOn(open ? pathname : null);

  // Allow access to the login page without auth
  const isAuthPage = pathname === "/admin/login";

  // proxy.ts has already checked the session cookie before this page was
  // served, so the shell and the page render straight away, and the
  // profile is loaded alongside the page's own data rather than before it.
  useEffect(() => {
    if (!isAuthPage) {
      checkAuth();
    }
  }, [isAuthPage, checkAuth]);

  // The session was refused after all (expired, account deactivated).
  useEffect(() => {
    if (!isAuthPage && !isLoading && !isAuthenticated) {
      router.replace("/admin/login");
    }
  }, [isLoading, isAuthenticated, router, isAuthPage]);

  const { data: badges } = useQuery({ ...adminQueries.badges(), enabled: !isAuthPage });

  // Show auth pages without layout
  if (isAuthPage) {
    return <>{children}</>;
  }

  return (
    <div className="fixed inset-0 z-[99999] bg-[#0B0F19] text-slate-300 flex font-sans selection:bg-blue-500/30 overflow-hidden">
      {/* Mobile Overlay */}
      {isMobileMenuOpen && (
        <div
          className="fixed inset-0 bg-black/60 backdrop-blur-sm z-40 md:hidden"
          onClick={() => setIsMobileMenuOpen(false)}
          aria-hidden="true"
        />
      )}

      <Sidebar isMobileMenuOpen={isMobileMenuOpen} badges={badges} />

      {/* Main Content */}
      <main className="flex-1 overflow-auto min-w-0 flex flex-col relative z-10">
        {/* Glow effects, clipped: on a phone they are wider than the screen */}
        <div className="absolute inset-0 overflow-hidden pointer-events-none" aria-hidden="true">
          <div className="absolute top-0 left-1/4 w-96 h-96 bg-blue-600/10 rounded-full blur-[120px]"></div>
          <div className="absolute bottom-0 right-1/4 w-96 h-96 bg-purple-600/10 rounded-full blur-[120px]"></div>
        </div>

        <Topbar setIsMobileMenuOpen={setIsMobileMenuOpen} />

        {/* Page content */}
        <div className="p-4 md:p-6 pb-20 md:pb-6">{children}</div>
      </main>
    </div>
  );
}
