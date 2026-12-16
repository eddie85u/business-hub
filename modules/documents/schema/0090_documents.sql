-- A draft keeps only what someone typed: the rest is read from the records each time. "body" is the exact text, kept from the moment it is final.
CREATE TABLE documents (
  id INTEGER PRIMARY KEY, template TEXT NOT NULL, title TEXT NOT NULL, number TEXT,
  client_id INTEGER, deal_id INTEGER, candidate_id INTEGER, person_id INTEGER,
  status TEXT NOT NULL DEFAULT 'draft', typed TEXT NOT NULL DEFAULT '{}', body TEXT, signers TEXT,
  made_on TEXT NOT NULL, final_on TEXT, signed_on TEXT, link TEXT);
