import { webServerKey } from "./axios";
import type { ApiResponse } from "./api/client";

const API_URL = process.env.NEXT_PUBLIC_API_URL || "http://localhost:3001/api";

/**
 * A GET to the API from the web server, for pages built there. The answer is kept by
 * Next.js for `revalidate` seconds and shared by every visitor in that time, so a busy
 * page costs the API one request a minute rather than one per visitor.
 * Never for anything personal: no cookies are sent.
 */
export async function serverGet<T>(path: string, revalidate: number, tags?: string[]): Promise<ApiResponse<T>> {
  try {
    const key = await webServerKey();
    const res = await fetch(`${API_URL}${path}`, {
      headers: key ? { "X-Web-Server-Key": key } : {},
      next: { revalidate, tags },
      // A slow API must not hold a page (or a build) for long
      signal: AbortSignal.timeout(8000),
    });
    const body = (await res.json().catch(() => null)) as (ApiResponse<T> & { error?: unknown }) | null;
    if (!res.ok || !body) {
      const message = typeof body?.error === "string" ? body.error : body?.message;
      return { success: false, status: res.status, message: message || "The shop couldn't be reached" };
    }
    return body;
  } catch {
    return { success: false, message: "The shop couldn't be reached" };
  }
}
