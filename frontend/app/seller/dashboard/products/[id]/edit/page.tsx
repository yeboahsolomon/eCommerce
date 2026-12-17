"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import { PackageX } from "lucide-react";
import { DASHBOARD } from "@/components/seller/nav";
import ProductForm from "@/components/seller/product-form/ProductForm";
import { EmptyState, LoadError, Loading, buttonSecondary } from "@/components/seller/ui";
import { api } from "@/lib/api";

export default function EditProductPage() {
  const { id } = useParams<{ id: string }>();
  const { data, isPending, refetch } = useQuery({
    queryKey: ["seller-product", id],
    queryFn: () => api.getSellerProduct(id),
    // Always the latest stock, and never swapped while someone is typing
    staleTime: Infinity,
    gcTime: 0,
  });

  if (isPending) return <Loading />;
  if (data?.status === 404) {
    return (
      <EmptyState icon={PackageX} title="This product doesn't exist" action={<Link href={`${DASHBOARD}/products`} className={buttonSecondary}>All products</Link>}>
        It may have been deleted.
      </EmptyState>
    );
  }
  if (!data?.data) return <LoadError what="this product" onRetry={refetch} />;
  return <ProductForm product={data.data.product} />;
}
