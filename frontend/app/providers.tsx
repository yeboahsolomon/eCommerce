
"use client";

import { HydrationBoundary, QueryClient, QueryClientProvider, type DehydratedState } from "@tanstack/react-query";
import { ReactQueryDevtools } from "@tanstack/react-query-devtools";
import { useState } from "react";
import { AuthProvider } from "@/context/AuthContext";
import { CartProvider } from "@/context/CartContext";
import { WishlistProvider } from "@/context/WishlistContext";
import { SiteProvider } from "@/context/SiteContext";
import { Toaster } from "sonner";

/**
 * state: data the server already fetched (the category menu), so it shows with the page.
 * siteName, siteTagline: the platform's name and tagline, as the super admin set them.
 */
export default function Providers({
  children,
  state,
  siteName,
  siteTagline,
}: {
  children: React.ReactNode;
  state?: DehydratedState;
  siteName: string;
  siteTagline: string;
}) {
  const [queryClient] = useState(() => new QueryClient({
    defaultOptions: {
      queries: {
        staleTime: 60 * 1000, // 1 minute
        refetchOnWindowFocus: false,
      },
    },
  }));

  return (
    <SiteProvider name={siteName} tagline={siteTagline}>
    <QueryClientProvider client={queryClient}>
      <HydrationBoundary state={state}>
      <AuthProvider>
        <CartProvider>
          <WishlistProvider>
            {children}
            <Toaster richColors position="top-center" />
          </WishlistProvider>
        </CartProvider>
      </AuthProvider>
      </HydrationBoundary>
      <ReactQueryDevtools initialIsOpen={false} />
    </QueryClientProvider>
    </SiteProvider>
  );
}
