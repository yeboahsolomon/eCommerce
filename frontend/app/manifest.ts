import type { MetadataRoute } from "next";
import { SITE } from "@/lib/site";
import { getSite } from "@/lib/site-server";

/** Lets phones add the shop to the home screen as an app. */
export default async function manifest(): Promise<MetadataRoute.Manifest> {
  const { name } = await getSite();
  return {
    name,
    short_name: name,
    description: SITE.description,
    start_url: "/",
    display: "standalone",
    background_color: "#ffffff",
    theme_color: "#2563eb",
    icons: [
      { src: "/app-icon/192", sizes: "192x192", type: "image/png" },
      { src: "/app-icon/512", sizes: "512x512", type: "image/png" },
      { src: "/app-icon/512", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}
