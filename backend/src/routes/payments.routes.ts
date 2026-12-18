import { Router, Request, Response, NextFunction } from "express";
import { z } from "zod";
import { authMiddleware } from "../middleware/auth.middleware.js";
import { paymentLimiter } from "../middleware/rate-limit.middleware.js";
import { validate } from "../middleware/validate.middleware.js";
import { paystackService } from "../services/paystack.service.js";
import { paymentService, PAYMENT_WINDOW_MINUTES } from "../services/payment.service.js";
import { paystackWebhook } from "./webhook.routes.js";
import { getPayOnDeliveryRules } from "../services/pay-on-delivery.service.js";
import { asyncHandler } from "../utils/async-handler.js";

/**
 * Payments go through Paystack (mobile money and card); pay on delivery needs
 * no payment here. An order paid online is started by POST /api/orders; these
 * routes are for paying again, checking a payment and reading payments.
 */
const router = Router();

const userId = (req: Request) => (req as Request & { user: { id: string } }).user.id;

const startSchema = z.object({
  orderId: z.string().cuid("Invalid order ID"),
  channel: z.enum(["card", "mobile_money"]).optional(),
});

/** The ways to pay, for the checkout page. */
export const PAYMENT_METHODS = [
  {
    id: "mobile_money",
    name: "Mobile Money",
    description: "MTN MoMo, Telecel Cash or AirtelTigo Money. Approve the payment on your phone.",
    provider: "paystack",
    networks: ["MTN", "TELECEL", "AIRTELTIGO"],
  },
  {
    id: "card",
    name: "Card",
    description: "Visa, Mastercard or Verve.",
    provider: "paystack",
  },
  {
    id: "cash_on_delivery",
    name: "Pay on delivery",
    description: "Pay the rider in cash or by mobile money when your order arrives.",
    provider: null,
  },
] as const;

/** Start paying for an unpaid order (again): answers with Paystack's page to send the customer to. */
router.post(
  "/paystack/initialize",
  authMiddleware,
  paymentLimiter,
  validate(startSchema),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const data = await paymentService.startPaystackPayment(req.body.orderId, {
        userId: userId(req),
        channel: req.body.channel,
      });
      res.json({ success: true, data });
    } catch (error) {
      next(error);
    }
  },
);

/** How a payment went, for the page Paystack sends the customer back to. */
router.get(
  "/paystack/verify/:reference",
  authMiddleware,
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const reference = req.params.reference;
      if (!/^[\w-]{1,100}$/.test(reference)) {
        res.status(400).json({ success: false, message: "Invalid payment reference" });
        return;
      }
      const data = await paymentService.verifyForCustomer(reference, userId(req));
      res.json({ success: true, data });
    } catch (error) {
      next(error);
    }
  },
);

/** Same as /webhook/paystack, for webhooks set up with this address earlier. */
router.post("/paystack/webhook", paystackWebhook);

// ==================== SIMULATED CHECKOUT (development without Paystack keys) ====================

const escapeHtml = (value: string) =>
  value.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

/** Stands in for Paystack's page. Only when no secret key is set, and never in production. */
router.get("/sandbox/:reference", (req: Request, res: Response) => {
  const payment = paystackService.sandboxPayment(req.params.reference);
  if (!payment) {
    res.status(404).send("Not found");
    return;
  }
  const ref = encodeURIComponent(req.params.reference);
  const amount = (payment.amount / 100).toFixed(2);
  const how = payment.channel === "card" ? "card" : "mobile money";
  const button = (choice: string, label: string, colour: string) =>
    `<a href="/api/payments/sandbox/${ref}/${choice}" style="display:block;margin-top:10px;padding:14px;border-radius:10px;background:${colour};color:#fff;text-decoration:none;font-weight:700">${label}</a>`;
  res.type("html").send(`<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Simulated payment</title></head>
<body style="font-family:system-ui,sans-serif;background:#f1f5f9;margin:0;padding:24px">
<main style="max-width:380px;margin:40px auto;background:#fff;border-radius:16px;padding:24px;text-align:center">
<p style="margin:0;color:#b45309;font-size:13px">Simulated payment: no Paystack key is set</p>
<h1 style="font-size:28px;margin:12px 0 4px">GHS ${amount}</h1>
<p style="color:#64748b;margin:0 0 16px">by ${how}, reference ${escapeHtml(req.params.reference)}</p>
${button("pay", "Pay", "#16a34a")}${button("decline", "Decline", "#dc2626")}${button("cancel", "Cancel and go back", "#64748b")}
</main></body></html>`);
});

router.get("/sandbox/:reference/:choice", (req: Request, res: Response) => {
  const choice = req.params.choice;
  if (choice !== "pay" && choice !== "decline" && choice !== "cancel") {
    res.status(404).send("Not found");
    return;
  }
  const back = paystackService.sandboxDecide(req.params.reference, choice);
  if (!back) {
    res.status(404).send("Not found");
    return;
  }
  res.redirect(303, back);
});

router.get("/paystack/config", (_req: Request, res: Response) => {
  res.json({
    success: true,
    data: {
      publicKey: paystackService.getPublicKey(),
      currency: "GHS",
      channels: ["card", "mobile_money"],
      momoProviders: [
        { id: "mtn", name: "MTN Mobile Money", code: "MTN" },
        { id: "telecel", name: "Telecel Cash", code: "VOD" },
        { id: "airteltigo", name: "AirtelTigo Money", code: "ATL" },
      ],
    },
  });
});

router.get("/paystack/banks", async (_req: Request, res: Response) => {
  const banks = await paystackService.getBanks();
  res.json({ success: true, data: { banks } });
});

router.get("/methods", asyncHandler(async (_req: Request, res: Response) => {
  res.json({
    success: true,
    data: {
      methods: PAYMENT_METHODS,
      /** Whether buyers may pay on delivery, and up to which order total */
      payOnDelivery: await getPayOnDeliveryRules(),
      defaultMethod: "mobile_money",
      currency: "GHS",
      /** How long an order waits for its online payment */
      paymentWindowMinutes: PAYMENT_WINDOW_MINUTES,
    },
  });
}));

router.get(
  "/order/:orderId",
  authMiddleware,
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const data = await paymentService.getPaymentForOrder(req.params.orderId, userId(req));
      res.json({ success: true, data });
    } catch (error: any) {
      if (error.message === "Payment not found") {
        res.status(404).json({ success: false, message: error.message });
        return;
      }
      next(error);
    }
  },
);

router.get(
  "/history",
  authMiddleware,
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const page = Math.max(1, parseInt(req.query.page as string) || 1);
      const limit = Math.min(Math.max(1, parseInt(req.query.limit as string) || 10), 50);
      const data = await paymentService.getPaymentHistory(userId(req), page, limit);
      res.json({ success: true, data });
    } catch (error) {
      next(error);
    }
  },
);

router.get(
  "/refunds/:orderId",
  authMiddleware,
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const data = await paymentService.getRefundsForOrder(req.params.orderId, { id: userId(req) });
      res.json({ success: true, data: { refunds: data } });
    } catch (error: any) {
      if (error.message === "Order not found") {
        res.status(404).json({ success: false, message: error.message });
        return;
      }
      next(error);
    }
  },
);

export default router;
