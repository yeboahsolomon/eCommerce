"use client";

import { useState } from "react";
import Image from "next/image";
import { Banknote, ChevronDown, Package, Phone, Printer } from "lucide-react";
import OrderStatus from "@/components/seller/OrderStatus";
import { buttonPrimary, buttonSecondary, panelClass } from "@/components/seller/ui";
import { formatPesewas } from "@/lib/money";
import { cn } from "@/lib/utils";
import type { SellerOrderSummary } from "@/types/seller";
import { AdvanceOrderDialog, CloseOrderDialog, ShipOrderDialog } from "./dialogs";
import printInvoice from "./printInvoice";

type Action = "accept" | "ship" | "deliver" | "cancel" | "refund";

const date = (iso: string) => new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });

export default function OrderCard({ order, startOpen }: { order: SellerOrderSummary; startOpen: boolean }) {
  const [open, setOpen] = useState(startOpen);
  const itemCount = order.items.reduce((sum, item) => sum + item.quantity, 0);
  const detailsId = `order-${order.id}`;

  return (
    <li className={panelClass}>
      <button
        type="button"
        onClick={() => setOpen(!open)}
        aria-expanded={open}
        aria-controls={detailsId}
        className="flex w-full items-center gap-4 rounded-xl px-4 py-4 text-left hover:bg-slate-50 sm:px-5"
      >
        <span className="min-w-0 flex-1">
          <span className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <span className="font-semibold text-slate-900">{order.address?.fullName ?? "Customer"}</span>
            <OrderStatus order={order} />
            {order.payOnDelivery && (
              <span className="inline-flex items-center gap-1 text-xs font-medium text-slate-700"><Banknote className="h-4 w-4" aria-hidden="true" /> Cash on delivery</span>
            )}
          </span>
          <span className="mt-1 block truncate text-sm text-slate-600">
            {order.orderNumber}, {date(order.createdAt)}, {itemCount} {itemCount === 1 ? "item" : "items"}
          </span>
        </span>
        <span className="font-semibold tabular-nums text-slate-900">{formatPesewas(order.totalAmount)}</span>
        <ChevronDown className={cn("h-5 w-5 shrink-0 text-slate-500 transition-transform", open && "rotate-180")} aria-hidden="true" />
      </button>
      {open && <OrderDetails id={detailsId} order={order} />}
    </li>
  );
}

function OrderDetails({ id, order }: { id: string; order: SellerOrderSummary }) {
  const { address } = order;
  return (
    <div id={id} className="grid gap-6 border-t border-slate-200 px-4 py-5 sm:px-5 md:grid-cols-[3fr_2fr]">
      <div>
        <h3 className="text-sm font-semibold text-slate-900">What they bought</h3>
        <ul className="mt-3 space-y-3">
          {order.items.map((item) => (
            <li key={item.id} className="flex items-start gap-3 text-sm">
              <span className="relative flex h-12 w-12 shrink-0 items-center justify-center overflow-hidden rounded-md bg-slate-100">
                {item.product?.images[0]
                  ? <Image src={item.product.images[0]} alt="" fill sizes="48px" className="object-cover" />
                  : <Package className="h-5 w-5 text-slate-400" />}
              </span>
              <span className="min-w-0 flex-1">
                <span className="block break-words font-medium text-slate-900">{item.product?.name ?? "Item"}</span>
                {item.variantName && <span className="block font-medium text-blue-800">{item.variantName}</span>}
                <span className="block text-slate-600">
                  {item.quantity} × {formatPesewas(item.price)}
                  {item.sku && `, SKU ${item.sku}`}
                  {!!item.returnedQuantity && `, ${item.returnedQuantity} returned`}
                </span>
              </span>
              <span className="font-medium tabular-nums text-slate-900">{formatPesewas(item.price * item.quantity)}</span>
            </li>
          ))}
        </ul>
        <dl className="mt-4 space-y-1.5 border-t border-slate-200 pt-4 text-sm">
          {!!order.discount && <Line label="Coupon">{formatPesewas(-order.discount)}</Line>}
          {!!order.deliveryFee && <Line label="Delivery">{formatPesewas(order.deliveryFee)}</Line>}
          <Line label="Customer pays" strong>{formatPesewas(order.totalAmount)}</Line>
          <Line label="Platform fee">{formatPesewas(-order.platformFee)}</Line>
          <Line label="You earn" strong>{formatPesewas(order.earnings)}</Line>
        </dl>
      </div>

      <div className="space-y-5 text-sm">
        {address && (
          <div>
            <h3 className="font-semibold text-slate-900">Deliver to</h3>
            <address className="mt-2 not-italic leading-relaxed text-slate-700">
              {address.fullName}<br />
              {[address.streetAddress, address.area].filter(Boolean).join(", ")}<br />
              {[address.city, address.region].filter(Boolean).join(", ")}
              {address.gpsAddress && <><br />GPS address: {address.gpsAddress}</>}
            </address>
            <a href={`tel:${address.phone}`} className="mt-2 inline-flex items-center gap-2 font-medium text-blue-700 hover:underline">
              <Phone className="h-4 w-4" aria-hidden="true" /> {address.phone}
            </a>
          </div>
        )}
        {(order.shippedAt || order.deliveredAt) && (
          <div className="leading-relaxed text-slate-700">
            {order.shippedAt && <p>Sent on {date(order.shippedAt)}{order.shippingMethod && ` with ${order.shippingMethod}`}</p>}
            {order.trackingNumber && <p>Tracking number: {order.trackingNumber}</p>}
            {order.trackingUrl && <p><a href={order.trackingUrl} target="_blank" rel="noopener noreferrer" className="font-medium text-blue-700 hover:underline">Follow the parcel</a></p>}
            {order.deliveredAt && <p>Delivered on {date(order.deliveredAt)}</p>}
          </div>
        )}
        <OrderActions order={order} />
      </div>
    </div>
  );
}

function Line({ label, strong, children }: { label: string; strong?: boolean; children: React.ReactNode }) {
  return (
    <div className={cn("flex justify-between gap-4", strong ? "font-semibold text-slate-900" : "text-slate-600")}>
      <dt>{label}</dt>
      <dd className="tabular-nums">{children}</dd>
    </div>
  );
}

/** The one next step for this order, and the ways out of it. */
function OrderActions({ order }: { order: SellerOrderSummary }) {
  const [action, setAction] = useState<Action | null>(null);
  const close = () => setAction(null);
  const next = !order.awaitingPayment && ({ PENDING: ["accept", "Accept order"], PROCESSING: ["ship", "Mark as sent"], SHIPPED: ["deliver", "Mark as delivered"] } as const)[order.status as string];
  const canCancel = !order.awaitingPayment && (order.status === "PENDING" || order.status === "PROCESSING");
  const canRefund = order.status === "SHIPPED" || order.status === "DELIVERED";
  const danger = cn(buttonSecondary, "border-red-300 text-red-700 hover:bg-red-50");

  return (
    <div>
      {order.awaitingPayment && (
        <p className="mb-3 rounded-lg bg-slate-100 px-3 py-2 text-slate-700">The customer hasn&apos;t paid yet. Don&apos;t send anything: you can accept the order once the payment is in.</p>
      )}
      <div className="flex flex-wrap gap-2">
        {next && <button type="button" onClick={() => setAction(next[0])} className={buttonPrimary}>{next[1]}</button>}
        {!order.awaitingPayment && (
          <button type="button" onClick={() => printInvoice(order)} className={buttonSecondary}><Printer className="h-4 w-4" aria-hidden="true" /> Print invoice</button>
        )}
        {canCancel && <button type="button" onClick={() => setAction("cancel")} className={danger}>Cancel order</button>}
        {canRefund && <button type="button" onClick={() => setAction("refund")} className={danger}>Refund order</button>}
      </div>
      {(action === "accept" || action === "deliver") && <AdvanceOrderDialog order={order} to={action === "accept" ? "PROCESSING" : "DELIVERED"} onClose={close} />}
      {action === "ship" && <ShipOrderDialog order={order} onClose={close} />}
      {(action === "cancel" || action === "refund") && <CloseOrderDialog order={order} kind={action} onClose={close} />}
    </div>
  );
}
