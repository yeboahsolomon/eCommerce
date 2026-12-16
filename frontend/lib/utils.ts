import { type ClassValue, clsx } from "clsx";
import { twMerge } from "tailwind-merge";
import type { Product, ProductVariant } from "@/types";

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

/** Can this option be bought right now? */
export const variantInStock = (product: Product, variant: ProductVariant) =>
  product.trackInventory === false || !!product.allowBackorder || variant.stockQuantity > 0;

/** What one unit in the cart costs, in pesewas: an option's own price wins. */
export const cartUnitPrice = (item: { variant?: { priceInPesewas?: number | null }; product: { priceInPesewas: number } }) =>
  item.variant?.priceInPesewas || item.product.priceInPesewas;
