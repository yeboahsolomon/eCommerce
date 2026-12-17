"use client";

import { forwardRef, type SelectHTMLAttributes } from "react";
import { useQuery } from "@tanstack/react-query";
import { unwrap } from "@/components/seller/queries";
import { labelClass } from "@/components/seller/ui";
import { api } from "@/lib/api";
import type { Category } from "@/types";

interface Props extends SelectHTMLAttributes<HTMLSelectElement> {
  /** The product's own category: kept as a choice even when it's no longer in the shop */
  current?: Category;
  error?: string;
}

/** All categories, with subcategories under their parent. */
const CategorySelect = forwardRef<HTMLSelectElement, Props>(function CategorySelect({ current, error, ...props }, ref) {
  const { data, isError } = useQuery({
    queryKey: ["categories", "flat"],
    queryFn: async () => (await unwrap(api.getCategories())).categories,
  });
  const categories = data ?? [];
  const missing = current && !categories.some((c) => c.id === current.id);

  return (
    <div className="space-y-2">
      <label htmlFor="category" className={labelClass}>Category</label>
      {/* Drawn again once the list is in, so the saved choice gets selected */}
      <select id="category" key={data ? "loaded" : "loading"} ref={ref} aria-invalid={!!error || undefined} aria-describedby={error && "category-error"} {...props}>
        <option value="">Choose a category</option>
        {missing && <option value={current.id}>{current.name}</option>}
        {categories.filter((c) => !c.parentId).map((parent) => {
          const children = categories.filter((c) => c.parentId === parent.id);
          if (!children.length) return <option key={parent.id} value={parent.id}>{parent.name}</option>;
          return (
            <optgroup key={parent.id} label={parent.name}>
              <option value={parent.id}>{parent.name} (general)</option>
              {children.map((child) => <option key={child.id} value={child.id}>{child.name}</option>)}
            </optgroup>
          );
        })}
      </select>
      {error && <p id="category-error" role="alert" className="text-xs font-medium text-red-600">{error}</p>}
      {isError && <p role="alert" className="text-xs font-medium text-red-600">The categories didn&apos;t load. Refresh the page to try again.</p>}
    </div>
  );
});

export default CategorySelect;
