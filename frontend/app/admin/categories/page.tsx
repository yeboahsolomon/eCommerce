"use client";

import { Fragment, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowDown, ArrowUp, CornerDownRight, Eye, EyeOff, Layers, Pencil, Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { CardSkeleton, QueryErrorBanner } from "@/components/admin/AdminUI";
import ConfirmationModal from "@/components/admin/ConfirmationModal";
import { adminQueries } from "@/lib/admin-queries";
import { api } from "@/lib/api";
import type { ApiResponse } from "@/lib/api/client";
import type { AdminCategory } from "@/types/admin";

const inputClass =
  "w-full bg-slate-900 border border-slate-700 rounded-lg px-4 py-2 text-sm text-white focus:outline-none focus:border-blue-500 focus:ring-1 focus:ring-blue-500";
const iconButton =
  "p-2 text-slate-500 hover:text-white hover:bg-slate-700 rounded-lg transition disabled:opacity-30 disabled:pointer-events-none";

/** The add/edit form; no id while adding. */
interface Draft {
  id?: string;
  name: string;
  description: string;
  parentId: string;
}

export default function AdminCategoriesPage() {
  const queryClient = useQueryClient();
  const query = useQuery(adminQueries.categories());
  const categories = query.data ?? [];
  const [draft, setDraft] = useState<Draft | null>(null);
  const [deleting, setDeleting] = useState<AdminCategory | null>(null);
  const [moveTo, setMoveTo] = useState("");
  const [busy, setBusy] = useState(false);

  const main = categories.filter((c) => !c.parentId);
  const childrenOf = (id: string) => categories.filter((c) => c.parentId === id);

  /** Do one change, say how it went, and reload the list. True when it worked. */
  const run = async (change: Promise<ApiResponse<unknown>>, done: string) => {
    setBusy(true);
    const res = await change;
    if (res.success) toast.success(done);
    else toast.error(res.message || "That didn't work. Please try again.");
    await queryClient.invalidateQueries({ queryKey: ["admin", "categories"] });
    void queryClient.invalidateQueries({ queryKey: ["categories"] }); // the store's menus
    setBusy(false);
    return res.success;
  };

  const save = async () => {
    if (!draft || busy) return;
    const name = draft.name.trim();
    if (name.length < 2) {
      toast.error("Enter a name of at least 2 characters");
      return;
    }
    const input = { name, description: draft.description.trim(), parentId: draft.parentId || null };
    const ok = await run(
      draft.id ? api.updateAdminCategory(draft.id, input) : api.createAdminCategory(input),
      draft.id ? "Category saved" : "Category added",
    );
    if (ok) setDraft(null);
  };

  const remove = async () => {
    if (!deleting || busy) return;
    if (deleting.productCount > 0 && !moveTo) {
      toast.error("Choose where its products should go");
      return;
    }
    if (await run(api.deleteAdminCategory(deleting.id, moveTo || undefined), "Category deleted")) setDeleting(null);
  };

  const move = (siblings: AdminCategory[], index: number, by: 1 | -1) => {
    const ids = siblings.map((c) => c.id);
    [ids[index], ids[index + by]] = [ids[index + by], ids[index]];
    void run(api.orderAdminCategories(ids), "Order saved");
  };

  const row = (category: AdminCategory, index: number, siblings: AdminCategory[], parent?: AdminCategory) => {
    const hasChildren = childrenOf(category.id).length > 0;
    const hidden = !category.isActive || parent?.isActive === false;
    return (
      <tr key={category.id} className="border-t border-slate-700/50 hover:bg-slate-700/30 transition">
        <td className="py-2.5 px-4">
          <div className={`flex items-center gap-2 ${parent ? "pl-6" : ""}`}>
            {parent && <CornerDownRight className="h-4 w-4 shrink-0 text-slate-600" />}
            <div className="min-w-0">
              <p className={`font-medium ${hidden ? "text-slate-400" : "text-white"}`}>{category.name}</p>
              {category.description && <p className="text-xs text-slate-500 line-clamp-1">{category.description}</p>}
            </div>
          </div>
        </td>
        <td className="py-2.5 px-4 text-slate-300">{category.productCount}</td>
        <td className="py-2.5 px-4 whitespace-nowrap">
          <span className={`px-2 py-1 rounded text-xs font-medium ${hidden ? "bg-slate-600/40 text-slate-300" : "bg-green-500/20 text-green-400"}`}>
            {!category.isActive ? "Hidden" : hidden ? `Hidden with ${parent!.name}` : "In store"}
          </span>
        </td>
        <td className="py-2.5 px-4">
          <div className="flex items-center justify-end gap-0.5">
            {!parent && (
              <button
                type="button"
                className={iconButton}
                disabled={busy}
                title="Add a subcategory"
                aria-label={`Add a subcategory to ${category.name}`}
                onClick={() => setDraft({ name: "", description: "", parentId: category.id })}
              >
                <Plus className="h-4 w-4" />
              </button>
            )}
            <button
              type="button"
              className={iconButton}
              disabled={busy || index === 0}
              title="Move up"
              aria-label={`Move ${category.name} up`}
              onClick={() => move(siblings, index, -1)}
            >
              <ArrowUp className="h-4 w-4" />
            </button>
            <button
              type="button"
              className={iconButton}
              disabled={busy || index === siblings.length - 1}
              title="Move down"
              aria-label={`Move ${category.name} down`}
              onClick={() => move(siblings, index, 1)}
            >
              <ArrowDown className="h-4 w-4" />
            </button>
            <button
              type="button"
              className={iconButton}
              disabled={busy}
              title="Edit"
              aria-label={`Edit ${category.name}`}
              onClick={() =>
                setDraft({
                  id: category.id,
                  name: category.name,
                  description: category.description ?? "",
                  parentId: category.parentId ?? "",
                })
              }
            >
              <Pencil className="h-4 w-4" />
            </button>
            <button
              type="button"
              className={iconButton}
              disabled={busy}
              title={category.isActive ? "Hide from the store" : "Show in the store"}
              aria-label={category.isActive ? `Hide ${category.name} from the store` : `Show ${category.name} in the store`}
              onClick={() =>
                void run(
                  api.updateAdminCategory(category.id, { isActive: !category.isActive }),
                  category.isActive ? "Category hidden" : "Category shown in the store",
                )
              }
            >
              {category.isActive ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
            </button>
            <button
              type="button"
              className={iconButton}
              disabled={busy || hasChildren}
              title={hasChildren ? "Delete or move its subcategories first" : "Delete"}
              aria-label={`Delete ${category.name}`}
              onClick={() => {
                setMoveTo("");
                setDeleting(category);
              }}
            >
              <Trash2 className="h-4 w-4" />
            </button>
          </div>
        </td>
      </tr>
    );
  };

  const draftHasChildren = !!draft?.id && childrenOf(draft.id).length > 0;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="max-w-2xl">
          <h1 className="text-2xl font-bold text-white">Categories</h1>
          <p className="text-sm text-slate-400 mt-1">
            What sellers list their products under. A hidden category leaves the store&apos;s menus and sellers can&apos;t
            pick it, but its products stay on sale.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setDraft({ name: "", description: "", parentId: "" })}
          className="inline-flex items-center gap-2 px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white text-sm font-medium rounded-lg transition-colors"
        >
          <Plus className="h-4 w-4" /> Add category
        </button>
      </div>

      {query.isError && <QueryErrorBanner error={query.error} onRetry={() => void query.refetch()} />}
      {query.isPending && <CardSkeleton className="h-96" />}
      {query.data && main.length === 0 && (
        <div className="bg-slate-800 rounded-xl border border-slate-700/50 py-16 px-4 text-center text-slate-400">
          <Layers className="h-10 w-10 mx-auto mb-3 text-slate-600" />
          <p className="font-medium text-slate-300">No categories yet</p>
          <p className="text-sm mt-1">Sellers can&apos;t list products until there is at least one.</p>
        </div>
      )}
      {main.length > 0 && (
        <div className="bg-slate-800 rounded-xl border border-slate-700/50 overflow-x-auto">
          <table className="w-full text-sm text-left">
            <thead className="text-slate-400 text-xs uppercase tracking-wider bg-slate-700/30">
              <tr>
                <th className="py-3 px-4 font-medium">Category</th>
                <th className="py-3 px-4 font-medium">Products</th>
                <th className="py-3 px-4 font-medium">Status</th>
                <th className="py-3 px-4 font-medium text-right">Actions</th>
              </tr>
            </thead>
            <tbody>
              {main.map((category, i) => (
                <Fragment key={category.id}>
                  {row(category, i, main)}
                  {childrenOf(category.id).map((child, j, siblings) => row(child, j, siblings, category))}
                </Fragment>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <ConfirmationModal
        isOpen={draft !== null}
        title={draft?.id ? "Edit category" : "Add category"}
        confirmLabel={draft?.id ? "Save" : "Add"}
        onConfirm={() => void save()}
        onCancel={() => setDraft(null)}
      >
        {draft && (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void save();
            }}
            className="space-y-4"
          >
            <div>
              <label htmlFor="category-name" className="block text-sm font-medium text-slate-300 mb-1.5">Name</label>
              <input
                id="category-name"
                autoFocus
                required
                maxLength={60}
                value={draft.name}
                onChange={(e) => setDraft({ ...draft, name: e.target.value })}
                className={inputClass}
              />
              {draft.id && <p className="text-xs text-slate-500 mt-1.5">Links to this category keep working when you rename it.</p>}
            </div>
            <div>
              <label htmlFor="category-description" className="block text-sm font-medium text-slate-300 mb-1.5">
                Description (optional)
              </label>
              <input
                id="category-description"
                maxLength={500}
                value={draft.description}
                onChange={(e) => setDraft({ ...draft, description: e.target.value })}
                className={inputClass}
              />
              <p className="text-xs text-slate-500 mt-1.5">Shown at the top of the category&apos;s page.</p>
            </div>
            <div>
              <label htmlFor="category-parent" className="block text-sm font-medium text-slate-300 mb-1.5">Inside</label>
              <select
                id="category-parent"
                value={draft.parentId}
                disabled={draftHasChildren}
                onChange={(e) => setDraft({ ...draft, parentId: e.target.value })}
                className={`${inputClass} disabled:opacity-50`}
              >
                <option value="">Nothing (main category)</option>
                {main.filter((c) => c.id !== draft.id).map((c) => (
                  <option key={c.id} value={c.id}>{c.name}</option>
                ))}
              </select>
              {draftHasChildren && (
                <p className="text-xs text-slate-500 mt-1.5">It has subcategories, so it stays a main category.</p>
              )}
            </div>
            {/* Lets Enter save from any field */}
            <button type="submit" className="hidden" aria-hidden="true" tabIndex={-1} />
          </form>
        )}
      </ConfirmationModal>

      <ConfirmationModal
        isOpen={deleting !== null}
        title="Delete category"
        message={deleting ? `"${deleting.name}" is removed from the store. This can't be undone.` : ""}
        confirmLabel="Delete"
        onConfirm={() => void remove()}
        onCancel={() => setDeleting(null)}
        isDangerous
      >
        {deleting && deleting.productCount > 0 && (
          <div>
            <label htmlFor="category-move" className="block text-sm font-medium text-slate-300 mb-1.5">
              Move its {deleting.productCount} product{deleting.productCount === 1 ? "" : "s"} to
            </label>
            <select id="category-move" value={moveTo} onChange={(e) => setMoveTo(e.target.value)} className={inputClass}>
              <option value="">Choose a category</option>
              {main.flatMap((c) => [
                { id: c.id, label: c.name },
                ...childrenOf(c.id).map((child) => ({ id: child.id, label: `${c.name} › ${child.name}` })),
              ])
                .filter((option) => option.id !== deleting.id)
                .map((option) => (
                  <option key={option.id} value={option.id}>{option.label}</option>
                ))}
            </select>
          </div>
        )}
      </ConfirmationModal>
    </div>
  );
}
