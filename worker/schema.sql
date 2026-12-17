-- Atomic inventory tracking for self-fulfilled items (OG RUN shirts, future patches, etc.)
CREATE TABLE IF NOT EXISTS inventory (
  sku TEXT PRIMARY KEY,
  label TEXT NOT NULL,
  stock INTEGER NOT NULL CHECK (stock >= 0),
  updated_at INTEGER NOT NULL DEFAULT (unixepoch())
);

-- Webhook idempotency table so Stripe retries never double-submit Printful orders or double-decrement stock
CREATE TABLE IF NOT EXISTS processed_sessions (
  session_id TEXT PRIMARY KEY,
  status TEXT NOT NULL,
  printful_order_id TEXT,
  customer_email TEXT,
  created_at INTEGER NOT NULL DEFAULT (unixepoch())
);

-- Deduplicate Printful shipping notification emails per (order, tracking number)
CREATE TABLE IF NOT EXISTS shipped_notifications (
  dedup_key TEXT PRIMARY KEY,
  printful_order_id TEXT NOT NULL,
  created_at INTEGER NOT NULL DEFAULT (unixepoch())
);

-- Seed initial self-fulfilled stock (uses INSERT OR IGNORE so re-running schema is safe)
INSERT OR IGNORE INTO inventory (sku, label, stock)
VALUES ('find-your-own-line::og-run::l', 'find your own line // og run (L)', 9);
