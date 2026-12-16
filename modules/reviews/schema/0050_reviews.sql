CREATE TABLE reviews (
  id INTEGER PRIMARY KEY, client_id INTEGER NOT NULL, kind TEXT NOT NULL DEFAULT 'quarterly', due_date TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'planned', outcome TEXT, summary TEXT);
CREATE TABLE client_surveys (
  id INTEGER PRIMARY KEY, review_id INTEGER NOT NULL, respondent TEXT NOT NULL, date TEXT, overall INTEGER,
  person_score INTEGER, company_score INTEGER, keep TEXT, change TEXT, scope_changes TEXT, upcoming TEXT, wish TEXT);
CREATE TABLE team_surveys (
  id INTEGER PRIMARY KEY, review_id INTEGER NOT NULL, person_id INTEGER NOT NULL, date TEXT, seat_score INTEGER, workload TEXT,
  hours_week REAL, extra_tasks TEXT, time_sinks TEXT, client_support TEXT, training TEXT,
  opportunities TEXT, company_score INTEGER, other TEXT, UNIQUE (review_id, person_id));
CREATE TABLE actions (
  id INTEGER PRIMARY KEY, client_id INTEGER NOT NULL, review_id INTEGER, title TEXT NOT NULL, owner TEXT, due_date TEXT,
  status TEXT NOT NULL DEFAULT 'open');
