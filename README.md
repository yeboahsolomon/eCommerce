# GhanaMarket

A multi-vendor e-commerce marketplace for Ghana. Buyers shop across many sellers in one cart; each order is split into per-seller sub-orders, and sellers are paid out from a wallet. Payments go through Paystack and MTN Mobile Money.

## Repository layout

| Folder | What it is |
|--------|------------|
| [`backend/`](backend/) | REST API — Express + TypeScript, Prisma on PostgreSQL, Redis |
| [`frontend/`](frontend/) | Web app — Next.js (App Router), React, Tailwind, TanStack Query |

The two apps are installed and run separately; there is no root `package.json` script.

## Features

- Product browsing, categories, full-text search, recommendations, flash sales
- Guest and signed-in cart, checkout with per-seller delivery fees by region and weight
- Email/password and Google sign-in; phone verification with a WhatsApp code
- Paystack and MTN MoMo payments, refunds, Paystack webhooks
- Seller onboarding (application → approval), seller dashboard, analytics, wallet and payouts
- Superadmin panel: users, sellers, orders, products, coupons, disputes, announcements, audit logs

## Getting started

Prerequisites: Node.js 20+, PostgreSQL, Redis.

```bash
git clone https://github.com/yeboahsolomon/ecommerce-project.git
cd ecommerce-project

# 1. API (http://localhost:3001)
cd backend
npm install
cp .env.example .env          # then fill in DATABASE_URL, JWT_SECRET, etc.
npm run db:push
npm run db:seed               # optional sample data
npm run dev

# 2. Web app (http://localhost:3000) — in a second terminal
cd frontend
npm install
npm run dev
```

See [backend/README.md](backend/README.md) and [frontend/README.md](frontend/README.md) for configuration and details.

## License

MIT
