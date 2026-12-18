"use client";

import { openPaystackCheckout, paymentResultPath, preloadPaystack } from "@/lib/paystack-checkout";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { useRouter } from "next/navigation";
import { useCart } from "@/context/CartContext";
import { useAuth } from "@/context/AuthContext";
import { checkoutSchema,CheckoutFormValues } from "@/lib/validations/schema";
import type { CheckoutQuote, CreateOrderInput, SellerPackageQuote } from "@/types";
import PaymentMethodSelector from "@/components/checkout/PaymentMethodSelector";
import CheckoutDeliveryForm from "@/components/checkout/CheckoutDeliveryForm";
import CheckoutSummarySidebar from "@/components/checkout/CheckoutSummarySidebar";
import { api } from "@/lib/api";
import { formatCedis } from "@/lib/money";
import { useQuery } from "@tanstack/react-query";
import { useEffect,useState,useMemo } from "react";
import Link from "next/link";
import { ChevronLeft,AlertCircle } from "lucide-react";
import { toast } from "sonner";
import PhoneVerificationModal from "@/components/auth/PhoneVerificationModal";


import { loginHref } from "@/lib/auth-redirect";
import { useSite } from "@/context/SiteContext";
/** Delivery details typed so far, kept for this tab so a detour through login doesn't lose them. */
const CHECKOUT_DRAFT_KEY = "checkout-draft";

interface SavedAddress {
  id: string;
  label: string;
  fullName: string;
  phone: string;
  region: string;
  city: string;
  area?: string | null;
  streetAddress: string;
  gpsAddress?: string | null;
  isDefault: boolean;
}

/** Map a saved address onto the checkout form's fields and formats. */
function addressToForm(a: SavedAddress): Partial<CheckoutFormValues> {
  const phone = a.phone.replace(/^\+233/, "0");
  const gps = (a.gpsAddress || "").toUpperCase().replace(/^([A-Z]{2})-?(\d{3,4})-?(\d{4})$/, "$1-$2-$3");
  return {
    fullName: a.fullName,
    phone,
    region: a.region,
    city: a.city,
    address: [a.streetAddress, a.area].filter(Boolean).join(", "),
    gpsAddress: gps,
  };
}

function loadCheckoutDraft(): Partial<CheckoutFormValues> {
  if (typeof window === "undefined") return {};
  try {
    return JSON.parse(sessionStorage.getItem(CHECKOUT_DRAFT_KEY) || "{}");
  } catch {
    return {};
  }
}

export default function CheckoutPage() {
  const { isAuthenticated, isLoading: isAuthLoading } = useAuth();
  const router = useRouter();

  // Auth guard: send guests to sign in, then straight back here
  useEffect(() => {
    if (!isAuthLoading && !isAuthenticated) {
      router.push(loginHref("/checkout"));
    }
  }, [isAuthLoading, isAuthenticated, router]);

  if (isAuthLoading || !isAuthenticated) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center">
        <div className="animate-spin h-8 w-8 border-4 border-blue-600 border-t-transparent rounded-full"></div>
      </div>
    );
  }

  // All form hooks live in CheckoutContent so they're never skipped by the guard above
  return <CheckoutContent />;
}

function CheckoutContent() {
  const site = useSite();
  const { cart, subtotal, clearCart, isLoading: isCartLoading } = useCart();
  const { user, isAuthenticated, isLoading: isAuthLoading, checkAuth } = useAuth();
  const items = useMemo(() => cart?.items || [], [cart?.items]);
  const totalPrice = subtotal;
  const router = useRouter();
  // Paystack's checkout opens over this page; load its script ahead of time
  useEffect(() => {
    preloadPaystack().catch(() => {});
  }, []);
  const [orderError, setOrderError] = useState<string | null>(null);
  const [deliveryFee, setDeliveryFee] = useState<number>(0);
  const [isCalculatingShipping, setIsCalculatingShipping] = useState(false);
  // couponCode is the code sent to the server; coupon is what it accepted.
  const [couponCode, setCouponCode] = useState<string | null>(null);
  const [coupon, setCoupon] = useState<CheckoutQuote["coupon"]>(null);
  const [couponError, setCouponError] = useState<string | null>(null);
  const [sellerPackages, setSellerPackages] = useState<SellerPackageQuote[]>([]);
  const [showOtpModal, setShowOtpModal] = useState(false);
  const [pendingOrderData, setPendingOrderData] = useState<CheckoutFormValues | null>(null);
  const [isPlacingOrder, setIsPlacingOrder] = useState(false);

  // Redirect if empty cart
  useEffect(() => {
    if (!isCartLoading && !isAuthLoading && isAuthenticated && items.length === 0) {
      router.push("/cart");
    }
  }, [items, router, isCartLoading, isAuthLoading, isAuthenticated]);

  const {
    register,
    control,
    handleSubmit,
    setValue,
    watch,
    formState: { errors, isSubmitting },
  } = useForm<CheckoutFormValues>({
    resolver: zodResolver(checkoutSchema),
    defaultValues: {
      paymentMethod: "MOMO",
      fullName: user ? `${user.firstName} ${user.lastName}` : "",
      email: user?.email || "",
      phone: user?.phone || "",
      ...loadCheckoutDraft(),
    },
  });

  // Keep a draft of the delivery details for this tab
  useEffect(() => {
    const subscription = watch((values) => {
      try {
        sessionStorage.setItem(CHECKOUT_DRAFT_KEY, JSON.stringify(values));
      } catch {
        /* storage full or disabled — drafts are best-effort */
      }
    });
    return () => subscription.unsubscribe();
  }, [watch]);

  // Saved addresses: offer them as one-tap choices, and prefill the default
  // one when this tab has no draft of its own yet.
  const [savedAddresses, setSavedAddresses] = useState<SavedAddress[]>([]);
  const [selectedAddressId, setSelectedAddressId] = useState<string | null>(null);

  const applyAddress = (a: SavedAddress) => {
    Object.entries(addressToForm(a)).forEach(([key, value]) =>
      setValue(key as keyof CheckoutFormValues, value as never, { shouldValidate: true, shouldDirty: true }),
    );
    setSelectedAddressId(a.id);
  };

  useEffect(() => {
    let active = true;
    api.getAddresses().then((res) => {
      if (!active || !res.success || !res.data?.addresses?.length) return;
      const list = res.data.addresses as unknown as SavedAddress[];
      setSavedAddresses(list);
      const hasDraft = !!loadCheckoutDraft().region;
      const preferred = list.find((a) => a.isDefault) || list[0];
      if (!hasDraft && preferred) applyAddress(preferred);
    });
    return () => {
      active = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const selectedPayment = watch("paymentMethod");
  const watchRegion = watch("region");
  const watchCity = watch("city");

  // Stable reference for item count to avoid infinite re-renders
  const itemCount = cart?.items?.length ?? 0;

  // Calculate delivery fee when buyer selects region/city
  useEffect(() => {
    // Nothing to price until the buyer has picked a region or entered a coupon
    if ((!watchRegion && !couponCode) || itemCount === 0) {
      setDeliveryFee(0);
      setSellerPackages([]);
      return;
    }

    let isMounted = true;
    const debounceTimer = setTimeout(async () => {
      setIsCalculatingShipping(true);
      try {
        const res = await api.calculateCheckout({
          shippingRegion: watchRegion,
          shippingCity: watchCity || undefined,
          couponCode: couponCode || undefined,
        });
        
        if (res.success && res.data && isMounted) {
          setDeliveryFee(watchRegion ? res.data.shippingInCedis : 0);
          setSellerPackages(watchRegion ? res.data.sellers ?? [] : []);
          setCoupon(res.data.coupon ?? null);
          if (couponCode && res.data.couponError) {
            setCouponError(res.data.couponError);
            setCouponCode(null);
          }
        } else if (isMounted && couponCode) {
          setCouponError(res.message || "We couldn't check this coupon. Please try again.");
          setCouponCode(null);
        }
      } catch (error) {
        console.error("Failed to calculate shipping", error);
      } finally {
        if (isMounted) setIsCalculatingShipping(false);
      }
    }, 400); // Debounce 400ms so city typing doesn't spam the API

    return () => {
      isMounted = false;
      clearTimeout(debounceTimer);
    };
  }, [watchRegion, watchCity, itemCount, couponCode]);

  const discount = (coupon?.discountInPesewas ?? 0) / 100;
  const grandTotal = totalPrice - discount + deliveryFee;

  // Pay on delivery may be off, or only for smaller orders (admin Settings); the server enforces it too
  const paymentOptions = useQuery({
    queryKey: ["payment-options"],
    queryFn: async () => {
      const res = await api.getPaymentOptions();
      return res.success ? (res.data ?? null) : null;
    },
    staleTime: 60_000,
  });
  const payOnDelivery = paymentOptions.data?.payOnDelivery;
  const cashUnavailable = !payOnDelivery
    ? undefined
    : !payOnDelivery.enabled
      ? "Not available right now"
      : payOnDelivery.maxOrderInPesewas !== null && Math.round(grandTotal * 100) > payOnDelivery.maxOrderInPesewas
        ? `Only for orders up to ${formatCedis(payOnDelivery.maxOrderInPesewas / 100)}`
        : undefined;
  useEffect(() => {
    if (cashUnavailable && selectedPayment === "CASH") setValue("paymentMethod", "MOMO");
  }, [cashUnavailable, selectedPayment, setValue]);

  // Group items locally for display if API hasn't responded yet
  const groupedItemsMap = useMemo(() => {
    return items.reduce((acc, item) => {
      const sellerId = item.product.seller?.id || 'GHANA_MARKET';
      const sellerName = item.product.seller?.businessName || site.officialStoreName;
      if (!acc.has(sellerId)) {
        acc.set(sellerId, { name: sellerName, items: [] });
      }
      acc.get(sellerId)!.items.push(item);
      return acc;
    }, new Map<string, { name: string; items: typeof items }>());
  }, [items, site.officialStoreName]);


  async function onSubmit(data: CheckoutFormValues) {
    setOrderError(null);

    // If phone is not verified (first time checkout effectively), show OTP modal
    if (!user?.phoneVerified) {
      setPendingOrderData(data);
      setShowOtpModal(true);
      return;
    }

    await executeOrder(data);
  }

  const executeOrder = async (data: CheckoutFormValues) => {
    setIsPlacingOrder(true);
    let leaving = false;
    try {
      // Build order payload matching the backend
      const orderPayload = {
        shippingFullName: data.fullName,
        shippingPhone: data.phone,
        shippingRegion: data.region,
        shippingCity: data.city,
        shippingStreetAddress: data.address,
        shippingGpsAddress: data.gpsAddress || undefined,
        
        customerEmail: data.email,
        customerPhone: data.phone,

        paymentMethod: (data.paymentMethod === 'MOMO' ? 'MOMO_MTN' : 
                      data.paymentMethod === 'CASH' ? 'CASH_ON_DELIVERY' : 
                      'CARD') as CreateOrderInput['paymentMethod'],
        deliveryNotes: "",
        couponCode: coupon?.code,
      };

      const res = await api.createOrder(orderPayload);

      if (res.success && res.data?.order) {
        const order = res.data.order;
        
        // Clear cart and the saved delivery draft after a successful order
        await clearCart();
        sessionStorage.removeItem(CHECKOUT_DRAFT_KEY);

        // Paid online: Paystack's checkout opens over this page; then the result page
        if (res.data.paymentUrl && res.data.reference) {
          leaving = true; // keep the button busy until we move on
          const how = await openPaystackCheckout({
            reference: res.data.reference,
            authorizationUrl: res.data.paymentUrl,
            accessCode: res.data.accessCode,
            checkout: res.data.checkout,
          });
          if (how === "closed") router.push(paymentResultPath(res.data.reference));
          return;
        }

        if (data.paymentMethod === "CASH") {
          toast.success("Order placed");
          router.push(`/order-success/${order.id}`);
        } else {
          // The order is saved, but Paystack couldn't be reached: pay from the order's page
          toast.error("Your order is saved, but the payment couldn't be started. Try paying again from your order.");
          router.push(`/account/orders/${order.id}`);
        }
      } else {
        setOrderError(res.message || "Failed to place order. Please try again.");
        toast.error(res.message || "Order failed");
      }
    } catch {
      setOrderError("Something went wrong. Please check your connection and try again.");
      toast.error("Something went wrong. Please try again.");
    } finally {
      if (!leaving) setIsPlacingOrder(false);
    }
  };

  const handlePhoneVerified = async () => {
    const data = pendingOrderData;
    setShowOtpModal(false);
    setPendingOrderData(null);
    await checkAuth({ silent: true });
    if (data) await executeOrder(data);
  };

  if (items.length === 0) return null; // Avoids flash of content before redirect

  return (
    <div className="min-h-screen bg-slate-50 pb-20">
      {/* Simple Header */}
      <div className="bg-white border-b border-slate-200 py-4 mb-8">
        <div className="max-w-store mx-auto px-4 flex items-center justify-between">
          <Link href="/cart" className="flex items-center text-sm font-medium text-slate-600 hover:text-slate-900">
            <ChevronLeft className="h-4 w-4 mr-1" />
            Back to Cart
          </Link>
          <h1 className="text-xl font-bold text-slate-900">Checkout</h1>
          <div className="w-20"></div> {/* Spacer for centering */}
        </div>
      </div>

      <div className="max-w-store mx-auto px-4 grid grid-cols-1 lg:grid-cols-12 gap-8">
        
        {/* LEFT: Shipping Form */}
        <div className="lg:col-span-8 space-y-6">

          {/* Error Banner */}
          {orderError && (
            <div className="bg-red-50 border border-red-200 text-red-700 p-4 rounded-xl flex items-start gap-3">
              <AlertCircle className="h-5 w-5 flex-shrink-0 mt-0.5" />
              <div>
                <p className="font-medium text-sm">Order could not be placed</p>
                <p className="text-sm mt-1">{orderError}</p>
              </div>
            </div>
          )}

          <form id="checkout-form" onSubmit={handleSubmit(onSubmit)}>
            
            {savedAddresses.length > 0 && (
              <div className="bg-white p-4 rounded-xl shadow-sm border border-slate-100 mb-4">
                <div className="flex items-center justify-between mb-3">
                  <p className="text-sm font-semibold text-slate-900">Deliver to a saved address</p>
                  <Link href="/account/addresses" className="text-xs font-medium text-blue-600 hover:underline">
                    Manage
                  </Link>
                </div>
                <div className="flex flex-wrap gap-2" role="radiogroup" aria-label="Saved addresses">
                  {savedAddresses.map((a) => (
                    <button
                      key={a.id}
                      type="button"
                      role="radio"
                      aria-checked={selectedAddressId === a.id}
                      onClick={() => applyAddress(a)}
                      className={`text-left px-3 py-2 rounded-lg border text-sm transition ${
                        selectedAddressId === a.id
                          ? "border-blue-500 bg-blue-50 text-blue-800"
                          : "border-slate-200 text-slate-700 hover:border-slate-300"
                      }`}
                    >
                      <span className="block font-medium">
                        {a.label}
                        {a.isDefault && <span className="ml-1 text-xs text-slate-500">(default)</span>}
                      </span>
                      <span className="block text-xs text-slate-500">{a.city}, {a.region}</span>
                    </button>
                  ))}
                </div>
              </div>
            )}

            <CheckoutDeliveryForm register={register} control={control} errors={errors} />

            {/* Payment */}
            <div className="bg-white p-6 rounded-xl shadow-sm border border-slate-100">
              <h2 className="text-lg font-bold text-slate-900 mb-4">Payment Method</h2>
              <PaymentMethodSelector 
                selected={selectedPayment} 
                onSelect={(val) => setValue("paymentMethod", val)} 
                unavailable={cashUnavailable ? { CASH: cashUnavailable } : undefined}
              />
            </div>

          </form>
        </div>

        {/* RIGHT: Order Summary */}
        <div className="lg:col-span-4">
          <CheckoutSummarySidebar 
            itemCount={itemCount}
            groupedItemsMap={groupedItemsMap}
            sellerPackages={sellerPackages}
            isCalculatingShipping={isCalculatingShipping}
            watchRegion={watchRegion}
            totalPrice={totalPrice}
            deliveryFee={deliveryFee}
            grandTotal={grandTotal}
            coupon={coupon}
            couponError={couponError}
            isCheckingCoupon={!!couponCode && !coupon}
            onApplyCoupon={(code) => { setCouponError(null); setCouponCode(code); }}
            onRemoveCoupon={() => { setCoupon(null); setCouponCode(null); }}
            isSubmitting={isSubmitting || isPlacingOrder}
            payOnDelivery={selectedPayment === "CASH"}
          />
        </div>

      </div>

      {showOtpModal && pendingOrderData?.phone && (
        <PhoneVerificationModal
          onClose={() => {
            setShowOtpModal(false);
            setPendingOrderData(null);
          }}
          phoneNumber={pendingOrderData.phone}
          onVerified={handlePhoneVerified}
        />
      )}
    </div>
  );
}
