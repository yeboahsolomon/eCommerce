import type { SellerOrderSummary } from "@/types/seller";
import { Badge, type Tone } from "./ui";

/** The same words on the filters, the badges and the buttons. */
export const ORDER_STATUS: Record<SellerOrderSummary["status"], { label: string; tone: Tone }> = {
  PENDING: { label: "New", tone: "amber" },
  PROCESSING: { label: "To send", tone: "blue" },
  SHIPPED: { label: "On its way", tone: "blue" },
  DELIVERED: { label: "Delivered", tone: "green" },
  CANCELLED: { label: "Cancelled", tone: "neutral" },
  REFUNDED: { label: "Refunded", tone: "red" },
};

export default function OrderStatus({ order }: { order: Pick<SellerOrderSummary, "status" | "awaitingPayment"> }) {
  if (order.awaitingPayment) return <Badge>Waiting for payment</Badge>;
  const { label, tone } = ORDER_STATUS[order.status];
  return <Badge tone={tone}>{label}</Badge>;
}
