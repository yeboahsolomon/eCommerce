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

Copy `.env.example` to `.env.local`. The main settings:

| Variable | Purpose |
|----------|---------|
| `NEXT_PUBLIC_API_URL` | API base URL (default `http://localhost:3001/api`) |
| `NEXT_PUBLIC_GOOGLE_CLIENT_ID` | Google sign-in (optional; button hidden if unset) |
| `NEXT_PUBLIC_SITE_URL` | The shop's public address, for the sitemap and links for search engines |
| `NEXT_PUBLIC_SITE_NAME`, `NEXT_PUBLIC_SITE_TAGLINE` | Fallbacks only, for when the API can't be reached. The real name and tagline come from the API and are changed by the super admin in Settings. Contact details are in `.env.example` and `lib/site.ts` |
| `IMAGE_HOSTS` | Extra hosts pictures may come from, comma separated (e.g. a custom domain in front of R2) |
| `NEXT_PUBLIC_SOCIAL_*` | Footer social links (`FACEBOOK`, `TWITTER`, `INSTAGRAM`, `YOUTUBE`); unset ones are hidden |
| `ADMIN_JWT_SECRET` | Used by `proxy.ts` (Next 16's middleware) to verify the admin cookie; must match the backend's `ADMIN_JWT_SECRET` |

## Structure

```
app/            Routes: storefront, account/, seller/dashboard/, admin/, auth/
components/     ui/ (primitives), shared/ (header, footer, hero), admin/, seller/, checkout/, ...
context/        Auth, Cart, Wishlist and Site (name and tagline) providers
store/          Zustand stores (storefront auth, admin auth)
lib/api/        API client, one module per domain; lib/api.ts is a legacy facade (`api.*`)
types/          Shared TypeScript types
proxy.ts        Protects /admin/* and redirects /products?category=x → /category/x
```

### Auth

- **Storefront:** the backend sets httpOnly JWT cookies; `useAuthStore` checks the session on load. Requests send cookies (`withCredentials`) and a CSRF token on writes.
- **Admin:** separate login at `/admin/login` with a required authenticator app code, `admin_token` cookie, checked by `proxy.ts`.

### Data and caching

- Public pages (home, product, category, store) are rendered on the server with `serverGet()` from `lib/server-api.ts`, which caches the API's answer for a set number of seconds.
- The platform's name and tagline: `getSite()` on the server, `useSite()` in client components. Never hard-code the name.
- Personal data (cart, orders, account) is fetched in the browser.

More in [docs/architecture.md](../docs/architecture.md).

## Scripts

| Command | Does |
|---------|------|
| `npm run dev` | Dev server |
| `npm run build` / `npm start` | Production build / serve. Stop a running `npm start` before building again: see [docs/deployment.md](../docs/deployment.md#build-the-web-app-once-then-start-it) |
| `npm run lint` | ESLint |
