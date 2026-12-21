-- People outside the business who may read their own dashboard. Each belongs to one client or partner, and gets in only while that one is open.
CREATE TABLE portal_logins (
  id INTEGER PRIMARY KEY, client_id INTEGER NOT NULL REFERENCES clients(id), name TEXT NOT NULL, email TEXT NOT NULL UNIQUE COLLATE NOCASE, last_seen TEXT);
CREATE TABLE portal_open (client_id INTEGER PRIMARY KEY REFERENCES clients(id) ON DELETE CASCADE, at TEXT NOT NULL, author TEXT NOT NULL);
-- What an owner confirmed by hand before opening it (modules/portal/rules.js).
CREATE TABLE portal_checks (
  client_id INTEGER NOT NULL REFERENCES clients(id) ON DELETE CASCADE, item TEXT NOT NULL, at TEXT NOT NULL, author TEXT NOT NULL, PRIMARY KEY (client_id, item));
