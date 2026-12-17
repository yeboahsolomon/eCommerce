import { formatPesewas } from "@/lib/money";
import type { SellerOrderSummary } from "@/types/seller";

/** Print a one-page invoice for this seller's part of an order, through a hidden frame. */
export default function printInvoice(order: SellerOrderSummary) {
  const frame = document.createElement("iframe");
  frame.style.display = "none";
  document.body.append(frame);
  const doc = frame.contentDocument!;
  // Built as text nodes, so names typed by customers can't be read as HTML.
  const add = (parent: Element, tag: string, text = "") => {
    const el = doc.createElement(tag);
    el.textContent = text;
    parent.append(el);
    return el;
  };

  doc.title = `Invoice ${order.orderNumber}`;
  add(doc.head, "style", "body{font:14px sans-serif;margin:40px}table{width:100%;border-collapse:collapse;margin-top:24px}th,td{text-align:left;padding:8px;border-bottom:1px solid #ccc}");
  add(doc.body, "h1", `Invoice for order #${order.orderNumber}`);
  add(doc.body, "p", `Date: ${new Date(order.createdAt).toLocaleDateString("en-GB")}`);
  if (order.address) {
    const { fullName, phone, streetAddress, area, city, region, gpsAddress } = order.address;
    add(doc.body, "p", `Deliver to: ${[fullName, phone, streetAddress, area, city, region, gpsAddress].filter(Boolean).join(", ")}`);
  }
  const table = add(doc.body, "table");
  const row = (cells: string[], tag = "td") => {
    const tr = add(table, "tr");
    cells.forEach((cell) => add(tr, tag, cell));
  };
  row(["Item", "Quantity", "Price", "Amount"], "th");
  for (const item of order.items) {
    const kept = item.quantity - (item.returnedQuantity ?? 0);
    if (kept > 0) row([[item.product?.name ?? "Item", item.variantName].filter(Boolean).join(", "), String(kept), formatPesewas(item.price), formatPesewas(item.price * kept)]);
  }
  if (order.discount) row(["Coupon discount", "", "", `-${formatPesewas(order.discount)}`]);
  if (order.deliveryFee) row(["Delivery", "", "", formatPesewas(order.deliveryFee)]);
  add(doc.body, "h3", `Order total: ${formatPesewas(order.totalAmount)}`);

  if (order.payOnDelivery && order.status !== "DELIVERED") add(doc.body, "p", "To be paid in cash on delivery.");

  const view = frame.contentWindow!;
  view.onafterprint = () => frame.remove();
  view.focus();
  view.print();
}
