import { LayoutDashboard, MessageCircleQuestion, Package, RotateCcw, Settings, ShoppingBag, Star, Ticket, Wallet, type LucideIcon } from "lucide-react";
import type { SellerTasks } from "@/types/seller";

export const DASHBOARD = "/seller/dashboard";

export interface NavItem {
  name: string;
  href: string;
  icon: LucideIcon;
  /** How many things wait for the seller on that page */
  waiting?: (tasks: SellerTasks) => number;
}

export const OVERVIEW: NavItem = { name: "Overview", href: DASHBOARD, icon: LayoutDashboard };
const ORDERS: NavItem = { name: "Orders", href: `${DASHBOARD}/orders`, icon: ShoppingBag, waiting: (t) => t.newOrders + t.toShip };
const PRODUCTS: NavItem = { name: "Products", href: `${DASHBOARD}/products`, icon: Package, waiting: (t) => t.outOfStock };
const PAYOUTS: NavItem = { name: "Payouts", href: `${DASHBOARD}/payouts`, icon: Wallet };

export const NAV_GROUPS: { title?: string; items: NavItem[] }[] = [
  { items: [OVERVIEW] },
  { title: "Selling", items: [ORDERS, PRODUCTS, { name: "Coupons", href: `${DASHBOARD}/coupons`, icon: Ticket }] },
  {
    title: "Customers",
    items: [
      { name: "Returns", href: `${DASHBOARD}/returns`, icon: RotateCcw, waiting: (t) => t.returnRequests },
      { name: "Questions", href: `${DASHBOARD}/questions`, icon: MessageCircleQuestion, waiting: (t) => t.questions },
      { name: "Reviews", href: `${DASHBOARD}/reviews`, icon: Star },
    ],
  },
  { title: "Store", items: [PAYOUTS, { name: "Settings", href: `${DASHBOARD}/settings`, icon: Settings }] },
];

/** On phones, always within reach of the thumb; the rest is in the menu. */
export const BOTTOM_NAV: NavItem[] = [OVERVIEW, ORDERS, PRODUCTS, PAYOUTS];

export const isCurrent = (href: string, pathname: string) =>
  href === DASHBOARD ? pathname === href : pathname === href || pathname.startsWith(`${href}/`);
