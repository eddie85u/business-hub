-- The invoice or receipt each person sends for a month. body: the paper exactly as it was sent (who, to whom, lines), as JSON.
CREATE TABLE person_invoices (
  id INTEGER PRIMARY KEY, person_id INTEGER NOT NULL REFERENCES people (id), month TEXT NOT NULL, number TEXT NOT NULL, official TEXT,
  date TEXT NOT NULL, total_cents INTEGER NOT NULL, body TEXT NOT NULL, state TEXT NOT NULL DEFAULT 'sent', comment TEXT,
  made_by TEXT NOT NULL, made_at TEXT NOT NULL, UNIQUE (person_id, month));
-- What goes on their paper. The same record as the legal names for the tax report.
ALTER TABLE payees ADD COLUMN person_id INTEGER REFERENCES people (id);
ALTER TABLE payees ADD COLUMN address TEXT;
ALTER TABLE payees ADD COLUMN country TEXT;
CREATE UNIQUE INDEX payees_person ON payees (person_id);
