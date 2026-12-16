-- Money is whole cents of the hub's currency. original_cents + currency keep what the document said.
-- source + external_id: where a synced document came from. Both empty for what people type here.
CREATE TABLE invoices (
  id INTEGER PRIMARY KEY, client_id INTEGER NOT NULL, engagement_id INTEGER, period TEXT NOT NULL, number TEXT,
  amount_cents INTEGER NOT NULL, issue_date TEXT, due_date TEXT, paid_date TEXT,
  status TEXT NOT NULL DEFAULT 'draft', notes TEXT, original_cents INTEGER, currency TEXT,
  source TEXT, external_id TEXT, UNIQUE (source, external_id));
-- Owners only from here on
CREATE TABLE costs (
  id INTEGER PRIMARY KEY, month TEXT NOT NULL, label TEXT NOT NULL, category TEXT, vendor TEXT,
  person_id INTEGER, client_id INTEGER, kind TEXT NOT NULL DEFAULT 'direct cost', amount_cents INTEGER NOT NULL,
  due_date TEXT, paid_date TEXT, status TEXT NOT NULL DEFAULT 'paid', notes TEXT, original_cents INTEGER, currency TEXT,
  source TEXT, external_id TEXT, UNIQUE (source, external_id));
CREATE TABLE payments (
  id INTEGER PRIMARY KEY, direction TEXT NOT NULL, date TEXT NOT NULL, amount_cents INTEGER NOT NULL,
  invoice_id INTEGER, cost_id INTEGER, label TEXT, account TEXT, original_cents INTEGER, currency TEXT,
  source TEXT, external_id TEXT, UNIQUE (source, external_id));
CREATE TABLE plan_items (
  id INTEGER PRIMARY KEY, label TEXT NOT NULL, kind TEXT NOT NULL, category TEXT, person_id INTEGER, client_id INTEGER,
  amount_cents INTEGER NOT NULL, every TEXT NOT NULL DEFAULT 'month', start_month TEXT NOT NULL, end_month TEXT,
  pay_day INTEGER, pay_month TEXT NOT NULL DEFAULT 'same month', notes TEXT);
-- A plan locked on a date. It never changes, so what happens later has something to be compared with.
CREATE TABLE plans (id INTEGER PRIMARY KEY, name TEXT NOT NULL, start_month TEXT NOT NULL, locked_at TEXT NOT NULL, locked_by TEXT NOT NULL, body TEXT NOT NULL);
CREATE TABLE month_notes (id INTEGER PRIMARY KEY, month TEXT NOT NULL, line TEXT NOT NULL, body TEXT NOT NULL, UNIQUE (month, line));
CREATE TABLE balances (
  id INTEGER PRIMARY KEY, account TEXT NOT NULL, date TEXT NOT NULL, amount_cents INTEGER NOT NULL,
  original_cents INTEGER, currency TEXT, source TEXT, external_id TEXT, UNIQUE (source, external_id));
CREATE TABLE rates (id INTEGER PRIMARY KEY, month TEXT NOT NULL, currency TEXT NOT NULL, per_unit REAL NOT NULL, UNIQUE (month, currency));
-- How each category of the billing system counts here.
CREATE TABLE categories (id INTEGER PRIMARY KEY, name TEXT NOT NULL UNIQUE COLLATE NOCASE, kind TEXT NOT NULL);
