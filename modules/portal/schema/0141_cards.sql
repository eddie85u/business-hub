-- What a client may read about a person who works for them. Nothing is shown until that person agreed.
CREATE TABLE cards (
  id INTEGER PRIMARY KEY, person_id INTEGER NOT NULL UNIQUE, line TEXT, agreed TEXT NOT NULL DEFAULT 'no');
