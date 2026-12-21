-- What it is (detail), what to do (advice), why, and where it came from. important: shown first.
ALTER TABLE pendings ADD COLUMN why TEXT;
ALTER TABLE pendings ADD COLUMN came_from TEXT;
ALTER TABLE pendings ADD COLUMN important TEXT NOT NULL DEFAULT 'no';
