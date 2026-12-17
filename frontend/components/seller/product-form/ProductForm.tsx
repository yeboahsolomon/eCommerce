"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { zodResolver } from "@hookform/resolvers/zod";
import { ChevronLeft, Loader2 } from "lucide-react";
import { Controller, FormProvider, useForm, useWatch, type SubmitHandler } from "react-hook-form";
import { toast } from "sonner";
import { Input } from "@/components/ui/Input";
import { DASHBOARD } from "@/components/seller/nav";
import { unwrap, useRefreshSeller } from "@/components/seller/queries";
import { Card, FormError, PageHeader, Switch, buttonPrimary, buttonSecondary, labelClass, selectClass, stickyBarClass, textareaClass } from "@/components/seller/ui";
import { api } from "@/lib/api";
import { cn } from "@/lib/utils";
import type { Product } from "@/types";
import CategorySelect from "./CategorySelect";
import OptionsEditor from "./OptionsEditor";
import PhotoPicker from "./PhotoPicker";
import { formValues, newOption, productFormSchema, toProductInput, type ProductFormValues } from "./schema";

const PRODUCTS = `${DASHBOARD}/products`;

/** Add a product, or change `product`. */
export default function ProductForm({ product }: { product?: Product }) {
  const router = useRouter();
  const refresh = useRefreshSeller();
  const [uploading, setUploading] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  const form = useForm<ProductFormValues>({ resolver: zodResolver(productFormSchema), defaultValues: formValues(product) });
  const { register, control, getValues, setValue, handleSubmit, formState: { errors, dirtyFields, isDirty, isSubmitting, isSubmitSuccessful } } = form;
  const [images, countStock, hasOptions, weight] = useWatch({ control, name: ["images", "countStock", "hasOptions", "weight"] });

  useEffect(() => {
    if (!isDirty || isSubmitSuccessful) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [isDirty, isSubmitSuccessful]);

  const save: SubmitHandler<ProductFormValues> = async (values) => {
    setProblem(null);
    const input = toProductInput(values, {
      stock: !product || !!dirtyFields.stock || !!dirtyFields.hasOptions,
      options: product ? !!dirtyFields.options || !!dirtyFields.hasOptions : values.hasOptions,
    });
    try {
      await unwrap(product ? api.updateProduct(product.id, input) : api.createProduct(input));
    } catch (error) {
      setProblem((error as Error).message);
      return;
    }
    toast.success(product ? "Product saved" : values.isActive ? "Product is now on sale" : "Product saved, hidden from shoppers");
    void refresh();
    router.push(PRODUCTS);
  };

  return (
    <FormProvider {...form}>
      <form
        noValidate
        onSubmit={handleSubmit(save, () => setProblem(null))}
        className="space-y-6"
      >
        <div>
          <Link href={PRODUCTS} className="-mt-2 mb-1 inline-flex items-center py-2 gap-1 text-sm font-medium text-slate-600 hover:text-slate-900">
            <ChevronLeft className="h-4 w-4" /> Products
          </Link>
          <PageHeader title={product ? "Edit product" : "Add a product"} description={product?.name} />
        </div>

        <div className="grid items-start gap-6 xl:grid-cols-[minmax(0,1fr)_20rem]">
          <div className="space-y-6">
            <Card title="About the product">
              <div className="space-y-5">
                <Input label="Name" placeholder="Handmade kente scarf" {...register("name")} error={errors.name?.message} />
                <div className="space-y-2">
                  <label htmlFor="description" className={labelClass}>Description</label>
                  <textarea
                    id="description"
                    rows={7}
                    {...register("description")}
                    aria-invalid={!!errors.description || undefined}
                    aria-describedby={errors.description && "description-error"}
                    placeholder="What it's made of, its size, what's in the box"
                    className={textareaClass}
                  />
                  {errors.description && <p id="description-error" role="alert" className="text-xs font-medium text-red-600">{errors.description.message}</p>}
                </div>
                <CategorySelect current={product?.category} className={selectClass} error={errors.categoryId?.message} {...register("categoryId")} />
              </div>
            </Card>

            <Card title="Photos">
              <PhotoPicker
                images={images}
                onBusy={setUploading}
                onChange={(update) => setValue("images", update(getValues("images")), { shouldDirty: true, shouldValidate: true })}
                error={errors.images?.message}
              />
            </Card>

            <Card title="Options" description="For something that comes in several sizes, colours or kinds.">
              <div className="space-y-5">
                <Controller control={control} name="hasOptions" render={({ field }) => (
                  <Switch
                    label="Customers choose an option"
                    checked={field.value}
                    onChange={(on) => {
                      field.onChange(on);
                      if (on && !getValues("options").length) setValue("options", [newOption], { shouldDirty: true });
                    }}
                  />
                )} />
                {hasOptions && <OptionsEditor countStock={countStock} />}
              </div>
            </Card>
          </div>

          <div className="grid items-start gap-6 sm:grid-cols-2 xl:grid-cols-1">
            <Card title="Price">
              <div className="space-y-5">
                <Input label="Price (₵)" inputMode="decimal" placeholder="0.00" {...register("price")} error={errors.price?.message} />
                <div>
                  <Input label="Old price (₵), optional" inputMode="decimal" placeholder="0.00" {...register("comparePrice")} error={errors.comparePrice?.message} />
                  <p className="mt-2 text-sm text-slate-600">Shown crossed out next to the price, as a discount.</p>
                </div>
              </div>
            </Card>

            <Card title="Stock">
              <div className="space-y-5">
                <Controller control={control} name="countStock" render={({ field }) => (
                  <Switch label="Count my stock" description={field.value ? undefined : "Shoppers can always order it."} checked={field.value} onChange={field.onChange} />
                )} />
                {countStock && (
                  <>
                    {hasOptions
                      ? <p className="text-sm text-slate-600">Each option has its own stock, under Options.</p>
                      : <Input label="In stock" inputMode="numeric" {...register("stock")} error={errors.stock?.message} />}
                    <Input label="Warn me when this many are left" inputMode="numeric" {...register("lowStock")} error={errors.lowStock?.message} />
                  </>
                )}
                <Input label="SKU (your own code), optional" {...register("sku")} error={errors.sku?.message} />
              </div>
            </Card>

            <Card title="Delivery">
              <div className="space-y-5">
                <Input label="Weight (kg), optional" inputMode="decimal" placeholder="0.5" {...register("weight")} error={errors.weight?.message} />
                <div>
                  <Input label="Delivery fee (₵), optional" inputMode="decimal" placeholder="Worked out for you" {...register("deliveryFee")} error={errors.deliveryFee?.message} />
                  <p className="mt-2 text-sm text-slate-600">
                    Leave it empty and we work it out from the distance and {weight.trim() ? "this weight" : "weight"}. Enter 0 for free delivery.
                  </p>
                </div>
              </div>
            </Card>

            <Card title="In your store">
              {product?.hiddenByAdmin ? (
                <p className="text-sm text-red-800">An admin took this product off the store. You can still edit it. Contact support to have it shown again.</p>
              ) : (
                <Controller control={control} name="isActive" render={({ field }) => (
                  <Switch label="On sale" description="Shoppers can see and buy it." checked={field.value} onChange={field.onChange} />
                )} />
              )}
            </Card>
          </div>
        </div>

        <div className={stickyBarClass}>
          <div className="flex items-center justify-end gap-2">
            <Link href={PRODUCTS} className={buttonSecondary}>Cancel</Link>
            <button type="submit" disabled={isSubmitting || uploading} className={cn(buttonPrimary, "max-sm:flex-1")}>
              {(isSubmitting || uploading) && <Loader2 className="h-4 w-4 animate-spin" />}
              {uploading ? "Uploading photos" : product ? "Save product" : "Add product"}
            </button>
          </div>
          <FormError>{Object.keys(errors).length ? "Some boxes need another look. They are marked in red." : problem}</FormError>
        </div>
      </form>
    </FormProvider>
  );
}
