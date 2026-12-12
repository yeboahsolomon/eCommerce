# GhanaMarket Web App

Next.js storefront, seller dashboard and superadmin panel for GhanaMarket. Talks to the API in [`../backend`](../backend).

## Tech stack

Next.js (App Router) · React · TypeScript · Tailwind CSS · TanStack Query · Zustand · React Hook Form + Zod · Recharts · Axios

## Quick start

Start the backend first, then:

```bash
npm install
npm run dev
```

Open http://localhost:3000.

## Environment

Create `.env.local`:

| Variable | Purpose |
|----------|---------|
| `NEXT_PUBLIC_API_URL` | API base URL (default `http://localhost:3001/api`) |
| `NEXT_PUBLIC_GOOGLE_CLIENT_ID` | Google sign-in (optional; button hidden if unset) |
| `NEXT_PUBLIC_FIREBASE_*` | Firebase config for phone verification (`API_KEY`, `AUTH_DOMAIN`, `PROJECT_ID`, `STORAGE_BUCKET`, `MESSAGING_SENDER_ID`, `APP_ID`) |
| `NEXT_PUBLIC_SITE_NAME` | Platform name shown across the site (default `GhanaMarket`). Other branding, contact and social settings are in `.env.example` and `lib/site.ts` |
| `NEXT_PUBLIC_SOCIAL_*` | Footer social links (`FACEBOOK`, `TWITTER`, `INSTAGRAM`, `YOUTUBE`); unset ones are hidden |
| `ADMIN_JWT_SECRET` | Used by `proxy.ts` (Next 16's middleware) to verify the admin cookie; must match the backend's `ADMIN_JWT_SECRET` |

## Structure

```
app/            Routes: storefront, account/, seller/dashboard/, admin/, auth/
components/     ui/ (primitives), shared/ (header, footer, hero), admin/, seller/, checkout/, ...
context/        Auth, Cart, Wishlist providers
store/          Zustand stores (storefront auth, admin auth)
lib/api/        API client, one module per domain; lib/api.ts is a legacy facade (`api.*`)
types/          Shared TypeScript types
proxy.ts        Protects /admin/* and redirects /products?category=x → /category/x
```

### Auth

- **Storefront:** the backend sets httpOnly JWT cookies; `useAuthStore` checks the session on load. Requests send cookies (`withCredentials`) and a CSRF token on writes.
- **Admin:** separate login at `/admin/login`, `admin_token` cookie, checked by `proxy.ts`.

## Scripts

| Command | Does |
|---------|------|
| `npm run dev` | Dev server |
| `npm run build` / `npm start` | Production build / serve |
| `npm run lint` | ESLint |
