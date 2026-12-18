"use client";

import { useAuth } from "@/context/AuthContext";
import { api } from "@/lib/api";
import { use, useCallback, useEffect, useState, type ComponentProps } from "react";
import { useQuery } from "@tanstack/react-query";
import Link from "next/link";
import Image from "next/image";
import { Loader2,Package,MapPin,CreditCard,ArrowLeft,Printer,AlertCircle,ExternalLink,RotateCcw,ShoppingCart,Star,XCircle,Clock,CheckCircle2,Truck } from "lucide-react";
import { toast } from "sonner";
import ReportDialog from "@/components/ReportDialog";
import ReviewDialog from "@/components/product/ReviewDialog";
import ReturnDialog from "@/components/account/ReturnDialog";
import { useCart } from "@/context/CartContext";
import { useRouter } from "next/navigation";
import type { ReturnStatus } from "@/lib/api/shopper";
import { orderStatusLabel } from "@/lib/order-status-colors";
import { isPayOnDelivery, paymentMethodLabel, paymentStatusLabel, PAYMENT_WINDOW_MINUTES } from "@/lib/payment";
import { openPaystackCheckout, paymentResultPath, preloadPaystack } from "@/lib/paystack-checkout";

interface OrderItem {
  id: string;
  productId: string;
  productName: string;
  variantId: string | null;
  variantName: string | null;
  sellerOrderId: string | null;
  productImage: string | null;
  quantity: number;
  /** Sent back and refunded */
  returnedQuantity: number;
  unitPriceInPesewas: number;
}

interface SellerPart {
  id: string;
  sellerId: string | null;
  seller: { businessName: string } | null;
  status: string;
  shippingMethod: string | null;
  trackingNumber: string | null;
  trackingUrl: string | null;
  deliveredAt: string | null;
  updatedAt: string;
  returnRequests: {
    id: string;
    status: ReturnStatus;
    reason: string;
    sellerNote: string | null;
    refundInPesewas: number | null;
    createdAt: string;
    items: { orderItemId: string; quantity: number }[];
  }[];
}

interface OrderDetail {
  id: string;
  orderNumber: string;
  status: string;
  createdAt: string;
  totalInPesewas: number;
  subtotalInPesewas: number;
  shippingFeeInPesewas: number;
  discountInPesewas: number;
  shippingFullName: string;
  shippingPhone: string;
  shippingCity: string;
  shippingRegion: string;
  shippingStreetAddress: string;
  payment: {
    method: string;
    status: string;
    failureReason?: string | null;
    cardLast4?: string | null;
    cardBrand?: string | null;
  } | null;
  sellerOrders: SellerPart[];
  disputes: { id: string; sellerId: string; reason: string; status: string; createdAt: string }[];
  items: OrderItem[];
}

const PROBLEM_REASONS = [
  "Item not received", "Wrong item received", "Damaged or faulty item", "Not as described", "Refund not received", "Other",
];
const DISPUTE_LABELS: Record<string, string> = {
  OPEN: "Waiting for review",
  UNDER_REVIEW: "Being reviewed",
  RESOLVED_CUSTOMER: "Settled in your favour",
  RESOLVED_SELLER: "Settled in the seller's favour",
  CLOSED: "Closed",
};
const RETURN_LABELS: Record<ReturnStatus, string> = {
  REQUESTED: "Return requested. Waiting for the seller to answer.",
  APPROVED: "Return approved. Send the items back to get your refund.",
  REJECTED: "The seller declined this return. You can still report a problem.",
  REFUNDED: "Return completed and refunded.",
  CANCELLED: "Return cancelled.",
};
/** Same limit as the server (return.service.ts). */
const RETURN_WINDOW_MS = 7 * 24 * 60 * 60 * 1000;

/** Items the buyer can still ask to return. The server checks this again. `now` is when the order was loaded. */
function returnableItems(order: OrderDetail, part: SellerPart, now: number) {
  if (part.status !== "DELIVERED" || now - new Date(part.deliveredAt ?? part.updatedAt).getTime() >= RETURN_WINDOW_MS) return [];
  const held = part.returnRequests
    .filter((r) => r.status === "REQUESTED" || r.status === "APPROVED" || r.status === "REJECTED")
    .flatMap((r) => r.items);
  return order.items
    .filter((item) => item.sellerOrderId === part.id)
    .map((item) => ({
      id: item.id,
      name: item.variantName ? `${item.productName} (${item.variantName})` : item.productName,
      left: held.reduce((left, h) => (h.orderItemId === item.id ? left - h.quantity : left), item.quantity - item.returnedQuantity),
    }))
    .filter((item) => item.left > 0);
}

/** Orders that ended without being delivered have no progress to show. */
const ENDED: Record<string, string> = {
  CANCELLED: "This order has been cancelled.",
  REFUNDED: "This order has been refunded.",
  FAILED: "This order could not be completed.",
};

const timelineSteps = [
  { id: 'PENDING', label: 'Order Placed', icon: Clock },
  { id: 'CONFIRMED', label: 'Confirmed', icon: CheckCircle2 },
  { id: 'PROCESSING', label: 'Processing', icon: Package },
  { id: 'SHIPPED', label: 'Shipped', icon: Truck },
  { id: 'DELIVERED', label: 'Delivered', icon: CheckCircle2 },
];

export default function OrderDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const { isAuthenticated, isLoading: authLoading } = useAuth();
  const [order, setOrder] = useState<OrderDetail | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isCancelling, setIsCancelling] = useState(false);
  
  const [isReporting, setIsReporting] = useState(false);

  const [returning, setReturning] = useState<SellerPart | null>(null);
  const [reviewing, setReviewing] = useState<Pick<ComponentProps<typeof ReviewDialog>, "productName" | "target" | "initial"> | null>(null);
  const { data: written, refetch: reloadWritten } = useQuery({
    queryKey: ["order-reviews", id],
    queryFn: async () => (await api.getOrderReviews(id)).data ?? null,
    enabled: isAuthenticated,
  });
  const [isRebuying, setIsRebuying] = useState(false);
  const [loadedAt, setLoadedAt] = useState(0);
  const { addItem } = useCart();
  const router = useRouter();
  // Paystack's checkout opens over this page; load its script ahead of time
  useEffect(() => {
    preloadPaystack().catch(() => {});
  }, []);

  const fetchOrder = useCallback(async () => {
    if (!isAuthenticated) return;
    try {
      const res = await api.getOrder(id);
      if (res.success && res.data?.order) {
        setOrder(res.data.order as unknown as OrderDetail);
        setLoadedAt(Date.now());
      }
    } catch (err) {
      console.error("Failed to fetch order:", err);
    } finally {
      setIsLoading(false);
    }
  }, [isAuthenticated, id]);

  useEffect(() => {
    if (!authLoading) {
      fetchOrder();
    }
  }, [authLoading, fetchOrder]);

  const handleCancelOrder = async () => {
    if (!order) return;
    if (!confirm("Are you sure you want to cancel this order?")) return;

    setIsCancelling(true);
    try {
      const res = await api.cancelOrder(order.id);
      if (res.success) {
        toast.success("Order cancelled successfully");
        fetchOrder();
      } else {
        toast.error(res.message || "Failed to cancel order");
      }
    } catch {
      toast.error("Failed to cancel order");
    } finally {
      setIsCancelling(false);
    }
  };

  const [isStartingPayment, setIsStartingPayment] = useState(false);
  const handlePayNow = async () => {
    if (!order) return;
    setIsStartingPayment(true);
    const res = await api.startPayment(order.id).catch(() => null);
    if (res?.success && res.data?.authorizationUrl) {
      const how = await openPaystackCheckout(res.data);
      if (how === "closed") router.push(paymentResultPath(res.data.reference));
      return; // stays busy until we move on
    }
    setIsStartingPayment(false);
    toast.error(res?.message || "The payment couldn't be started. Try again in a moment.");
    fetchOrder();
  };

  const handleBuyAgain = async () => {
    if (!order) return;
    setIsRebuying(true);
    // One by one: each call returns the whole cart. addItem reports anything sold out.
    for (const item of order.items) {
      await addItem(item.productId, item.quantity, undefined, item.variantId ?? undefined);
    }
    setIsRebuying(false);
    router.push("/cart");
  };

  // Written before? Then the same button opens it for editing.
  const reviewProduct = (productId: string, productName: string) => {
    const mine = written?.products.find((r) => r.productId === productId);
    setReviewing({ productName, target: mine ? { reviewId: mine.id } : { productId }, initial: mine });
  };
  const rateSeller = (sellerId: string, productName: string) => {
    const mine = written?.stores.find((s) => s.sellerId === sellerId);
    setReviewing({ productName, target: { sellerId, editing: !!mine }, initial: mine });
  };

  const handleCancelReturn = async (returnId: string) => {
    if (!order || !confirm("Cancel this return request?")) return;
    const res = await api.cancelReturn(order.id, returnId);
    if (res.success) toast.success("Return cancelled");
    else toast.error(res.message || "Couldn't cancel the return");
    void fetchOrder();
  };

  // Helper to determine timeline state
  const getCurrentStepIndex = (status: string) => {
    const index = timelineSteps.findIndex(s => s.id === status);
    // Map intermediate statuses if needed
    if (status === 'PAYMENT_PENDING') return 0;
    if (status === 'PARTIALLY_SHIPPED') return 2;
    if (status === 'OUT_FOR_DELIVERY') return 3;
    return index;
  };
  
  const currentStep = order ? getCurrentStepIndex(order.status) : 0;

  if (authLoading || isLoading) {
    return (
      <div className="flex justify-center items-center py-20">
        <Loader2 className="h-8 w-8 animate-spin text-blue-600" />
      </div>
    );
  }

  if (!order) {
    return (
      <div className="text-center py-20">
        <p className="text-slate-500 mb-4">Order not found</p>
        <Link href="/account/orders" className="text-blue-600 font-medium hover:underline">
          Back to Orders
        </Link>
      </div>
    );
  }

  // The server checks this again (dispute.service.ts).
  const wasPaid = ["SUCCESS", "REFUNDED", "PARTIALLY_REFUNDED"].includes(order.payment?.status ?? "");
  const canReport =
    !["PENDING", "PAYMENT_PENDING", "FAILED"].includes(order.status) && (order.status !== "CANCELLED" || wasPaid);
  const openWith = new Set(order.disputes.filter((d) => d.status === "OPEN" || d.status === "UNDER_REVIEW").map((d) => d.sellerId));
  const reportable = canReport ? order.sellerOrders.filter((s) => s.seller && s.sellerId && !openWith.has(s.sellerId)) : [];
  const awaitingPayment =
    (order.status === "PENDING" || order.status === "PAYMENT_PENDING") && !!order.payment && !isPayOnDelivery(order.payment.method);

  return (
    <div className="max-w-4xl mx-auto px-4 py-8">
      {/* Back Link */}
      <Link href="/account/orders" className="inline-flex items-center gap-2 text-sm text-slate-500 hover:text-blue-600 mb-6">
        <ArrowLeft className="h-4 w-4" />
        Back to Orders
      </Link>

      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 mb-8">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Order #{order.orderNumber}</h1>
          <p className="text-slate-500">
            Placed on {new Date(order.createdAt).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" })}
          </p>
        </div>
        <div className="flex flex-wrap gap-3">
            <button onClick={() => window.print()} className="print:hidden flex items-center gap-2 px-4 py-2 border border-slate-300 rounded-lg text-sm font-medium text-slate-700 hover:bg-slate-50 hover:text-blue-600 transition">
                <Printer className="h-4 w-4" />
                Print receipt
            </button>
            <button onClick={handleBuyAgain} disabled={isRebuying} className="print:hidden flex items-center gap-2 px-4 py-2 border border-slate-300 rounded-lg text-sm font-medium text-slate-700 hover:bg-slate-50 hover:text-blue-600 transition disabled:opacity-50">
                {isRebuying ? <Loader2 className="h-4 w-4 animate-spin" /> : <ShoppingCart className="h-4 w-4" />}
                Buy again
            </button>
            {reportable.length > 0 && (
              <button onClick={() => setIsReporting(true)} className="print:hidden flex items-center gap-2 px-4 py-2 border border-slate-300 rounded-lg text-sm font-medium text-slate-700 hover:bg-slate-50 hover:text-blue-600 transition">
                <AlertCircle className="h-4 w-4" />
                Report a problem
              </button>
            )}
            {order.status === 'PENDING' || order.status === 'PAYMENT_PENDING' ? (
                <button 
                  onClick={handleCancelOrder}
                  disabled={isCancelling}
                  className="flex items-center gap-2 px-4 py-2 border border-red-200 rounded-lg text-sm font-medium text-red-600 hover:bg-red-50 transition"
                >
                    {isCancelling ? <Loader2 className="h-4 w-4 animate-spin" /> : <XCircle className="h-4 w-4" />}
                    Cancel Order
                </button>
            ) : null}
        </div>
      </div>

      {awaitingPayment && (
        <div className="print:hidden mb-6 flex flex-col gap-4 rounded-xl border border-amber-200 bg-amber-50 p-5 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-start gap-3">
            <Clock className="mt-0.5 h-5 w-5 shrink-0 text-amber-600" aria-hidden="true" />
            <div>
              <p className="font-semibold text-slate-900">
                {order.payment?.status === "FAILED" ? "Your payment was declined" : "Waiting for your payment"}
              </p>
              <p className="mt-0.5 text-sm text-slate-600">
                {order.payment?.status === "FAILED" && order.payment.failureReason ? `${order.payment.failureReason}. ` : ""}
                Pay within {PAYMENT_WINDOW_MINUTES} minutes of placing the order, or it is cancelled and the items go back on sale.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={handlePayNow}
            disabled={isStartingPayment}
            className="flex min-h-11 shrink-0 items-center justify-center gap-2 rounded-lg bg-blue-600 px-5 text-sm font-bold text-white transition hover:bg-blue-700 disabled:opacity-70"
          >
            {isStartingPayment ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : <CreditCard className="h-4 w-4" aria-hidden="true" />}
            {isStartingPayment ? "Taking you to payment…" : `Pay ₵${(order.totalInPesewas / 100).toLocaleString(undefined, { minimumFractionDigits: 2 })}`}
          </button>
        </div>
      )}

       {/* Timeline */}
       {!ENDED[order.status] && (
        <div className="bg-white rounded-xl border border-slate-200 p-6 mb-6 overflow-hidden">
             <div className="relative flex justify-between">
                {/* Progress Bar Background */}
                <div className="absolute top-4 left-0 w-full h-1 bg-slate-100 -z-10"></div>
                {/* Active Progress Bar */}
                <div 
                    className="absolute top-4 left-0 h-1 bg-blue-600 transition-all duration-500 -z-0"
                    style={{ width: `${(currentStep / (timelineSteps.length - 1)) * 100}%` }}
                ></div>

                {timelineSteps.map((step, index) => {
                    const isActive = index <= currentStep;
                    const isCompleted = index < currentStep;
                    const Icon = step.icon;

                    return (
                        <div key={step.id} className="flex flex-col items-center">
                            <div className={`w-9 h-9 rounded-full flex items-center justify-center border-2 z-10 transition-colors ${
                                isCompleted ? 'bg-blue-600 border-blue-600 text-white' : isActive ? 'bg-white border-blue-600 text-blue-600' : 'bg-white border-slate-300 text-slate-300'
                            }`}>
                                <Icon className="h-4 w-4" />
                            </div>
                            <span className={`mt-2 text-xs font-medium ${isActive ? 'text-blue-600' : 'text-slate-400'}`}>
                                {step.label}
                            </span>
                        </div>
                    );
                })}
             </div>
        </div>
       )}

       {ENDED[order.status] && (
           <div className="bg-red-50 border border-red-100 rounded-xl p-4 mb-6 text-red-700 flex items-center gap-3">
               <XCircle className="h-5 w-5" />
               <p className="font-medium">{ENDED[order.status]}</p>
           </div>
       )}

       {order.disputes.length > 0 && (
         <div className="bg-amber-50 border border-amber-200 rounded-xl p-4 mb-6 text-sm text-amber-900 space-y-1">
           <p className="font-semibold">Reported problems</p>
           {order.disputes.map((d) => (
             <p key={d.id}>{d.reason}: {DISPUTE_LABELS[d.status] ?? d.status}</p>
           ))}
         </div>
       )}

      {/* Delivery, per seller */}
      <div className="bg-white rounded-xl border border-slate-200 p-5 mb-6">
        <h2 className="font-semibold text-slate-900 mb-4 flex items-center gap-2">
          <Truck className="h-5 w-5 text-slate-400" />
          Delivery
        </h2>
        <div className="divide-y divide-slate-100">
          {order.sellerOrders.map((part) => (
            <div key={part.id} className="py-4 first:pt-0 last:pb-0 space-y-2 text-sm">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="font-medium text-slate-900">{part.seller?.businessName ?? "Seller"}</p>
                <span className="text-xs font-semibold px-2.5 py-1 rounded-full bg-slate-100 text-slate-700">{orderStatusLabel(part.status)}</span>
              </div>
              {(part.shippingMethod || part.trackingNumber) && (
                <p className="text-slate-600">
                  {part.shippingMethod && <>Sent with {part.shippingMethod}. </>}
                  {part.trackingNumber && <>Tracking number: <span className="font-medium text-slate-900">{part.trackingNumber}</span></>}
                </p>
              )}
              {part.returnRequests.filter((r) => r.status !== "CANCELLED").map((r) => (
                <div key={r.id} className="bg-slate-50 border border-slate-200 rounded-lg p-3 text-slate-700 space-y-1">
                  <p className="font-medium">{RETURN_LABELS[r.status]}</p>
                  <p>{r.items.map((i) => `${i.quantity} × ${order.items.find((item) => item.id === i.orderItemId)?.productName}`).join(", ")}</p>
                  {!!r.refundInPesewas && <p>Refund: ₵{(r.refundInPesewas / 100).toLocaleString(undefined, { minimumFractionDigits: 2 })}</p>}
                  {r.sellerNote && <p className="whitespace-pre-line">Seller: {r.sellerNote}</p>}
                  {(r.status === "REQUESTED" || r.status === "APPROVED") && (
                    <button onClick={() => handleCancelReturn(r.id)} className="print:hidden font-medium text-red-600 hover:underline">Cancel return</button>
                  )}
                </div>
              ))}
              <div className="print:hidden flex flex-wrap gap-4">
                {part.trackingUrl && (
                  <a href={part.trackingUrl} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1.5 font-medium text-blue-600 hover:underline">
                    <ExternalLink className="h-4 w-4" /> Track parcel
                  </a>
                )}
                {returnableItems(order, part, loadedAt).length > 0 && (
                  <button onClick={() => setReturning(part)} className="inline-flex items-center gap-1.5 font-medium text-blue-600 hover:underline">
                    <RotateCcw className="h-4 w-4" /> Return items
                  </button>
                )}
                {part.status === "DELIVERED" && part.seller && part.sellerId && (
                  <button
                    onClick={() => rateSeller(part.sellerId!, part.seller!.businessName)}
                    className="inline-flex items-center gap-1.5 font-medium text-blue-600 hover:underline"
                  >
                    <Star className="h-4 w-4" /> {written?.stores.some((s) => s.sellerId === part.sellerId) ? "Edit seller rating" : "Rate seller"}
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      </div>

      <div className="grid gap-6 md:grid-cols-3">
        {/* Order Items */}
        <div className="md:col-span-2 bg-white rounded-xl border border-slate-200 p-5">
          <h2 className="font-semibold text-slate-900 mb-4 flex items-center gap-2">
            <Package className="h-5 w-5 text-slate-400" />
            Order Items
          </h2>
          <div className="divide-y divide-slate-100">
            {order.items.map((item) => (
              <div key={item.id} className="flex flex-col sm:flex-row gap-4 py-4 first:pt-0 last:pb-0">
                <div className="flex gap-4 flex-1">
                  <div className="h-16 w-16 bg-slate-100 rounded-lg overflow-hidden flex-shrink-0">
                    {item.productImage ? (
                      <Image src={item.productImage} alt={item.productName} width={64} height={64} className="object-cover h-full w-full" />
                    ) : (
                      <div className="h-full w-full flex items-center justify-center text-slate-300">
                        <Package className="h-6 w-6" />
                      </div>
                    )}
                  </div>
                  <div>
                    <Link href={`/product/${item.productId}`} className="font-medium text-slate-900 hover:text-blue-600 transition">
                      {item.productName}
                    </Link>
                    {item.variantName && <p className="text-sm text-slate-500">{item.variantName}</p>}
                    <p className="text-sm text-slate-500">Qty: {item.quantity}{item.returnedQuantity > 0 && ` (${item.returnedQuantity} returned)`}</p>
                    <p className="font-medium text-slate-900 sm:hidden mt-1">
                      ₵{((item.unitPriceInPesewas * item.quantity) / 100).toLocaleString(undefined, { minimumFractionDigits: 2 })}
                    </p>
                  </div>
                </div>
                
                <div className="flex sm:flex-col items-center sm:items-end justify-between sm:justify-start gap-3">
                  <p className="font-medium text-slate-900 hidden sm:block">
                    ₵{((item.unitPriceInPesewas * item.quantity) / 100).toLocaleString(undefined, { minimumFractionDigits: 2 })}
                  </p>
                  {order.sellerOrders.some((part) => part.id === item.sellerOrderId && part.status === 'DELIVERED') && (
                     <button 
                        onClick={() => reviewProduct(item.productId, item.productName)}
                        className="text-sm font-medium text-blue-600 hover:text-blue-800 bg-blue-50 hover:bg-blue-100 px-3 py-1.5 rounded-lg transition"
                     >
                       {written?.products.some((r) => r.productId === item.productId) ? "Edit your review" : "Write a Review"}
                     </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Order Summary */}
        <div className="space-y-4">
          {/* Shipping */}
          <div className="bg-white rounded-xl border border-slate-200 p-5">
            <h2 className="font-semibold text-slate-900 mb-3 flex items-center gap-2">
              <MapPin className="h-5 w-5 text-slate-400" />
              Shipping Address
            </h2>
            <p className="text-slate-700">{order.shippingFullName}</p>
            <p className="text-slate-500 text-sm">{order.shippingPhone}</p>
            <p className="text-slate-500 text-sm mt-2">
              {order.shippingStreetAddress}<br />
              {order.shippingCity}, {order.shippingRegion}
            </p>
          </div>

          {/* Payment */}
          <div className="bg-white rounded-xl border border-slate-200 p-5">
            <h2 className="font-semibold text-slate-900 mb-3 flex items-center gap-2">
              <CreditCard className="h-5 w-5 text-slate-400" />
              Payment
            </h2>
            <p className="text-slate-700">
              {paymentMethodLabel(order.payment?.method)}
              {order.payment?.cardLast4 && <span className="text-slate-500"> •••• {order.payment.cardLast4}</span>}
            </p>
            {order.payment && <div className="flex items-center gap-2 mt-1">
                <span className={`text-xs font-bold px-2 py-0.5 rounded-full ${
                    order.payment.status === 'SUCCESS' ? 'bg-green-100 text-green-700'
                    : order.payment.status === 'FAILED' ? 'bg-red-100 text-red-700'
                    : order.payment.status.includes('REFUNDED') || order.payment.status === 'CANCELLED' ? 'bg-slate-100 text-slate-600'
                    : 'bg-amber-100 text-amber-700'
                }`}>
                    {paymentStatusLabel(order.payment)}
                </span>
            </div>}
          </div>

          {/* Totals */}
          <div className="bg-white rounded-xl border border-slate-200 p-5">
            <div className="space-y-2 text-sm">
              <div className="flex justify-between">
                <span className="text-slate-500">Subtotal</span>
                <span className="text-slate-700">₵{(order.subtotalInPesewas / 100).toLocaleString(undefined, { minimumFractionDigits: 2 })}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Delivery</span>
                <span className="text-slate-700">₵{(order.shippingFeeInPesewas / 100).toLocaleString(undefined, { minimumFractionDigits: 2 })}</span>
              </div>
              {order.discountInPesewas > 0 && (
                <div className="flex justify-between">
                  <span className="text-slate-500">Discount</span>
                  <span className="text-green-600">−₵{(order.discountInPesewas / 100).toLocaleString(undefined, { minimumFractionDigits: 2 })}</span>
                </div>
              )}
              <div className="flex justify-between pt-2 border-t border-slate-100 font-semibold text-base">
                <span>Total</span>
                <span className="text-blue-600">₵{(order.totalInPesewas / 100).toLocaleString(undefined, { minimumFractionDigits: 2 })}</span>
              </div>
            </div>
          </div>
        </div>
      </div>

      {isReporting && (
        <ReportDialog
          title="Report a problem"
          reasons={PROBLEM_REASONS}
          targets={{ label: "Which seller?", options: reportable.map((s) => ({ id: s.id, name: s.seller!.businessName })) }}
          minDetails={10}
          onClose={() => setIsReporting(false)}
          onSubmit={async ({ targetId, reason, description }) => {
            const res = await api.reportOrderProblem(order.id, { sellerOrderId: targetId, reason, description });
            if (!res.success) {
              toast.error(res.message || "Couldn't send your report");
              return false;
            }
            toast.success("Problem reported. We will look into it.");
            void fetchOrder();
            return true;
          }}
        />
      )}

      {returning && (
        <ReturnDialog
          orderId={order.id}
          sellerOrderId={returning.id}
          sellerName={returning.seller?.businessName ?? "this seller"}
          items={returnableItems(order, returning, loadedAt)}
          onSent={() => void fetchOrder()}
          onClose={() => setReturning(null)}
        />
      )}

      {reviewing && (
        <ReviewDialog
          {...reviewing}
          onSaved={() => void reloadWritten()}
          onClose={() => setReviewing(null)}
        />
      )}

    </div>
  );
}
