import type { Metadata } from "next";
import { HydrationBoundary, QueryClient, dehydrate } from "@tanstack/react-query";
import HomeClient from "@/components/home/HomeClient";
import { jsonLd } from "@/lib/json-ld";
import { serverGet } from "@/lib/server-api";
import { SITE } from "@/lib/site";
import type { DealOfTheDay, HomepageFeeds } from "@/types";

export const metadata: Metadata = {
  title: `${SITE.name} | ${SITE.tagline}`,
  description: `${SITE.description}. Shop phones, fashion, groceries and more from trusted Ghanaian sellers, with delivery across Ghana.`,
  alternates: { canonical: "/" },
};

/** Lets search engines show the shop's name and a search box for it in results */
const siteJsonLd = jsonLd({
  "@context": "https://schema.org",
  "@graph": [
    { "@type": "Organization", "@id": `${SITE.url}/#organization`, name: SITE.name, url: SITE.url, logo: `${SITE.url}/app-icon/512` },
    {
      "@type": "WebSite",
      "@id": `${SITE.url}/#website`,
      name: SITE.name,
      url: SITE.url,
      publisher: { "@id": `${SITE.url}/#organization` },
      potentialAction: {
        "@type": "SearchAction",
        target: { "@type": "EntryPoint", urlTemplate: `${SITE.url}/search?q={search_term_string}` },
        "query-input": "required name=search_term_string",
      },
    },
  ],
});

/**
 * The product rows and the deal of the day come with the page, built on the server and
 * shared by all visitors for a couple of minutes: the page shows products at once, and
 * search engines see them.
 */
export default async function Home() {
  const [feeds, deal] = await Promise.all([
    serverGet<HomepageFeeds>("/products/homepage-feeds", 120),
    serverGet<DealOfTheDay | null>("/products/deal-of-the-day", 300),
  ]);
  const queryClient = new QueryClient();
  if (feeds.success && feeds.data) queryClient.setQueryData(["homepage-feeds"], feeds.data);
  if (deal.success) queryClient.setQueryData(["deal-of-the-day"], deal.data ?? null);

  return (
    <HydrationBoundary state={dehydrate(queryClient)}>
      <script type="application/ld+json" dangerouslySetInnerHTML={siteJsonLd} />
      <HomeClient />
    </HydrationBoundary>
  );
}
