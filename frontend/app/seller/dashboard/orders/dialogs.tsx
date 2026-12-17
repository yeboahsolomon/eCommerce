"use client";

import { useState, type FormEvent } from "react";
import { useMutation } from "@tanstack/react-query";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";
import { unwrap, useRefreshSeller } from "@/components/seller/queries";
import { ConfirmBox, Dialog, DialogButtons, FormError, buttonDanger, buttonPrimary, buttonSecondary, textareaClass } from "@/components/seller/ui";
import { Input } from "@/components/ui/Input";
import { api } from "@/lib/api";
import { formatPesewas } from "@/lib/money";
import type { SellerOrderCloseResult, SellerOrderSummary } from "@/types/seller";

interface DialogProps {
  order: SellerOrderSummary;
  onClose: () => void;
}
type Shipping = { shippingMethod?: string; trackingNumber?: string; trackingUrl?: string };

/** Move an order one step on, then close the dialog. */
function useAdvance(order: SellerOrderSummary, to: "PROCESSING" | "SHIPPED" | "DELIVERED", done: string, onClose: () => void) {
  const refresh = useRefreshSeller();
  return useMutation({
    mutationFn: (shipping?: Shipping) => unwrap(api.updateSellerOrderStatus(order.id, to, shipping)),
    onSuccess: () => {
      toast.success(done);
      onClose();
      void refresh();
    },
  });
}

/** Accept a new order, or confirm that it arrived. */
export function AdvanceOrderDialog({ order, to, onClose }: DialogProps & { to: "PROCESSING" | "DELIVERED" }) {
  const accepting = to === "PROCESSING";
  const advance = useAdvance(order, to, accepting ? "Order accepted" : "Order marked as delivered", onClose);
  return (
    <ConfirmBox
      title={accepting ? "Accept this order?" : "Did the customer receive it?"}
      confirmText={accepting ? "Accept order" : "Mark as delivered"}
      busy={advance.isPending}
      error={advance.error?.message}
      onConfirm={() => advance.mutate(undefined)}
      onClose={onClose}
    >
      {accepting
        ? `You'll pack the items and send them to ${order.address?.fullName ?? "the customer"}.`
        : order.payOnDelivery
          ? `Only confirm once you have collected ${formatPesewas(order.totalAmount)} in cash. The platform fee is then taken from your wallet.`
          : `Only confirm once the items have arrived. Your ${formatPesewas(order.earnings)} then becomes available to withdraw.`}
    </ConfirmBox>
  );
}

export function ShipOrderDialog({ order, onClose }: DialogProps) {
  const advance = useAdvance(order, "SHIPPED", "Order marked as sent. The customer has been told.", onClose);
  const submit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const filled = [...new FormData(e.currentTarget)].map(([key, value]) => [key, String(value).trim()]).filter(([, value]) => value);
    advance.mutate(Object.fromEntries(filled));
  };
  return (
    <Dialog title="Mark as sent" onClose={onClose} busy={advance.isPending}>
      <form onSubmit={submit} className="space-y-4">
        <p className="text-sm text-slate-600">We tell the customer it&apos;s on the way, and show them what you fill in here. You can leave it empty.</p>
        <Input name="shippingMethod" label="Courier or rider" placeholder="Ghana Post, Yango…" maxLength={100} autoFocus />
        <Input name="trackingNumber" label="Tracking number" maxLength={100} />
        <Input name="trackingUrl" type="url" label="Tracking link" placeholder="https://" maxLength={500} />
        <FormError>{advance.error?.message}</FormError>
        <DialogButtons>
          <button type="button" onClick={onClose} disabled={advance.isPending} className={buttonSecondary}>Go back</button>
          <button type="submit" disabled={advance.isPending} className={buttonPrimary}>
            {advance.isPending && <Loader2 className="h-4 w-4 animate-spin" />} Mark as sent
          </button>
        </DialogButtons>
      </form>
    </Dialog>
  );
}

function refundMessage({ refund, refundedInPesewas }: SellerOrderCloseResult) {
  const amount = formatPesewas(refundedInPesewas);
  if (refund === "ORIGINAL_PAYMENT") return `${amount} is on its way back to the customer's original payment method.`;
  if (refund === "MOBILE_MONEY") return `${amount} is on its way to the customer's mobile money.`;
  return "The customer hadn't paid yet, so there was nothing to refund.";
}

/** Cancel (not sent yet) or refund (sent or delivered) this seller's part of an order. */
export function CloseOrderDialog({ order, kind, onClose }: DialogProps & { kind: "cancel" | "refund" }) {
  const refresh = useRefreshSeller();
  const [reason, setReason] = useState("");
  const [restock, setRestock] = useState(true);
  const cancelling = kind === "cancel";
  const amount = formatPesewas(order.totalAmount);

  const close = useMutation({
    mutationFn: () => unwrap(cancelling ? api.cancelSellerOrder(order.id, reason.trim()) : api.refundSellerOrder(order.id, reason.trim(), restock)),
    onSuccess: (result) => {
      toast.success(`${cancelling ? "Order cancelled" : "Order refunded"}. ${refundMessage(result)}`);
      onClose();
      void refresh();
    },
  });

  return (
    <Dialog title={cancelling ? "Cancel this order?" : "Refund this order?"} onClose={onClose} busy={close.isPending}>
      <form onSubmit={(e) => { e.preventDefault(); close.mutate(); }} className="space-y-4 text-sm">
        <p className="text-slate-600">
          {cancelling
            ? `If the customer has paid, they get ${amount} back. The items go back into stock and you don't earn anything from this order.`
            : `The customer gets ${amount} back and your earnings from this order are taken back${order.payOnDelivery ? ". You collected the cash, so the refund is charged to your wallet" : ""}.`}{" "}
          This can&apos;t be undone.
        </p>
        <label className="block">
          <span className="mb-1.5 block font-medium text-slate-900">Reason (the customer sees this)</span>
          <textarea
            autoFocus
            required
            minLength={3}
            maxLength={500}
            rows={3}
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            placeholder={cancelling ? "This item is out of stock" : "The item arrived damaged"}
            className={textareaClass}
          />
        </label>
        {!cancelling && (
          <label className="flex items-start gap-2 text-slate-700">
            <input type="checkbox" checked={restock} onChange={(e) => setRestock(e.target.checked)} className="mt-0.5 h-4 w-4 rounded border-slate-300" />
            The items came back to me. Put them back in stock.
          </label>
        )}
        <FormError>{close.error?.message}</FormError>
        <DialogButtons>
          <button type="button" onClick={onClose} disabled={close.isPending} className={buttonSecondary}>Keep order</button>
          <button type="submit" disabled={close.isPending || reason.trim().length < 3} className={buttonDanger}>
            {close.isPending && <Loader2 className="h-4 w-4 animate-spin" />} {cancelling ? "Cancel order" : `Refund ${amount}`}
          </button>
        </DialogButtons>
      </form>
    </Dialog>
  );
}
