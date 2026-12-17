"use client";

import { Plus, Trash2 } from "lucide-react";
import { useFieldArray, useFormContext } from "react-hook-form";
import { Input } from "@/components/ui/Input";
import { buttonSecondary } from "@/components/seller/ui";
import { newOption, type ProductFormValues } from "./schema";

/** Sizes, colours and the like, each with its own stock and, if it differs, its own price. */
export default function OptionsEditor({ countStock }: { countStock: boolean }) {
  const { control, register, formState: { errors } } = useFormContext<ProductFormValues>();
  const { fields, append, remove } = useFieldArray({ control, name: "options" });
  const listError = errors.options?.root?.message ?? errors.options?.message;

  return (
    <div className="space-y-3">
      {fields.map((field, i) => {
        const error = errors.options?.[i];
        return (
          <fieldset key={field.id} className="grid grid-cols-2 items-start gap-3 rounded-lg border border-slate-200 p-3 sm:grid-cols-[minmax(0,1fr)_7rem_6rem_auto]">
            <legend className="sr-only">Option {i + 1}</legend>
            <div className="col-span-2 sm:col-span-1">
              <Input label="Option" placeholder="Red, size L" {...register(`options.${i}.name`)} error={error?.name?.message} />
            </div>
            <Input label="Price (₵)" inputMode="decimal" placeholder="Same" {...register(`options.${i}.price`)} error={error?.price?.message} />
            {countStock ? <Input label="In stock" inputMode="numeric" {...register(`options.${i}.stock`)} error={error?.stock?.message} /> : <span />}
            <button type="button" onClick={() => remove(i)} aria-label={`Remove option ${i + 1}`} className="col-span-2 justify-self-start rounded-lg p-2.5 text-slate-600 hover:bg-red-50 hover:text-red-700 sm:col-span-1 sm:mt-[22px]">
              <Trash2 className="h-4 w-4" />
            </button>
          </fieldset>
        );
      })}
      {listError && <p role="alert" className="text-xs font-medium text-red-600">{listError}</p>}
      <button type="button" onClick={() => append(newOption)} className={buttonSecondary}><Plus className="h-4 w-4" /> Add an option</button>
    </div>
  );
}
