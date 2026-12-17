'use client';
import { useIsClient } from '@/lib/client-hooks';
import { usePathname } from 'next/navigation';
import Header from "./Header";
import AnnouncementBanner from "./AnnouncementBanner";
import Footer from "./Footer";
import MobileNav from "./MobileNav";
import BottomNav from "./BottomNav";
import CompareBar from "./CompareBar";

/** Parts of the site with their own menu and layout, instead of the shop's header and footer. */
const OWN_SHELL = ['/admin', '/seller/dashboard'];

export default function StorefrontLayoutWrapper({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const hasOwnShell = OWN_SHELL.some((path) => pathname === path || pathname?.startsWith(`${path}/`));
  const mounted = useIsClient();

  if (hasOwnShell) {
    return <>{children}</>;
  }

  // Storefront: show header/footer only after mount to avoid hydration issues
  // with dynamic client-only components (MobileNav, BottomNav, etc.)
  if (!mounted) {
    return (
      <main className="min-h-screen max-w-store mx-auto px-4 py-6 mb-20 md:mb-0">
        {children}
      </main>
    );
  }

  return (
    <>
      <Header />
      <AnnouncementBanner />
      <main className="min-h-screen max-w-store mx-auto px-4 py-6 mb-20 md:mb-0">
        {children}
      </main>
      <Footer />
      <MobileNav />
      <BottomNav />
      <CompareBar />
    </>
  );
}
