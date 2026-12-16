CREATE TABLE hiring_stages (
  id INTEGER PRIMARY KEY, name TEXT NOT NULL, position INTEGER NOT NULL,
  outcome TEXT NOT NULL DEFAULT 'open', stale_days INTEGER NOT NULL DEFAULT 7);
INSERT INTO hiring_stages (id, name, position, outcome, stale_days) VALUES
 (1,'Applied',1,'open',5),(2,'First call',2,'open',5),(3,'Skills and English test',3,'open',7),(4,'Client interview',4,'open',7),(5,'Offer',5,'open',5),(6,'Hired',6,'hired',0),(7,'Not now',7,'not now',0);
CREATE TABLE candidates (
  id INTEGER PRIMARY KEY, name TEXT NOT NULL, role TEXT NOT NULL, email TEXT, country TEXT, client_id INTEGER, source TEXT, owner TEXT, cv TEXT,
  english TEXT, test_result TEXT, stage_id INTEGER NOT NULL, asks_cents INTEGER, pay_cents INTEGER, expected_start TEXT,
  next_step TEXT, next_date TEXT, notes TEXT, lost_reason TEXT, person_id INTEGER, position INTEGER NOT NULL DEFAULT 0, stage_since TEXT);
CREATE TABLE candidate_notes (
  id INTEGER PRIMARY KEY, candidate_id INTEGER NOT NULL, kind TEXT NOT NULL DEFAULT 'note', body TEXT NOT NULL,
  at TEXT NOT NULL, author TEXT NOT NULL, email TEXT NOT NULL);
