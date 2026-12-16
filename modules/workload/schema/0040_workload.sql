CREATE TABLE workloads (
  id INTEGER PRIMARY KEY, engagement_id INTEGER NOT NULL, week_start TEXT NOT NULL, hours REAL, transactions INTEGER,
  bills INTEGER, invoices INTEGER, accounts INTEGER, properties INTEGER, extra TEXT, UNIQUE (engagement_id, week_start));
