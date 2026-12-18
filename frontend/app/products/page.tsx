import type { Metadata } from "next";
import ProductsClient from "./ProductsClient";
import { serverGet } from "@/lib/server-api";
import { getSite } from "@/lib/site-server";
import type { Pagination, Product } from "@/types";

export async function generateMetadata(): Promise<Metadata> {
  const { name } = await getSite();
  return {
    title: `All products | ${name}`,
    description: `Browse every product on ${name}: phones, fashion, home, groceries and more from trusted Ghanaian sellers.`,
    alternates: { canonical: "/products" },
  };
}

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };

/** The plain list (no filters, page 1) comes with the page; filtered views fetch in the browser */
export default async function ProductsPage({ searchParams }: Props) {
  const plain = Object.keys(await searchParams).length === 0;
  // Same request as ProductsClient's first one (PAGE_SIZE there)
  const res = plain ? await serverGet<{ products: Product[]; pagination: Pagination }>("/products?page=1&limit=24", 60) : null;
  return <ProductsClient initialData={res?.success ? res.data : null} />;
}
