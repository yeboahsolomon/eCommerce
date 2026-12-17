"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useMutation } from "@tanstack/react-query";
import { Loader2 } from "lucide-react";
import { useForm, useWatch } from "react-hook-form";
import { toast } from "sonner";
import * as z from "zod";
import { unwrap, useRefreshSeller } from "@/components/seller/queries";
import { Dialog, DialogButtons, FormError, buttonPrimary, buttonSecondary, labelClass, selectClass } from "@/components/seller/ui";
import { Input } from "@/components/ui/Input";
import { api } from "@/lib/api";
import { toDateTimeLocal } from "@/lib/datetime-local";
import { toCedisText, toPesewas } from "@/lib/money";
import type { SellerCoupon, SellerCouponInput } from "@/types/seller";

const above0 = (text: string) => Number.isFinite(Number(text)) && Number(text) > 0;
const optional = (message: string, ok: (text: string) => boolean) => z.string().refine((text) => !text.trim() || ok(text), message);

const schema = z
  .object({
    code: z.string().trim().regex(/^[A-Za-z0-9_-]{3,30}$/, "Use 3 to 30 letters, numbers or dashes"),
    discountType: z.enum(["percentage", "fixed"]),
    discountValue: z.string().refine(above0, "Enter a discount above 0"),
    minOrder: optional("Enter an amount above 0", above0),
    maxDiscount: optional("Enter an amount above 0", above0),
    usageLimit: optional("Enter a whole number above 0", (text) => /^\d{1,6}$/.test(text.trim()) && Number(text) > 0),
    expiresAt: z.string(),
    showOnStore: z.boolean(),
  })
  .refine((c) => c.discountType === "fixed" || (Number.isInteger(Number(c.discountValue)) && Number(c.discountValue) <= 100), {
    path: ["discountValue"],
    message: "Enter a whole number up to 100",
  });
type Values = z.infer<typeof schema>;

function initialValues(coupon?: SellerCoupon): Values {
  return {
    code: coupon?.code ?? "",
    discountType: coupon?.discountType ?? "percentage",
    discountValue: !coupon ? "" : coupon.discountType === "fixed" ? toCedisText(coupon.discountValue) : String(coupon.discountValue),
    minOrder: coupon?.minOrderInPesewas ? toCedisText(coupon.minOrderInPesewas) : "",
    maxDiscount: coupon?.maxDiscountInPesewas ? toCedisText(coupon.maxDiscountInPesewas) : "",
    usageLimit: coupon?.usageLimit ? String(coupon.usageLimit) : "",
    expiresAt: toDateTimeLocal(coupon?.expiresAt),
    showOnStore: coupon?.showOnStore ?? false,
  };
}

const toInput = (v: Values): Omit<SellerCouponInput, "code"> => ({
  discountType: v.discountType,
  discountValue: v.discountType === "fixed" ? Math.round(Number(v.discountValue) * 100) : Number(v.discountValue),
  minOrderInPesewas: toPesewas(v.minOrder.trim()),
  maxDiscountInPesewas: v.discountType === "percentage" ? toPesewas(v.maxDiscount.trim()) : null,
  usageLimit: v.usageLimit.trim() ? Number(v.usageLimit) : null,
  expiresAt: v.expiresAt ? new Date(v.expiresAt).toISOString() : null,
  showOnStore: v.showOnStore,
});

/** Create a coupon, or change `coupon`. */
export default function CouponDialog({ coupon, onClose }: { coupon?: SellerCoupon; onClose: () => void }) {
  const refresh = useRefreshSeller();
  const { register, control, handleSubmit, formState: { errors } } = useForm<Values>({ resolver: zodResolver(schema), defaultValues: initialValues(coupon) });
  const isPercentage = useWatch({ control, name: "discountType" }) === "percentage";

  const save = useMutation({
    mutationFn: (values: Values) =>
      unwrap(coupon ? api.updateSellerCoupon(coupon.id, toInput(values)) : api.createSellerCoupon({ ...toInput(values), code: values.code })),
    onSuccess: () => {
      toast.success(coupon ? "Coupon saved" : "Coupon created");
      onClose();
      void refresh();
    },
  });

  return (
    <Dialog title={coupon ? `Edit ${coupon.code}` : "Create a coupon"} onClose={onClose} busy={save.isPending}>
      <form noValidate onSubmit={handleSubmit((values) => save.mutate(values))} className="space-y-5">
        {!coupon && <Input label="Code customers enter" placeholder="WELCOME10" autoFocus autoComplete="off" className="uppercase placeholder:normal-case" {...register("code")} error={errors.code?.message} />}
        <div className="grid grid-cols-2 gap-4">
          <div className="space-y-2">
            <label htmlFor="discountType" className={labelClass}>Discount in</label>
            <select id="discountType" {...register("discountType")} className={selectClass}>
              <option value="percentage">Percent (%)</option>
              <option value="fixed">Cedis (₵)</option>
            </select>
          </div>
          <Input label={isPercentage ? "Percent off" : "Amount off (₵)"} inputMode="decimal" placeholder="10" {...register("discountValue")} error={errors.discountValue?.message} />
          <Input label="Smallest order (₵)" inputMode="decimal" placeholder="Any" {...register("minOrder")} error={errors.minOrder?.message} />
          {isPercentage && <Input label="At most (₵ off)" inputMode="decimal" placeholder="No limit" {...register("maxDiscount")} error={errors.maxDiscount?.message} />}
          <Input label="Times it can be used" inputMode="numeric" placeholder="No limit" {...register("usageLimit")} error={errors.usageLimit?.message} />
        </div>
        <Input label="Ends on, optional" type="datetime-local" {...register("expiresAt")} error={errors.expiresAt?.message} />
        <label className="flex cursor-pointer items-start gap-3 text-sm">
          <input type="checkbox" {...register("showOnStore")} className="mt-0.5 h-5 w-5 shrink-0 accent-blue-600" />
          <span>
            <span className="font-medium text-slate-900">Show this code on my store page</span>
            <span className="block text-slate-600">Every visitor can use it. Leave this off for codes you give to chosen customers.</span>
          </span>
        </label>
        <FormError>{save.error?.message}</FormError>
        <DialogButtons>
          <button type="button" onClick={onClose} disabled={save.isPending} className={buttonSecondary}>Go back</button>
          <button type="submit" disabled={save.isPending} className={buttonPrimary}>
            {save.isPending && <Loader2 className="h-4 w-4 animate-spin" />} {coupon ? "Save coupon" : "Create coupon"}
          </button>
        </DialogButtons>
      </form>
    </Dialog>
  );
}
