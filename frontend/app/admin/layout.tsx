"use client";

import { useAdminAuthStore } from "@/store/useAdminAuthStore";
import { usePathname,useRouter } from "next/navigation";
import { useEffect,useState } from "react";
import Sidebar from "@/components/admin/Sidebar";
import Topbar from "@/components/admin/Topbar";
import { api } from "@/lib/api";

export default function AdminLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const { isAuthenticated, isLoading, checkAuth } = useAdminAuthStore();
  const pathname = usePathname();
  const router = useRouter();
  const [collapsed, setCollapsed] = useState(false);
  // The mobile menu stays open only on the page where it was opened, so it
  // closes by itself on navigation (no effect needed).
  const [menuOpenOn, setMenuOpenOn] = useState<string | null>(null);
  const isMobileMenuOpen = menuOpenOn === pathname;
  const setIsMobileMenuOpen = (open: boolean) => setMenuOpenOn(open ? pathname : null);
  const [pendingApps, setPendingApps] = useState(0);

  // Allow access to login/register pages without auth
  const isAuthPage = pathname === "/admin/login" || pathname === "/admin/register";

  // Check admin auth on mount
  useEffect(() => {
    if (!isAuthPage) {
      checkAuth();
    }
  }, [isAuthPage, checkAuth]);

  useEffect(() => {
    if (!isLoading && !isAuthPage) {
      if (!isAuthenticated) {
        router.push("/admin/login");
      }
    }
  }, [isLoading, isAuthenticated, router, isAuthPage]);

  // Fetch pending application count
  useEffect(() => {
    if (isAuthenticated) {
      api.getAdminDashboardStats().then((res) => {
        if (res.success && res.data?.pendingApplications) {
          setPendingApps(res.data.pendingApplications);
        }
      }).catch(() => {});
    }
  }, [isAuthenticated]);

  // Show auth pages without layout
  if (isAuthPage) {
    return <>{children}</>;
  }

  // Loading state
  if (isLoading) {
    return (
      <div className="min-h-screen bg-slate-900 flex items-center justify-center">
        <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-white"></div>
      </div>
    );
  }

  // Not authorized
  if (!isAuthenticated) {
    return null;
  }

  return (
    <div className="fixed inset-0 z-[99999] bg-[#0B0F19] text-slate-300 flex font-sans selection:bg-blue-500/30 overflow-hidden">
      {/* Mobile Overlay */}
      {isMobileMenuOpen && (
        <div
          className="fixed inset-0 bg-black/60 backdrop-blur-sm z-40 md:hidden"
          onClick={() => setIsMobileMenuOpen(false)}
        />
      )}

      {/* Extracted Sidebar */}
      <Sidebar
        collapsed={collapsed}
        setCollapsed={setCollapsed}
        isMobileMenuOpen={isMobileMenuOpen}
        pendingApps={pendingApps}
      />

      {/* Main Content */}
      <main className="flex-1 overflow-auto min-w-0 flex flex-col relative z-10">
        {/* Glow Effects */}
        <div className="absolute top-0 left-1/4 w-96 h-96 bg-blue-600/10 rounded-full blur-[120px] pointer-events-none"></div>
        <div className="absolute bottom-0 right-1/4 w-96 h-96 bg-purple-600/10 rounded-full blur-[120px] pointer-events-none"></div>

        {/* Extracted Topbar */}
        <Topbar setIsMobileMenuOpen={setIsMobileMenuOpen} pendingAlertsCount={pendingApps} />

        {/* Page content */}
        <div className="p-4 md:p-6 pb-20 md:pb-6">{children}</div>
      </main>
    </div>
  );
}
