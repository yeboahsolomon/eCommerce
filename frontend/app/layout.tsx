import type { Metadata } from "next";
import { Inter } from "next/font/google";
import "./globals.css";
import StorefrontLayoutWrapper from "@/components/shared/StorefrontLayoutWrapper";
import Providers from "./providers";
import { SITE } from "@/lib/site";

const inter = Inter({ subsets: ["latin"], variable: "--font-inter" });

export const metadata: Metadata = {
  metadataBase: new URL(SITE.url),
  title: SITE.name,
  description: SITE.description,
  icons: { icon: "/app-icon/tab", apple: "/app-icon/192" },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" suppressHydrationWarning>
      <body className={`${inter.variable} font-sans bg-background text-foreground antialiased selection:bg-primary selection:text-primary-foreground`}>
        <Providers>
            <StorefrontLayoutWrapper>
              {children}
            </StorefrontLayoutWrapper>
        </Providers>
      </body>
    </html>
  );
}

