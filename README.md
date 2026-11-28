# TRUCKhna — Algerian transport & delivery marketplace

A paid marketplace connecting cargo owners (customers) and truck owners (transport providers) across the 58 wilayas.
Arabic-first (RTL) with French; React + TypeScript + Tailwind frontend, Node/Express REST API, PostgreSQL.

```
backend/    Express 5 API (ESM JavaScript)
frontend/   React 19 + Vite 7 + Tailwind 4 + React Router 7 + Leaflet/OpenStreetMap
database/   schema.sql (tables, enums, constraints, indexes) + seed-base.sql (wilayas, starter plans, settings)
```

**Hosting:** see [DEPLOY.md](DEPLOY.md) for Railway (one service for API and website, plus PostgreSQL).

## Run locally

1. **Database.** In development this project uses a private Postgres 18 cluster in `.pgdata` on port **5434**:
   ```
   "C:\Program Files\PostgreSQL\18\bin\pg_ctl.exe" -D .pgdata -o "-p 5434" -l ..\truckhna-pg.log start
   ```
   (keep the log file outside `.pgdata`). Credentials are in `backend/.env` (gitignored).
2. **API:** `cd backend && npm install && npm run db:migrate && npm run db:create-admin && npm run dev` → http://localhost:4100
3. **Development sample data (optional, never in production):** `npm run db:seed:dev`. Sample users have `is_sample = true`,
   `@sample.truckhna.local` emails, and access granted as **admin grants** (no payment rows). Their credentials are written to `backend/.dev-accounts.txt`.
4. **Web:** `cd frontend && npm install && npm run dev` → http://localhost:5180 (proxies `/api` and `/uploads` to the API).

## Paid access model

- Every customer and provider needs an **active subscription**. The check runs **on the server for every protected request**
  (`requireSubscription`: `status = 'active' AND starts_at <= now() AND expires_at > now()`), so calling the API directly does not get around it (HTTP 402).
- Without a subscription, users can reach only the public pages, registration/login, plans, payment, their notifications, payment history and account settings.
  The public marketplace shows a **teaser** only (route, date, vehicle class; no names, contacts, photos or prices). An admin setting can turn it off.
- Listings whose owner's subscription has lapsed are hidden from the market until they renew.
- Plans (monthly/annual/anything else), prices, durations, target audience and promotional prices with end dates are **managed in the admin panel**. A payment stores a snapshot of the plan, so later price changes don't affect past payments.
- **Renewals stack**: paying before expiry adds the new period to the end of the current one.
- An hourly-ish job (every 10 min) marks lapsed subscriptions `expired`, sends the reminder N days before expiry (admin-configurable) and the expiry notice. Access control never depends on this job.

## Payments (no simulated confirmations)

Providers live in `backend/src/payments/`; register new ones in `payments/index.js`.

| Provider | Methods | How a payment becomes `paid` |
|---|---|---|
| **Chargily Pay V2** (`chargily.js`) | Edahabia, CIB | Signed `checkout.paid` webhook (HMAC-SHA256 of the raw body with the secret key, amount and currency must match, idempotent per event id), or a server-side pull of the checkout status from the Chargily API on the return page. Enabled only when `CHARGILY_SECRET_KEY` is set (`CHARGILY_MODE=test/live`). |
| **CCP / bank transfer** (`bank_transfer`) | CCP, BaridiMob, bank | The user uploads a receipt; an **admin confirms only after seeing the funds on the account statement**, and must write a verification note (`confirmed_by` is recorded). Account details are entered in the admin panel, never hard-coded. Disabled until an admin enables it. |

With no gateway key and transfers disabled, the subscribe page says no payment method is available. Nothing is ever marked paid without one of the confirmations above.
Admins can also grant complimentary access, recorded as `source = 'admin_grant'` (never as a payment).

To go live with Chargily: get a merchant account, set `CHARGILY_SECRET_KEY`, `CHARGILY_MODE=live`, and a public HTTPS `API_PUBLIC_URL` (the webhook URL is `${API_PUBLIC_URL}/api/payments/webhooks/chargily`).
A direct SATIM/CIB integration can be added as another provider with the same interface.

## Security

bcrypt (cost 12) password hashing · JWT in an httpOnly, SameSite=Strict cookie, plus a required `X-Requested-With` header on state-changing requests (CSRF) · token version bump revokes sessions on suspension or password change · role-based routers (customer / provider / admin) plus ownership checks on every resource · zod validation on all inputs, DB `CHECK`/FK constraints · parameterised SQL only (LIKE wildcards escaped) · Helmet with a strict CSP on the API · rate limits (global, auth, checkout, messages, reports) · uploads: JPEG/PNG/WebP only, 5 MB, magic-byte check, **re-encoded with sharp** (strips metadata and payloads) and stored under random names; payment receipts are never served statically (owner/admin endpoint only) · React escapes all rendered text.

## Tests

`cd backend && npm run test:journey` runs **44 end-to-end steps** against the real API and database. It starts the app in-process and a local mock of the Chargily API (test only), then covers:
registration → blocked before payment (incl. direct API calls) → forged/wrong-amount webhooks rejected → signed webhook activation and idempotent replay → listing creation with photo upload and moderation → provider CCP transfer → admin verification → trucks and offers → messaging incl. delivery info → assignment, delivery, review → expiry reminder → lapse cuts access immediately → expiry job → renewal via gateway pull → stacking → failed payment → plan price change → reports → suspension and session revocation → admin-only endpoints.
The test deletes all of its data before and after it runs.

## Configuration

`backend/.env`: `DATABASE_URL`, `JWT_SECRET` (≥32 chars), `APP_URL`, `API_PUBLIC_URL`, `CHARGILY_*`, `SMTP_*` (without SMTP, emails are logged to the console), `SEED_ADMIN_*`.
`frontend/.env.local` (optional): `VITE_MAP_TILE_URL`, `VITE_MAP_ATTRIBUTION` to switch away from the public OpenStreetMap tiles. Use your own tile provider in production, per the OSM tile usage policy.
