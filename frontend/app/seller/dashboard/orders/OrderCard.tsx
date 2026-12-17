"use client";

import { useState } from "react";
import Image from "next/image";
import { Banknote, ChevronDown, Package, Phone, Printer } from "lucide-react";
import OrderStatus from "@/components/seller/OrderStatus";
import { buttonPrimary, buttonSecondary, panelClass } from "@/components/seller/ui";
import { shortDate } from "@/lib/date";
import { formatPesewas } from "@/lib/money";
import { cn } from "@/lib/utils";
import type { SellerOrderSummary } from "@/types/seller";
import { AdvanceOrderDialog, CloseOrderDialog, ShipOrderDialog } from "./dialogs";
import printInvoice from "./printInvoice";

type Action = "accept" | "ship" | "deliver" | "cancel" | "refund";

/** The one next step for an order. */
const NEXT_STEP: Partial<Record<SellerOrderSummary["status"], { action: Action; text: string }>> = {
  PENDING: { action: "accept", text: "Accept order" },
  PROCESSING: { action: "ship", text: "Mark as sent" },
  SHIPPED: { action: "deliver", text: "Mark as delivered" },
};
const nextStep = (order: SellerOrderSummary) => (order.awaitingPayment ? undefined : NEXT_STEP[order.status]);

function itemsInShort({ items }: SellerOrderSummary) {
  const [first, ...others] = items;
  if (!first) return "";
  const option = first.variantName ? ` (${first.variantName})` : "";
  const more = others.length ? ` and ${others.length} more` : "";
  return `${first.quantity} × ${first.product?.name ?? "Item"}${option}${more}`;
}

export default function OrderCard({ order, startOpen }: { order: SellerOrderSummary; startOpen: boolean }) {
  const [open, setOpen] = useState(startOpen);
  const [action, setAction] = useState<Action | null>(null);
  const detailsId = `order-${order.id}`;
  const next = nextStep(order);

  return (
    <li className={panelClass}>
      <div className="rounded-xl hover:bg-slate-50 sm:flex sm:items-center sm:pr-5">
        <button
          type="button"
          onClick={() => setOpen(!open)}
          aria-expanded={open}
          aria-controls={detailsId}
          className="grid w-full min-w-0 grid-cols-[minmax(0,1fr)_auto_auto] items-start gap-x-3 gap-y-1 rounded-xl p-4 text-left sm:flex-1 sm:grid-cols-[auto_minmax(0,1fr)_auto] sm:gap-x-4 sm:px-5"
        >
          <span className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1">
            <span className="font-semibold text-slate-900">{order.address?.fullName ?? "Customer"}</span>
            <OrderStatus order={order} />
            {order.payOnDelivery && (
              <span className="inline-flex items-center gap-1 text-xs font-medium text-slate-700"><Banknote className="h-4 w-4" aria-hidden="true" /> Cash on delivery</span>
            )}
          </span>
          <span className="font-semibold tabular-nums text-slate-900 sm:col-start-3 sm:row-span-2 sm:row-start-1 sm:self-center">{formatPesewas(order.totalAmount)}</span>
          <ChevronDown className={cn("mt-0.5 h-5 w-5 text-slate-500 transition-transform motion-reduce:transition-none sm:col-start-1 sm:row-span-2 sm:row-start-1 sm:mt-0 sm:self-center", open && "rotate-180")} aria-hidden="true" />
          <span className="min-w-0 text-sm text-slate-600 max-sm:col-span-3 sm:col-start-2">
            <span className="line-clamp-2 text-slate-800 sm:line-clamp-1">{itemsInShort(order)}</span>
            {order.orderNumber}, {shortDate(order.createdAt)}
          </span>
        </button>
        {/* Keeps its width without a button too, so the amounts stay in one line */}
        <div className="shrink-0 sm:w-44">
          {next && !open && (
            <div className="px-4 pb-4 sm:p-0">
              <button type="button" onClick={() => setAction(next.action)} aria-label={`${next.text}: ${order.orderNumber}`} className={cn(buttonSecondary, "w-full border-blue-600 text-blue-700 hover:bg-blue-50")}>{next.text}</button>
            </div>
          )}
        </div>
      </div>
      {open && <OrderDetails id={detailsId} order={order} onAction={setAction} />}
      <OrderDialog order={order} action={action} onClose={() => setAction(null)} />
    </li>
  );
}

function OrderDetails({ id, order, onAction }: { id: string; order: SellerOrderSummary; onAction: (action: Action) => void }) {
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
            <a href={`tel:${address.phone}`} className="mt-1 inline-flex items-center gap-2 py-2 font-medium text-blue-700 hover:underline">
              <Phone className="h-4 w-4" aria-hidden="true" /> {address.phone}
            </a>
          </div>
        )}
        {(order.shippedAt || order.deliveredAt) && (
          <div className="leading-relaxed text-slate-700">
            {order.shippedAt && <p>Sent on {shortDate(order.shippedAt)}{order.shippingMethod && ` with ${order.shippingMethod}`}</p>}
            {order.trackingNumber && <p>Tracking number: {order.trackingNumber}</p>}
            {order.trackingUrl && <p><a href={order.trackingUrl} target="_blank" rel="noopener noreferrer" className="font-medium text-blue-700 hover:underline">Follow the parcel</a></p>}
            {order.deliveredAt && <p>Delivered on {shortDate(order.deliveredAt)}</p>}
          </div>
        )}
        <OrderActions order={order} onAction={onAction} />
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

/** The next step for this order, and the ways out of it. */
function OrderActions({ order, onAction }: { order: SellerOrderSummary; onAction: (action: Action) => void }) {
  if (order.awaitingPayment) {
    return <p className="rounded-lg bg-slate-100 px-3 py-2 text-slate-700">The customer hasn&apos;t paid yet. Don&apos;t send anything: you can accept the order once the payment is in.</p>;
  }
  const next = nextStep(order);
  const canCancel = order.status === "PENDING" || order.status === "PROCESSING";
  const canRefund = order.status === "SHIPPED" || order.status === "DELIVERED";
  const danger = cn(buttonSecondary, "border-red-300 px-3 text-red-700 hover:bg-red-50");

  return (
    <div className="grid grid-cols-2 gap-2 sm:flex sm:flex-wrap">
      {next && <button type="button" onClick={() => onAction(next.action)} className={cn(buttonPrimary, "col-span-2")}>{next.text}</button>}
      <button type="button" onClick={() => printInvoice(order)} className={cn(buttonSecondary, "whitespace-nowrap px-3")}><Printer className="h-4 w-4 shrink-0 max-[359px]:hidden" aria-hidden="true" /> Print invoice</button>
      {canCancel && <button type="button" onClick={() => onAction("cancel")} className={danger}>Cancel order</button>}
      {canRefund && <button type="button" onClick={() => onAction("refund")} className={danger}>Refund order</button>}
    </div>
  );
}

function OrderDialog({ order, action, onClose }: { order: SellerOrderSummary; action: Action | null; onClose: () => void }) {
  if (!action) return null;
  if (action === "ship") return <ShipOrderDialog order={order} onClose={onClose} />;
  if (action === "cancel" || action === "refund") return <CloseOrderDialog order={order} kind={action} onClose={onClose} />;
  return <AdvanceOrderDialog order={order} to={action === "accept" ? "PROCESSING" : "DELIVERED"} onClose={onClose} />;
}
