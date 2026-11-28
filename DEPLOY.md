# Deploying TRUCKhna on Railway

TRUCKhna runs as **one Railway service** (the API also serves the built website) plus **one PostgreSQL database**.
Railway pulls the code from your GitHub repo and redeploys on every `git push` to `main`.

What the repo already contains:

| File | Purpose |
|---|---|
| `package.json` (root) | `npm run build` installs both apps and builds the website; `npm start` migrates the DB, creates the admin if needed, starts the server |
| `railway.json` | Tells Railway to use those commands and to health-check `/api/health` |

## 1. Create the project

1. Go to https://railway.com → **New Project** → **Deploy from GitHub repo** → choose `ikramblm/truckhna-app`.
   (First time: allow Railway to access the repo.)
2. The first deploy will fail because the database and variables aren't there yet. That's expected.

## 2. Add the database

In the project: **+ Create** → **Database** → **PostgreSQL**. Wait until it shows as running.

## 3. Add a volume for uploaded photos and receipts

Railway's disk is wiped on every deploy, so uploads need a volume:
click the **truckhna-app** service → **Settings** → **Volumes** (or right-click the service → *Attach volume*) → mount path **`/data`**.

## 4. Set the variables

Click the **truckhna-app** service → **Variables** → **Raw Editor**, paste this, and fill in the three marked values:

```
NODE_ENV=production
DATABASE_URL=${{Postgres.DATABASE_URL}}
JWT_SECRET=<PASTE A LONG RANDOM SECRET — see below>
JWT_EXPIRES_IN=7d
APP_URL=https://${{RAILWAY_PUBLIC_DOMAIN}}
API_PUBLIC_URL=https://${{RAILWAY_PUBLIC_DOMAIN}}
UPLOAD_DIR=/data/uploads
SEED_ADMIN_EMAIL=<your admin email>
SEED_ADMIN_PASSWORD=<a strong password, at least 10 characters>
CHARGILY_MODE=test
CHARGILY_SECRET_KEY=
SMTP_HOST=
SMTP_PORT=587
SMTP_USER=
SMTP_PASS=
MAIL_FROM=TRUCKhna <no-reply@example.com>
```

- `${{Postgres.DATABASE_URL}}` and `${{RAILWAY_PUBLIC_DOMAIN}}` are Railway references: type them exactly like that.
  If your database service has another name than `Postgres`, use that name.
- Generate the `JWT_SECRET` on your PC in PowerShell:
  `[Convert]::ToBase64String((1..48 | ForEach-Object { Get-Random -Maximum 256 }))`
- The admin account is created on the first successful start. Changing `SEED_ADMIN_PASSWORD` later does **not** change it.
- Leave `CHARGILY_SECRET_KEY` and `SMTP_*` empty for now. Payments by CCP transfer can be switched on from the admin panel.

## 5. Get a public address

Service → **Settings** → **Networking** → **Generate Domain**. You get `https://<something>.up.railway.app`.
(A custom domain can be added in the same place later; then nothing else needs to change.)

## 6. Deploy

Service → **Deployments** → **Redeploy** (or push a commit). In the deploy logs you should see:

```
Applying schema.sql ...
Super admin created: <your admin email>
TRUCKhna API listening on http://localhost:8080 (production)
```

Open your Railway domain, sign in with the admin email and password, and go to `/admin`.

## 7. First things to do in the admin panel

- **الخطط والأسعار (Plans & prices):** set the real monthly/annual prices.
- **المحتوى والإعدادات (Content & settings):** turn on CCP/bank transfer with your real account details (or wait for Chargily), and fill in the contact email/phone shown in the footer.

## Later

- **Chargily (CIB / Edahabia):** set `CHARGILY_SECRET_KEY` and `CHARGILY_MODE=live`. In the Chargily dashboard, the webhook is
  `https://<your domain>/api/payments/webhooks/chargily` (the app also sends it with each checkout).
- **Emails:** fill `SMTP_HOST`, `SMTP_USER`, `SMTP_PASS`, `MAIL_FROM`.
- **Map tiles:** the public OpenStreetMap servers are for light use only. For real traffic, use a tile provider: set
  `VITE_MAP_TILE_URL` (and `VITE_MAP_ATTRIBUTION`) as Railway variables, and add its host to `CSP_EXTRA_IMG_SRC`, e.g. `https://tiles.example.com`.
- **Never** run `npm run db:seed:dev` against the Railway database: it loads development sample data.

## If a deploy fails

| Log message | Fix |
|---|---|
| `Missing required environment variable DATABASE_URL` / `JWT_SECRET` | Step 4 variables are missing or misspelled |
| `JWT_SECRET must be at least 32 characters` | Generate a longer secret |
| `ECONNREFUSED` / `getaddrinfo` for the database | Database not running, or the `${{...}}` reference names the wrong service |
| Health check failed | Open the deploy logs; the line just before usually names the problem |
| Photos disappear after a redeploy | The volume isn't mounted at `/data`, or `UPLOAD_DIR` isn't `/data/uploads` |
