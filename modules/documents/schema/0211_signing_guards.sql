-- Signing online, second part: the copies go out once, a document is out for signature once at a time, and the signed file never changes.
ALTER TABLE sign_requests ADD COLUMN copies_at TEXT;
UPDATE sign_requests SET copies_at = done_at WHERE status = 'signed';
CREATE UNIQUE INDEX sign_requests_one_open ON sign_requests (document_id) WHERE status = 'open';
CREATE TRIGGER sign_requests_file_fixed BEFORE UPDATE ON sign_requests
WHEN (OLD.pdf_key IS NOT NULL AND (NEW.pdf_key IS NOT OLD.pdf_key OR NEW.pdf_sha256 IS NOT OLD.pdf_sha256)) OR (OLD.copies_at IS NOT NULL AND NEW.copies_at IS NOT OLD.copies_at)
BEGIN SELECT RAISE(ABORT, 'the signed file never changes'); END;
