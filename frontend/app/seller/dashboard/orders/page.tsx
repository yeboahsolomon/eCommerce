"use client";

import { useEffect, useState } from "react";
import { api } from "@/lib/api";
import { useQuery,useMutation,useQueryClient } from "@tanstack/react-query";
import {
Loader2,
ChevronDown,
ChevronUp,
Package,
Truck,ChevronLeft,
ChevronRight,
ShoppingBag
} from "lucide-react";
import { toast } from "sonner";
import Image from "next/image";
import type { SellerOrderCloseResult, SellerOrderSummary } from "@/types/seller";

type CloseKind = "CANCEL" | "REFUND";
type Shipping = { shippingMethod?: string; trackingNumber?: string; trackingUrl?: string };

const formatCurrency = (amountInPesewas: number | undefined) => {
  return typeof amountInPesewas === 'number' 
    ? `₵${(amountInPesewas / 100).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
    : `₵0.00`;
};

export default function SellerOrdersPage() {
  const [statusFilter, setStatusFilter] = useState("ALL");
  const [page, setPage] = useState(1);
  const [expandedOrder, setExpandedOrder] = useState<string | null>(null);
  
  const queryClient = useQueryClient();

  const { data, isLoading } = useQuery({
    queryKey: ['seller-orders', statusFilter, page],
    queryFn: async () => {
      const res = await api.getSellerOrders({ 
         status: statusFilter !== 'ALL' ? statusFilter : undefined,
         page,
         limit: 20
      });
      if (!res.success) throw new Error(res.message);
      return res.data;
    }
  });

  const orders = data?.orders || [];
  const pagination = data?.pagination;

  const [shippingOrder, setShippingOrder] = useState<SellerOrderSummary | null>(null);

  const updateStatusMutation = useMutation({
     mutationFn: async ({ orderId, status, shipping }: { orderId: string; status: string; shipping?: Shipping }) => {
        const res = await api.updateSellerOrderStatus(orderId, status, shipping);
        if (!res.success) throw new Error(res.message);
        return res;
     },
     onSuccess: () => {
        toast.success("Order status updated!");
        setShippingOrder(null);
        queryClient.invalidateQueries({ queryKey: ['seller-orders'] });
        queryClient.invalidateQueries({ queryKey: ['seller-dashboard-stats'] });
     },
     onError: (err: Error) => {
        toast.error(err.message || "Failed to update order status");
     }
  });

  // Cancel (not shipped yet) or refund (shipped/delivered) this seller's part of an order.
  const [closing, setClosing] = useState<{ order: SellerOrderSummary; kind: CloseKind } | null>(null);
  const closeOrderMutation = useMutation({
     mutationFn: async ({ order, kind, reason, restock }: { order: SellerOrderSummary; kind: CloseKind; reason: string; restock: boolean }) => {
        const res = kind === "CANCEL"
           ? await api.cancelSellerOrder(order.id, reason)
           : await api.refundSellerOrder(order.id, reason, restock);
        if (!res.success || !res.data) throw new Error(res.message || "Something went wrong");
        return res.data;
     },
     onSuccess: (result: SellerOrderCloseResult, { kind }) => {
        const done = kind === "CANCEL" ? "Order cancelled." : "Order refunded.";
        const amount = formatCurrency(result.refundedInPesewas);
        const money =
           result.refund === "ORIGINAL_PAYMENT" ? ` ${amount} is on its way back to the customer's original payment method.`
           : result.refund === "MOBILE_MONEY" ? ` ${amount} is on its way to the customer's mobile money.`
           : " The customer hadn't paid yet, so there was nothing to refund.";
        toast.success(done + money);
        setClosing(null);
        // Orders, stats and wallet all change.
        void queryClient.invalidateQueries({ predicate: (q) => String(q.queryKey[0]).startsWith("seller") });
     },
     onError: (err: Error) => {
        toast.error(err.message || "Couldn't update the order");
     },
  });

  const toggleExpand = (id: string) => {
    setExpandedOrder(expandedOrder === id ? null : id);
  };

  const getStatusColor = (status: string) => {
    switch (status) {
      case 'PENDING': return 'bg-yellow-100 text-yellow-700';
      case 'PROCESSING': return 'bg-blue-100 text-blue-700';
      case 'SHIPPED': return 'bg-purple-100 text-purple-700';
      case 'DELIVERED': return 'bg-green-100 text-green-700';
      case 'CANCELLED': return 'bg-red-100 text-red-700';
      case 'REFUNDED': return 'bg-pink-100 text-pink-700';
      default: return 'bg-slate-100 text-slate-700';
    }
  };

  const handleUpdateStatus = (orderId: string, newStatus: string) => {
     if (confirm(`Are you sure you want to mark this order as ${newStatus}?`)) {
        updateStatusMutation.mutate({ orderId, status: newStatus });
     }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Orders</h1>
          <p className="text-slate-500">Manage and fulfill customer orders</p>
        </div>
      </div>

      {/* Filters */}
      <div className="bg-white p-4 rounded-xl border border-slate-100 flex gap-4 overflow-x-auto">
         {['ALL', 'PENDING', 'PROCESSING', 'SHIPPED', 'DELIVERED', 'CANCELLED', 'REFUNDED'].map((status) => (
            <button
               key={status}
               onClick={() => {
                  setStatusFilter(status);
                  setPage(1); // reset to first page on filter change
               }}
               className={`px-4 py-2 rounded-lg text-sm font-bold whitespace-nowrap transition-colors ${
                  statusFilter === status 
                     ? 'bg-blue-600 text-white' 
                     : 'bg-slate-50 text-slate-600 hover:bg-slate-100'
               }`}
            >
               {status === 'ALL' ? 'All Orders' : status}
            </button>
         ))}
      </div>

      <div className="space-y-4">
         {isLoading ? (
            <div className="py-12 text-center flex justify-center items-center">
               <Loader2 className="w-8 h-8 animate-spin text-blue-600 mx-auto" />
            </div>
         ) : orders.length === 0 ? (
            <div className="bg-white p-12 rounded-xl border border-slate-100 text-center">
               <div className="w-16 h-16 bg-slate-50 rounded-full flex items-center justify-center mx-auto mb-4">
                  <ShoppingBag className="w-8 h-8 text-slate-300" />
               </div>
               <h3 className="text-lg font-bold text-slate-900 mb-2">No orders found</h3>
               <p className="text-slate-500">Orders will appear here once customers make a purchase.</p>
            </div>
         ) : (
            <>
               {orders.map((order) => (
                  <div key={order.id} className="bg-white rounded-xl border border-slate-100 overflow-hidden shadow-sm hover:shadow-md transition">
                     <div className="p-6 flex flex-col md:flex-row items-start md:items-center justify-between gap-4 cursor-pointer" onClick={() => toggleExpand(order.id)}>
                        <div className="flex items-center gap-4">
                           <div className="w-12 h-12 rounded-full bg-slate-100 flex items-center justify-center font-bold text-slate-600 text-lg">
                              #{order.orderNumber ? order.orderNumber.slice(-4) : '...'}
                           </div>
                           <div>
                              <p className="font-bold text-slate-900">Order #{order.orderNumber || 'Unknown'}</p>
                              <p className="text-sm text-slate-500">{order.createdAt ? new Date(order.createdAt).toLocaleDateString() : 'N/A'} • {order.items?.length || 0} items</p>
                           </div>
                        </div>
                        
                        <div className="flex items-center gap-6 ml-16 md:ml-0 w-full md:w-auto justify-between md:justify-end">
                           <div className="text-right">
                              <p className="text-sm text-slate-500 mb-1">Total Amount</p>
                              <p className="font-bold text-slate-900">{formatCurrency(order.totalAmount)}</p>
                           </div>
                           
                           <div>
                              <span className={`px-3 py-1 rounded-full text-xs font-bold uppercase tracking-wide ${getStatusColor(order.status)}`}>
                                 {order.status}
                              </span>
                           </div>

                           <div className="text-slate-400">
                              {expandedOrder === order.id ? <ChevronUp className="w-5 h-5" /> : <ChevronDown className="w-5 h-5" />}
                           </div>
                        </div>
                     </div>

                     {expandedOrder === order.id && (
                        <div className="border-t border-slate-100 bg-slate-50 p-6 animate-in slide-in-from-top-2">
                           <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
                              <div>
                                 <h4 className="font-bold text-slate-900 mb-4 flex items-center gap-2">
                                    <Package className="w-4 h-4 text-slate-500" /> Order Items
                                 </h4>
                                 <div className="space-y-3">
                                    {Array.isArray(order.items) ? order.items.map((item) => (
                                       <div key={item.id} className="flex items-center gap-3 bg-white p-3 rounded-lg border border-slate-200">
                                          <div className="relative w-12 h-12 bg-slate-100 rounded-md overflow-hidden shrink-0">
                                             {item.product?.images?.[0] && (
                                                <Image src={item.product?.images?.[0]} alt={item.product?.name || 'Product'} fill sizes="48px" className="object-cover" />
                                             )}
                                          </div>
                                          <div className="flex-1 min-w-0">
                                             <p className="font-medium text-slate-900 truncate">{item.product?.name || 'Product deleted'}</p>
                                             <p className="text-xs text-slate-500">Qty: {item.quantity} × {formatCurrency(item.price)}{!!item.returnedQuantity && `, ${item.returnedQuantity} returned`}</p>
                                          </div>
                                          <p className="font-bold text-slate-900">{formatCurrency(item.price * item.quantity)}</p>
                                       </div>
                                    )) : null}
                                 </div>
                                 {!!order.discount && (
                                    <p className="mt-3 text-sm text-slate-500">Coupon discount: −{formatCurrency(order.discount)}</p>
                                 )}
                              </div>

                              <div className="space-y-6">
                                 <div>
                                    <h4 className="font-bold text-slate-900 mb-4 flex items-center gap-2">
                                       <Truck className="w-4 h-4 text-slate-500" /> Shipping Details
                                    </h4>
                                    <div className="bg-white p-4 rounded-lg border border-slate-200 text-sm space-y-2">
                                       <p><span className="text-slate-500">Customer:</span> <span className="font-medium">{order.address?.fullName || 'N/A'}</span></p>
                                       <p><span className="text-slate-500">Phone:</span> <span className="font-medium">{order.address?.phone || 'N/A'}</span></p>
                                       <p><span className="text-slate-500">Address:</span> <span className="font-medium">{order.address?.streetAddress}, {order.address?.city}</span></p>
                                       <p><span className="text-slate-500">Region:</span> <span className="font-medium">{order.address?.region || 'N/A'}</span></p>
                                       {order.shippingMethod && <p><span className="text-slate-500">Sent with:</span> <span className="font-medium">{order.shippingMethod}</span></p>}
                                       {order.trackingNumber && <p><span className="text-slate-500">Tracking number:</span> <span className="font-medium">{order.trackingNumber}</span></p>}
                                    </div>
                                 </div>

                                 <div>
                                    <h4 className="font-bold text-slate-900 mb-4">Actions</h4>
                                    <div className="flex flex-wrap gap-2">
                                       {order.status === 'PENDING' && (
                                          <button 
                                            disabled={updateStatusMutation.isPending}
                                            onClick={() => handleUpdateStatus(order.id, 'PROCESSING')} 
                                            className="bg-blue-600 text-white px-4 py-2 rounded-lg text-sm font-bold hover:bg-blue-700 transition disabled:opacity-50"
                                          >
                                             {updateStatusMutation.isPending ? <Loader2 className="w-4 h-4 animate-spin" /> : "Mark as Processing"}
                                          </button>
                                       )}
                                       {order.status === 'PROCESSING' && (
                                          <button 
                                            disabled={updateStatusMutation.isPending}
                                            onClick={() => setShippingOrder(order)} 
                                            className="bg-purple-600 text-white px-4 py-2 rounded-lg text-sm font-bold hover:bg-purple-700 transition disabled:opacity-50"
                                          >
                                             {updateStatusMutation.isPending ? <Loader2 className="w-4 h-4 animate-spin" /> : "Mark as Shipped"}
                                          </button>
                                       )}
                                       {order.status === 'SHIPPED' && (
                                          <button
                                            disabled={updateStatusMutation.isPending}
                                            onClick={() => handleUpdateStatus(order.id, 'DELIVERED')}
                                            className="bg-green-600 text-white px-4 py-2 rounded-lg text-sm font-bold hover:bg-green-700 transition disabled:opacity-50"
                                          >
                                             {updateStatusMutation.isPending ? <Loader2 className="w-4 h-4 animate-spin" /> : "Mark as Delivered"}
                                          </button>
                                       )}
                                       {(order.status === 'PENDING' || order.status === 'PROCESSING') && (
                                          <button
                                            onClick={() => setClosing({ order, kind: "CANCEL" })}
                                            className="bg-white border border-red-200 text-red-600 px-4 py-2 rounded-lg text-sm font-bold hover:bg-red-50 transition"
                                          >
                                             Cancel order
                                          </button>
                                       )}
                                       {(order.status === 'SHIPPED' || order.status === 'DELIVERED') && (
                                          <button
                                            onClick={() => setClosing({ order, kind: "REFUND" })}
                                            className="bg-white border border-red-200 text-red-600 px-4 py-2 rounded-lg text-sm font-bold hover:bg-red-50 transition"
                                          >
                                             Refund order
                                          </button>
                                       )}
                                       <button
                                          onClick={() => printInvoice(order)}
                                          className="bg-white border border-slate-300 text-slate-700 px-4 py-2 rounded-lg text-sm font-bold hover:bg-slate-50 transition"
                                       >
                                          Print Invoice
                                       </button>
                                    </div>
                                 </div>
                              </div>
                           </div>
                        </div>
                     )}
                  </div>
               ))}
               
               {/* Pagination Controls */}
               {pagination && pagination.pages > 1 && (
                 <div className="flex items-center justify-between mt-6 bg-white p-4 rounded-xl border border-slate-100">
                    <button
                       onClick={() => setPage((p) => Math.max(1, p - 1))}
                       disabled={page === 1 || isLoading}
                       className="flex items-center gap-1 text-sm font-medium text-slate-600 hover:text-blue-600 disabled:opacity-50 disabled:hover:text-slate-600 transition"
                    >
                       <ChevronLeft className="w-4 h-4" /> Previous
                    </button>
                    <span className="text-sm text-slate-500 font-medium">Page {page} of {pagination.pages}</span>
                    <button
                       onClick={() => setPage((p) => Math.min(pagination.pages, p + 1))}
                       disabled={page === pagination.pages || isLoading}
                       className="flex items-center gap-1 text-sm font-medium text-slate-600 hover:text-blue-600 disabled:opacity-50 disabled:hover:text-slate-600 transition"
                    >
                       Next <ChevronRight className="w-4 h-4" />
                    </button>
                 </div>
               )}
            </>
         )}
      </div>

      {shippingOrder && (
         <ShipOrderDialog
            key={shippingOrder.id}
            order={shippingOrder}
            isPending={updateStatusMutation.isPending}
            onClose={() => setShippingOrder(null)}
            onSubmit={(shipping) => updateStatusMutation.mutate({ orderId: shippingOrder.id, status: 'SHIPPED', shipping })}
         />
      )}

      {closing && (
         <CloseOrderDialog
            key={closing.order.id + closing.kind}
            order={closing.order}
            kind={closing.kind}
            isPending={closeOrderMutation.isPending}
            onClose={() => setClosing(null)}
            onSubmit={(reason, restock) => closeOrderMutation.mutate({ order: closing.order, kind: closing.kind, reason, restock })}
         />
      )}
    </div>
  );
}

/** Print a one-page invoice for this seller's part of an order, through a hidden frame. */
function printInvoice(order: SellerOrderSummary) {
  const frame = document.createElement("iframe");
  frame.style.display = "none";
  document.body.append(frame);
  const doc = frame.contentDocument!;
  // Built as text nodes, so names typed by customers can't be read as HTML.
  const add = (parent: Element, tag: string, text = "") => {
    const el = doc.createElement(tag);
    el.textContent = text;
    parent.append(el);
    return el;
  };

  doc.title = `Invoice ${order.orderNumber}`;
  add(doc.head, "style", "body{font:14px sans-serif;margin:40px}table{width:100%;border-collapse:collapse;margin-top:24px}th,td{text-align:left;padding:8px;border-bottom:1px solid #ccc}");
  add(doc.body, "h1", `Invoice for order #${order.orderNumber}`);
  add(doc.body, "p", `Date: ${new Date(order.createdAt).toLocaleDateString("en-GB")}`);
  if (order.address) {
    const { fullName, phone, streetAddress, city, region } = order.address;
    add(doc.body, "p", `Deliver to: ${[fullName, phone, streetAddress, city, region].filter(Boolean).join(", ")}`);
  }
  const table = add(doc.body, "table");
  const row = (cells: string[], tag = "td") => {
    const tr = add(table, "tr");
    cells.forEach((cell) => add(tr, tag, cell));
  };
  row(["Item", "Quantity", "Price", "Amount"], "th");
  for (const item of order.items) {
    const kept = item.quantity - (item.returnedQuantity ?? 0);
    if (kept > 0) row([item.product?.name ?? "Item", String(kept), formatCurrency(item.price), formatCurrency(item.price * kept)]);
  }
  if (order.discount) row(["Coupon discount", "", "", `-${formatCurrency(order.discount)}`]);
  if (order.deliveryFee) row(["Delivery", "", "", formatCurrency(order.deliveryFee)]);
  add(doc.body, "h3", `Order total: ${formatCurrency(order.totalAmount)}`);

  const view = frame.contentWindow!;
  view.onafterprint = () => frame.remove();
  view.focus();
  view.print();
}

function ShipOrderDialog({
  order,
  isPending,
  onClose,
  onSubmit,
}: {
  order: SellerOrderSummary;
  isPending: boolean;
  onClose: () => void;
  onSubmit: (shipping: Shipping) => void;
}) {
  const fields = [
    { name: "shippingMethod", label: "Courier or rider", type: "text", max: 100, placeholder: "e.g. Ghana Post, Yango" },
    { name: "trackingNumber", label: "Tracking number", type: "text", max: 100, placeholder: "" },
    { name: "trackingUrl", label: "Tracking link", type: "url", max: 500, placeholder: "https://" },
  ];
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50" onClick={isPending ? undefined : onClose}>
      <form
        role="dialog"
        aria-modal="true"
        aria-labelledby="ship-order-title"
        onClick={(e) => e.stopPropagation()}
        onKeyDown={(e) => e.key === "Escape" && !isPending && onClose()}
        onSubmit={(e) => {
          e.preventDefault();
          const form = new FormData(e.currentTarget);
          onSubmit(Object.fromEntries(
            fields.map((f) => [f.name, String(form.get(f.name)).trim()]).filter(([, value]) => value),
          ));
        }}
        className="bg-white rounded-2xl shadow-xl w-full max-w-md p-6 space-y-4"
      >
        <h2 id="ship-order-title" className="text-lg font-bold text-slate-900">Mark order #{order.orderNumber} as shipped</h2>
        <p className="text-sm text-slate-600">The customer is told it is on the way. Delivery details are optional, and they will see what you enter.</p>
        {fields.map((f, i) => (
          <label key={f.name} className="block text-sm font-medium text-slate-700 space-y-1">
            <span>{f.label}</span>
            <input
              name={f.name}
              type={f.type}
              maxLength={f.max}
              placeholder={f.placeholder}
              autoFocus={i === 0}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
          </label>
        ))}
        <div className="flex justify-end gap-2 pt-2">
          <button type="button" onClick={onClose} disabled={isPending} className="px-4 py-2 rounded-lg text-sm font-bold text-slate-700 border border-slate-300 hover:bg-slate-50 disabled:opacity-50">
            Not yet
          </button>
          <button type="submit" disabled={isPending} className="inline-flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-bold text-white bg-purple-600 hover:bg-purple-700 disabled:opacity-50">
            {isPending && <Loader2 className="w-4 h-4 animate-spin" />}
            Mark as shipped
          </button>
        </div>
      </form>
    </div>
  );
}

function CloseOrderDialog({
  order,
  kind,
  isPending,
  onClose,
  onSubmit,
}: {
  order: SellerOrderSummary;
  kind: CloseKind;
  isPending: boolean;
  onClose: () => void;
  onSubmit: (reason: string, restock: boolean) => void;
}) {
  const [reason, setReason] = useState("");
  const [restock, setRestock] = useState(true);
  const isCancel = kind === "CANCEL";
  const amount = formatCurrency(order.totalAmount);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !isPending) onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [isPending, onClose]);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div className="absolute inset-0 bg-slate-900/50" onClick={isPending ? undefined : onClose} aria-hidden="true" />
      <form
        role="dialog"
        aria-modal="true"
        aria-labelledby="close-order-title"
        onSubmit={(e) => {
          e.preventDefault();
          if (reason.trim().length >= 3) onSubmit(reason.trim(), restock);
        }}
        className="relative bg-white rounded-2xl shadow-xl w-full max-w-md p-6 space-y-4"
      >
        <h2 id="close-order-title" className="text-lg font-bold text-slate-900">
          {isCancel ? "Cancel" : "Refund"} order #{order.orderNumber}?
        </h2>
        <p className="text-sm text-slate-600">
          {isCancel
            ? `If the customer paid online, they get ${amount} back for your items. The items go back into stock and this sale is taken out of your earnings.`
            : `The customer gets ${amount} back for your items and this sale is taken out of your earnings${order.status === "DELIVERED" ? ", including your available balance. For a cash-on-delivery order, the refund is sent to the customer's mobile money and charged to your balance, since you collected the cash" : ""}.`}{" "}
          This can&apos;t be undone.
        </p>
        <label className="block">
          <span className="block text-sm font-medium text-slate-700 mb-1">
            Reason <span className="font-normal text-slate-400">(the customer will see this)</span>
          </span>
          <textarea
            autoFocus
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            rows={3}
            maxLength={500}
            placeholder={isCancel ? "e.g. This item is out of stock" : "e.g. The item arrived damaged"}
            className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-500"
          />
        </label>
        {!isCancel && (
          <label className="flex items-start gap-2 text-sm text-slate-700">
            <input
              type="checkbox"
              checked={restock}
              onChange={(e) => setRestock(e.target.checked)}
              className="mt-0.5 h-4 w-4 rounded border-slate-300"
            />
            The items came back to me. Put them back in stock.
          </label>
        )}
        <div className="flex justify-end gap-2 pt-2">
          <button
            type="button"
            onClick={onClose}
            disabled={isPending}
            className="px-4 py-2 rounded-lg text-sm font-bold text-slate-700 border border-slate-300 hover:bg-slate-50 transition disabled:opacity-50"
          >
            Keep order
          </button>
          <button
            type="submit"
            disabled={isPending || reason.trim().length < 3}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-bold text-white bg-red-600 hover:bg-red-700 transition disabled:opacity-50"
          >
            {isPending && <Loader2 className="w-4 h-4 animate-spin" />}
            {isCancel ? "Cancel order" : `Refund ${amount}`}
          </button>
        </div>
      </form>
    </div>
  );
}
