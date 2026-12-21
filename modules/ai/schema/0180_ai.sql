-- Who may connect an AI assistant, which clients it may read, who accepted the terms, and every read it made.
CREATE TABLE ai_logins (id INTEGER PRIMARY KEY, user_id INTEGER NOT NULL UNIQUE, allowed TEXT NOT NULL DEFAULT 'no');
CREATE TABLE ai_clients (id INTEGER PRIMARY KEY, client_id INTEGER NOT NULL UNIQUE, allowed TEXT NOT NULL DEFAULT 'no', approved_on TEXT, proof TEXT);
-- By email and not by login: a login given to somebody else has to accept again.
CREATE TABLE ai_terms (email TEXT PRIMARY KEY COLLATE NOCASE, version INTEGER NOT NULL, at TEXT NOT NULL);
CREATE TABLE ai_log (
  id INTEGER PRIMARY KEY, at TEXT NOT NULL, email TEXT NOT NULL, app TEXT, tool TEXT NOT NULL, args TEXT,
  result TEXT NOT NULL, items INTEGER NOT NULL DEFAULT 0);
CREATE INDEX ai_log_at ON ai_log (at);
-- What each person used in a day (UTC, like Cloudflare's own daily limits), so a limit costs one small read.
CREATE TABLE ai_days (day TEXT NOT NULL, user_id INTEGER NOT NULL, calls INTEGER NOT NULL DEFAULT 0, rows_read INTEGER NOT NULL DEFAULT 0, PRIMARY KEY (day, user_id));
