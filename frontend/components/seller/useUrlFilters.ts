import { usePathname, useSearchParams } from "next/navigation";

/**
 * A list's filter, search and page number, kept in the address: Back returns
 * to the same list, and other pages can link to a filtered one.
 */
export function useUrlFilters() {
  const params = useSearchParams();
  const pathname = usePathname();

  /** Changing anything but the page goes back to the first page. */
  const set = (changes: Record<string, string | number | undefined>) => {
    const next = new URLSearchParams(params);
    if (!("page" in changes)) next.delete("page");
    for (const [key, value] of Object.entries(changes)) {
      if (value === undefined || value === "" || (key === "page" && value === 1)) next.delete(key);
      else next.set(key, String(value));
    }
    const query = next.toString();
    // Not router.replace: that asks the server for the page first, so a filter
    // would only react after a round trip. Next.js keeps useSearchParams in step.
    window.history.replaceState(null, "", query ? `${pathname}?${query}` : pathname);
    if ("page" in changes) window.scrollTo(0, 0);
  };

  return {
    page: Math.max(1, Number.parseInt(params.get("page") ?? "", 10) || 1),
    search: params.get("search") ?? "",
    /** The value in the address when it is one of the choices, otherwise the first choice. */
    oneOf: <T extends string>(key: string, choices: readonly T[]): T => choices.find((c) => c === params.get(key)) ?? choices[0],
    set,
  };
}
