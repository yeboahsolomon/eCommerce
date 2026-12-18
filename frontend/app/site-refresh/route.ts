import { revalidateTag } from "next/cache";
import { webServerKey } from "@/lib/axios";
import { getSite, SITE_TAG } from "@/lib/site-server";

const API_URL = process.env.NEXT_PUBLIC_API_URL || "http://localhost:3001/api";

/** The name and tagline the API has now, past every cache; null when it can't be reached. */
async function currentBranding(): Promise<{ name: string; tagline: string } | null> {
  try {
    const key = await webServerKey();
    const res = await fetch(`${API_URL}/site?fresh=${Date.now()}`, {
      cache: "no-store",
      headers: key ? { "X-Web-Server-Key": key } : {},
      signal: AbortSignal.timeout(5000),
    });
    const body = (await res.json().catch(() => null)) as { data?: { name?: string; tagline?: string } } | null;
    const name = body?.data?.name?.trim();
    return res.ok && name ? { name, tagline: body?.data?.tagline?.trim() ?? "" } : null;
  } catch {
    return null;
  }
}

// One check at a time, and at most one every 2 seconds: the route needs no sign-in, so
// it must not become a way to make the web server call the API on every request.
let lastCheck = 0;
let running: Promise<boolean> | null = null;

async function refreshIfChanged(): Promise<boolean> {
  const [cached, fresh] = await Promise.all([getSite(), currentBranding()]);
  if (!fresh || (fresh.name === cached.name && fresh.tagline === cached.tagline)) return false;
  // Every page shows the name: they are all built again on their next visit
  revalidateTag(SITE_TAG, { expire: 0 });
  return true;
}

/**
 * Called by the admin settings page after the platform's name or tagline was saved, so the
 * change shows at once instead of within 5 minutes. Only refreshes when the API's values
 * differ from the ones the pages were built with, so calling it changes nothing otherwise.
 */
export async function POST() {
  if (!running && Date.now() - lastCheck < 2000) return Response.json({ refreshed: false, throttled: true });
  if (!running) {
    lastCheck = Date.now();
    running = refreshIfChanged().finally(() => {
      running = null;
    });
  }
  return Response.json({ refreshed: await running });
}
