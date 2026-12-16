CREATE TABLE engagements (
  id INTEGER PRIMARY KEY, client_id INTEGER NOT NULL, role TEXT NOT NULL, agreement_no TEXT, entity TEXT,
  fee_cents INTEGER NOT NULL DEFAULT 0, hours_week REAL, start_date TEXT NOT NULL, end_date TEXT,
  term_months INTEGER NOT NULL DEFAULT 12, notice_days INTEGER NOT NULL DEFAULT 60, scope TEXT, scope_triggers TEXT);
CREATE TABLE assignments (
  id INTEGER PRIMARY KEY, engagement_id INTEGER NOT NULL, person_id INTEGER NOT NULL,
  start_date TEXT NOT NULL, end_date TEXT, notes TEXT);
CREATE TABLE worklogs (
  id INTEGER PRIMARY KEY, assignment_id INTEGER NOT NULL, date TEXT NOT NULL,
  days REAL NOT NULL DEFAULT 1, note TEXT, UNIQUE (assignment_id, date));
