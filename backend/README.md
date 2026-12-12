# GhanaMarket API

REST API for the GhanaMarket multi-vendor marketplace.

## Tech stack

- **Runtime:** Node.js + Express 4, TypeScript (ESM)
- **Database:** PostgreSQL with Prisma ORM
- **Cache / jobs:** Redis, node-cron (abandoned-cart recovery)
- **Auth:** JWT in httpOnly cookies (access + refresh tokens), bcrypt, Google OAuth; separate superadmin auth
- **Payments:** Paystack, MTN Mobile Money
- **Storage:** Cloudflare R2 (S3 API), plus local `uploads/` for dev
- **Email:** Nodemailer + Handlebars templates (`src/templates/`)
- **Security:** Helmet, CORS, CSRF (double-submit cookie), rate limiting, input sanitization
- **Validation:** Zod · **Tests:** Vitest + Supertest

## Quick start

```bash
npm install
cp .env.example .env     # fill in the values
npx prisma migrate dev
npm run db:seed          # optional
npm run dev
```

The API runs at `http://localhost:3001`. Interactive docs are at **`/api-docs`** (Swagger).

See [`.env.example`](.env.example) for every variable. The minimum to boot is `DATABASE_URL`, `JWT_SECRET` and `ADMIN_JWT_SECRET`; payments, email, R2, Redis and Firebase need their own keys for those features to work. `APP_NAME` sets the platform name used in emails and payment notes, and `GOOGLE_CLIENT_ID` enables Sign in with Google.

> The local database schema is applied with `npm run db:push`. Use that for schema changes on an existing local database; `db:migrate` would try to reset it, because its migrations were never applied.

## Project structure

```
src/
  index.ts          App setup: middleware, route mounting, server start
  config/           env, Prisma client, Firebase, Swagger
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
| `/api/payments` | Paystack / MoMo initialize, verify, refunds |
| `/api/payouts` | Seller payout requests |
| `/api/reviews` | Product reviews |
| `/api/notifications` | User notifications |
| `/api/upload` | Image uploads (local and R2 presigned) |
| `/api/seller`, `/api/seller/analytics` | Seller application, dashboard, orders, wallet, public shop |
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
| `npm run db:studio` | Open Prisma Studio |
| `npm run db:seed` | Seed the database |
| `npm run db:seed:more` | Add 48 more sample products across categories (safe to re-run) |
| `npx tsx scripts/seedAdmin.ts` | Create a superadmin |
| `npx tsx scripts/list-users.ts` | Print all users |
