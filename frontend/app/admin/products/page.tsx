"use client";

import { useState } from "react";
import Link from "next/link";
import Image from "next/image";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Loader2, Search, ImageOff, Package, ExternalLink, EyeOff, Eye, Boxes } from "lucide-react";
import { toast } from "sonner";
import { api } from "@/lib/api";
import { adminQueries, useDebouncedValue, useResetPageOn } from "@/lib/admin-queries";
import { AdminPagination, FetchingBar, QueryErrorBanner, TableSkeleton } from "@/components/admin/AdminUI";
import ConfirmationModal from "@/components/admin/ConfirmationModal";
import UrlFilters from "@/components/admin/UrlFilters";
import type { AdminProduct } from "@/types/admin";

const FILTERS = [
  { value: "all", label: "All" },
  { value: "active", label: "In store" },
  { value: "hidden", label: "Hidden" },
  { value: "low-stock", label: "Low stock" },
  { value: "out-of-stock", label: "Out of stock" },
];

const PAGE_SIZE = 20;

function stockBadge(p: AdminProduct) {
  if (!p.trackInventory) return { text: "Not tracked", className: "text-slate-400" };
  if (p.stockQuantity <= 0) return { text: "Out of stock", className: "text-red-400" };
  if (p.stockQuantity <= p.lowStockThreshold) return { text: `${p.stockQuantity} (low)`, className: "text-amber-400" };
  return { text: String(p.stockQuantity), className: "text-slate-300" };
}

function AdminProducts({ initialFilter, initialSearch }: { initialFilter: string; initialSearch: string }) {
  const queryClient = useQueryClient();
  const [searchQuery, setSearchQuery] = useState(initialSearch);
  const [filter, setFilter] = useState(initialFilter);
  const [page, setPage] = useState(1);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [productToHide, setProductToHide] = useState<AdminProduct | null>(null);

  const [stockEdit, setStockEdit] = useState<{ product: AdminProduct; quantity: string; notes: string } | null>(null);

  const saveStock = async () => {
    if (!stockEdit) return;
    const { product, notes } = stockEdit;
    const quantity = Number(stockEdit.quantity);
    if (stockEdit.quantity.trim() === "" || !Number.isInteger(quantity) || quantity < 0) {
      toast.error("Enter a whole number, 0 or more");
      return;
    }
    setStockEdit(null);
    setBusyId(product.id);
    const res = await api.setAdminProductStock(product.id, quantity, notes.trim() || undefined);
    setBusyId(null);
    if (!res.success) {
      toast.error(res.message || "Couldn't change the stock");
      return;
    }
    toast.success(`"${product.name}" now has ${quantity} in stock`);
    void queryClient.invalidateQueries({ queryKey: ["admin", "products"] });
    void queryClient.invalidateQueries({ queryKey: ["admin", "audit-logs"] });
  };

  const debouncedSearch = useDebouncedValue(searchQuery.trim());
  useResetPageOn(`${filter}|${debouncedSearch}`, setPage);

  const productsQuery = useQuery(
    adminQueries.products({ page, limit: PAGE_SIZE, status: filter, search: debouncedSearch || undefined })
  );
  const products = productsQuery.data?.products ?? [];
  const pagination = productsQuery.data?.pagination;

  // Hiding is reversible and leaves past orders intact, unlike deleting.
  const setVisibility = async (product: AdminProduct, isActive: boolean) => {
    setProductToHide(null);
    setBusyId(product.id);
    try {
      const res = await api.setAdminProductActive(product.id, isActive);
      if (!res.success) {
        toast.error(res.message || "Couldn't update the product");
        return;
      }
      toast.success(isActive ? `"${product.name}" is back in the store` : `"${product.name}" is hidden from the store`);
      void queryClient.invalidateQueries({ queryKey: ["admin", "products"] });
    } catch {
      toast.error("Couldn't update the product");
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div>
      {/* Header */}
      <div className="mb-6">
        <h1 className="text-2xl font-bold text-white">Products</h1>
        <p className="text-slate-400 text-sm">
          Every product from every seller, including hidden ones
          {pagination ? ` · ${pagination.total.toLocaleString()} ${filter === "all" && !debouncedSearch ? "total" : "matching"}` : ""}
        </p>
      </div>

      {/* Filters */}
      <div className="flex flex-wrap items-center gap-3 mb-6">
        <div className="relative flex-1 min-w-[220px] max-w-md">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-500" />
          <input
            type="search"
            placeholder="Product name, SKU or store"
            aria-label="Search products"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="w-full pl-10 pr-4 py-2.5 bg-slate-800 border border-slate-700 rounded-lg text-sm text-white placeholder-slate-500 focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent"
          />
        </div>
        <div className="flex flex-wrap gap-1 bg-slate-800 border border-slate-700 rounded-lg p-1" role="group" aria-label="Filter products">
          {FILTERS.map((f) => (
            <button
              key={f.value}
              type="button"
              aria-pressed={filter === f.value}
              onClick={() => setFilter(f.value)}
              className={`px-3 py-1.5 rounded-md text-xs font-medium transition ${
                filter === f.value ? "bg-blue-600 text-white" : "text-slate-400 hover:text-white hover:bg-slate-700"
              }`}
            >
              {f.label}
            </button>
          ))}
        </div>
      </div>

      {productsQuery.isError && <QueryErrorBanner error={productsQuery.error} onRetry={() => productsQuery.refetch()} />}

      {/* Products Table */}
      <div className="bg-slate-800 rounded-xl border border-slate-700 overflow-hidden">
        <FetchingBar active={productsQuery.isFetching && !productsQuery.isPending} />
        {productsQuery.isPending ? (
          <TableSkeleton cols={7} />
        ) : products.length === 0 ? (
          <div className="text-center py-12">
            <Package className="h-10 w-10 text-slate-600 mx-auto mb-3" />
            <p className="text-slate-400">No products found</p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-slate-700/50">
                <tr>
                  <th className="text-left py-3 px-4 text-slate-400 font-medium">Product</th>
                  <th className="text-left py-3 px-4 text-slate-400 font-medium">Store</th>
                  <th className="text-left py-3 px-4 text-slate-400 font-medium">Category</th>
                  <th className="text-left py-3 px-4 text-slate-400 font-medium">Price</th>
                  <th className="text-left py-3 px-4 text-slate-400 font-medium">Stock</th>
                  <th className="text-left py-3 px-4 text-slate-400 font-medium">Visibility</th>
                  <th className="text-right py-3 px-4 text-slate-400 font-medium">
                    <span className="sr-only">Actions</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {products.map((product) => {
                  const stock = stockBadge(product);
                  return (
                    <tr key={product.id} className="border-t border-slate-700/50 hover:bg-slate-700/30 transition">
                      <td className="py-3 px-4">
                        <div className="flex items-center gap-3">
                          <div className="h-10 w-10 bg-slate-700 rounded-lg overflow-hidden flex-shrink-0">
                            {product.image ? (
                              <Image src={product.image} alt="" width={40} height={40} className="object-cover h-full w-full" />
                            ) : (
                              <div className="h-full w-full flex items-center justify-center">
                                <ImageOff className="h-4 w-4 text-slate-500" />
                              </div>
                            )}
                          </div>
                          <div className="min-w-0">
                            <p className="font-medium text-white line-clamp-1">{product.name}</p>
                            {product.sku && <p className="text-xs text-slate-500">SKU {product.sku}</p>}
                          </div>
                        </div>
                      </td>
                      <td className="py-3 px-4">
                        {product.seller ? (
                          <Link href={`/admin/sellers/${product.seller.id}`} className="text-slate-300 hover:text-blue-400">
                            {product.seller.businessName}
                          </Link>
                        ) : (
                          <span className="text-slate-500">Platform</span>
                        )}
                      </td>
                      <td className="py-3 px-4 text-slate-400">{product.category?.name || "—"}</td>
                      <td className="py-3 px-4 text-white font-medium whitespace-nowrap">
                        ₵{product.priceInCedis.toLocaleString(undefined, { minimumFractionDigits: 2 })}
                      </td>
                      <td className={`py-3 px-4 whitespace-nowrap ${stock.className}`}>{stock.text}</td>
                      <td className="py-3 px-4">
                        <span
                          className={`px-2 py-1 rounded text-xs font-medium ${
                            product.isActive ? "bg-green-500/20 text-green-400" : "bg-slate-600/40 text-slate-300"
                          }`}
                        >
                          {product.isActive ? "In store" : product.hiddenByAdmin ? "Hidden by admin" : "Hidden by seller"}
                        </span>
                      </td>
                      <td className="py-3 px-4">
                        <div className="flex items-center justify-end gap-1">
                          <Link
                            href={`/product/${product.id}`}
                            target="_blank"
                            aria-label={`Open ${product.name} in the store`}
                            title="Open in the store"
                            className="p-2 text-slate-500 hover:text-white hover:bg-slate-700 rounded-lg transition"
                          >
                            <ExternalLink className="h-4 w-4" />
                          </Link>
                          {product.trackInventory && !product.hasVariants && (
                            <button
                              type="button"
                              onClick={() => setStockEdit({ product, quantity: String(product.stockQuantity), notes: "" })}
                              disabled={busyId === product.id}
                              aria-label={`Change stock of ${product.name}`}
                              title="Change stock"
                              className="p-2 text-slate-500 hover:text-blue-400 hover:bg-blue-500/10 rounded-lg transition disabled:opacity-50"
                            >
                              <Boxes className="h-4 w-4" />
                            </button>
                          )}
                          {product.isActive ? (
                            <button
                              type="button"
                              onClick={() => setProductToHide(product)}
                              disabled={busyId === product.id}
                              aria-label={`Hide ${product.name} from the store`}
                              title="Hide from the store"
                              className="p-2 text-slate-500 hover:text-red-400 hover:bg-red-500/10 rounded-lg transition disabled:opacity-50"
                            >
                              {busyId === product.id ? <Loader2 className="h-4 w-4 animate-spin" /> : <EyeOff className="h-4 w-4" />}
                            </button>
                          ) : (
                            <button
                              type="button"
                              onClick={() => setVisibility(product, true)}
                              disabled={busyId === product.id}
                              aria-label={`Show ${product.name} in the store again`}
                              title="Show in the store again"
                              className="p-2 text-slate-500 hover:text-green-400 hover:bg-green-500/10 rounded-lg transition disabled:opacity-50"
                            >
                              {busyId === product.id ? <Loader2 className="h-4 w-4 animate-spin" /> : <Eye className="h-4 w-4" />}
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}

        {pagination && (
          <AdminPagination page={pagination.page} pages={pagination.pages} total={pagination.total} onPageChange={setPage} />
        )}
      </div>

      <ConfirmationModal
        isOpen={!!stockEdit}
        title="Change stock"
        message={`Set how many of "${stockEdit?.product.name}" are in stock. The change is recorded in the audit logs.`}
        confirmLabel="Save stock"
        onConfirm={() => void saveStock()}
        onCancel={() => setStockEdit(null)}
      >
        {stockEdit && (
          <div className="space-y-3">
            {([
              ["In stock", "quantity", "number"],
              ["Reason (optional)", "notes", "text"],
            ] as const).map(([label, key, type]) => (
              <label key={key} className="block text-sm text-slate-300 space-y-1">
                <span>{label}</span>
                <input
                  type={type}
                  min={type === "number" ? 0 : undefined}
                  maxLength={type === "text" ? 200 : undefined}
                  value={stockEdit[key]}
                  onChange={(e) => setStockEdit({ ...stockEdit, [key]: e.target.value })}
                  className="w-full px-3 py-2 bg-slate-900 border border-slate-700 rounded-lg text-white focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
              </label>
            ))}
          </div>
        )}
      </ConfirmationModal>

      <ConfirmationModal
        isOpen={!!productToHide}
        title="Hide product"
        message={`Hide "${productToHide?.name}" from the store? Shoppers won't see it until you show it again. The seller can't undo this. Past orders aren't affected.`}
        confirmLabel="Hide product"
        onConfirm={() => productToHide && setVisibility(productToHide, false)}
        onCancel={() => setProductToHide(null)}
        isDangerous
      />
    </div>
  );
}

export default function AdminProductsPage() {
  return (
    <UrlFilters>
      {(params) => (
        <AdminProducts
          initialFilter={FILTERS.find((f) => f.value === params.get("status"))?.value ?? "all"}
          initialSearch={params.get("search") ?? ""}
        />
      )}
    </UrlFilters>
  );
}
