CREATE TABLE engagements (
  id INTEGER PRIMARY KEY, client_id INTEGER NOT NULL, role TEXT NOT NULL, agreement_no TEXT, entity TEXT,
  billing TEXT NOT NULL DEFAULT 'fixed', fee_cents INTEGER NOT NULL DEFAULT 0, rate_cents INTEGER, hours_week REAL, start_date TEXT NOT NULL, end_date TEXT,
  term_months INTEGER NOT NULL DEFAULT 12, notice_days INTEGER NOT NULL DEFAULT 60, scope TEXT, scope_triggers TEXT);
CREATE TABLE assignments (
  id INTEGER PRIMARY KEY, engagement_id INTEGER NOT NULL, person_id INTEGER NOT NULL,
  start_date TEXT NOT NULL, end_date TEXT, hours_week REAL, notes TEXT);
CREATE TABLE worklogs (
  id INTEGER PRIMARY KEY, assignment_id INTEGER NOT NULL, date TEXT NOT NULL,
  days REAL NOT NULL DEFAULT 1, hours REAL, note TEXT, source TEXT, external_id TEXT,
  UNIQUE (assignment_id, date), UNIQUE (source, external_id));
-- What each person earns. Owners only. basis: 'fixed' (a month) or 'by the hour'. engagement_id empty: all their work.
CREATE TABLE pay_terms (
  id INTEGER PRIMARY KEY, person_id INTEGER NOT NULL, basis TEXT NOT NULL DEFAULT 'fixed', amount_cents INTEGER NOT NULL,
  hours_month REAL, engagement_id INTEGER, start_date TEXT NOT NULL, end_date TEXT,
  pay_day INTEGER, pay_month TEXT NOT NULL DEFAULT 'same month', notes TEXT);
