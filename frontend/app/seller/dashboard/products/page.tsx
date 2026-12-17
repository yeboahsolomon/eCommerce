"use client";

import { useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { keepPreviousData, useMutation, useQuery } from "@tanstack/react-query";
import { ExternalLink, Eye, EyeOff, Package, PackagePlus, Pencil, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { DASHBOARD } from "@/components/seller/nav";
import { unwrap, useRefreshSeller } from "@/components/seller/queries";
import SearchBox from "@/components/seller/SearchBox";
import SellerList from "@/components/seller/SellerList";
import { Badge, ConfirmBox, FilterTabs, PageHeader, buttonPrimary, panelClass } from "@/components/seller/ui";
import { useUrlFilters } from "@/components/seller/useUrlFilters";
import { api } from "@/lib/api";
import { formatPesewas } from "@/lib/money";
import { cn } from "@/lib/utils";
import type { Product } from "@/types";

const FILTERS = [
  { value: "all", label: "All" },
  { value: "active", label: "On sale" },
  { value: "inactive", label: "Hidden" },
  { value: "out_of_stock", label: "Out of stock" },
  { value: "low_stock", label: "Running low" },
] as const;

export default function SellerProductsPage() {
  const filters = useUrlFilters();
  const { page, search } = filters;
  const status = filters.oneOf("status", FILTERS.map((f) => f.value));
  const [deleting, setDeleting] = useState<Product | null>(null);

  const query = useQuery({
    queryKey: ["seller-products", status, search, page],
    queryFn: () => unwrap(api.getSellerProducts({ page, search: search || undefined, status: status === "all" ? undefined : status })),
    placeholderData: keepPreviousData,
  });

  const addProduct = <Link href={`${DASHBOARD}/products/new`} className={buttonPrimary}><PackagePlus className="h-4 w-4" /> Add a product</Link>;

  return (
    <div className="space-y-5">
      <PageHeader title="Products" description="What you sell, at what price, and how many are left." actions={addProduct} />
      <SearchBox value={search} onSearch={(text) => filters.set({ search: text })} placeholder="Product name or SKU" />
      <FilterTabs label="Products to show" options={[...FILTERS]} value={status} onChange={(value) => filters.set({ status: value === "all" ? undefined : value })} />
      <SellerList
        what="your products"
        query={query}
        items={query.data?.products}
        empty={
          search || status !== "all"
            ? { icon: Package, title: "No products match", text: "Try another search or filter." }
            : { icon: Package, title: "Add your first product", text: "Photos, a price and how many you have are enough to start selling.", action: addProduct }
        }
        page={page}
        totalPages={query.data?.pagination.pages}
        onPage={(next) => filters.set({ page: next })}
      >
        {(products) => (
          <ul className={cn(panelClass, "divide-y divide-slate-200")}>
            {products.map((product) => <ProductRow key={product.id} product={product} onDelete={() => setDeleting(product)} />)}
          </ul>
        )}
      </SellerList>
      {deleting && <DeleteDialog product={deleting} onClose={() => setDeleting(null)} />}
    </div>
  );
}

function ProductRow({ product, onDelete }: { product: Product; onDelete: () => void }) {
  const refresh = useRefreshSeller();
  const showing = !!product.isActive;
  const toggle = useMutation({
    mutationFn: () => unwrap(api.updateProduct(product.id, { isActive: !showing })),
    onSuccess: () => {
      toast.success(showing ? "Hidden from your store" : "Now on sale in your store");
      return refresh();
    },
    onError: (error) => toast.error(error.message),
  });
  const edit = `${DASHBOARD}/products/${product.id}/edit`;
  const iconButton = "rounded-lg p-2.5 text-slate-600 hover:bg-slate-100 hover:text-slate-900 disabled:opacity-40";
  const toggleLabel = showing ? `Hide ${product.name}` : `Put ${product.name} on sale`;

  return (
    <li className="grid grid-cols-[auto_minmax(0,1fr)] items-center gap-x-4 gap-y-2 px-4 py-3 sm:grid-cols-[auto_minmax(0,1fr)_9rem_auto] sm:px-5">
      <span className="relative flex h-14 w-14 items-center justify-center overflow-hidden rounded-lg bg-slate-100">
        {product.image ? <Image src={product.image} alt="" fill sizes="56px" className="object-cover" /> : <Package className="h-6 w-6 text-slate-400" />}
      </span>
      <div className="min-w-0">
        <Link href={edit} className="line-clamp-2 break-words font-medium text-slate-900 hover:underline">{product.name}</Link>
        <p className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-slate-600">
          <span className="font-semibold tabular-nums text-slate-900">{formatPesewas(product.priceInPesewas)}</span>
          <span>{product.category.name}</span>
          {product.hiddenByAdmin ? <Badge tone="red">Hidden by admin</Badge> : !showing && <Badge>Hidden</Badge>}
        </p>
      </div>
      <Stock product={product} />
      <div className="col-start-2 -ml-2.5 flex sm:col-start-auto sm:ml-0 sm:w-36 sm:justify-end">
        <Link href={edit} aria-label={`Edit ${product.name}`} title="Edit" className={iconButton}><Pencil className="h-4 w-4" /></Link>
        <button
          type="button"
          onClick={() => toggle.mutate()}
          disabled={toggle.isPending || product.hiddenByAdmin}
          aria-label={toggleLabel}
          title={product.hiddenByAdmin ? "Hidden by an admin. Contact support to have it shown again." : showing ? "Hide" : "Put on sale"}
          className={iconButton}
        >
          {showing ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
        </button>
        {showing && (
          <a href={`/product/${product.slug}`} target="_blank" rel="noopener" aria-label={`View ${product.name} in the shop`} title="View in the shop" className={iconButton}>
            <ExternalLink className="h-4 w-4" />
          </a>
        )}
        <button type="button" onClick={onDelete} aria-label={`Delete ${product.name}`} title="Delete" className={cn(iconButton, "hover:bg-red-50 hover:text-red-700")}>
          <Trash2 className="h-4 w-4" />
        </button>
      </div>
    </li>
  );
}

function Stock({ product }: { product: Product }) {
  const position = "col-start-2 text-sm sm:col-start-auto";
  if (product.trackInventory === false) return <p className={cn(position, "text-slate-600")}>Stock not counted</p>;

  const limit = product.lowStockThreshold ?? 5;
  const counts = product.hasVariants ? (product.variants ?? []).map((v) => v.stockQuantity) : [product.stockQuantity ?? 0];
  const total = counts.reduce((sum, count) => sum + count, 0);
  const soldOut = counts.filter((count) => count <= 0).length;
  const low = counts.filter((count) => count > 0 && count <= limit).length;
  return (
    <p className={cn(position, "text-slate-700")}>
      <span className={cn(total <= 0 ? "font-semibold text-red-700" : !product.hasVariants && low > 0 && "font-semibold text-amber-800")}>
        {total <= 0 ? "Out of stock" : `${total} in stock`}
      </span>
      {product.hasVariants && (
        <span className="block text-slate-600">
          {counts.length} {counts.length === 1 ? "option" : "options"}
          {total > 0 && soldOut > 0 && <span className="block font-semibold text-red-700">{soldOut} sold out</span>}
          {low > 0 && <span className="block font-semibold text-amber-800">{low} running low</span>}
        </span>
      )}
    </p>
  );
}

function DeleteDialog({ product, onClose }: { product: Product; onClose: () => void }) {
  const refresh = useRefreshSeller();
  const remove = useMutation({
    mutationFn: async () => {
      const res = await api.deleteProduct(product.id);
      if (!res.success) throw new Error(res.message);
      return res.message;
    },
    onSuccess: (message) => {
      // A product that was sold before is hidden instead, and the server says so.
      toast.success(message || "Product deleted");
      onClose();
      void refresh();
    },
  });
  return (
    <ConfirmBox title="Delete this product?" confirmText="Delete product" danger busy={remove.isPending} error={remove.error?.message} onConfirm={() => remove.mutate()} onClose={onClose}>
      <span className="font-medium text-slate-900">{product.name}</span> is removed from your store. If customers have bought it before, it is hidden instead, so their orders stay complete.
    </ConfirmBox>
  );
}
