import { useRef, type KeyboardEvent } from "react";
import { Banknote, Check, CreditCard, Lock, Smartphone } from "lucide-react";
import { cn } from "@/lib/utils";

export type CheckoutPaymentMethod = "MOMO" | "CARD" | "CASH";

interface Props {
  selected: string;
  onSelect: (value: CheckoutPaymentMethod) => void;
  /** Methods that can't be used for this order, with the reason shown */
  unavailable?: Partial<Record<CheckoutPaymentMethod, string>>;
}

const METHODS: {
  id: CheckoutPaymentMethod;
  label: string;
  detail: string;
  icon: typeof Smartphone;
  tile: string;
}[] = [
  {
    id: "MOMO",
    label: "Mobile Money",
    detail: "MTN MoMo, Telecel Cash, AirtelTigo Money",
    icon: Smartphone,
    tile: "bg-amber-50 text-amber-600",
  },
  {
    id: "CARD",
    label: "Card",
    detail: "Visa, Mastercard, Verve",
    icon: CreditCard,
    tile: "bg-blue-50 text-blue-600",
  },
  {
    id: "CASH",
    label: "Pay on delivery",
    detail: "Cash or MoMo to the rider",
    icon: Banknote,
    tile: "bg-emerald-50 text-emerald-600",
  },
];

/** What happens next with each method, shown under the choices. */
const NEXT_STEP: Record<CheckoutPaymentMethod, string> = {
  MOMO: "Paystack's secure checkout opens on this page: enter your number, then approve the payment on your phone.",
  CARD: "Paystack's secure checkout opens on this page for your card details.",
  CASH: "Pay the rider in cash or by mobile money when your order arrives. Have the exact amount ready if you can.",
};

export default function PaymentMethodSelector({ selected, onSelect, unavailable = {} }: Props) {
  const refs = useRef<(HTMLButtonElement | null)[]>([]);
  const current = METHODS.findIndex((m) => m.id === selected);

  // Arrow keys move between the choices that can be used, as in any radio group
  const onKeyDown = (e: KeyboardEvent<HTMLButtonElement>, index: number) => {
    const step = e.key === "ArrowRight" || e.key === "ArrowDown" ? 1 : e.key === "ArrowLeft" || e.key === "ArrowUp" ? -1 : 0;
    if (!step) return;
    e.preventDefault();
    let next = index;
    do next = (next + step + METHODS.length) % METHODS.length;
    while (unavailable[METHODS[next].id] && next !== index);
    onSelect(METHODS[next].id);
    refs.current[next]?.focus();
  };

  return (
    <div>
      <div role="radiogroup" aria-label="Payment method" className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        {METHODS.map((method, index) => {
          const checked = selected === method.id;
          const reason = unavailable[method.id];
          return (
            <button
              key={method.id}
              ref={(el) => {
                refs.current[index] = el;
              }}
              type="button"
              role="radio"
              aria-checked={checked}
              aria-disabled={reason ? true : undefined}
              tabIndex={checked || (current === -1 && index === 0) ? 0 : -1}
              onClick={() => !reason && onSelect(method.id)}
              onKeyDown={(e) => onKeyDown(e, index)}
              className={cn(
                "relative flex items-center gap-3 rounded-xl border-2 p-3.5 text-left transition-colors sm:flex-col sm:items-start sm:p-4",
                "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 focus-visible:ring-offset-2",
                checked ? "border-blue-600 bg-blue-50/40" : "border-slate-200 bg-white",
                reason ? "cursor-not-allowed bg-slate-50 opacity-60" : !checked && "hover:border-slate-300",
              )}
            >
              <span className={cn("flex h-10 w-10 shrink-0 items-center justify-center rounded-lg", method.tile)}>
                <method.icon className="h-5 w-5" aria-hidden="true" />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block text-sm font-bold text-slate-900">{method.label}</span>
                <span className={cn("block text-xs mt-0.5", reason ? "font-medium text-slate-700" : "text-slate-500")}>
                  {reason ?? method.detail}
                </span>
              </span>
              <span
                className={cn(
                  "flex h-5 w-5 shrink-0 items-center justify-center rounded-full border-2 sm:absolute sm:right-3 sm:top-3",
                  checked ? "border-blue-600 bg-blue-600 text-white" : "border-slate-300",
                )}
                aria-hidden="true"
              >
                {checked && <Check className="h-3 w-3" strokeWidth={3} />}
              </span>
            </button>
          );
        })}
      </div>

      {current !== -1 && (
        <p className="mt-3 flex items-start gap-2 text-sm text-slate-600" aria-live="polite">
          {selected !== "CASH" && <Lock className="mt-0.5 h-4 w-4 shrink-0 text-slate-400" aria-hidden="true" />}
          {NEXT_STEP[selected as CheckoutPaymentMethod]}
        </p>
      )}
    </div>
  );
}
