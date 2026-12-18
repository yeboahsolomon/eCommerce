# Going live and updating the live site

This is for whoever deploys GhanaMarket to a server. It covers the first launch, every later update, and the mistakes that break a live site. The API's own notes are in [backend/README.md](../backend/README.md#going-live).

## What you need

- A PostgreSQL database, with automatic backups turned on.
- A server or host for the API (Node.js 20+) and one for the web app (Node.js 20+, or a Next.js host).
- Redis is optional with one API server. With more than one, use Redis so they share search caches and rate limits.
- Accounts for Cloudflare R2 (pictures), Paystack, an SMTP mailbox, and optionally Google sign-in and WhatsApp (phone verification codes).

## Settings

Copy `backend/.env.example` to the API's environment and `frontend/.env.example` to the web app's. Both files explain every value. On the live site, also check these:

| Setting | App | Why it matters |
|---------|-----|----------------|
| `NODE_ENV=production` | API | Turns on the production checks: secure cookies, required secrets, no WhatsApp code in the console |
| `ADMIN_JWT_SECRET` | both | At least 32 characters, different from `JWT_SECRET`, and **the same in both apps** |
| `ADMIN_2FA_ENCRYPTION_KEY` | API | Long and random. Never change it afterwards: every admin would have to reset two-step verification |
| `CORS_ORIGIN`, `FRONTEND_URL` | API | The web app's public address, such as `https://ghanamarket.com` |
| `NEXT_PUBLIC_API_URL` | web | The API's public address, ending in `/api` |
| `NEXT_PUBLIC_SITE_URL` | web | The shop's public address; the sitemap and links for search engines use it |
| `TRUST_PROXY` | API | How many proxies sit in front of the API (usually `1`); rate limits and audit logs use it to find visitors' real addresses |
| `APP_NAME`, `APP_TAGLINE` | API | The starting name and tagline. The super admin can change both later in Settings |
| `IMAGE_HOSTS` | web | Extra picture hosts, such as a custom domain in front of R2 |
| `PAYSTACK_SECRET_KEY`, `PAYSTACK_PUBLIC_KEY` | API | Live keys (`sk_live_...`, `pk_live_...`) from Paystack's dashboard. In Paystack's dashboard, also set the webhook URL to `https://<api address>/webhook/paystack`, and turn on mobile money and card for Ghana |
| `PAYSTACK_WEBHOOK_IPS` | API | Optional. The addresses webhooks are accepted from in production; the default is Paystack's published list. Set `TRUST_PROXY` correctly, or every webhook appears to come from the proxy and is refused |

`NEXT_PUBLIC_*` values are built into the web app. After changing one, build the web app again.

## The first launch

1. **API**: install, build and prepare the database:
   ```bash
   cd backend
   npm ci --include=dev
   npm run build
   npm run db:deploy      # creates the tables and loads the sample data
   npm start
   ```
2. **The first super admin**, once:
   ```bash
   ADMIN_SEED_EMAIL=you@example.com ADMIN_SEED_PASSWORD='a long password' npx tsx src/scripts/seedSuperAdmin.ts
   ```
   At the first sign-in at `/admin/login`, the admin sets up an authenticator app and saves the recovery codes.
3. **Web app**, with the API already running (pages built now ask it for data):
   ```bash
   cd frontend
   npm ci
   npm run build
   npm start              # or your host's own start command
   ```
4. Check the site, using the list at the end of this page.

## Every later update

1. Back up the database.
2. **API**: `npm ci --include=dev && npm run build && npm run db:deploy`, then restart it.
   - `db:deploy` applies schema changes and leaves existing data alone. If a change would delete data, it stops and changes nothing. Don't force it with `--accept-data-loss`. Instead, change the schema so that nothing is lost.
   - Never run `db:migrate`, `db:seed`, `prisma migrate reset` or `db push --force-reset` on the live database.
3. **Web app**: build, then replace the running server.

### Build the web app once, then start it

**Never run `next build` in a folder that a running web server is serving.** The build replaces `.next/` underneath it, and the running server then mixes pages from the old build with code from the new one. Visitors see broken pages, missing scripts (404s) and React hydration errors (#418) until it restarts.

Do it in this order:

- **On a host such as Vercel, Render or Railway**: nothing to do. Each deploy builds in a fresh folder and switches over when the build is done.
- **On your own server**: build in a new folder (or a new release directory), then point the process manager at it and restart. If you must build in place, stop the web server first, build, then start it.
- **One `.next/` per server.** Never let two web servers share one `.next/` folder.

The same applies on your computer: stop `next start` before running `next build`, and start it again afterwards.

## Before real customers arrive

- Remove the sample data: as super admin, open **Settings → Sample data**. It does not come back on later deploys. See [admin-guide.md](admin-guide.md#sample-data).
- Set the platform's name, tagline and default commission under **Settings → Platform**.
- Make a real test order with a small amount, pay it, then refund it from the admin panel. Do it once by mobile money and once by card.

## Checks after each deploy

- `GET /api/health` answers 200, and `GET /api/site` shows the right name.
- The home page, a product page and `/admin/login` load with no errors in the browser console.
- A test sign-in works, and the admin's top bar shows the admin's name.
- Paystack's dashboard shows the webhook (`/webhook/paystack`) answering 200.

## When something goes wrong

| What you see | Likely cause |
|--------------|--------------|
| Hydration error #418, or 404s for `/_next/static/...` files | The web app was rebuilt under a running server, or two servers share `.next/`. Stop it, build, start it |
| Pages show the old name after a change in Settings | The page cache refreshes within 5 minutes. To see it at once, restart the web app |
| Admin pages send you back to the login page | `ADMIN_JWT_SECRET` differs between the two apps |
| Every visitor is rate-limited together | `TRUST_PROXY` is 0 behind a proxy, so everyone appears to come from the proxy's address |
| Paystack's dashboard shows webhooks answered with 403 | The API sees the proxy's address instead of Paystack's: set `TRUST_PROXY`. If Paystack changed its addresses, update `PAYSTACK_WEBHOOK_IPS` |
| Payments stay "waiting" although customers paid | The webhook URL in Paystack's dashboard is missing or wrong, or the API is not reachable from the internet. The expiry job still settles them within an hour, and the daily check finds any left |
| Pictures don't load | Their host is not in `IMAGE_HOSTS` or `R2_PUBLIC_URL` |
| An admin lost both phone and recovery codes | On the API server: `npm run admin:reset-2fa` |
