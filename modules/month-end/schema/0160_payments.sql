-- How each line was really paid: the day, what it cost in the local currency, and from which account.
ALTER TABLE month_marks ADD COLUMN paid_on TEXT;
ALTER TABLE month_marks ADD COLUMN local_cents INTEGER;
ALTER TABLE month_marks ADD COLUMN paid_from TEXT;
-- The name and tax document of whoever gets paid, for the yearly tax report. Owners only. who is the name as it shows in the list.
CREATE TABLE payees (
  id INTEGER PRIMARY KEY, who TEXT NOT NULL UNIQUE COLLATE NOCASE, legal_name TEXT NOT NULL, document TEXT);
