import type { MetadataRoute } from "next";
import { SITE } from "@/lib/site";

export default function robots(): MetadataRoute.Robots {
  return {
    rules: {
      userAgent: "*",
      allow: "/",
      // Private or personal pages: nothing in them for search engines.
      disallow: ["/admin", "/account", "/auth", "/cart", "/checkout", "/compare", "/order-success", "/payment", "/seller/dashboard", "/track"],
    },
    sitemap: `${SITE.url}/sitemap.xml`,
  };
}
