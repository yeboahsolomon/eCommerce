"use client";

import { use, type ReactNode } from "react";
import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { AlertTriangle, ArrowLeft } from "lucide-react";
import { adminQueries } from "@/lib/admin-queries";
import { orderStatusLabel } from "@/lib/order-status-colors";
import { AdminCard, CardSkeleton, DetailRow, OrderStatusBadge, QueryErrorBanner, formatDateTime, formatPesewas } from "@/components/admin/AdminUI";

const link = "text-blue-400 hover:text-blue-300";

function Total({ label, children }: { label: string; children: ReactNode }) {
  return <div className="flex justify-between text-slate-400"><span>{label}</span><span>{children}</span></div>;
}

export default function AdminOrderDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const query = useQuery(adminQueries.order(id));
  const order = query.data?.order;

  return (
    <div className="space-y-6">
      <Link href="/admin/orders" className="inline-flex items-center gap-1 text-xs text-slate-400 hover:text-white">
        <ArrowLeft className="h-3.5 w-3.5" /> Back to orders
      </Link>

      {query.isError && <QueryErrorBanner error={query.error} onRetry={() => query.refetch()} />}
      {query.isPending && <><CardSkeleton /><CardSkeleton className="h-72" /></>}

      {order && (
        <>
          <div className="flex flex-wrap items-center gap-3">
            <h1 className="text-2xl font-bold text-white">#{order.orderNumber}</h1>
            <OrderStatusBadge status={order.status} />
            <span className="text-sm text-slate-400">{formatDateTime(order.createdAt)}</span>
            <Link href={`/admin/orders?search=${encodeURIComponent(order.orderNumber)}`} className={`ml-auto text-sm ${link}`}>
              Change status in the list
            </Link>
          </div>

          {order.internalRiskFlag && (
            <p className="flex items-center gap-2 p-4 rounded-lg border border-amber-500/30 bg-amber-500/10 text-sm text-amber-300">
              <AlertTriangle className="h-4 w-4 flex-shrink-0" />
              Flagged for review{order.riskReason ? `: ${order.riskReason}` : ""}
            </p>
          )}

          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 items-start">
            <div className="lg:col-span-2 space-y-6">
              {order.sellerOrders.map((part) => (
                <AdminCard
                  key={part.id}
                  title={part.seller ? <Link href={`/admin/sellers/${part.seller.id}`} className="hover:text-blue-400">{part.seller.businessName}</Link> : "Platform"}
                  aside={<OrderStatusBadge status={part.status} />}
                >
                  <ul className="divide-y divide-slate-700/50">
                    {part.items.map((item) => (
                      <li key={item.id} className="flex justify-between gap-4 py-3 text-sm">
                        <div className="min-w-0">
                          <p className="text-white">{item.productName}</p>
                          <p className="text-xs text-slate-500">
                            {item.variantName && `${item.variantName} · `}{item.quantity} × {formatPesewas(item.unitPriceInPesewas)}
                          </p>
                        </div>
                        <p className="text-white font-medium whitespace-nowrap">{formatPesewas(item.unitPriceInPesewas * item.quantity)}</p>
                      </li>
                    ))}
                  </ul>
                </AdminCard>
              ))}

              {order.disputes.length > 0 && (
                <AdminCard title="Disputes" aside={<Link href="/admin/disputes" className={`text-xs ${link}`}>Open disputes</Link>}>
                  <ul className="divide-y divide-slate-700/50">
                    {order.disputes.map((d) => (
                      <li key={d.id} className="flex justify-between gap-4 py-3 text-sm text-slate-300">
                        <span>{d.reason} · {d.seller.businessName}</span>
                        <span className="text-slate-400">{orderStatusLabel(d.status)}</span>
                      </li>
                    ))}
                  </ul>
                </AdminCard>
              )}
            </div>

            <div className="space-y-6">
              <AdminCard title="Customer">
                <DetailRow label="Name"><Link href={`/admin/users/${order.user.id}`} className={link}>{order.user.firstName} {order.user.lastName}</Link></DetailRow>
                <DetailRow label="Email">{order.user.email}</DetailRow>
                <DetailRow label="Deliver to">{order.shippingFullName}, {order.shippingPhone}</DetailRow>
                <DetailRow label="Address">{[order.shippingStreetAddress, order.shippingCity, order.shippingRegion].filter(Boolean).join(", ")}</DetailRow>
              </AdminCard>

              <AdminCard title="Payment">
                {order.payment ? (
                  <>
                    <DetailRow label="Method">{orderStatusLabel(order.payment.method)}</DetailRow>
                    <DetailRow label="Status">{orderStatusLabel(order.payment.status)}</DetailRow>
                    <DetailRow label="Reference"><span className="font-mono text-xs break-all">{order.payment.gatewayReference || "—"}</span></DetailRow>
                    {order.payment.failureReason && <DetailRow label="Failure">{order.payment.failureReason}</DetailRow>}
                    {order.payment.refunds.map((r) => (
                      <DetailRow key={r.id} label="Refund">{formatPesewas(r.amountInPesewas)}, {orderStatusLabel(r.status).toLowerCase()}. {r.reason}</DetailRow>
                    ))}
                  </>
                ) : <p className="text-sm text-slate-500">No payment yet</p>}
              </AdminCard>

              <AdminCard title="Total">
                <div className="space-y-2 text-sm">
                  <Total label="Items">{formatPesewas(order.subtotalInPesewas)}</Total>
                  <Total label="Delivery">{formatPesewas(order.shippingFeeInPesewas)}</Total>
                  {order.discountInPesewas > 0 && <Total label="Discount">−{formatPesewas(order.discountInPesewas)}</Total>}
                  <div className="flex justify-between pt-2 border-t border-slate-700/50 font-semibold text-white">
                    <span>Total</span><span>{formatPesewas(order.totalInPesewas)}</span>
                  </div>
                </div>
              </AdminCard>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
