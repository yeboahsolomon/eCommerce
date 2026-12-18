import { useState } from "react";
import { Loader2,Lock,Tag,Truck } from "lucide-react";
import Image from "next/image";
import { cartUnitPrice } from "@/lib/utils";
import type { CartItem, SellerPackageQuote } from "@/types";

interface OrderSummarySidebarProps {
  itemCount: number;
  groupedItemsMap: Map<string, { name: string; items: CartItem[] }>;
  sellerPackages: SellerPackageQuote[];
  isCalculatingShipping: boolean;
  watchRegion: string;
  totalPrice: number;
  deliveryFee: number;
  grandTotal: number;
  coupon?: { code: string; discountInPesewas: number } | null;
  couponError: string | null;
  isCheckingCoupon: boolean;
  onApplyCoupon: (code: string) => void;
  onRemoveCoupon: () => void;
  isSubmitting: boolean;
  /** Pay on delivery: the button places the order instead of paying */
  payOnDelivery?: boolean;
}

export default function CheckoutSummarySidebar({
  itemCount,
  groupedItemsMap,
  sellerPackages,
  isCalculatingShipping,
  watchRegion,
  totalPrice,
  deliveryFee,
  grandTotal,
  coupon,
  couponError,
  isCheckingCoupon,
  onApplyCoupon,
  onRemoveCoupon,
  isSubmitting,
  payOnDelivery = false,
}: OrderSummarySidebarProps) {
  const [code, setCode] = useState("");
  // Determine the longest estimated delivery window from all seller packages
  const maxEstimatedDays = sellerPackages.length > 0
    ? sellerPackages.reduce((max: string, p) => {
        if (!p.estimatedDays) return max;
        // Compare by the last number in "X–Y business days"
        const maxNum = parseInt(max.split('–').pop() || '0');
        const pNum = parseInt(p.estimatedDays.split('–').pop() || '0');
        return pNum > maxNum ? p.estimatedDays : max;
      }, sellerPackages[0]?.estimatedDays || '')
    : '';

  return (
    <div className="bg-white p-6 rounded-xl shadow-sm border border-slate-100 sticky top-4">
      <h3 className="font-bold text-slate-900 mb-4">Your Order ({itemCount} item{itemCount !== 1 ? 's' : ''})</h3>
      
      <div className="space-y-6 mb-6 max-h-[400px] overflow-y-auto pr-2">
        {Array.from(groupedItemsMap).map(([sellerId, group], index) => {
          // Find dynamic package shipping info from API if available
          const pkgInfo = sellerPackages.find(p => p.sellerId === sellerId);
          
          return (
            <div key={sellerId} className="bg-slate-50 border border-slate-100 rounded-lg p-3">
              <div className="mb-3 pb-2 border-b border-slate-200">
                <span className="text-xs font-bold text-slate-800">Package {index + 1}: {group.name}</span>
              </div>

              {/* Zone & delivery estimate for this seller package */}
              {pkgInfo?.zoneName && watchRegion && !isCalculatingShipping && (
                <div className="flex items-center gap-1.5 mb-3 text-[11px] text-slate-500">
                  <Truck className="h-3 w-3 flex-shrink-0" />
                  <span className="font-medium text-slate-600">{pkgInfo.zoneName}</span>
                  <span className="text-slate-300">·</span>
                  <span>{pkgInfo.estimatedDays}</span>
                </div>
              )}

              <div className="space-y-3">
                {group.items.map((item) => (
                  <div key={item.id} className="flex gap-3">
                    <div className="relative h-12 w-12 rounded bg-slate-100 overflow-hidden flex-shrink-0">
                      {item.product.image && <Image src={item.product.image} alt={item.product.name} fill sizes="48px" className="object-cover" />}
                      <span className="absolute bottom-0 right-0 bg-slate-800 text-white text-[10px] px-1">{item.quantity}</span>
                    </div>
                    <div className="flex-1 min-w-0">
                      <p className="text-sm font-medium line-clamp-1">{item.product.name}</p>
                      <p className="text-xs text-slate-500">{item.variant?.name ? `${item.variant.name}, ` : ""}₵{(cartUnitPrice(item) / 100).toLocaleString()}</p>
                    </div>
                    <p className="text-sm font-bold flex-shrink-0">₵{((cartUnitPrice(item) * item.quantity) / 100).toLocaleString()}</p>
                  </div>
                ))}
              </div>
            </div>
          );
        })}
      </div>

      {/* Coupon */}
      <div className="border-t border-slate-100 py-4">
        {coupon ? (
          <div className="flex items-center justify-between gap-2 bg-green-50 border border-green-200 text-green-800 rounded-lg px-3 py-2.5 text-sm">
            <span className="flex items-center gap-2 font-semibold min-w-0"><Tag className="h-4 w-4 shrink-0" /> <span className="truncate">{coupon.code}</span></span>
            <button type="button" onClick={() => { setCode(""); onRemoveCoupon(); }} className="text-xs font-medium underline shrink-0">Remove</button>
          </div>
        ) : (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (code.trim()) onApplyCoupon(code.trim());
            }}
          >
            <label htmlFor="coupon" className="block text-sm font-medium text-slate-700 mb-1.5">Coupon code</label>
            <div className="flex gap-2">
              <input
                id="coupon"
                value={code}
                onChange={(e) => setCode(e.target.value)}
                maxLength={50}
                autoComplete="off"
                aria-invalid={!!couponError}
                aria-describedby={couponError ? "coupon-error" : undefined}
                className="flex-1 min-w-0 px-3 py-2 border border-slate-200 rounded-lg text-sm uppercase outline-none focus:ring-2 focus:ring-blue-600"
              />
              <button
                type="submit"
                disabled={!code.trim() || isCheckingCoupon}
                className="px-4 py-2 rounded-lg bg-slate-900 text-white text-sm font-semibold hover:bg-slate-800 disabled:opacity-50"
              >
                {isCheckingCoupon ? <Loader2 className="h-4 w-4 animate-spin" /> : "Apply"}
              </button>
            </div>
            {couponError && <p id="coupon-error" role="alert" className="mt-1.5 text-xs text-red-600">{couponError}</p>}
          </form>
        )}
      </div>

      <div className="border-t border-slate-100 pt-4 space-y-2 mb-6">
        <div className="flex justify-between text-sm">
          <span className="text-slate-500">Subtotal</span>
          <span>₵{totalPrice.toLocaleString()}</span>
        </div>
        {coupon && (
          <div className="flex justify-between text-sm text-green-700">
            <span>Discount</span>
            <span>−₵{(coupon.discountInPesewas / 100).toLocaleString()}</span>
          </div>
        )}
        <div className="flex justify-between text-sm">
           <span className="text-slate-500">Delivery Fee</span>
           {isCalculatingShipping ? (
             <span className="text-slate-400 italic">calculating...</span>
           ) : deliveryFee === 0 && !watchRegion ? (
             <span className="text-slate-400 italic">Select region to calculate</span>
           ) : (
             <span>₵{deliveryFee.toLocaleString()}</span>
           )}
        </div>

        {/* Estimated delivery summary */}
        {maxEstimatedDays && watchRegion && !isCalculatingShipping && (
          <div className="flex items-center gap-1.5 text-xs text-emerald-600 bg-emerald-50 px-3 py-1.5 rounded-lg">
            <Truck className="h-3.5 w-3.5 flex-shrink-0" />
            <span>Estimated delivery: {maxEstimatedDays}</span>
          </div>
        )}
        
        <div className="flex justify-between text-lg font-bold text-slate-900 pt-2">
          <span>Total</span>
          <span>₵{grandTotal.toLocaleString()}</span>
        </div>
      </div>

      <button
        form="checkout-form"
        type="submit"
        disabled={isSubmitting}
        className="w-full bg-blue-600 text-white py-4 rounded-xl font-bold hover:bg-blue-700 transition shadow-lg shadow-blue-200 disabled:opacity-70 disabled:cursor-wait flex items-center justify-center gap-2"
      >
        {isSubmitting ? (
          <>
            <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
            {payOnDelivery ? "Placing your order…" : "Taking you to payment…"}
          </>
        ) : payOnDelivery ? (
          <>Place order, pay ₵{grandTotal.toLocaleString()} on delivery</>
        ) : (
          <>
            <Lock className="h-4 w-4" aria-hidden="true" />
            Pay ₵{grandTotal.toLocaleString()}
          </>
        )}
      </button>
      
      <div className="mt-4 text-center">
         <p className="text-xs text-slate-400">
           {payOnDelivery ? "By placing this order" : "By paying"}, you agree to our Terms of Service.
           {!payOnDelivery && " Payments are handled securely by Paystack."}
         </p>
      </div>
    </div>
  );
}

