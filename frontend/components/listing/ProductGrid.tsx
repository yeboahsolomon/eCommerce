import ProductCard from "@/components/ui/ProductCard";
import type { Product } from "@/types";

/**
 * A page of products (24 at most): a plain grid, built on the server with the page, so
 * shoppers see the products at once and search engines can follow them. Columns follow
 * the grid's own width, so it fits beside a filter sidebar too.
 */
export default function ProductGrid({ products }: { products: Product[] }) {
  return (
    <div className="grid grid-cols-2 gap-4 sm:grid-cols-[repeat(auto-fill,minmax(200px,1fr))] sm:gap-6">
      {products.map((product, i) => (
        // The first row is on screen when the page opens: fetched first
        <ProductCard key={product.id} product={product} eager={i < 2} />
      ))}
    </div>
  );
}
