CREATE TABLE stages (
  id INTEGER PRIMARY KEY, name TEXT NOT NULL, position INTEGER NOT NULL,
  outcome TEXT NOT NULL DEFAULT 'open', win_pct INTEGER NOT NULL DEFAULT 0, stale_days INTEGER NOT NULL DEFAULT 14);
INSERT INTO stages (id, name, position, outcome, win_pct, stale_days) VALUES
 (1,'Lead',1,'open',10,14),(2,'Call',2,'open',25,10),(3,'Proposal',3,'open',50,10),(4,'Agreement',4,'open',80,7),(5,'Won',5,'won',100,0),(6,'Lost',6,'lost',0,0);
CREATE TABLE deals (
  id INTEGER PRIMARY KEY, title TEXT NOT NULL, client_id INTEGER, contact TEXT, owner TEXT, kind TEXT NOT NULL DEFAULT 'new',
  stage_id INTEGER NOT NULL, amount_cents INTEGER, billing TEXT NOT NULL DEFAULT 'monthly', cost_cents INTEGER, expected_start TEXT, source TEXT,
  next_step TEXT, next_date TEXT, notes TEXT, lost_reason TEXT, position INTEGER NOT NULL DEFAULT 0, stage_since TEXT);
-- The trail of a deal or a client: notes people write, and moves the server writes.
CREATE TABLE notes (
  id INTEGER PRIMARY KEY, deal_id INTEGER, client_id INTEGER, kind TEXT NOT NULL DEFAULT 'note', body TEXT NOT NULL,
  at TEXT NOT NULL, author TEXT NOT NULL, email TEXT NOT NULL);
