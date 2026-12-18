/**
 * Paystack's checkout, opened over our own page (Paystack InlineJS), so the
 * buyer never leaves the shop. The API starts the transaction and hands us its
 * access code; Paystack's script only shows it. If the script can't load, or
 * payments are simulated (no keys, development), the buyer goes to the
 * payment page instead, as before.
 *
 * However it ends, the buyer is taken to /payment/callback, which asks the API
 * how the payment went. The popup's own "success" is never trusted on its own.
 */

const SCRIPT_URL = "https://js.paystack.co/v2/inline.js";

interface PaystackPopup {
  resumeTransaction(
    accessCode: string,
    callbacks?: {
      onSuccess?: (transaction: { reference?: string }) => void;
      onCancel?: () => void;
      onError?: (error: { message?: string }) => void;
    },
  ): void;
}

declare global {
  interface Window {
    PaystackPop?: new () => PaystackPopup;
  }
}

export interface PaystackStartLike {
  reference: string | null | undefined;
  authorizationUrl: string | null | undefined;
  accessCode?: string | null;
  checkout?: "popup" | "redirect" | null;
}

let loading: Promise<void> | null = null;

/** Load Paystack's script once; safe to call early so the popup opens at once. */
export function preloadPaystack(): Promise<void> {
  if (typeof window === "undefined") return Promise.resolve();
  if (window.PaystackPop) return Promise.resolve();
  if (loading) return loading;
  loading = new Promise<void>((resolve, reject) => {
    const script = document.createElement("script");
    script.src = SCRIPT_URL;
    script.async = true;
    const timer = window.setTimeout(() => fail(new Error("Paystack took too long to load")), 10000);
    function fail(error: Error) {
      window.clearTimeout(timer);
      script.remove();
      loading = null; // allow another try later
      reject(error);
    }
    script.onload = () => {
      window.clearTimeout(timer);
      if (window.PaystackPop) resolve();
      else fail(new Error("Paystack's script didn't load"));
    };
    script.onerror = () => fail(new Error("Paystack's script couldn't be loaded"));
    document.head.appendChild(script);
  });
  return loading;
}

/** Where the buyer sees how a payment went. */
export const paymentResultPath = (reference: string) => `/payment/callback?reference=${encodeURIComponent(reference)}`;

/**
 * Show Paystack's checkout. Resolves "closed" when the popup is done (paid,
 * cancelled or failed: the result page finds out which), or "left" when the
 * browser is going to the payment page instead.
 */
export async function openPaystackCheckout(start: PaystackStartLike): Promise<"closed" | "left"> {
  const goToPage = () => {
    if (start.authorizationUrl) window.location.href = start.authorizationUrl;
    return "left" as const;
  };
  if (start.checkout !== "popup" || !start.accessCode) return goToPage();

  try {
    await preloadPaystack();
  } catch {
    return goToPage();
  }

  return new Promise((resolve) => {
    try {
      new window.PaystackPop!().resumeTransaction(start.accessCode!, {
        onSuccess: () => resolve("closed"),
        onCancel: () => resolve("closed"),
        onError: () => resolve(goToPage()),
      });
    } catch {
      resolve(goToPage());
    }
  });
}
