-- Each stretch of work. engagement_id empty: internal work. end_at empty: the timer is running.
-- date is the person's own local day when it started; the times are UTC. source: 'timer', or 'typed' by hand.
-- added_by, reason: the owner who added or changed it by hand, and why. Empty: it came from the person's own timer.
CREATE TABLE time_entries (
  id INTEGER PRIMARY KEY, person_id INTEGER NOT NULL, engagement_id INTEGER, date TEXT NOT NULL,
  start_at TEXT NOT NULL, end_at TEXT, note TEXT, source TEXT NOT NULL DEFAULT 'timer', added_by TEXT, reason TEXT);
CREATE INDEX time_entries_day ON time_entries (date, person_id);
CREATE UNIQUE INDEX time_running ON time_entries (person_id) WHERE end_at IS NULL;
-- A week someone sent. No row: still open. state: 'sent', 'approved' or 'returned'.
CREATE TABLE time_weeks (
  id INTEGER PRIMARY KEY, person_id INTEGER NOT NULL, week_start TEXT NOT NULL, state TEXT NOT NULL, hours REAL NOT NULL DEFAULT 0,
  note TEXT, sent_at TEXT NOT NULL, by_name TEXT, at TEXT, comment TEXT, UNIQUE (person_id, week_start));
-- Time the timer missed, as the person reports it. It counts for nothing until an owner accepts it: then entry_id is the stretch it became.
-- state: 'waiting', 'accepted' or 'declined'.
CREATE TABLE time_reports (
  id INTEGER PRIMARY KEY, person_id INTEGER NOT NULL, engagement_id INTEGER, date TEXT NOT NULL, start_at TEXT NOT NULL, end_at TEXT NOT NULL,
  reason TEXT NOT NULL, sent_at TEXT NOT NULL, state TEXT NOT NULL DEFAULT 'waiting', by_name TEXT, at TEXT, comment TEXT, entry_id INTEGER);
CREATE INDEX time_reports_day ON time_reports (date, person_id);
-- Approved hours that belong to no client, so their cost is not charged to one.
CREATE VIEW internal_days AS
  SELECT MIN(e.id) AS id, e.person_id, e.date, ROUND(SUM(julianday(e.end_at) - julianday(e.start_at)) * 24, 2) AS hours
  FROM time_entries e JOIN time_weeks w ON w.person_id = e.person_id AND w.state = 'approved' AND e.date BETWEEN w.week_start AND date(w.week_start, '+6 days')
  WHERE e.engagement_id IS NULL AND e.end_at IS NOT NULL GROUP BY e.person_id, e.date;
