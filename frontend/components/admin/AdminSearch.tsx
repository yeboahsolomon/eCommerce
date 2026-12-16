"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import { Loader2, Package, Search, ShoppingCart, Store, User, X } from "lucide-react";
import { adminQueries, useDebouncedValue } from "@/lib/admin-queries";
import type { AdminSearchResults } from "@/types/admin";

const MIN_LENGTH = 2;

/** The results as groups of links, leaving out the empty groups. */
function toGroups({ orders, sellers, products, users }: AdminSearchResults) {
  return [
    {
      label: "Orders",
      icon: ShoppingCart,
      items: orders.map((o) => ({
        id: o.id,
        title: `#${o.orderNumber}`,
        detail: `${o.shippingFullName} · ₵${(o.totalInPesewas / 100).toLocaleString(undefined, { minimumFractionDigits: 2 })} · ${o.status.toLowerCase().replace(/_/g, " ")}`,
        href: `/admin/orders/${o.id}`,
      })),
    },
    {
      label: "Users",
      icon: User,
      items: users.map((u) => ({ id: u.id, title: `${u.firstName} ${u.lastName}`, detail: u.email, href: `/admin/users/${u.id}` })),
    },
    {
      label: "Sellers",
      icon: Store,
      items: sellers.map((s) => ({
        id: s.id,
        title: s.businessName,
        detail: `${s.user.firstName} ${s.user.lastName}`,
        href: `/admin/sellers/${s.id}`,
      })),
    },
    {
      label: "Products",
      icon: Package,
      items: products.map((p) => ({
        id: p.id,
        title: p.name,
        detail: p.seller?.businessName ?? "Platform",
        // Products have no page of their own here: open the list at this one
        href: `/admin/products?search=${encodeURIComponent(p.name)}`,
      })),
    },
  ].filter((group) => group.items.length > 0);
}

/** Finds an order, person, store or product from any admin page. */
export default function AdminSearch() {
  const router = useRouter();
  const [text, setText] = useState("");
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const boxRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  const typed = text.trim();
  const query = useDebouncedValue(typed);
  const { data, isError } = useQuery({ ...adminQueries.search(query), enabled: query.length >= MIN_LENGTH });

  // Only results for what is in the box now, so Enter never opens an older match
  const ready = data && query === typed;
  const groups = ready ? toGroups(data) : [];
  const items = groups.flatMap((group) => group.items);
  const showPanel = open && typed.length >= MIN_LENGTH;

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setOpen(true);
        inputRef.current?.focus();
      }
    };
    const onPointer = (e: MouseEvent) => {
      if (!boxRef.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("keydown", onKey);
    document.addEventListener("mousedown", onPointer);
    return () => {
      document.removeEventListener("keydown", onKey);
      document.removeEventListener("mousedown", onPointer);
    };
  }, []);

  const close = () => {
    setOpen(false);
    inputRef.current?.blur();
  };

  const go = (href: string) => {
    setText("");
    close();
    router.push(href);
  };

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "Escape") close();
    else if (e.key === "Enter" && items[active]) go(items[active].href);
    else if ((e.key === "ArrowDown" || e.key === "ArrowUp") && items.length > 0) {
      e.preventDefault();
      const next = (active + (e.key === "ArrowDown" ? 1 : -1) + items.length) % items.length;
      setActive(next);
      document.getElementById(`admin-search-${next}`)?.scrollIntoView({ block: "nearest" });
    }
  };

  return (
    <div ref={boxRef} className="min-w-0 md:relative md:w-full md:max-w-md">
      {/* Phones: an icon that opens the box over the bar */}
      <button
        type="button"
        onClick={() => {
          setOpen(true);
          inputRef.current?.focus();
        }}
        aria-label="Search"
        className="md:hidden p-2 text-slate-400 hover:text-white"
      >
        <Search className="h-5 w-5" />
      </button>

      <div
        className={
          open
            ? "absolute inset-0 z-10 flex items-center bg-[#0f1117] px-4 md:static md:bg-transparent md:p-0"
            : "absolute inset-x-0 top-0 h-0 overflow-hidden opacity-0 md:static md:h-auto md:overflow-visible md:opacity-100"
        }
      >
        <div className="relative w-full">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500" />
          <input
            ref={inputRef}
            type="text"
            role="combobox"
            aria-label="Search orders, users, sellers and products"
            aria-expanded={showPanel}
            aria-controls="admin-search-results"
            aria-activedescendant={showPanel && items[active] ? `admin-search-${active}` : undefined}
            autoComplete="off"
            maxLength={100}
            placeholder="Search orders, users, sellers, products"
            value={text}
            onFocus={() => setOpen(true)}
            onChange={(e) => {
              setText(e.target.value);
              setActive(0);
              setOpen(true);
            }}
            onKeyDown={onKeyDown}
            className="w-full rounded-lg border border-slate-700 bg-slate-800/60 py-2 pl-9 pr-16 text-sm text-white placeholder-slate-500 focus:border-green-500 focus:outline-none"
          />
          {open ? (
            <button
              type="button"
              onClick={() => {
                setText("");
                close();
              }}
              aria-label="Close search"
              className="absolute right-2 top-1/2 -translate-y-1/2 p-1 text-slate-500 hover:text-white"
            >
              <X className="h-4 w-4" />
            </button>
          ) : (
            <kbd className="pointer-events-none absolute right-3 top-1/2 hidden -translate-y-1/2 text-[11px] text-slate-500 lg:block">
              Ctrl K
            </kbd>
          )}
        </div>
      </div>

      {showPanel && (
        <div
          id="admin-search-results"
          role="listbox"
          aria-label="Search results"
          className="absolute inset-x-4 top-full z-50 mt-2 max-h-[70vh] overflow-y-auto rounded-xl border border-slate-800 bg-slate-900 py-2 shadow-xl md:inset-x-0"
        >
          {groups.map((group) => (
            <div key={group.label} role="group" aria-label={group.label}>
              <p className="px-4 pb-1 pt-2 text-xs font-semibold text-slate-500">{group.label}</p>
              {group.items.map((item) => {
                const index = items.indexOf(item);
                return (
                  <button
                    key={item.id}
                    id={`admin-search-${index}`}
                    type="button"
                    role="option"
                    aria-selected={index === active}
                    tabIndex={-1}
                    onMouseEnter={() => setActive(index)}
                    onClick={() => go(item.href)}
                    className={`flex w-full items-center gap-3 px-4 py-2 text-left ${index === active ? "bg-slate-800" : ""}`}
                  >
                    <group.icon className="h-4 w-4 shrink-0 text-slate-500" />
                    <span className="min-w-0">
                      <span className="block truncate text-sm text-white">{item.title}</span>
                      <span className="block truncate text-xs text-slate-400">{item.detail}</span>
                    </span>
                  </button>
                );
              })}
            </div>
          ))}
          {items.length === 0 && (
            <p role="status" className="flex items-center gap-2 px-4 py-3 text-sm text-slate-400">
              {ready ? (
                `Nothing found for "${typed}"`
              ) : isError && query === typed ? (
                "The search didn't work. Please try again."
              ) : (
                <><Loader2 className="h-4 w-4 animate-spin" /> Searching...</>
              )}
            </p>
          )}
        </div>
      )}
    </div>
  );
}
