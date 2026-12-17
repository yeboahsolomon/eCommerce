import * as z from "zod";
import { toCedisText, toPesewas } from "@/lib/money";
import type { CreateProductInput, Product } from "@/types";

/** The server refuses more (MAX_PRODUCT_IMAGES in backend/src/utils/validators.ts) */
export const MAX_IMAGES = 5;

// Every box holds text while typing; the checks read it as a number.
const isNumber = (text: string) => text.trim() !== "" && Number.isFinite(Number(text));
const isCount = (text: string) => /^\d{1,7}$/.test(text.trim());
const optionalMoney = (message: string, ok: (cedis: number) => boolean) =>
  z.string().refine((text) => text.trim() === "" || (isNumber(text) && ok(Number(text))), message);

const option = z.object({
  name: z.string().trim().min(1, "Name this option").max(100, "Use a shorter name"),
  price: optionalMoney("Enter an amount above 0", (cedis) => cedis > 0),
});

export const productFormSchema = z
  .object({
    name: z.string().trim().min(3, "Use at least 3 characters").max(150, "Use at most 150 characters"),
    description: z.string().trim().min(10, "Describe it in at least 10 characters").max(10_000, "That is too long"),
    categoryId: z.string().min(1, "Choose a category"),
    images: z.array(z.string()).min(1, "Add at least one photo").max(MAX_IMAGES, `Use at most ${MAX_IMAGES} photos`),
    price: z.string().refine((text) => isNumber(text) && Number(text) > 0, "Enter a price above 0"),
    comparePrice: optionalMoney("Enter an amount above 0", (cedis) => cedis > 0),
    countStock: z.boolean(),
    stock: z.string(),
    lowStock: z.string(),
    sku: z.string().trim().max(60, "Use at most 60 characters"),
    hasOptions: z.boolean(),
    options: z.array(z.object({ /** Set when the option already exists */ variantId: z.string().optional(), name: z.string(), price: z.string(), stock: z.string() })),
    deliveryFee: optionalMoney("Enter an amount between 0 and 5,000", (cedis) => cedis >= 0 && cedis <= 5000),
    weight: optionalMoney("Enter a weight above 0", (kilos) => kilos > 0 && kilos <= 1000),
    isActive: z.boolean(),
  })
  .superRefine((form, ctx) => {
    if (form.comparePrice.trim() && Number(form.comparePrice) <= Number(form.price)) {
      ctx.addIssue({ code: "custom", path: ["comparePrice"], message: "The old price must be higher than the price" });
    }
    // Only what is on the screen is checked: hidden boxes can't be corrected.
    const checkCount = (text: string, ...path: (string | number)[]) => {
      if (form.countStock && !isCount(text)) ctx.addIssue({ code: "custom", path, message: "Enter a whole number" });
    };
    checkCount(form.lowStock, "lowStock");
    if (!form.hasOptions) {
      checkCount(form.stock, "stock");
      return;
    }
    if (form.options.length > 100) ctx.addIssue({ code: "custom", path: ["options"], message: "Use at most 100 options" });
    form.options.forEach((entry, i) => {
      option.safeParse(entry).error?.issues.forEach((issue) => ctx.addIssue({ ...issue, code: "custom", path: ["options", i, ...issue.path] }));
      checkCount(entry.stock, "options", i, "stock");
    });
    if (!form.options.length) ctx.addIssue({ code: "custom", path: ["options"], message: "Add at least one option, or switch options off" });
    const names = form.options.map((o) => o.name.trim().toLowerCase());
    names.forEach((name, i) => {
      if (name && names.indexOf(name) !== i) ctx.addIssue({ code: "custom", path: ["options", i, "name"], message: "This option is already in the list" });
    });
  });

export type ProductFormValues = z.infer<typeof productFormSchema>;

export const newOption = { name: "", price: "", stock: "0" };

export function formValues(product?: Product): ProductFormValues {
  return {
    name: product?.name ?? "",
    description: product?.description ?? "",
    categoryId: product?.categoryId ?? "",
    images: product?.images?.map((image) => image.url) ?? [],
    price: toCedisText(product?.priceInPesewas),
    comparePrice: toCedisText(product?.comparePriceInPesewas),
    countStock: product?.trackInventory ?? true,
    stock: String(product?.stockQuantity ?? 1),
    lowStock: String(product?.lowStockThreshold ?? 5),
    sku: product?.sku ?? "",
    hasOptions: !!product?.hasVariants,
    options: product?.variants?.map((v) => ({ variantId: v.id, name: v.name, price: toCedisText(v.priceInPesewas), stock: String(v.stockQuantity) })) ?? [],
    deliveryFee: toCedisText(product?.deliveryFeeInPesewas),
    weight: product?.weightInGrams ? String(product.weightInGrams / 1000) : "",
    isActive: product?.isActive ?? true,
  };
}

/**
 * The form as the server wants it. Stock that wasn't touched is left out when
 * editing: an order may have lowered it while the form was open.
 */
export function toProductInput(form: ProductFormValues, changed: { stock: boolean; options: boolean }): CreateProductInput {
  const options = form.hasOptions ? form.options : [];
  return {
    name: form.name,
    description: form.description,
    categoryId: form.categoryId,
    images: form.images,
    priceInPesewas: Math.round(Number(form.price) * 100),
    comparePriceInPesewas: toPesewas(form.comparePrice.trim()),
    trackInventory: form.countStock,
    ...(form.countStock ? { lowStockThreshold: Number(form.lowStock) } : {}),
    sku: form.sku || null,
    deliveryFeeInPesewas: toPesewas(form.deliveryFee.trim()),
    weightInGrams: form.weight.trim() ? Math.max(1, Math.round(Number(form.weight) * 1000)) : null,
    isActive: form.isActive,
    ...(changed.stock && form.countStock && !form.hasOptions ? { stockQuantity: Number(form.stock) } : {}),
    ...(changed.options
      ? {
          variants: options.map((o) => ({
            id: o.variantId,
            name: o.name.trim(),
            priceInPesewas: toPesewas(o.price.trim()),
            stockQuantity: isCount(o.stock) ? Number(o.stock) : 0,
          })),
        }
      : {}),
  };
}
