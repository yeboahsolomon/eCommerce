import type { Metadata, Viewport } from "next";
import { Inter } from "next/font/google";
import { QueryClient, dehydrate } from "@tanstack/react-query";
import "./globals.css";
import StorefrontLayoutWrapper from "@/components/shared/StorefrontLayoutWrapper";
import Providers from "./providers";
import { SITE } from "@/lib/site";
import { serverGet } from "@/lib/server-api";
import { getSite } from "@/lib/site-server";
import type { Category } from "@/types";

const inter = Inter({ subsets: ["latin"], variable: "--font-inter", display: "swap" });

/** The API's origin: connecting to it early saves a round trip on the first request */
const API_ORIGIN = (() => {
  try {
    return new URL(process.env.NEXT_PUBLIC_API_URL || "http://localhost:3001/api").origin;
  } catch {
    return null;
  }
})();

export async function generateMetadata(): Promise<Metadata> {
  const { name, tagline } = await getSite();
  return {
    metadataBase: new URL(SITE.url),
    title: { default: `${name} | ${tagline}`, template: `%s` },
    description: SITE.description,
    applicationName: name,
    icons: { icon: "/app-icon/tab", apple: "/app-icon/192" },
    openGraph: { type: "website", siteName: name, locale: "en_GH", url: "/" },
    twitter: { card: "summary_large_image" },
    formatDetection: { telephone: false },
  };
}

export const viewport: Viewport = {
  themeColor: "#2563eb",
  width: "device-width",
  initialScale: 1,
};

/**
 * The category menu (header, footer, home page) on the server: every page arrives with
 * its menu and category links in it, instead of filling them in after scripts load.
 */
async function serverState() {
  const queryClient = new QueryClient();
  const res = await serverGet<{ categories: Category[] }>("/categories", 300);
  if (res.success && res.data?.categories) queryClient.setQueryData(["categories"], res.data.categories);
  return dehydrate(queryClient);
}

export default async function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  const [state, site] = await Promise.all([serverState(), getSite()]);
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        {API_ORIGIN && <link rel="preconnect" href={API_ORIGIN} crossOrigin="use-credentials" />}
        <link rel="preconnect" href="https://images.unsplash.com" />
      </head>
      <body className={`${inter.variable} font-sans bg-background text-foreground antialiased selection:bg-primary selection:text-primary-foreground`}>
        <Providers state={state} siteName={site.name} siteTagline={site.tagline}>
            <StorefrontLayoutWrapper>
              {children}
            </StorefrontLayoutWrapper>
        </Providers>
      </body>
    </html>
  );
}
