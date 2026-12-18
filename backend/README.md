# GhanaMarket API

REST API for the GhanaMarket multi-vendor marketplace.

## Tech stack

- **Runtime:** Node.js + Express 4, TypeScript compiled to CommonJS (imports keep a `.js` suffix)
- **Database:** PostgreSQL with Prisma ORM
- **Cache / jobs:** Redis (optional: an in-memory cache is used without it), node-cron (abandoned-cart recovery)
- **Auth:** JWT in httpOnly cookies (access + refresh tokens), bcrypt, Google OAuth; separate superadmin auth
- **Payments:** Paystack (mobile money and card), plus pay on delivery. See [docs/architecture.md](../docs/architecture.md#payments)
- **Storage:** Cloudflare R2 (S3 API), plus local `uploads/` for dev
- **Email:** Nodemailer + Handlebars templates (`src/templates/`)
- **Security:** Helmet, CORS, CSRF (double-submit cookie), rate limiting, input sanitization
- **Validation:** Zod · **Tests:** Vitest + Supertest

## Quick start

```bash
npm install
cp .env.example .env     # fill in the values
npm run db:push
npm run db:seed          # optional
npm run dev
```

The API runs at `http://localhost:3001`. Interactive docs are at **`/api-docs`** (Swagger).

See [`.env.example`](.env.example) for every variable. The minimum to boot is `DATABASE_URL`, `JWT_SECRET` and `ADMIN_JWT_SECRET`; payments, email, R2, Redis and WhatsApp need their own keys for those features to work. `APP_NAME` and `APP_TAGLINE` set the platform's starting name and tagline; the super admin can change both later in Settings, and the API then uses those (see `src/services/branding.service.ts`). `GOOGLE_CLIENT_ID` enables Sign in with Google.

Create a super admin for local use with `ADMIN_SEED_EMAIL=… ADMIN_SEED_PASSWORD=… npx tsx src/scripts/seedSuperAdmin.ts`.

> The local database schema is applied with `npm run db:push`. Use that for schema changes on an existing local database; `db:migrate` would try to reset it, because its migrations were never applied.

## Going live

The full guide, for both apps, is [docs/deployment.md](../docs/deployment.md).

On the server, with its own `.env` (see `.env.example`) and `NODE_ENV=production`:

```bash
npm ci --include=dev
npm run build
npm run db:deploy        # on every deploy
npm start
```

`db:deploy` updates the tables, then loads the sample data in `prisma/sample-data.json` (the demo products, stores, categories and coupon). It loads them **once per database**. Later deploys leave them alone, so whatever was edited, sold or deleted on the live site stays that way. Admins add and change categories in the dashboard, under Categories.

- If a schema change would delete data, `db:deploy` stops and changes nothing. Don't get past that with `--accept-data-loss`, and never run `db:migrate`, `prisma migrate reset`, `db push --force-reset` or `db:seed` on the live database.
- Back up the live database before each deploy (most hosts have automatic backups; turn them on).
- Create the first super admin once with `npx tsx src/scripts/seedSuperAdmin.ts`, using `ADMIN_SEED_EMAIL` and `ADMIN_SEED_PASSWORD`.
- Sample products can be ordered like any other, so remove them before real customers start using the store.
- The sample stores get no working email address. Set `SAMPLE_SELLER_PASSWORD` for the first deploy if you want to sign in to them as `<store-slug>@sample.invalid`.
- The super admin removes all sample data under **Settings → Sample data**. It doesn't come back on the next deploy.
- After changing the sample data on your computer, run `npm run sample-data:save` and commit the file. It only reaches databases that don't have the sample data yet.

## Project structure

```
src/
  index.ts          App setup: middleware, route mounting, server start
  config/           env, Prisma client, Swagger
  middleware/       auth, admin auth, input sanitizing, rate limits, uploads, errors
  routes/           One router per area (see below); admin/ holds the admin router
  services/         Business logic (orders, payments, delivery, sellers, email, ...)
  jobs/             Scheduled jobs
  templates/        Email templates
  __tests__/        Route and service tests
prisma/             schema.prisma, migrations, seed
scripts/            Maintenance scripts (seed admin, health check, image fixes, ...)
```

Money is stored as integers in **pesewas** (₵10.99 = `1099`).

## API areas

| Prefix | Purpose |
|--------|---------|
| `/api/auth` | Register, login, logout, refresh, email verification, password reset, Google sign-in |
| `/api/user` | Profile and phone verification |
| `/api/addresses` | Saved delivery addresses (address book) |
| `/api/products`, `/api/categories` | Catalogue |
| `/api/search` | Full-text search and suggestions |
| `/api/cart`, `/api/wishlist` | Cart (guest via `x-session-id` or signed-in) and wishlist |
| `/api/checkout` | Totals preview with per-seller delivery fees |
| `/api/orders` | Create and track orders |
| `/api/payments` | Pay again for an unpaid order, check a payment, payment methods, refunds |
| `/api/payouts` | Seller payout requests |
| `/api/reviews`, `/api/questions` | Product reviews; questions and answers |
| `/api/stock-alerts` | Back-in-stock alerts |
| `/api/stores` | Store directory and store pages |
| `/api/announcements` | Site announcements |
| `/api/site` | The platform's current name and tagline |
| `/api/notifications` | User notifications |
| `/api/upload` | Image uploads (local and R2 presigned) |
| `/api/seller`, `/api/seller/analytics`, `/api/seller/coupons` | Seller application, dashboard, orders, wallet, public shop |
| `/api/admin` | Superadmin panel (separate login and token) |
| `/webhook/paystack` | Paystack webhook (exempt from CSRF) |
| `/api/csrf-token` | Fetch a CSRF token; send it as `X-CSRF-Token` on writes |
| `/api/health` | Health check |

Full request/response details are in Swagger at `/api-docs`.

## Scripts

| Command | Does |
|---------|------|
| `npm run dev` | Start with hot reload (tsx watch) |
| `npm run build` / `npm start` | Compile to `dist/` / run the build |
| `npm test` / `npm run test:watch` | Run tests |
| `npm run db:migrate` | Create/apply migrations |
| `npm run db:push` | Push schema without a migration |
| `npm run db:deploy` | Live site: update the tables and load the sample data once |
| `npm run sample-data:save` | Save this computer's sample data to `prisma/sample-data.json` |
| `npm run db:studio` | Open Prisma Studio |
| `npm run db:seed` | Seed the database (development only) |
| `npm run db:seed:more` | Add 48 more sample products across categories (safe to re-run) |
| `npm run admin:reset-2fa` | Turn off an admin's two-step verification, so it is set up again at the next sign-in |
| `npx tsx src/scripts/seedSuperAdmin.ts` | Create the super admin from `ADMIN_SEED_EMAIL` and `ADMIN_SEED_PASSWORD` |
| `npx tsx scripts/list-users.ts` | Print all users |
