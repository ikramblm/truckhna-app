-- TRUCKhna — PostgreSQL schema
-- Apply with: npm run db:migrate (backend). Idempotent only on a fresh database.

CREATE EXTENSION IF NOT EXISTS pgcrypto;
CREATE EXTENSION IF NOT EXISTS citext;

-- ───────────── Enums ─────────────
CREATE TYPE user_role           AS ENUM ('customer', 'provider', 'admin');
CREATE TYPE account_status      AS ENUM ('active', 'suspended');
CREATE TYPE plan_audience       AS ENUM ('customer', 'provider', 'all');
CREATE TYPE subscription_status AS ENUM ('active', 'expired', 'cancelled');
CREATE TYPE subscription_source AS ENUM ('payment', 'admin_grant');
CREATE TYPE payment_status      AS ENUM ('pending', 'awaiting_review', 'paid', 'failed', 'cancelled', 'expired', 'rejected');
CREATE TYPE moderation_status   AS ENUM ('pending', 'approved', 'rejected');
CREATE TYPE cargo_status        AS ENUM ('open', 'assigned', 'in_transit', 'delivered', 'cancelled');
CREATE TYPE offer_status        AS ENUM ('active', 'booked', 'expired', 'cancelled');
CREATE TYPE report_status       AS ENUM ('open', 'in_review', 'resolved', 'dismissed');
CREATE TYPE report_target       AS ENUM ('user', 'cargo_request', 'truck_offer', 'message');
CREATE TYPE message_kind        AS ENUM ('text', 'delivery_info');
CREATE TYPE vehicle_type        AS ENUM ('van', 'light_truck', 'medium_truck', 'heavy_truck', 'semi_trailer', 'flatbed', 'refrigerated', 'tanker', 'tipper', 'car_carrier');
CREATE TYPE cargo_type          AS ENUM ('general', 'food', 'refrigerated', 'construction', 'furniture', 'agricultural', 'livestock', 'industrial', 'vehicles', 'liquids', 'hazardous', 'other');

-- ───────────── Reference data ─────────────
CREATE TABLE wilayas (
  code     SMALLINT PRIMARY KEY CHECK (code BETWEEN 1 AND 58),
  name_ar  TEXT NOT NULL,
  name_fr  TEXT NOT NULL,
  lat      NUMERIC(9,6) NOT NULL,
  lng      NUMERIC(9,6) NOT NULL
);

-- ───────────── Users & profiles ─────────────
CREATE TABLE users (
  id             UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  email          CITEXT NOT NULL UNIQUE CHECK (length(email) BETWEEN 5 AND 254),
  phone          TEXT UNIQUE CHECK (phone ~ '^0[5-7][0-9]{8}$'),
  password_hash  TEXT NOT NULL,
  role           user_role NOT NULL,
  status         account_status NOT NULL DEFAULT 'active',
  suspended_reason TEXT,
  token_version  INTEGER NOT NULL DEFAULT 0,      -- bump to revoke all sessions
  is_sample      BOOLEAN NOT NULL DEFAULT FALSE,  -- development sample data marker
  last_login_at  TIMESTAMPTZ,
  created_at     TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at     TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX users_role_idx ON users(role);
CREATE INDEX users_created_idx ON users(created_at DESC);

CREATE TABLE user_profiles (
  user_id      UUID PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  full_name    TEXT NOT NULL CHECK (length(full_name) BETWEEN 2 AND 120),
  avatar_path  TEXT,
  wilaya_code  SMALLINT REFERENCES wilayas(code),
  address      TEXT CHECK (length(address) <= 300),
  bio          TEXT CHECK (length(bio) <= 1000),
  language     TEXT NOT NULL DEFAULT 'ar' CHECK (language IN ('ar', 'fr')),
  email_notifications BOOLEAN NOT NULL DEFAULT TRUE,
  updated_at   TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE customers (
  user_id       UUID PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  customer_type TEXT NOT NULL DEFAULT 'individual' CHECK (customer_type IN ('individual', 'business')),
  company_name  TEXT CHECK (length(company_name) <= 160),
  tax_id        TEXT CHECK (length(tax_id) <= 40)
);

CREATE TABLE transport_providers (
  user_id          UUID PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  business_name    TEXT CHECK (length(business_name) <= 160),
  license_number   TEXT CHECK (length(license_number) <= 60),
  years_experience SMALLINT CHECK (years_experience BETWEEN 0 AND 70),
  service_wilayas  SMALLINT[] NOT NULL DEFAULT '{}',
  is_verified      BOOLEAN NOT NULL DEFAULT FALSE,
  rating_avg       NUMERIC(3,2) NOT NULL DEFAULT 0,
  rating_count     INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE admin_accounts (
  user_id     UUID PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  title       TEXT,
  is_super    BOOLEAN NOT NULL DEFAULT FALSE,
  created_by  UUID REFERENCES users(id),
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- ───────────── Vehicles ─────────────
CREATE TABLE vehicles (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  provider_id   UUID NOT NULL REFERENCES transport_providers(user_id) ON DELETE CASCADE,
  vehicle_type  vehicle_type NOT NULL,
  brand         TEXT CHECK (length(brand) <= 60),
  model         TEXT CHECK (length(model) <= 60),
  year          SMALLINT CHECK (year BETWEEN 1960 AND 2100),
  plate_number  TEXT CHECK (length(plate_number) <= 20),
  capacity_kg   INTEGER NOT NULL CHECK (capacity_kg BETWEEN 50 AND 100000),
  volume_m3     NUMERIC(6,2) CHECK (volume_m3 > 0 AND volume_m3 <= 500),
  has_refrigeration BOOLEAN NOT NULL DEFAULT FALSE,
  is_active     BOOLEAN NOT NULL DEFAULT TRUE,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX vehicles_provider_idx ON vehicles(provider_id);

CREATE TABLE vehicle_photos (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  vehicle_id  UUID NOT NULL REFERENCES vehicles(id) ON DELETE CASCADE,
  path        TEXT NOT NULL,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX vehicle_photos_vehicle_idx ON vehicle_photos(vehicle_id);

-- ───────────── Cargo requests ─────────────
CREATE TABLE cargo_requests (
  id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  customer_id      UUID NOT NULL REFERENCES customers(user_id) ON DELETE CASCADE,
  title            TEXT NOT NULL CHECK (length(title) BETWEEN 3 AND 140),
  description      TEXT CHECK (length(description) <= 2000),
  cargo_type       cargo_type NOT NULL,
  weight_kg        INTEGER NOT NULL CHECK (weight_kg BETWEEN 1 AND 100000),
  length_m         NUMERIC(5,2) CHECK (length_m > 0 AND length_m <= 30),
  width_m          NUMERIC(5,2) CHECK (width_m > 0 AND width_m <= 5),
  height_m         NUMERIC(5,2) CHECK (height_m > 0 AND height_m <= 5),
  pickup_wilaya    SMALLINT NOT NULL REFERENCES wilayas(code),
  pickup_address   TEXT CHECK (length(pickup_address) <= 300),
  pickup_lat       NUMERIC(9,6) CHECK (pickup_lat BETWEEN 18 AND 38),
  pickup_lng       NUMERIC(9,6) CHECK (pickup_lng BETWEEN -9 AND 12),
  dropoff_wilaya   SMALLINT NOT NULL REFERENCES wilayas(code),
  dropoff_address  TEXT CHECK (length(dropoff_address) <= 300),
  dropoff_lat      NUMERIC(9,6) CHECK (dropoff_lat BETWEEN 18 AND 38),
  dropoff_lng      NUMERIC(9,6) CHECK (dropoff_lng BETWEEN -9 AND 12),
  pickup_date      DATE NOT NULL,
  flexible_date    BOOLEAN NOT NULL DEFAULT FALSE,
  budget_dzd       INTEGER CHECK (budget_dzd BETWEEN 0 AND 100000000),
  vehicle_type     vehicle_type,
  status           cargo_status NOT NULL DEFAULT 'open',
  moderation       moderation_status NOT NULL DEFAULT 'pending',
  moderation_note  TEXT,
  assigned_provider_id UUID REFERENCES transport_providers(user_id) ON DELETE RESTRICT,  -- keep delivery history intact
  delivered_at     TIMESTAMPTZ,
  created_at       TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at       TIMESTAMPTZ NOT NULL DEFAULT now(),
  CHECK (status IN ('open', 'cancelled') OR assigned_provider_id IS NOT NULL)
);
CREATE INDEX cargo_market_idx  ON cargo_requests(moderation, status, pickup_date);
CREATE INDEX cargo_route_idx   ON cargo_requests(pickup_wilaya, dropoff_wilaya);
CREATE INDEX cargo_customer_idx ON cargo_requests(customer_id, created_at DESC);
CREATE INDEX cargo_assigned_idx ON cargo_requests(assigned_provider_id) WHERE assigned_provider_id IS NOT NULL;

CREATE TABLE cargo_photos (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  cargo_id    UUID NOT NULL REFERENCES cargo_requests(id) ON DELETE CASCADE,
  path        TEXT NOT NULL,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX cargo_photos_cargo_idx ON cargo_photos(cargo_id);

-- ───────────── Truck offers ─────────────
CREATE TABLE truck_offers (
  id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  provider_id      UUID NOT NULL REFERENCES transport_providers(user_id) ON DELETE CASCADE,
  vehicle_id       UUID NOT NULL REFERENCES vehicles(id) ON DELETE CASCADE,
  title            TEXT NOT NULL CHECK (length(title) BETWEEN 3 AND 140),
  description      TEXT CHECK (length(description) <= 2000),
  from_wilaya      SMALLINT NOT NULL REFERENCES wilayas(code),
  to_wilaya        SMALLINT REFERENCES wilayas(code),        -- NULL = anywhere
  via_wilayas      SMALLINT[] NOT NULL DEFAULT '{}',
  available_from   DATE NOT NULL,
  available_to     DATE NOT NULL,
  available_capacity_kg INTEGER NOT NULL CHECK (available_capacity_kg BETWEEN 50 AND 100000),
  price_dzd        INTEGER CHECK (price_dzd BETWEEN 0 AND 100000000),
  price_unit       TEXT NOT NULL DEFAULT 'trip' CHECK (price_unit IN ('trip', 'km', 'ton', 'negotiable')),
  accepted_cargo   cargo_type[] NOT NULL DEFAULT '{}',
  status           offer_status NOT NULL DEFAULT 'active',
  moderation       moderation_status NOT NULL DEFAULT 'pending',
  moderation_note  TEXT,
  created_at       TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at       TIMESTAMPTZ NOT NULL DEFAULT now(),
  CHECK (available_to >= available_from)
);
CREATE INDEX offers_market_idx   ON truck_offers(moderation, status, available_from);
CREATE INDEX offers_route_idx    ON truck_offers(from_wilaya, to_wilaya);
CREATE INDEX offers_provider_idx ON truck_offers(provider_id, created_at DESC);

-- ───────────── Subscriptions & payments ─────────────
CREATE TABLE subscription_plans (
  id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  code             TEXT NOT NULL UNIQUE CHECK (code ~ '^[a-z0-9_-]{2,40}$'),
  name_ar          TEXT NOT NULL,
  name_fr          TEXT NOT NULL,
  description_ar   TEXT,
  description_fr   TEXT,
  audience         plan_audience NOT NULL DEFAULT 'all',
  price_dzd        INTEGER NOT NULL CHECK (price_dzd >= 50),
  duration_days    INTEGER NOT NULL CHECK (duration_days BETWEEN 1 AND 1100),
  promo_price_dzd  INTEGER CHECK (promo_price_dzd >= 50),
  promo_label_ar   TEXT,
  promo_label_fr   TEXT,
  promo_ends_at    TIMESTAMPTZ,
  features_ar      TEXT[] NOT NULL DEFAULT '{}',
  features_fr      TEXT[] NOT NULL DEFAULT '{}',
  is_active        BOOLEAN NOT NULL DEFAULT TRUE,
  is_featured      BOOLEAN NOT NULL DEFAULT FALSE,
  sort_order       INTEGER NOT NULL DEFAULT 0,
  created_at       TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at       TIMESTAMPTZ NOT NULL DEFAULT now(),
  CHECK (promo_price_dzd IS NULL OR promo_price_dzd < price_dzd)
);

CREATE TABLE payments (
  id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id           UUID NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  plan_id           UUID NOT NULL REFERENCES subscription_plans(id) ON DELETE RESTRICT,
  provider          TEXT NOT NULL CHECK (provider IN ('chargily', 'bank_transfer')),
  method            TEXT CHECK (method IN ('cib', 'edahabia', 'ccp', 'baridimob', 'bank')),
  amount_dzd        INTEGER NOT NULL CHECK (amount_dzd >= 50),
  currency          TEXT NOT NULL DEFAULT 'DZD' CHECK (currency = 'DZD'),
  status            payment_status NOT NULL DEFAULT 'pending',
  provider_ref      TEXT,                   -- checkout id at the gateway
  checkout_url      TEXT,
  transfer_reference TEXT,                  -- user-declared reference for bank transfers
  receipt_path      TEXT,
  plan_snapshot     JSONB NOT NULL,         -- plan name/duration/price at purchase time
  confirmed_at      TIMESTAMPTZ,
  confirmed_by      UUID REFERENCES users(id),   -- admin who verified a bank transfer
  review_note       TEXT,
  created_at        TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at        TIMESTAMPTZ NOT NULL DEFAULT now(),
  CHECK (status <> 'paid' OR confirmed_at IS NOT NULL)
);
CREATE UNIQUE INDEX payments_provider_ref_uq ON payments(provider, provider_ref) WHERE provider_ref IS NOT NULL;
CREATE INDEX payments_user_idx   ON payments(user_id, created_at DESC);
CREATE INDEX payments_status_idx ON payments(status, created_at DESC);

-- Raw gateway webhook log (idempotency + audit)
CREATE TABLE payment_events (
  id            BIGSERIAL PRIMARY KEY,
  provider      TEXT NOT NULL,
  event_id      TEXT NOT NULL,
  event_type    TEXT NOT NULL,
  payment_id    UUID REFERENCES payments(id),
  signature_ok  BOOLEAN NOT NULL,
  payload       JSONB NOT NULL,
  received_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (provider, event_id)
);

CREATE TABLE subscriptions (
  id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id      UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  plan_id      UUID REFERENCES subscription_plans(id) ON DELETE SET NULL,
  payment_id   UUID UNIQUE REFERENCES payments(id),
  source       subscription_source NOT NULL,
  status       subscription_status NOT NULL DEFAULT 'active',
  starts_at    TIMESTAMPTZ NOT NULL,
  expires_at   TIMESTAMPTZ NOT NULL,
  reminder_sent BOOLEAN NOT NULL DEFAULT FALSE,
  granted_by   UUID REFERENCES users(id),
  note         TEXT,
  created_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
  CHECK (expires_at > starts_at),
  CHECK (source <> 'payment' OR payment_id IS NOT NULL)
);
CREATE INDEX subscriptions_user_idx   ON subscriptions(user_id, expires_at DESC);
CREATE INDEX subscriptions_status_idx ON subscriptions(status, expires_at);

-- ───────────── Messaging ─────────────
CREATE TABLE conversations (
  id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  customer_id      UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  provider_id      UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  cargo_request_id UUID REFERENCES cargo_requests(id) ON DELETE SET NULL,
  truck_offer_id   UUID REFERENCES truck_offers(id) ON DELETE SET NULL,
  last_message_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  created_at       TIMESTAMPTZ NOT NULL DEFAULT now(),
  CHECK (customer_id <> provider_id)
);
CREATE UNIQUE INDEX conversations_pair_uq ON conversations(customer_id, provider_id);
CREATE INDEX conversations_provider_idx ON conversations(provider_id, last_message_at DESC);
CREATE INDEX conversations_customer_idx ON conversations(customer_id, last_message_at DESC);

CREATE TABLE messages (
  id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  conversation_id  UUID NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,
  sender_id        UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  kind             message_kind NOT NULL DEFAULT 'text',
  body             TEXT NOT NULL CHECK (length(body) BETWEEN 1 AND 4000),
  meta             JSONB,
  read_at          TIMESTAMPTZ,
  created_at       TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX messages_conv_idx ON messages(conversation_id, created_at);
CREATE INDEX messages_unread_idx ON messages(conversation_id) WHERE read_at IS NULL;

CREATE TABLE notifications (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id     UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  type        TEXT NOT NULL,
  title       TEXT NOT NULL,
  body        TEXT,
  link        TEXT,
  read_at     TIMESTAMPTZ,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX notifications_user_idx ON notifications(user_id, created_at DESC);

-- ───────────── Favorites, reviews, reports ─────────────
CREATE TABLE favorites (
  customer_id UUID NOT NULL REFERENCES customers(user_id) ON DELETE CASCADE,
  provider_id UUID NOT NULL REFERENCES transport_providers(user_id) ON DELETE CASCADE,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (customer_id, provider_id)
);

CREATE TABLE reviews (
  id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  cargo_id     UUID NOT NULL UNIQUE REFERENCES cargo_requests(id) ON DELETE CASCADE,
  customer_id  UUID NOT NULL REFERENCES customers(user_id) ON DELETE CASCADE,
  provider_id  UUID NOT NULL REFERENCES transport_providers(user_id) ON DELETE CASCADE,
  rating       SMALLINT NOT NULL CHECK (rating BETWEEN 1 AND 5),
  comment      TEXT CHECK (length(comment) <= 1000),
  created_at   TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX reviews_provider_idx ON reviews(provider_id, created_at DESC);

CREATE TABLE reports (
  id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  reporter_id  UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  target_type  report_target NOT NULL,
  target_id    UUID NOT NULL,
  reason       TEXT NOT NULL CHECK (length(reason) BETWEEN 3 AND 80),
  details      TEXT CHECK (length(details) <= 2000),
  status       report_status NOT NULL DEFAULT 'open',
  admin_note   TEXT,
  handled_by   UUID REFERENCES users(id),
  created_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at   TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX reports_status_idx ON reports(status, created_at DESC);

-- ───────────── Platform settings, content, activity ─────────────
CREATE TABLE platform_settings (
  key        TEXT PRIMARY KEY,
  value      JSONB NOT NULL,
  updated_by UUID REFERENCES users(id),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE site_content (
  key        TEXT PRIMARY KEY CHECK (key ~ '^[a-z0-9_.-]{2,60}$'),
  value_ar   TEXT NOT NULL DEFAULT '',
  value_fr   TEXT NOT NULL DEFAULT '',
  updated_by UUID REFERENCES users(id),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE activity_log (
  id          BIGSERIAL PRIMARY KEY,
  actor_id    UUID REFERENCES users(id) ON DELETE SET NULL,
  action      TEXT NOT NULL,
  entity_type TEXT,
  entity_id   TEXT,
  details     JSONB,
  ip          TEXT,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX activity_created_idx ON activity_log(created_at DESC);

-- updated_at triggers
CREATE OR REPLACE FUNCTION touch_updated_at() RETURNS trigger AS $$
BEGIN NEW.updated_at = now(); RETURN NEW; END $$ LANGUAGE plpgsql;

CREATE TRIGGER users_touch    BEFORE UPDATE ON users              FOR EACH ROW EXECUTE FUNCTION touch_updated_at();
CREATE TRIGGER cargo_touch    BEFORE UPDATE ON cargo_requests     FOR EACH ROW EXECUTE FUNCTION touch_updated_at();
CREATE TRIGGER offers_touch   BEFORE UPDATE ON truck_offers       FOR EACH ROW EXECUTE FUNCTION touch_updated_at();
CREATE TRIGGER plans_touch    BEFORE UPDATE ON subscription_plans FOR EACH ROW EXECUTE FUNCTION touch_updated_at();
CREATE TRIGGER payments_touch BEFORE UPDATE ON payments           FOR EACH ROW EXECUTE FUNCTION touch_updated_at();
CREATE TRIGGER reports_touch  BEFORE UPDATE ON reports            FOR EACH ROW EXECUTE FUNCTION touch_updated_at();
