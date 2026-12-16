import type { Metadata } from "next";
import AdminShell from "@/components/admin/AdminShell";

// Its own tab icon, so admin tabs stand out from shop tabs.
export const metadata: Metadata = {
  icons: { icon: "/app-icon/admin-tab", apple: "/app-icon/admin-192" },
};

export default function AdminLayout({ children }: { children: React.ReactNode }) {
  return <AdminShell>{children}</AdminShell>;
}
