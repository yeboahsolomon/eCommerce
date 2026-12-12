"use client";

import { useAuth } from "@/context/AuthContext";
import { api } from "@/lib/api";
import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { ChevronRight, Loader2, MapPin, Plus, Trash2, Edit2, Check, X } from "lucide-react";
import { toast } from "sonner";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { GHANA_REGIONS } from "@/lib/constants";
import { useLoginHref } from "@/lib/auth-redirect";

interface Address {
  id: string;
  label: string;
  type: "HOME" | "WORK" | "OTHER";
  fullName: string;
  phone: string;
  region: string;
  city: string;
  area?: string | null;
  streetAddress: string;
  gpsAddress?: string | null;
  isDefault: boolean;
}

type AddressForm = Omit<Address, "id" | "isDefault" | "area" | "gpsAddress"> & {
  area: string;
  gpsAddress: string;
  isDefault: boolean;
};

const TYPE_LABELS: Record<Address["type"], string> = { HOME: "Home", WORK: "Work", OTHER: "Other" };

const emptyForm = (fullName = "", phone = ""): AddressForm => ({
  label: "Home",
  type: "HOME",
  fullName,
  phone,
  region: "",
  city: "",
  area: "",
  streetAddress: "",
  gpsAddress: "",
  isDefault: false,
});

const inputClass =
  "w-full px-3 py-2.5 border border-slate-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-blue-100 focus:border-blue-500 aria-[invalid=true]:border-red-400";

export default function AddressesPage() {
  const { user, isAuthenticated, isLoading: authLoading } = useAuth();
  const loginLink = useLoginHref();
  const queryClient = useQueryClient();
  const [deletingId, setDeletingId] = useState<string | null>(null);

  // Form state: null = closed, "new" = adding, otherwise the id being edited
  const [editing, setEditing] = useState<string | null>(null);
  const [form, setForm] = useState<AddressForm>(emptyForm());
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);
  const formRef = useRef<HTMLFormElement>(null);

  const { data: addresses = [], isLoading, refetch: loadAddresses } = useQuery({
    queryKey: ["addresses"],
    queryFn: async () => {
      const res = await api.getAddresses();
      if (!res.success) {
        toast.error(res.message || "Could not load your addresses");
        return [];
      }
      return (res.data?.addresses ?? []) as unknown as Address[];
    },
    enabled: isAuthenticated,
  });

  useEffect(() => {
    if (editing) formRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  }, [editing]);

  const openNew = () => {
    const name = [user?.firstName, user?.lastName].filter(Boolean).join(" ");
    setForm({ ...emptyForm(name, user?.phone || ""), isDefault: addresses.length === 0 });
    setFieldErrors({});
    setEditing("new");
  };

  const openEdit = (address: Address) => {
    setForm({
      label: address.label,
      type: address.type,
      fullName: address.fullName,
      phone: address.phone,
      region: address.region,
      city: address.city,
      area: address.area || "",
      streetAddress: address.streetAddress,
      gpsAddress: address.gpsAddress || "",
      isDefault: address.isDefault,
    });
    setFieldErrors({});
    setEditing(address.id);
  };

  const closeForm = () => {
    setEditing(null);
    setFieldErrors({});
  };

  const set = <K extends keyof AddressForm>(key: K, value: AddressForm[K]) => {
    setForm((f) => ({ ...f, [key]: value }));
    if (fieldErrors[key as string]) setFieldErrors((e) => ({ ...e, [key as string]: "" }));
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setFieldErrors({});
    const payload = { ...form, label: form.label.trim() || TYPE_LABELS[form.type] };
    const res =
      editing === "new" ? await api.createAddress(payload) : await api.updateAddress(editing!, payload);
    setSaving(false);

    if (res.success) {
      toast.success(editing === "new" ? "Address saved" : "Address updated");
      closeForm();
      await loadAddresses();
      return;
    }

    // Backend validation errors come back as [{ field, message }]
    const details = (res.errors || []) as unknown as { field?: string; message: string }[];
    if (details.length) {
      setFieldErrors(Object.fromEntries(details.map((d) => [d.field || "", d.message])));
      toast.error("Please check the highlighted fields");
    } else {
      toast.error(res.message || "Could not save the address");
    }
  };

  const handleDelete = async (address: Address) => {
    if (!window.confirm(`Delete the address "${address.label}"?`)) return;
    setDeletingId(address.id);
    const res = await api.deleteAddress(address.id);
    setDeletingId(null);
    if (res.success) {
      toast.success("Address deleted");
      if (editing === address.id) closeForm();
      await loadAddresses(); // the backend may have promoted a new default
    } else {
      toast.error(res.message || "Failed to delete address");
    }
  };

  const handleSetDefault = async (addressId: string) => {
    const res = await api.setDefaultAddress(addressId);
    if (res.success) {
      queryClient.setQueryData<Address[]>(["addresses"], (list = []) =>
        list
          .map((addr) => ({ ...addr, isDefault: addr.id === addressId }))
          .sort((a, b) => Number(b.isDefault) - Number(a.isDefault)),
      );
      toast.success("Default address updated");
    } else {
      toast.error(res.message || "Failed to update default address");
    }
  };

  if (authLoading || (isAuthenticated && isLoading)) {
    return (
      <div className="flex justify-center items-center py-20" role="status" aria-label="Loading">
        <Loader2 className="h-8 w-8 animate-spin text-blue-600" />
      </div>
    );
  }

  if (!isAuthenticated) {
    return (
      <div className="text-center py-20">
        <p className="text-slate-500 mb-4">Please sign in to manage your addresses</p>
        <Link href={loginLink} className="text-blue-600 font-medium hover:underline">
          Sign In
        </Link>
      </div>
    );
  }

  const err = (field: string) =>
    fieldErrors[field] ? (
      <p id={`${field}-error`} role="alert" className="text-xs text-red-600 mt-1">{fieldErrors[field]}</p>
    ) : null;
  const aria = (field: string) => ({
    "aria-invalid": !!fieldErrors[field],
    "aria-describedby": fieldErrors[field] ? `${field}-error` : undefined,
  });

  const formCard = editing && (
    <form
      ref={formRef}
      onSubmit={handleSave}
      noValidate
      className="bg-white rounded-2xl border border-blue-200 ring-1 ring-blue-100 p-5 sm:p-6 mb-6 scroll-mt-24"
      aria-label={editing === "new" ? "Add address" : "Edit address"}
    >
      <div className="flex items-center justify-between mb-5">
        <h2 className="font-semibold text-slate-900">{editing === "new" ? "Add a new address" : "Edit address"}</h2>
        <button type="button" onClick={closeForm} className="p-1.5 text-slate-400 hover:text-slate-600 rounded-lg" aria-label="Close form">
          <X className="h-5 w-5" />
        </button>
      </div>

      <fieldset className="mb-4">
        <legend className="block text-sm font-medium text-slate-700 mb-2">Address type</legend>
        <div className="flex gap-2">
          {(Object.keys(TYPE_LABELS) as Address["type"][]).map((t) => (
            <label
              key={t}
              className={`px-4 py-2 rounded-full border text-sm cursor-pointer transition ${
                form.type === t ? "bg-blue-600 border-blue-600 text-white" : "border-slate-200 text-slate-600 hover:border-slate-300"
              }`}
            >
              <input
                type="radio"
                name="type"
                value={t}
                checked={form.type === t}
                onChange={() => {
                  // Keep the label in step with the type unless the user customised it
                  const auto = Object.values(TYPE_LABELS).includes(form.label) || !form.label;
                  setForm((f) => ({ ...f, type: t, label: auto ? TYPE_LABELS[t] : f.label }));
                }}
                className="sr-only"
              />
              {TYPE_LABELS[t]}
            </label>
          ))}
        </div>
      </fieldset>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <div>
          <label htmlFor="addr-label" className="block text-sm font-medium text-slate-700 mb-1">Label</label>
          <input id="addr-label" className={inputClass} value={form.label} onChange={(e) => set("label", e.target.value)} placeholder="e.g. Mum's house" maxLength={40} {...aria("label")} />
          {err("label")}
        </div>
        <div>
          <label htmlFor="addr-name" className="block text-sm font-medium text-slate-700 mb-1">Recipient name</label>
          <input id="addr-name" className={inputClass} value={form.fullName} onChange={(e) => set("fullName", e.target.value)} autoComplete="name" required {...aria("fullName")} />
          {err("fullName")}
        </div>
        <div>
          <label htmlFor="addr-phone" className="block text-sm font-medium text-slate-700 mb-1">Phone number</label>
          <input id="addr-phone" type="tel" className={inputClass} value={form.phone} onChange={(e) => set("phone", e.target.value.replace(/\s/g, ""))} placeholder="054XXXXXXX" autoComplete="tel" required {...aria("phone")} />
          {err("phone")}
        </div>
        <div>
          <label htmlFor="addr-region" className="block text-sm font-medium text-slate-700 mb-1">Region</label>
          <select id="addr-region" className={`${inputClass} bg-white`} value={form.region} onChange={(e) => set("region", e.target.value)} required {...aria("region")}>
            <option value="">Select region</option>
            {GHANA_REGIONS.map((r) => (
              <option key={r} value={r}>{r}</option>
            ))}
          </select>
          {err("region")}
        </div>
        <div>
          <label htmlFor="addr-city" className="block text-sm font-medium text-slate-700 mb-1">City / town</label>
          <input id="addr-city" className={inputClass} value={form.city} onChange={(e) => set("city", e.target.value)} autoComplete="address-level2" required {...aria("city")} />
          {err("city")}
        </div>
        <div>
          <label htmlFor="addr-area" className="block text-sm font-medium text-slate-700 mb-1">Area / suburb <span className="text-slate-400 font-normal">(optional)</span></label>
          <input id="addr-area" className={inputClass} value={form.area} onChange={(e) => set("area", e.target.value)} autoComplete="address-level3" {...aria("area")} />
          {err("area")}
        </div>
        <div className="sm:col-span-2">
          <label htmlFor="addr-street" className="block text-sm font-medium text-slate-700 mb-1">Street address or landmark</label>
          <input id="addr-street" className={inputClass} value={form.streetAddress} onChange={(e) => set("streetAddress", e.target.value)} placeholder="House number, street, nearby landmark" autoComplete="street-address" required {...aria("streetAddress")} />
          {err("streetAddress")}
        </div>
        <div>
          <label htmlFor="addr-gps" className="block text-sm font-medium text-slate-700 mb-1">GhanaPost GPS <span className="text-slate-400 font-normal">(optional)</span></label>
          <input id="addr-gps" className={`${inputClass} uppercase`} value={form.gpsAddress} onChange={(e) => set("gpsAddress", e.target.value)} placeholder="GA-183-8164" {...aria("gpsAddress")} />
          {err("gpsAddress")}
        </div>
        <label className="flex items-center gap-2 self-end pb-2.5 text-sm text-slate-700">
          <input
            type="checkbox"
            checked={form.isDefault}
            onChange={(e) => set("isDefault", e.target.checked)}
            disabled={editing !== "new" && addresses.find((a) => a.id === editing)?.isDefault}
            className="h-4 w-4 rounded border-slate-300 text-blue-600"
          />
          Use as my default delivery address
        </label>
      </div>

      <div className="flex justify-end gap-3 mt-6">
        <button type="button" onClick={closeForm} className="px-4 py-2 rounded-lg text-sm font-medium text-slate-600 hover:bg-slate-100">
          Cancel
        </button>
        <button type="submit" disabled={saving} className="inline-flex items-center gap-2 bg-blue-600 text-white px-5 py-2 rounded-lg text-sm font-semibold hover:bg-blue-700 disabled:opacity-60">
          {saving && <Loader2 className="h-4 w-4 animate-spin" />}
          {editing === "new" ? "Save address" : "Save changes"}
        </button>
      </div>
    </form>
  );

  return (
    <div className="max-w-3xl mx-auto">
      {/* Breadcrumb */}
      <div className="flex items-center text-sm text-slate-500 gap-2 mb-6">
        <Link href="/" className="hover:text-blue-600">Home</Link>
        <ChevronRight className="h-4 w-4" />
        <Link href="/account" className="hover:text-blue-600">Account</Link>
        <ChevronRight className="h-4 w-4" />
        <span className="text-slate-900 font-medium">Addresses</span>
      </div>

      <div className="flex items-center justify-between mb-6">
        <h1 className="text-2xl font-bold text-slate-900">My Addresses</h1>
        {addresses.length > 0 && editing !== "new" && (
          <button onClick={openNew} className="inline-flex items-center gap-2 bg-blue-600 text-white px-4 py-2 rounded-lg text-sm font-medium hover:bg-blue-700 transition">
            <Plus className="h-4 w-4" />
            Add New
          </button>
        )}
      </div>

      {editing === "new" && formCard}

      {addresses.length === 0 && !editing ? (
        <div className="text-center py-16 bg-white rounded-2xl border border-slate-200">
          <MapPin className="h-16 w-16 text-slate-300 mx-auto mb-4" />
          <h2 className="text-lg font-medium text-slate-900 mb-2">No addresses saved</h2>
          <p className="text-slate-500 mb-6">Add an address for faster checkout</p>
          <button onClick={openNew} className="inline-flex items-center gap-2 bg-blue-600 text-white px-6 py-3 rounded-full font-medium hover:bg-blue-700 transition">
            <Plus className="h-4 w-4" />
            Add Address
          </button>
        </div>
      ) : (
        <div className="space-y-4">
          {addresses.map((address) =>
            editing === address.id ? (
              <div key={address.id}>{formCard}</div>
            ) : (
              <div
                key={address.id}
                className={`bg-white rounded-xl border p-5 ${
                  address.isDefault ? "border-blue-300 ring-1 ring-blue-200" : "border-slate-200"
                }`}
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-start gap-3 min-w-0">
                    <div className="h-10 w-10 bg-slate-100 rounded-lg flex items-center justify-center flex-shrink-0">
                      <MapPin className="h-5 w-5 text-slate-400" />
                    </div>
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2 mb-1">
                        <h3 className="font-medium text-slate-900">{address.label}</h3>
                        <span className="text-xs bg-slate-100 text-slate-600 px-2 py-0.5 rounded">{TYPE_LABELS[address.type] || address.type}</span>
                        {address.isDefault && (
                          <span className="text-xs bg-blue-100 text-blue-700 px-2 py-0.5 rounded font-medium">Default</span>
                        )}
                      </div>
                      <p className="text-slate-700">{address.fullName}</p>
                      <p className="text-sm text-slate-500">{address.phone}</p>
                      <p className="text-sm text-slate-500 mt-1">
                        {[address.streetAddress, address.area, address.city, address.region].filter(Boolean).join(", ")}
                      </p>
                      {address.gpsAddress && <p className="text-xs text-slate-400 mt-1">GPS: {address.gpsAddress}</p>}
                    </div>
                  </div>

                  {/* Actions */}
                  <div className="flex items-center gap-1 shrink-0">
                    {!address.isDefault && (
                      <button
                        onClick={() => handleSetDefault(address.id)}
                        className="p-2 text-slate-400 hover:text-blue-600 hover:bg-blue-50 rounded-lg transition"
                        title="Set as default"
                        aria-label={`Set ${address.label} as default`}
                      >
                        <Check className="h-4 w-4" />
                      </button>
                    )}
                    <button
                      onClick={() => openEdit(address)}
                      className="p-2 text-slate-400 hover:text-slate-600 hover:bg-slate-100 rounded-lg transition"
                      title="Edit"
                      aria-label={`Edit ${address.label}`}
                    >
                      <Edit2 className="h-4 w-4" />
                    </button>
                    <button
                      onClick={() => handleDelete(address)}
                      disabled={deletingId === address.id}
                      className="p-2 text-slate-400 hover:text-red-500 hover:bg-red-50 rounded-lg transition"
                      title="Delete"
                      aria-label={`Delete ${address.label}`}
                    >
                      {deletingId === address.id ? <Loader2 className="h-4 w-4 animate-spin" /> : <Trash2 className="h-4 w-4" />}
                    </button>
                  </div>
                </div>
              </div>
            ),
          )}
        </div>
      )}
    </div>
  );
}
