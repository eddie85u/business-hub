-- Signing online. A final document is sent to each signer as a private link; they read it and sign by typing their name.
-- What was sent, who signed and every step are kept for good: the database itself refuses to change them (the triggers below).

-- The text for signing, kept when a document turns final: the blanks the other side fills stay as {{key}}, and sign_fields says what each one is.
ALTER TABLE documents ADD COLUMN sign_text TEXT;
ALTER TABLE documents ADD COLUMN sign_fields TEXT;

CREATE TABLE sign_requests (
  id INTEGER PRIMARY KEY, document_id INTEGER NOT NULL REFERENCES documents (id),
  status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'signed', 'withdrawn')),
  title TEXT NOT NULL, number TEXT, text TEXT NOT NULL, fields TEXT NOT NULL DEFAULT '[]',
  -- The text with their blanks filled in, and its SHA-256: fixed when the first signer signs. Everyone signs this one.
  final_text TEXT, sha256 TEXT,
  sent_by TEXT NOT NULL, sent_email TEXT NOT NULL, sent_at TEXT NOT NULL, expires_at TEXT NOT NULL, done_at TEXT,
  -- The signed copy as a file, once it could be made.
  pdf_key TEXT, pdf_sha256 TEXT);
CREATE INDEX sign_requests_document ON sign_requests (document_id, id);

-- One row per signer, in the order they sign. Only the SHA-256 of a link is kept, so this table opens nothing.
CREATE TABLE sign_parties (
  id INTEGER PRIMARY KEY, request_id INTEGER NOT NULL REFERENCES sign_requests (id), position INTEGER NOT NULL,
  side TEXT NOT NULL CHECK (side IN ('them', 'us')), party TEXT NOT NULL DEFAULT '', name TEXT NOT NULL, title TEXT NOT NULL DEFAULT '', email TEXT NOT NULL,
  token_hash TEXT UNIQUE, invited_at TEXT, viewed_at TEXT,
  signed_at TEXT, signed_name TEXT, signed_title TEXT, ip TEXT, agent TEXT, consent TEXT,
  UNIQUE (request_id, position),
  CHECK (signed_at IS NULL OR (signed_name IS NOT NULL AND consent IS NOT NULL)));

CREATE TABLE sign_events (
  id INTEGER PRIMARY KEY AUTOINCREMENT, request_id INTEGER NOT NULL REFERENCES sign_requests (id), party_id INTEGER,
  at TEXT NOT NULL, type TEXT NOT NULL, detail TEXT);
CREATE INDEX sign_events_request ON sign_events (request_id, id);

CREATE TRIGGER sign_requests_fixed BEFORE UPDATE ON sign_requests
WHEN NEW.document_id IS NOT OLD.document_id OR NEW.title IS NOT OLD.title OR NEW.number IS NOT OLD.number OR NEW.text IS NOT OLD.text OR NEW.fields IS NOT OLD.fields
  OR NEW.sent_by IS NOT OLD.sent_by OR NEW.sent_email IS NOT OLD.sent_email OR NEW.sent_at IS NOT OLD.sent_at
  OR (OLD.final_text IS NOT NULL AND NEW.final_text IS NOT OLD.final_text) OR (OLD.sha256 IS NOT NULL AND NEW.sha256 IS NOT OLD.sha256)
  OR (OLD.status <> 'open' AND NEW.status IS NOT OLD.status) OR (OLD.done_at IS NOT NULL AND NEW.done_at IS NOT OLD.done_at)
BEGIN SELECT RAISE(ABORT, 'what was sent for signature never changes'); END;
CREATE TRIGGER sign_requests_stay BEFORE DELETE ON sign_requests BEGIN SELECT RAISE(ABORT, 'a signing request is never deleted'); END;

CREATE TRIGGER sign_parties_fixed BEFORE UPDATE ON sign_parties
WHEN OLD.signed_at IS NOT NULL OR NEW.request_id IS NOT OLD.request_id OR NEW.position IS NOT OLD.position OR NEW.side IS NOT OLD.side OR NEW.email IS NOT OLD.email
BEGIN SELECT RAISE(ABORT, 'a signature never changes'); END;
CREATE TRIGGER sign_parties_stay BEFORE DELETE ON sign_parties BEGIN SELECT RAISE(ABORT, 'a signer is never deleted'); END;

CREATE TRIGGER sign_events_fixed BEFORE UPDATE ON sign_events BEGIN SELECT RAISE(ABORT, 'the signing trail only grows'); END;
CREATE TRIGGER sign_events_stay BEFORE DELETE ON sign_events BEGIN SELECT RAISE(ABORT, 'the signing trail only grows'); END;
