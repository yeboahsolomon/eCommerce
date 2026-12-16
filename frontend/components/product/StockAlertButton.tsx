"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Bell, BellRing, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { useAuth } from "@/context/AuthContext";
import { api } from "@/lib/api";
import { loginHref } from "@/lib/auth-redirect";

/** "Tell me when it's back" for a sold-out product, or one sold-out option of it. */
export default function StockAlertButton({ productId, variantName = "" }: { productId: string; variantName?: string }) {
  const { isAuthenticated } = useAuth();
  const router = useRouter();
  const queryClient = useQueryClient();
  const [saving, setSaving] = useState(false);

  const { data: waiting = [] } = useQuery({
    queryKey: ["stock-alerts", productId],
    queryFn: async () => (await api.getStockAlerts(productId)).data?.variantNames ?? [],
    enabled: isAuthenticated,
  });
  const isOn = isAuthenticated && waiting.includes(variantName);

  const toggle = async () => {
    if (!isAuthenticated) return router.push(loginHref(`/product/${productId}`));
    setSaving(true);
    const res = isOn ? await api.removeStockAlert(productId, variantName) : await api.addStockAlert(productId, variantName);
    await queryClient.invalidateQueries({ queryKey: ["stock-alerts", productId] });
    setSaving(false);
    if (!res.success) toast.error(res.message || "Something went wrong");
    else toast.success(isOn ? "Alert removed" : "We will tell you when it is back in stock");
  };

  const Icon = saving ? Loader2 : isOn ? BellRing : Bell;
  return (
    <button
      type="button"
      onClick={toggle}
      disabled={saving}
      aria-pressed={isOn}
      className="w-full mt-3 h-12 rounded-xl border-2 border-blue-600 text-blue-700 font-semibold text-sm hover:bg-blue-50 transition flex items-center justify-center gap-2 disabled:opacity-60"
    >
      <Icon className={`h-4 w-4 ${saving ? "animate-spin" : ""}`} />
      {isOn ? "Alert is on. Tap to remove" : "Tell me when it's back in stock"}
    </button>
  );
}
