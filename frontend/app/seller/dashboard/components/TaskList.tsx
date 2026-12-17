"use client";

import Link from "next/link";
import { CheckCircle2, ChevronRight, MessageCircleQuestion, PackageMinus, PackageX, RotateCcw, ShoppingBag, Truck, type LucideIcon } from "lucide-react";
import { DASHBOARD } from "@/components/seller/nav";
import { useTasks } from "@/components/seller/queries";
import { panelClass } from "@/components/seller/ui";
import { cn } from "@/lib/utils";
import type { SellerTasks } from "@/types/seller";

const TASKS: { key: keyof SellerTasks; icon: LucideIcon; one: string; many: string; href: string }[] = [
  { key: "newOrders", icon: ShoppingBag, one: "new order to accept", many: "new orders to accept", href: "/orders?status=PENDING" },
  { key: "toShip", icon: Truck, one: "order to pack and send", many: "orders to pack and send", href: "/orders?status=PROCESSING" },
  { key: "returnRequests", icon: RotateCcw, one: "return request to answer", many: "return requests to answer", href: "/returns" },
  { key: "questions", icon: MessageCircleQuestion, one: "question to answer", many: "questions to answer", href: "/questions" },
  { key: "outOfStock", icon: PackageX, one: "product out of stock", many: "products out of stock", href: "/products?status=out_of_stock" },
  { key: "lowStock", icon: PackageMinus, one: "product running low", many: "products running low", href: "/products?status=low_stock" },
];

/** What needs doing now, most urgent first. */
export default function TaskList() {
  const { data } = useTasks();
  if (!data) return null;
  const waiting = TASKS.filter((task) => data[task.key] > 0);

  if (waiting.length === 0) {
    return (
      <p className={cn(panelClass, "flex items-center gap-3 px-5 py-4 text-sm text-slate-700")}>
        <CheckCircle2 className="h-5 w-5 shrink-0 text-green-700" aria-hidden="true" />
        You&apos;re up to date. New orders and questions will show up here.
      </p>
    );
  }

  return (
    <section aria-labelledby="tasks-title" className="@container overflow-hidden rounded-xl border border-amber-300 bg-amber-50">
      <h2 id="tasks-title" className="px-5 pt-4 text-sm font-semibold text-amber-950">Waiting for you</h2>
      <ul className="grid gap-x-6 px-2 pb-2 pt-1 @lg:grid-cols-2">
        {waiting.map(({ key, icon: Icon, one, many, href }) => (
          <li key={key}>
            <Link href={DASHBOARD + href} className="flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm text-slate-900 hover:bg-amber-100">
              <Icon className="h-5 w-5 shrink-0 text-amber-800" aria-hidden="true" />
              <span className="flex-1"><span className="text-base font-bold">{data[key]}</span> {data[key] === 1 ? one : many}</span>
              <ChevronRight className="h-4 w-4 text-amber-800" aria-hidden="true" />
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
