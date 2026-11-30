-- D1 schema. Mirrors spec/Collectibles.tla.
-- LEGAL_FIREWALL.md rule 2: no table stores ericbucks. tests/firewall.test.ts enforces it.

CREATE TABLE IF NOT EXISTS accounts (
  id          TEXT PRIMARY KEY,
  token_hash  TEXT NOT NULL UNIQUE,      -- sha256 of the bearer token; the token itself is never stored
  handle      TEXT NOT NULL UNIQUE COLLATE NOCASE,
  flagged     INTEGER NOT NULL DEFAULT 0, -- charged back an item already transferred
  credit_cents INTEGER NOT NULL DEFAULT 0 CHECK (credit_cents >= 0), -- promo store credit: cosmetics only, no cash value, not transferable
  created_at  INTEGER NOT NULL
);

-- One row per owned collectible. id = Stripe Checkout session id (purchases) or
-- "m:<account>:<design>" (milestones), so a redelivered webhook or a replayed run cannot mint twice.
CREATE TABLE IF NOT EXISTS instances (
  id          TEXT PRIMARY KEY,
  design      TEXT NOT NULL,
  owner       TEXT NOT NULL REFERENCES accounts(id),   -- single owner: one column, never a list
  buyer       TEXT REFERENCES accounts(id),            -- null for milestones
  source      TEXT NOT NULL CHECK (source IN ('purchase', 'milestone')),
  lock_until  INTEGER NOT NULL,                        -- ms epoch; purchase + 30 days
  created_at  INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS instances_owner ON instances(owner);

CREATE TABLE IF NOT EXISTS checkouts (
  session_id      TEXT PRIMARY KEY,
  account         TEXT NOT NULL REFERENCES accounts(id),
  design          TEXT NOT NULL,
  cents           INTEGER NOT NULL,
  payment_intent  TEXT,
  state           TEXT NOT NULL CHECK (state IN ('open', 'paid', 'refunded', 'disputed')),
  via             TEXT NOT NULL DEFAULT 'stripe' CHECK (via IN ('stripe', 'credit')),
  created_at      INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS checkouts_pi ON checkouts(payment_intent);

-- Append-only provenance. Public: anyone can read an item's history.
CREATE TABLE IF NOT EXISTS transfers (
  seq         INTEGER PRIMARY KEY AUTOINCREMENT,
  instance    TEXT NOT NULL,
  from_acct   TEXT NOT NULL,
  to_acct     TEXT NOT NULL,
  at          INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS transfers_instance ON transfers(instance);

-- Verified runs. The server replays `actions` from `seed`; the client's claimed score is ignored.
CREATE TABLE IF NOT EXISTS runs (
  id          TEXT PRIMARY KEY,
  account     TEXT REFERENCES accounts(id),
  seed        TEXT NOT NULL,
  hard        INTEGER NOT NULL,
  day         TEXT,                      -- set for daily runs only
  cleared     INTEGER NOT NULL,
  total       INTEGER NOT NULL,
  best        INTEGER NOT NULL,
  won         INTEGER NOT NULL,
  actions     TEXT NOT NULL,
  created_at  INTEGER NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS runs_daily_once ON runs(account, day, hard) WHERE day IS NOT NULL;
CREATE INDEX IF NOT EXISTS runs_board ON runs(day, hard, cleared DESC, total DESC);

-- Promo codes grant store credit for cosmetics. Created by Eric with scripts/promo.sh; no API route creates them.
CREATE TABLE IF NOT EXISTS promo_codes (
  code_hash   TEXT PRIMARY KEY,           -- sha256 of the upper-cased code
  cents       INTEGER NOT NULL CHECK (cents > 0),
  max_uses    INTEGER NOT NULL,
  uses        INTEGER NOT NULL DEFAULT 0,
  expires_at  INTEGER,
  note        TEXT
);
CREATE TABLE IF NOT EXISTS promo_redemptions (
  code_hash   TEXT NOT NULL,
  account     TEXT NOT NULL REFERENCES accounts(id),
  at          INTEGER NOT NULL,
  PRIMARY KEY (code_hash, account)       -- once per account per code
);
