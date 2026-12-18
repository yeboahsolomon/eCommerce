# How GhanaMarket fits together

This is for developers who are about to change the code. It explains how the two apps talk, where data is cached, and the conventions you will meet in most files. For setting up and running, see the [README](../README.md); for going live, see [deployment.md](deployment.md).

## The two apps

```
 Browser ──► Next.js web app (frontend/, port 3000)  ──►  Express API (backend/, port 3001)  ──►  PostgreSQL
   │              server components + ISR cache                 │   Prisma
   │                                                            ├──► Redis (or an in-memory cache)
   └──────────────── client-side requests (cookies + CSRF) ────►├──► Cloudflare R2 (pictures)
                                                                └──► Paystack, SMTP, WhatsApp
```

- **`backend/`**: Express 4 and TypeScript, compiled to CommonJS (imports keep a `.js` suffix). All business rules live here, in `src/services/`. Routes in `src/routes/` validate input with Zod and call a service.
- **`frontend/`**: Next.js 16 (App Router) and React 19. It has the storefront, the account pages, the seller dashboard (`/seller/dashboard`) and the super admin panel (`/admin`). Rule of thumb: the web app shows things; the API decides things.

The browser calls the API directly for anything personal (cart, orders, account). The Next.js server calls the API for public pages it renders itself (home, product, category, store pages), and it never sends cookies on those calls.

## Signing in

| Who | How | Where it is checked |
|-----|-----|---------------------|
| Shoppers and sellers | httpOnly cookies `accessToken` and `refreshToken`, set by `/api/auth` | `auth.middleware.ts` in the API; the web app learns who is signed in from `useAuthStore` |
| Super admin | A separate login at `/admin/login`, an `admin_token` cookie, and a required authenticator app code (two-step verification) | `admin-auth.middleware.ts` in the API, and `frontend/proxy.ts` for `/admin/*` pages |

The two systems share nothing: a shopper's token never opens the admin panel. `ADMIN_JWT_SECRET` must be the same in both apps, because `proxy.ts` checks the admin cookie with it.

Every request that changes something (POST, PUT, PATCH, DELETE) must carry a CSRF token: get one from `/api/csrf-token` and send it as `X-CSRF-Token`. The API client in `frontend/lib/api/` does this for you. The Paystack webhook is the only exception.

## Caching, from the database outwards

Each layer is short-lived, so a change shows within minutes at most. The layers that matter for the platform's name are cleared at once (see below).

1. **API memory or Redis** (`redis.service.ts`): search results, trending searches and similar. Without `REDIS_URL` reachable, the API keeps these in its own memory (`MemoryStore`, at most 10,000 entries). That is fine for one server; run Redis when you run more than one.
2. **HTTP cache headers** (`publicCache(seconds)` in `http-cache.middleware.ts`): public GET routes, such as products, categories, stores, reviews and `/api/site`, tell browsers and CDNs how long to keep the answer. Routes marked `personal` answer signed-in people differently; those answers are never stored in a shared cache.
3. **Next.js data cache** (`serverGet(path, revalidate, tags)` in `frontend/lib/server-api.ts`): pages rendered on the server keep the API's answer for `revalidate` seconds and share it between visitors. A busy page costs the API about one request a minute instead of one per visitor. Calls time out after 8 seconds, and a page falls back to an empty state rather than failing.

### The platform's name and tagline

The super admin can change the platform's name and tagline in **Settings**. They are stored in `PlatformSettings.platformName` and `platformTagline`; when empty, the API uses `APP_NAME` and `APP_TAGLINE`.

- The API reads them through `branding.service.ts` (`platformName()`, `platformTagline()`), which keeps a copy in memory and reloads it every 60 seconds. Emails, payment notes and the official store's name all use it. Never use `config.appName` for something shoppers see.
- `GET /api/site` returns `{ name, tagline }`.
- The web app reads them on the server with `getSite()` (`lib/site-server.ts`), cached for 5 minutes under the tag `site`. In client components, use `useSite()` (`context/SiteContext.tsx`).
- After a save, the settings page calls `POST /site-refresh`, which clears the `site` tag so the next page shows the new name at once.

`NEXT_PUBLIC_SITE_NAME` and `NEXT_PUBLIC_SITE_TAGLINE` are only fallbacks, for when the API cannot be reached.

## Payments

Customers pay by **mobile money** or **card** through Paystack, or choose **pay on delivery**. All the payment logic is in `backend/src/services/payment.service.ts`.

1. `POST /api/orders` creates the order and reserves its stock. For an online payment, it also starts a Paystack transaction (`startPaystackPayment`) and answers with its access code. The web app opens Paystack's checkout over the shop's own page (Paystack InlineJS, `frontend/lib/paystack-checkout.ts`), so the buyer never leaves the site. If Paystack's script can't load, the buyer goes to Paystack's page instead.
2. When the checkout closes (paid, cancelled or failed), the web app shows `/payment/callback`, which asks `GET /api/payments/paystack/verify/:reference` how it went. The popup's own "success" is never trusted. Meanwhile, Paystack's webhook (`/webhook/paystack`) reports the same payment. In production, webhooks are accepted only from Paystack's addresses (`PAYSTACK_WEBHOOK_IPS`) and with a valid signature.
3. Both go through `applyPaystackTransaction`, which settles a payment **once**: it checks the amount and currency against the order, marks the payment paid, confirms the order, holds each seller's earnings in their wallet's pending balance, and emails the buyer and the sellers. Replays, and a webhook racing the return page, change nothing the second time.
4. A declined payment leaves the order open: the customer can pay again from the return page or the order's page (`POST /api/payments/paystack/initialize`). Each attempt gets a new reference.
5. Every 5 minutes, `payment-expiry.job.ts` checks orders not paid within `PAYMENT_WINDOW_MINUTES` (60) with Paystack. It settles those that were paid, and cancels the rest, which releases their stock and coupon. A mobile money prompt still waiting for approval gets one more window. Money that arrives after an order was cancelled is refunded automatically.

6. Every day at 02:30, `payment-reconciliation.job.ts` compares yesterday's payments with Paystack's records (`payment-reconciliation.service.ts`). Payments whose webhook never arrived are settled. Payments we marked as paid that Paystack doesn't show as paid raise an alert.

**Payment alerts** (`payment-alerts.service.ts`, admin page **Payment alerts**) record problems a person must look at: money that matches no order, an order paid twice, a wrong amount, a late payment whose automatic refund failed, and differences found by the daily check. Each is recorded once per kind and Paystack reference. The admin refunds it through Paystack or marks it resolved with a note, and both are written to the audit log.

**Pay on delivery** orders are confirmed at once and need no payment step. The super admin can turn it off, or limit it to orders up to a set total (`pay-on-delivery.service.ts`). Checkout shows the limit, and `POST /api/orders` enforces it. The seller collects the money, and the platform fee is charged to their wallet when the order is delivered (`releaseSellerEarnings` in `seller-order.service.ts`).

**Seller payouts** go only to the mobile money account saved in the seller's settings, which needs the seller's password to change. When it changes, Paystack's account check (`resolveMobileMoneyName`) looks up the name the number is registered to. A name that clearly doesn't match is refused (without revealing the registered name), and payouts to a new number can be requested only 24 hours after it was saved. Each payout records whether the name was confirmed, and the admin's Payouts page shows it.

**Without `PAYSTACK_SECRET_KEY`** (development only), Paystack is simulated: instead of Paystack's checkout, the API shows a small checkout page (`/api/payments/sandbox/:reference`) with **Pay**, **Decline** and **Cancel**, so every path can be tried without keys. The simulated payments are kept in the API's memory, so restarting the API forgets them. With a test key (`sk_test_...`), payments go to Paystack's test mode, where Paystack's test cards and test mobile money numbers work.

## Conventions you will meet

- **Money is stored in pesewas**, as whole numbers (₵10.99 is `1099`). Use `formatPesewas` and `toPesewas` in `frontend/lib/money.ts`; never do arithmetic on formatted strings.
- **Orders are split by seller.** One checkout creates an order with one sub-order per seller, each with its own delivery fee and status. Sellers are paid from a wallet, through payout requests.
- **The official store** is the platform's own seller account (`PLATFORM_SELLER_SLUG` in `branding.service.ts`). It is named after the platform and renamed with it.
- **Pictures** are uploaded to Cloudflare R2 and served through `next/image`. A new picture host must be allowed in `next.config` (via `IMAGE_HOSTS`), or the picture will not load. Sellers can upload at most 5 photos per product.
- **Sample data** (the demo catalogue) is loaded once per database by `npm run db:deploy`. The super admin removes it under Settings → Store → Before you go live; see [admin-guide.md](admin-guide.md).
- **The storefront header and footer render in the browser only** (`StorefrontLayoutWrapper` waits until it is mounted). Keep it that way unless you also remove everything in them that depends on the browser, or you will get React hydration errors.
- **Forms** use react-hook-form with Zod schemas (most are in `frontend/lib/validations/schema.ts`). For a list of options on a phone (regions, sort orders), use `components/ui/OptionPicker.tsx` instead of a native `<select>`: it opens as a bottom sheet on phones and as a list on larger screens.
- **Admin pages** load data with TanStack Query; the query keys are in `frontend/lib/admin-queries.ts`. After a change, invalidate the matching key rather than refetching by hand.

## Where to find things

| To change… | Look in |
|------------|---------|
| A rule (prices, stock, who may do what) | `backend/src/services/` |
| What an endpoint accepts | the Zod schema next to the route, `backend/src/routes/` |
| The database | `backend/prisma/schema.prisma`, then `npm run db:push` locally |
| An email | `backend/src/templates/` (Handlebars) and `email.service.ts` |
| A storefront page | `frontend/app/` (the folder name is the URL) |
| A shared piece of UI | `frontend/components/` (`ui/` for basic parts, `shared/` for header and footer) |
| Calls to the API from the browser | `frontend/lib/api/` |
| Admin settings | `frontend/app/admin/settings/` (one file per setting; shared parts in `ui.tsx`) and `backend/src/routes/admin/settings.ts` |

## Tests

- **API**: `cd backend && npm test` runs Vitest with Supertest. Prisma is mocked (`src/__tests__/test-helpers.ts`), so no database is needed. Add a test next to any route you change.
- **Web app**: `npx tsc --noEmit` and `npm run lint` must both pass. There are no unit tests; check pages in a browser at phone width (about 390px) and desktop width.
