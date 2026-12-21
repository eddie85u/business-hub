-- The owners' list becomes the tasks of the hub. shared: 'yes' lets the team leads and the people of that client or person see it.
ALTER TABLE pendings ADD COLUMN client_id INTEGER REFERENCES clients(id);
ALTER TABLE pendings ADD COLUMN person_id INTEGER REFERENCES people(id);
ALTER TABLE pendings ADD COLUMN shared TEXT NOT NULL DEFAULT 'no';
-- What people wrote on a task, and each change of its stage (kind moved). Nobody edits or deletes a line.
CREATE TABLE pending_notes (id INTEGER PRIMARY KEY, pending_id INTEGER NOT NULL, kind TEXT NOT NULL, body TEXT NOT NULL, at TEXT NOT NULL, author TEXT NOT NULL, email TEXT NOT NULL);
CREATE INDEX pending_notes_task ON pending_notes (pending_id);
-- The last line each person has read, to say what is new.
CREATE TABLE pending_seen (email TEXT NOT NULL COLLATE NOCASE, pending_id INTEGER NOT NULL, note_id INTEGER NOT NULL, PRIMARY KEY (email, pending_id));
