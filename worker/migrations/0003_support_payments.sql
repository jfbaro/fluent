-- Tips and other payments reported by the Ko-fi webhook (docs/decisions/0013).
-- One row per Ko-fi message; Ko-fi retries with the same message_id, so inserts are idempotent.
-- Kept: what the admin needs to thank and count supporters. Never kept: email or shipping details.
-- `message` is stored only when the supporter made it public.
CREATE TABLE support_payments (
  message_id TEXT PRIMARY KEY,
  transaction_id TEXT NOT NULL,
  type TEXT NOT NULL CHECK (type IN ('Donation', 'Subscription', 'Shop Order', 'Commission')),
  from_name TEXT NOT NULL,
  message TEXT,
  amount TEXT NOT NULL,
  currency TEXT NOT NULL,
  tier_name TEXT,
  is_first_subscription_payment INTEGER NOT NULL DEFAULT 0,
  paid_at INTEGER NOT NULL,
  received_at INTEGER NOT NULL
);
CREATE INDEX support_payments_by_paid_at ON support_payments (paid_at);
