"use client";

import { useState } from "react";
import Link from "next/link";
import { useMutation } from "@tanstack/react-query";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Input } from "@/components/ui/Input";
import { unwrap, useRefreshSeller } from "@/components/seller/queries";
import { FormError, buttonPrimary } from "@/components/seller/ui";
import { api } from "@/lib/api";
import { formatCedis } from "@/lib/money";
import { formatWhen } from "@/lib/payment";
import { cn } from "@/lib/utils";
import type { SellerPayout } from "@/types/seller";

/** Cedis; the server checks the same (payout.routes.ts) */
const MINIMUM = 50;

interface Props {
  /** Cedis */
  available: number;
  /** Where the money goes; null when no account is saved */
  account: string | null;
  /** A payout still being handled: only one at a time */
  openPayout?: SellerPayout;
  /** Set while a newly saved payout account waits before payouts */
  allowedFrom?: Date | null;
  settingsHref: string;
}

/** Ask for a payout, or say what stands in the way. */
export default function PayoutRequestForm({ available, account, openPayout, allowedFrom, settingsHref }: Props) {
  const refresh = useRefreshSeller();
  const [amount, setAmount] = useState("");
  const request = useMutation({
    mutationFn: () => unwrap(api.requestPayout(Number(amount))),
    onSuccess: () => {
      toast.success("Payout requested. We'll check it and send it to your mobile money.");
      return refresh();
    },
  });

  if (openPayout) {
    return <p className="text-sm text-slate-700">Your payout of <strong>{formatCedis(openPayout.amount)}</strong> is being handled. You can ask for the next one once it&apos;s done.</p>;
  }
  if (!account) {
    return (
      <div className="space-y-4 text-sm text-slate-700">
        <p>First tell us which mobile money account to pay.</p>
        <Link href={settingsHref} className={buttonPrimary}>Add a payout account</Link>
      </div>
    );
  }
  if (allowedFrom) {
    return (
      <p className="text-sm text-slate-700">
        Your payout account changed recently. To protect your money, payouts to {account} can be requested from <strong>{formatWhen(allowedFrom)}</strong>.
      </p>
    );
  }
  if (available < MINIMUM) {
    return <p className="text-sm text-slate-700">You can withdraw from {formatCedis(MINIMUM)}. Money from a sale becomes available once the order is delivered.</p>;
  }

  const cedis = Number(amount);
  const problem = !amount ? null : !(cedis >= MINIMUM) ? `Enter at least ${formatCedis(MINIMUM)}` : cedis > available ? `You have ${formatCedis(available)} ready to withdraw` : null;
  return (
    <form
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        if (amount && !problem) request.mutate();
      }}
      className="space-y-4"
    >
      <Input label="Amount (₵)" inputMode="decimal" placeholder="0.00" value={amount} onChange={(e) => setAmount(e.target.value.trim())} error={problem ?? undefined} />
      <button type="button" onClick={() => setAmount(String(available))} className="-my-2 block py-2 text-left text-sm font-medium text-blue-700 hover:underline">Withdraw everything ({formatCedis(available)})</button>
      <p className="text-sm text-slate-600">
        Goes to {account}. <Link href={settingsHref} className="font-medium text-blue-700 hover:underline">Change</Link>
      </p>
      <FormError>{request.error?.message}</FormError>
      <button type="submit" disabled={!amount || !!problem || request.isPending} className={cn(buttonPrimary, "w-full")}>
        {request.isPending && <Loader2 className="h-4 w-4 animate-spin" />} Request payout
      </button>
    </form>
  );
}
