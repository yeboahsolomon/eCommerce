"use client";

import { use, useState } from "react";
import Link from "next/link";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, Ban, CheckCircle } from "lucide-react";
import { toast } from "sonner";
import { api } from "@/lib/api";
import { adminQueries } from "@/lib/admin-queries";
import { orderStatusLabel } from "@/lib/order-status-colors";
import ConfirmationModal from "@/components/admin/ConfirmationModal";
import { AdminCard, CardSkeleton, DetailRow, OrderStatusBadge, QueryErrorBanner, formatDateTime, formatPesewas } from "@/components/admin/AdminUI";

const link = "text-blue-400 hover:text-blue-300";

export default function AdminUserDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const queryClient = useQueryClient();
  const query = useQuery(adminQueries.user(id));
  const user = query.data?.user;
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);

  const setStatus = async (status: "ACTIVE" | "SUSPENDED") => {
    setConfirming(false);
    setBusy(true);
    const res = await api.updateAdminUserStatus(id, status);
    setBusy(false);
    if (!res.success) {
      toast.error(res.message || "Couldn't update the account");
      return;
    }
    toast.success(status === "ACTIVE" ? "Account is active again" : "Account suspended");
    void queryClient.invalidateQueries({ queryKey: ["admin", "users"] });
    void queryClient.invalidateQueries({ queryKey: ["admin", "sellers"] });
  };

  const isAdmin = user?.role === "SUPERADMIN" || user?.role === "ADMIN";

  return (
    <div className="space-y-6">
      <Link href="/admin/users" className="inline-flex items-center gap-1 text-xs text-slate-400 hover:text-white">
        <ArrowLeft className="h-3.5 w-3.5" /> Back to users
      </Link>

      {query.isError && <QueryErrorBanner error={query.error} onRetry={() => query.refetch()} />}
      {query.isPending && <><CardSkeleton /><CardSkeleton className="h-72" /></>}

      {user && (
        <>
          <div className="flex flex-wrap items-center gap-3">
            <h1 className="text-2xl font-bold text-white">{user.firstName} {user.lastName}</h1>
            <span className={`text-xs ${user.status === "ACTIVE" ? "text-green-400" : "text-red-400"}`}>{orderStatusLabel(user.status)}</span>
            {!isAdmin && (
              <button
                type="button"
                disabled={busy}
                onClick={() => (user.status === "ACTIVE" ? setConfirming(true) : void setStatus("ACTIVE"))}
                className={`ml-auto inline-flex items-center gap-1.5 px-4 py-2 text-white rounded-lg text-sm font-medium transition disabled:opacity-50 ${
                  user.status === "ACTIVE" ? "bg-red-600/80 hover:bg-red-600" : "bg-green-600 hover:bg-green-700"
                }`}
              >
                {user.status === "ACTIVE" ? <><Ban className="h-4 w-4" /> Suspend</> : <><CheckCircle className="h-4 w-4" /> Activate</>}
              </button>
            )}
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 items-start">
            <AdminCard title="Account">
              <DetailRow label="Email">{user.email}{user.emailVerified ? " (verified)" : " (not verified)"}</DetailRow>
              <DetailRow label="Phone">{user.phone || "—"}</DetailRow>
              <DetailRow label="Role">{orderStatusLabel(user.role)}</DetailRow>
              <DetailRow label="Joined">{formatDateTime(user.createdAt)}</DetailRow>
              <DetailRow label="Last sign-in">{user.lastLoginAt ? formatDateTime(user.lastLoginAt) : "Never"}</DetailRow>
              <DetailRow label="Reviews">{user._count.reviews}</DetailRow>
              {user.sellerProfile && (
                <DetailRow label="Store">
                  <Link href={`/admin/sellers/${user.sellerProfile.id}`} className={link}>{user.sellerProfile.businessName}</Link>
                </DetailRow>
              )}
            </AdminCard>

            <div className="lg:col-span-2">
              <AdminCard title="Latest orders" aside={<span className="text-xs text-slate-500">{user._count.orders} in total</span>}>
                {user.orders.length === 0 ? <p className="text-sm text-slate-500">No orders yet</p> : (
                  <ul className="divide-y divide-slate-700/50">
                    {user.orders.map((o) => (
                      <li key={o.id} className="flex flex-wrap items-center gap-4 py-3 text-sm">
                        <Link href={`/admin/orders/${o.id}`} className={`font-medium ${link}`}>#{o.orderNumber}</Link>
                        <OrderStatusBadge status={o.status} />
                        <span className="text-slate-400 text-xs">{formatDateTime(o.createdAt)}</span>
                        <span className="ml-auto text-white font-medium">{formatPesewas(o.totalInPesewas)}</span>
                      </li>
                    ))}
                  </ul>
                )}
              </AdminCard>
            </div>
          </div>

          <ConfirmationModal
            isOpen={confirming}
            title="Suspend user"
            message={`${user.firstName} ${user.lastName} can't sign in until you activate the account again.${user.sellerProfile ? " Their store's products leave the shop too." : ""}`}
            confirmLabel="Suspend user"
            onConfirm={() => void setStatus("SUSPENDED")}
            onCancel={() => setConfirming(false)}
            isDangerous
          />
        </>
      )}
    </div>
  );
}
