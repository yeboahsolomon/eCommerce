"use client";

import { useEffect, useState } from "react";
import { Check, SlidersHorizontal, Star, X } from "lucide-react";
import { cn } from "@/lib/utils";
import type { ProductFacets } from "@/types";
import {
  SORT_OPTIONS,
  type ListingFilters,
  type SortKey,
  countActiveFilters,
  formatCedis,
} from "@/lib/listing-filters";

type OnChange = (changes: Partial<ListingFilters>) => void;

interface PanelProps {
  filters: ListingFilters;
  facets?: ProductFacets;
  onChange: OnChange;
}

// ─────────────────────────────────────────── Panel (shared) ──

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="py-5 border-b border-slate-100 last:border-b-0">
      <h3 className="text-sm font-bold text-slate-900 mb-3">{title}</h3>
      {children}
    </div>
  );
}

function CheckRow({
  checked,
  onToggle,
  children,
  count,
}: {
  checked: boolean;
  onToggle: () => void;
  children: React.ReactNode;
  count?: number;
}) {
  return (
    <button
      type="button"
      role="checkbox"
      aria-checked={checked}
      onClick={onToggle}
      className="w-full flex items-center gap-2.5 py-2.5 lg:py-1.5 text-sm text-slate-700 hover:text-slate-900 text-left"
    >
      <span
        className={cn(
          "h-4 w-4 rounded border flex items-center justify-center shrink-0 transition-colors",
          checked ? "bg-blue-600 border-blue-600" : "border-slate-300 bg-white",
        )}
      >
        {checked && <Check className="h-3 w-3 text-white" strokeWidth={3} />}
      </span>
      <span className="flex-1 min-w-0 truncate">{children}</span>
      {count !== undefined && <span className="text-xs text-slate-400">{count}</span>}
    </button>
  );
}

function PriceFilter({ filters, facets, onChange }: PanelProps) {
  const toCedis = (p?: number) => (p === undefined ? "" : String(Math.round(p / 100)));
  // Remounted (via key) whenever the URL's price changes, so these start in sync
  const [min, setMin] = useState(toCedis(filters.minPrice));
  const [max, setMax] = useState(toCedis(filters.maxPrice));

  const apply = () => {
    const toPesewas = (v: string) => (/^\d+$/.test(v.trim()) ? Number(v.trim()) * 100 : undefined);
    let lo = toPesewas(min);
    let hi = toPesewas(max);
    if (lo !== undefined && hi !== undefined && lo > hi) [lo, hi] = [hi, lo];
    onChange({ minPrice: lo, maxPrice: hi });
  };

  const range = facets?.price;
  return (
    <Section title="Price (₵)">
      <form
        className="flex items-center gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          apply();
        }}
      >
        <input
          inputMode="numeric"
          aria-label="Minimum price in cedis"
          placeholder={range ? String(Math.floor(range.minInPesewas / 100)) : "Min"}
          value={min}
          onChange={(e) => setMin(e.target.value.replace(/\D/g, ""))}
          className="w-full min-w-0 h-10 px-2.5 rounded-lg border border-slate-200 text-base sm:text-sm focus:border-blue-500 focus:ring-2 focus:ring-blue-100 outline-none"
        />
        <span className="text-slate-400">–</span>
        <input
          inputMode="numeric"
          aria-label="Maximum price in cedis"
          placeholder={range ? String(Math.ceil(range.maxInPesewas / 100)) : "Max"}
          value={max}
          onChange={(e) => setMax(e.target.value.replace(/\D/g, ""))}
          className="w-full min-w-0 h-10 px-2.5 rounded-lg border border-slate-200 text-base sm:text-sm focus:border-blue-500 focus:ring-2 focus:ring-blue-100 outline-none"
        />
        <button
          type="submit"
          className="h-10 px-3 rounded-lg bg-slate-900 text-white text-sm font-semibold hover:bg-slate-800 shrink-0"
        >
          Go
        </button>
      </form>
    </Section>
  );
}

function FilterPanel({ filters, facets, onChange }: PanelProps) {
  const toggleRegion = (name: string) =>
    onChange({
      regions: filters.regions.includes(name)
        ? filters.regions.filter((r) => r !== name)
        : [...filters.regions, name],
    });

  return (
    <div>
      <PriceFilter
        key={`${filters.minPrice ?? ""}-${filters.maxPrice ?? ""}`}
        filters={filters}
        facets={facets}
        onChange={onChange}
      />

      <Section title="Availability & deals">
        <CheckRow checked={filters.inStock} onToggle={() => onChange({ inStock: !filters.inStock })}>
          In stock only
        </CheckRow>
        <CheckRow checked={filters.onSale} onToggle={() => onChange({ onSale: !filters.onSale })}>
          On sale
        </CheckRow>
      </Section>

      <Section title="Customer rating">
        {[4, 3, 2].map((n) => (
          <CheckRow
            key={n}
            checked={filters.minRating === n}
            onToggle={() => onChange({ minRating: filters.minRating === n ? undefined : n })}
          >
            <span className="inline-flex items-center gap-1">
              {Array.from({ length: 5 }).map((_, i) => (
                <Star
                  key={i}
                  className={cn("h-3.5 w-3.5", i < n ? "fill-amber-400 text-amber-400" : "text-slate-300")}
                />
              ))}
              <span className="ml-1">& up</span>
            </span>
          </CheckRow>
        ))}
      </Section>

      {facets && facets.regions.length > 0 && (
        <Section title="Ships from">
          {facets.regions.map((r) => (
            <CheckRow
              key={r.name}
              checked={filters.regions.includes(r.name)}
              onToggle={() => toggleRegion(r.name)}
              count={r.count}
            >
              {r.name}
            </CheckRow>
          ))}
        </Section>
      )}

      {facets && facets.sellers.length > 1 && (
        <Section title="Seller">
          <div className="max-h-56 overflow-y-auto pr-1">
            {facets.sellers.map((s) => (
              <CheckRow
                key={s.slug}
                checked={filters.seller === s.slug}
                onToggle={() => onChange({ seller: filters.seller === s.slug ? undefined : s.slug })}
                count={s.count}
              >
                {s.name}
              </CheckRow>
            ))}
          </div>
        </Section>
      )}
    </div>
  );
}

// ─────────────────────────────────────────── Desktop sidebar ──

export function FilterSidebar(props: PanelProps & { onClear: () => void }) {
  const active = countActiveFilters(props.filters);
  return (
    <aside className="hidden lg:block w-64 shrink-0" aria-label="Filters">
      <div className="sticky top-24 bg-white rounded-2xl border border-slate-100 shadow-sm px-5 py-2 max-h-[calc(100vh-7rem)] overflow-y-auto">
        <div className="flex items-center justify-between pt-3 pb-1">
          <h2 className="font-bold text-slate-900 flex items-center gap-2">
            <SlidersHorizontal className="h-4 w-4" /> Filters
          </h2>
          {active > 0 && (
            <button onClick={props.onClear} className="text-xs font-semibold text-blue-600 hover:underline">
              Clear all
            </button>
          )}
        </div>
        <FilterPanel {...props} />
      </div>
    </aside>
  );
}

// ─────────────────────────────────────────── Tablet / phone ──

export function FilterDrawerButton({ filters, onClick }: { filters: ListingFilters; onClick: () => void }) {
  const active = countActiveFilters(filters);
  return (
    <button
      onClick={onClick}
      className="lg:hidden inline-flex items-center gap-2 h-10 px-3 rounded-lg border border-slate-200 bg-white text-sm font-medium text-slate-700 hover:bg-slate-50"
    >
      <SlidersHorizontal className="h-4 w-4" />
      Filters
      {active > 0 && (
        <span className="h-5 min-w-5 px-1 rounded-full bg-blue-600 text-white text-xs font-bold flex items-center justify-center">
          {active}
        </span>
      )}
    </button>
  );
}

export function FilterDrawer(
  props: PanelProps & { open: boolean; onClose: () => void; onClear: () => void; resultCount?: number },
) {
  const { open, onClose } = props;

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    document.addEventListener("keydown", onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = prev;
    };
  }, [open, onClose]);

  return (
    <div className={cn("lg:hidden", !open && "pointer-events-none")} aria-hidden={!open}>
      <div
        onClick={onClose}
        className={cn("fixed inset-0 z-[60] bg-black/40 transition-opacity", open ? "opacity-100" : "opacity-0")}
      />
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Filters"
        className={cn(
          "fixed inset-y-0 left-0 z-[60] w-[88%] max-w-sm bg-white flex flex-col transition-[transform,visibility] duration-300",
          open ? "translate-x-0 visible shadow-2xl" : "-translate-x-full invisible",
        )}
      >
        <div className="flex items-center justify-between px-5 py-4 border-b border-slate-100">
          <h2 className="font-bold text-slate-900 flex items-center gap-2">
            <SlidersHorizontal className="h-4 w-4" /> Filters
          </h2>
          <button onClick={onClose} aria-label="Close filters" className="p-2 -mr-2 rounded-full hover:bg-slate-100">
            <X className="h-5 w-5 text-slate-500" />
          </button>
        </div>
        <div className="flex-1 overflow-y-auto px-5">
          <FilterPanel filters={props.filters} facets={props.facets} onChange={props.onChange} />
        </div>
        <div className="p-4 border-t border-slate-100 flex gap-3">
          <button
            onClick={props.onClear}
            className="flex-1 h-11 rounded-xl border border-slate-200 font-semibold text-slate-700 hover:bg-slate-50"
          >
            Clear
          </button>
          <button
            onClick={onClose}
            className="flex-[2] h-11 rounded-xl bg-blue-600 text-white font-semibold hover:bg-blue-700"
          >
            {props.resultCount !== undefined ? `Show ${props.resultCount} results` : "Show results"}
          </button>
        </div>
      </div>
    </div>
  );
}

// ─────────────────────────────────────────── Sort + chips ──

export function SortSelect({
  value,
  onChange,
  defaultLabel,
}: {
  value?: SortKey;
  onChange: (key: SortKey | undefined) => void;
  /** Label of the default order when no sort is chosen */
  defaultLabel?: string;
}) {
  return (
    <label className="inline-flex min-w-0 items-center gap-2 text-sm text-slate-500">
      <span className="hidden sm:inline">Sort by</span>
      <select
        aria-label="Sort by"
        value={value ?? ""}
        onChange={(e) => onChange((e.target.value || undefined) as SortKey | undefined)}
        className="h-10 min-w-0 pl-3 pr-8 rounded-lg border border-slate-200 bg-white text-base sm:text-sm font-medium text-slate-800 focus:border-blue-500 focus:ring-2 focus:ring-blue-100 outline-none"
      >
        {defaultLabel && <option value="">{defaultLabel}</option>}
        {SORT_OPTIONS.map((o, i) => (
          <option key={o.key} value={defaultLabel || i > 0 ? o.key : ""}>
            {o.label}
          </option>
        ))}
      </select>
    </label>
  );
}

export function ActiveFilterChips({
  filters,
  facets,
  onChange,
  onClear,
}: PanelProps & { onClear: () => void }) {
  const chips: { label: string; remove: Partial<ListingFilters> }[] = [];
  if (filters.minPrice !== undefined || filters.maxPrice !== undefined) {
    const label =
      filters.minPrice !== undefined && filters.maxPrice !== undefined
        ? `${formatCedis(filters.minPrice)} – ${formatCedis(filters.maxPrice)}`
        : filters.minPrice !== undefined
          ? `${formatCedis(filters.minPrice)} & above`
          : `Under ${formatCedis(filters.maxPrice!)}`;
    chips.push({ label, remove: { minPrice: undefined, maxPrice: undefined } });
  }
  if (filters.inStock) chips.push({ label: "In stock", remove: { inStock: false } });
  if (filters.onSale) chips.push({ label: "On sale", remove: { onSale: false } });
  if (filters.minRating) chips.push({ label: `${filters.minRating}★ & up`, remove: { minRating: undefined } });
  for (const r of filters.regions) {
    chips.push({ label: `From ${r}`, remove: { regions: filters.regions.filter((x) => x !== r) } });
  }
  if (filters.seller) {
    const name = facets?.sellers.find((s) => s.slug === filters.seller)?.name ?? filters.seller;
    chips.push({ label: name, remove: { seller: undefined } });
  }
  if (chips.length === 0) return null;

  return (
    <div className="flex flex-wrap items-center gap-2">
      {chips.map((c) => (
        <button
          key={c.label}
          onClick={() => onChange(c.remove)}
          aria-label={`Remove filter ${c.label}`}
          className="inline-flex items-center gap-1.5 rounded-full bg-blue-50 px-3 py-1.5 text-sm font-medium text-blue-700 hover:bg-blue-100"
        >
          {c.label} <X className="h-3.5 w-3.5" />
        </button>
      ))}
      <button onClick={onClear} className="text-sm font-medium text-slate-500 hover:text-slate-800 hover:underline">
        Clear all
      </button>
    </div>
  );
}
