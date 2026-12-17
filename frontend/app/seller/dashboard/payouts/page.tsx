"use client";

import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { Wallet } from "lucide-react";
import Pagination from "@/components/listing/Pagination";
import { DASHBOARD } from "@/components/seller/nav";
import { unwrap } from "@/components/seller/queries";
import { Badge, Card, LoadError, Loading, PageHeader, panelClass, type Tone } from "@/components/seller/ui";
import { useUrlFilters } from "@/components/seller/useUrlFilters";
import { useStore } from "@/components/seller/useStore";
import { api } from "@/lib/api";
import { momoNetwork } from "@/lib/momo";
import { formatCedis } from "@/lib/money";
import { cn } from "@/lib/utils";
import type { PayoutStatus, SellerPayout, SellerWallet, WalletHistoryItem } from "@/types/seller";
import PayoutRequestForm from "./PayoutRequestForm";

const STATUS: Record<PayoutStatus, { label: string; tone: Tone }> = {
  PENDING: { label: "Being checked", tone: "amber" },
  PROCESSING: { label: "On its way", tone: "blue" },
  PAID: { label: "Paid", tone: "green" },
  FAILED: { label: "Failed", tone: "red" },
  CANCELLED: { label: "Declined", tone: "neutral" },
};

const date = (iso: string) => new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });

export default function SellerPayoutsPage() {
  const filters = useUrlFilters();
  const { page } = filters;
  const store = useStore().data?.profile;

  const wallet = useQuery({
    queryKey: ["seller-wallet", page],
    queryFn: () => unwrap(api.getSellerWallet({ page })),
    placeholderData: keepPreviousData,
  });
  const payouts = useQuery({ queryKey: ["seller-payouts"], queryFn: () => unwrap(api.getSellerPayouts({ limit: 10 })) });

  if (!wallet.data) return wallet.isError ? <LoadError what="your wallet" onRetry={wallet.refetch} /> : <Loading />;
  const { history, pagination } = wallet.data;
  const open = payouts.data?.payouts.find((p) => p.status === "PENDING" || p.status === "PROCESSING");
  const account = store?.mobileMoneyNumber ? `${momoNetwork(store.mobileMoneyProvider) ?? "Mobile money"}, ${store.mobileMoneyNumber}` : null;

  return (
    <div className="space-y-6">
      <PageHeader title="Payouts" description="What you have earned, and sending it to your mobile money." />

      <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_22rem]">
        <div className="space-y-6">
          <Balances wallet={wallet.data.wallet} />
          <section aria-labelledby="payouts-title" className={panelClass}>
            <h2 id="payouts-title" className="px-5 pb-2 pt-5 font-semibold text-slate-900">Payouts you asked for</h2>
            {!payouts.data?.payouts.length ? (
              <p className="px-5 pb-6 pt-1 text-sm text-slate-600">{payouts.isError ? "These didn't load. Refresh the page to try again." : payouts.data ? "None yet." : "Loading"}</p>
            ) : (
              <ul className="divide-y divide-slate-200">{payouts.data.payouts.map((p) => <PayoutRow key={p.id} payout={p} />)}</ul>
            )}
          </section>
        </div>
        <Card title="Withdraw money" className="lg:row-span-2">
          {/* Starts empty again after each payout */}
          <PayoutRequestForm key={payouts.data?.payouts[0]?.id} available={wallet.data.wallet.currentBalance} account={account} openPayout={open} settingsHref={`${DASHBOARD}/settings?tab=payouts`} />
        </Card>
      </div>

      <section aria-labelledby="history-title">
        <div className={panelClass}>
          <h2 id="history-title" className="px-5 pb-2 pt-5 font-semibold text-slate-900">Money in and out</h2>
          {history.length === 0 ? (
            <p className="flex items-center gap-3 px-5 pb-6 pt-1 text-sm text-slate-600"><Wallet className="h-5 w-5 text-slate-400" aria-hidden="true" /> Your first sale will show up here.</p>
          ) : (
            <ul className="divide-y divide-slate-200">{history.map((entry) => <HistoryRow key={entry.id} entry={entry} />)}</ul>
          )}
        </div>
        <Pagination page={page} totalPages={pagination.pages} onChange={(next) => filters.set({ page: next })} />
      </section>
    </div>
  );
}

function Balances({ wallet }: { wallet: SellerWallet }) {
  return (
    <section aria-label="Balances" className="rounded-xl bg-blue-950 p-5 text-white sm:p-6">
      <dl className="grid grid-cols-2 gap-x-6 gap-y-5 sm:grid-cols-3">
        <div className="col-span-2 sm:col-span-3">
          <dt className="text-sm text-blue-200">Ready to withdraw</dt>
          <dd className="mt-1 text-3xl font-bold tracking-tight">{formatCedis(wallet.currentBalance)}</dd>
          {wallet.currentBalance < 0 && <dd className="mt-1 text-sm text-amber-300">Fees or refunds were more than your balance. Your next sales cover this.</dd>}
        </div>
        <div>
          <dt className="text-sm text-blue-200">On hold until delivery</dt>
          <dd className="mt-0.5 font-semibold">{formatCedis(wallet.pendingBalance)}</dd>
        </div>
        <div>
          <dt className="text-sm text-blue-200">Withdrawn so far</dt>
          <dd className="mt-0.5 font-semibold">{formatCedis(wallet.totalWithdrawn)}</dd>
        </div>
        <div>
          <dt className="text-sm text-blue-200">Earned so far</dt>
          <dd className="mt-0.5 font-semibold">{formatCedis(wallet.totalEarned)}</dd>
        </div>
      </dl>
    </section>
  );
}

function PayoutRow({ payout: p }: { payout: SellerPayout }) {
  const status = STATUS[p.status];
  return (
    <li className="flex items-start justify-between gap-4 px-5 py-3.5 text-sm">
      <div className="min-w-0">
        <p className="font-semibold tabular-nums text-slate-900">{formatCedis(p.amount)}</p>
        <p className="text-slate-600">To {[momoNetwork(p.destinationNetwork), p.destinationNumber].filter(Boolean).join(", ")}</p>
        {p.notes && <p className="mt-1 break-words text-slate-700">{p.notes}</p>}
      </div>
      <div className="shrink-0 text-right">
        <Badge tone={status.tone}>{status.label}</Badge>
        <p className="mt-1 text-slate-600">{date(p.processedAt ?? p.createdAt)}</p>
      </div>
    </li>
  );
}

function HistoryRow({ entry }: { entry: WalletHistoryItem }) {
  const note = entry.changesTotal ? null : entry.type === "SALE_CLEARED" ? "Moved to ready to withdraw" : "Already taken out of the sale";
  return (
    <li className="flex items-start justify-between gap-4 px-5 py-3.5 text-sm">
      <div className="min-w-0">
        <p className="break-words font-medium text-slate-900">{entry.description || "Wallet change"}</p>
        <p className="text-slate-600">{date(entry.createdAt)}{note && `. ${note}.`}</p>
      </div>
      <p className={cn("shrink-0 font-semibold tabular-nums", note ? "text-slate-500" : entry.amount > 0 ? "text-green-700" : "text-slate-900")}>
        {entry.changesTotal && entry.amount > 0 && "+"}{formatCedis(note ? Math.abs(entry.amount) : entry.amount)}
      </p>
    </li>
  );
}
