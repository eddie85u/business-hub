-- What people add to the list of a month by hand: a bonus, a refund, a one-time job.
CREATE TABLE month_extras (
  id INTEGER PRIMARY KEY, month TEXT NOT NULL, side TEXT NOT NULL, who TEXT NOT NULL, what TEXT,
  amount_cents INTEGER NOT NULL, due_date TEXT);
-- What was ticked, and the notes. Lines are worked out each time; amount_cents is what the line said when it was ticked.
CREATE TABLE month_marks (
  id INTEGER PRIMARY KEY, month TEXT NOT NULL, line TEXT NOT NULL, label TEXT NOT NULL, side TEXT NOT NULL,
  done INTEGER NOT NULL DEFAULT 0, amount_cents INTEGER, note TEXT, by_name TEXT, at TEXT, UNIQUE (month, line));
