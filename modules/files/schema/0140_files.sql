-- The signed papers of a client. The PDF itself is in the private bucket under file_key, a name the server made up. Owners only.
CREATE TABLE files (
  id INTEGER PRIMARY KEY, client_id INTEGER NOT NULL, kind TEXT NOT NULL, title TEXT NOT NULL, signed_on TEXT,
  state TEXT NOT NULL DEFAULT 'in use', shown TEXT NOT NULL DEFAULT 'no',
  file_key TEXT NOT NULL UNIQUE, size INTEGER NOT NULL, sha256 TEXT NOT NULL, added_on TEXT NOT NULL, added_by TEXT NOT NULL,
  CHECK (shown = 'no' OR (state = 'in use' AND kind <> 'tax form')));
CREATE INDEX files_client ON files (client_id);
