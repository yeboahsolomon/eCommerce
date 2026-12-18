# GhanaMarket

A multi-vendor e-commerce marketplace for Ghana. Buyers shop across many sellers in one cart; each order is split into per-seller sub-orders, and sellers are paid out from a wallet. Payments go through Paystack and MTN Mobile Money.

## Repository layout

| Folder | What it is |
|--------|------------|
| [`backend/`](backend/) | REST API — Express + TypeScript, Prisma on PostgreSQL, Redis |
| [`frontend/`](frontend/) | Web app — Next.js (App Router), React, Tailwind, TanStack Query |

The two apps are installed and run separately; there is no root `package.json` script.

## Features

- Product browsing, categories, full-text search with trending searches, recommendations, flash sales, store directory
- Product reviews with photos, questions and answers, product comparison, wishlist and back-in-stock alerts
- Guest and signed-in cart, coupons, checkout with per-seller delivery fees by region and weight
- Email/password and Google sign-in; phone verification with a WhatsApp code
- Payment by mobile money (MTN, Telecel, AirtelTigo) or card through Paystack, or pay on delivery; refunds and returns
- Account data export and account deletion
- Seller onboarding (application → approval), seller dashboard, analytics, coupons, wallet and payouts
- Super admin panel with two-step verification: users, sellers, orders, products, coupons, disputes, reviews, announcements, audit logs, and settings for the platform's name, tagline and commission

## Getting started

Prerequisites: Node.js 20+ and PostgreSQL. Redis is optional: without it, the API caches in memory.

```bash
git clone https://github.com/yeboahsolomon/ecommerce-project.git
cd ecommerce-project

# 1. API (http://localhost:3001)
cd backend
npm install
cp .env.example .env          # then fill in DATABASE_URL, JWT_SECRET, etc.
npm run db:push
npm run db:seed               # optional sample data
ADMIN_SEED_EMAIL=you@example.com ADMIN_SEED_PASSWORD='a-long-password' npx tsx src/scripts/seedSuperAdmin.ts
npm run dev

# 2. Web app (http://localhost:3000) — in a second terminal
cd frontend
cp .env.example .env.local    # the defaults work for local development
npm install
npm run dev
```

Sign in to the admin panel at http://localhost:3000/admin/login with the super admin you created.

See [backend/README.md](backend/README.md) and [frontend/README.md](frontend/README.md) for configuration and details.

## Documentation

| Guide | For |
|-------|-----|
| [docs/architecture.md](docs/architecture.md) | Developers: how the apps talk, caching, sign-in, conventions, where things live |
| [docs/deployment.md](docs/deployment.md) | Whoever deploys: settings, first launch, updates, checks and common problems |
| [docs/admin-guide.md](docs/admin-guide.md) | The super admin: signing in, Settings, removing the sample data |
| [backend/README.md](backend/README.md) | The API: setup, scripts, endpoints |
| [frontend/README.md](frontend/README.md) | The web app: setup, settings, structure |

The API also serves interactive endpoint docs at `http://localhost:3001/api-docs`.

## License

MIT
