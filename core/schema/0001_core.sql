-- Links between tables are checked in code (core/server/records.js), so any module can be left out.
CREATE TABLE people (
  id INTEGER PRIMARY KEY, name TEXT NOT NULL, email TEXT, country TEXT,
  status TEXT NOT NULL DEFAULT 'active', billing_name TEXT, notes TEXT);
CREATE TABLE users (
  id INTEGER PRIMARY KEY, email TEXT NOT NULL UNIQUE COLLATE NOCASE, name TEXT NOT NULL,
  role TEXT NOT NULL CHECK (role IN ('owner','lead','assistant','member')),
  person_id INTEGER, active INTEGER NOT NULL DEFAULT 1);
CREATE TABLE clients (
  id INTEGER PRIMARY KEY, name TEXT NOT NULL, legal_name TEXT, billing_name TEXT,
  status TEXT NOT NULL DEFAULT 'active', contacts TEXT, systems TEXT, notes TEXT,
  source TEXT, external_id TEXT, UNIQUE (source, external_id));
CREATE TABLE settings (key TEXT PRIMARY KEY, value TEXT NOT NULL);
CREATE TABLE audit (
  id INTEGER PRIMARY KEY, at TEXT NOT NULL DEFAULT (datetime('now')), email TEXT NOT NULL,
  action TEXT NOT NULL, entity TEXT NOT NULL, row_id INTEGER, before TEXT, after TEXT);
-- One row per outside system: where its sync is and how the last one went.
CREATE TABLE connections (
  name TEXT PRIMARY KEY, state TEXT, started_at TEXT, finished_at TEXT, message TEXT, saved INTEGER NOT NULL DEFAULT 0);
-- Documents we could not place (no exchange rate, odd totals). Kept and retried, never guessed.
CREATE TABLE held (
  source TEXT NOT NULL, kind TEXT NOT NULL, external_id TEXT NOT NULL, reason TEXT NOT NULL, item TEXT NOT NULL,
  PRIMARY KEY (source, kind, external_id));
