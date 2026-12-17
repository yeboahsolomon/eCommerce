import type { Metadata } from "next";
import SellerShell from "@/components/seller/SellerShell";
import { SITE } from "@/lib/site";

// Its own title and tab icon, so dashboard tabs stand out from shop tabs.
export const metadata: Metadata = {
  title: `Seller dashboard | ${SITE.name}`,
  icons: { icon: "/app-icon/seller-tab", apple: "/app-icon/seller-192" },
  robots: { index: false, follow: false },
};

export default function SellerDashboardLayout({ children }: { children: React.ReactNode }) {
  return <SellerShell>{children}</SellerShell>;
}
