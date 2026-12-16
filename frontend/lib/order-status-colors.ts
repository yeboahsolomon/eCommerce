// Chart colour for each order status (kept outside the chart component so pages
// can use it without pulling recharts into their bundle).
const ORDER_STATUS_CHART_COLORS: Record<string, string> = {
  PENDING: "#94a3b8",
  PAYMENT_PENDING: "#64748b",
  CONFIRMED: "#6366f1",
  PROCESSING: "#3b82f6",
  PARTIALLY_SHIPPED: "#fbbf24",
  SHIPPED: "#f59e0b",
  OUT_FOR_DELIVERY: "#8b5cf6",
  DELIVERED: "#22c55e",
  CANCELLED: "#ef4444",
  REFUNDED: "#ec4899",
  FAILED: "#b91c1c",
};

export const orderStatusColor = (status: string) => ORDER_STATUS_CHART_COLORS[status] ?? "#14b8a6";

export const orderStatusLabel = (status: string) =>
  status.charAt(0) + status.slice(1).toLowerCase().replace(/_/g, " ");
