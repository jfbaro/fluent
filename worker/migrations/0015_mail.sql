-- A lease includes time to recover from a lost Worker. No slot can be used by two deliveries.
CREATE TABLE mail_permits (slot INTEGER PRIMARY KEY, ready_at INTEGER NOT NULL DEFAULT 0, holder TEXT);
INSERT INTO mail_permits(slot) VALUES (1),(2),(3),(4),(5),(6),(7),(8);
CREATE TABLE mail_queue (
  id TEXT PRIMARY KEY,
  address_mac TEXT UNIQUE,
  envelope TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  due_at INTEGER NOT NULL,
  attempts INTEGER NOT NULL DEFAULT 0,
  plain INTEGER NOT NULL DEFAULT 0,
  lease TEXT,
  new_address INTEGER NOT NULL
);
CREATE INDEX mail_queue_by_due ON mail_queue(due_at, created_at);
CREATE INDEX mail_queue_by_created_at ON mail_queue(created_at);
CREATE INDEX mail_queue_by_lease ON mail_queue(lease);
CREATE INDEX mail_queue_by_new_address ON mail_queue(new_address,created_at);
CREATE TABLE mail_state (
  id INTEGER PRIMARY KEY CHECK (id=1),
  consumer TEXT,
  lease_until INTEGER NOT NULL DEFAULT 0,
  quota_until INTEGER NOT NULL DEFAULT 0,
  last_wait INTEGER NOT NULL DEFAULT 0,
  last_delivery INTEGER NOT NULL DEFAULT 0,
  slow_at INTEGER NOT NULL DEFAULT 0,
  busy_at INTEGER NOT NULL DEFAULT 0
);
INSERT INTO mail_state(id) VALUES (1);
