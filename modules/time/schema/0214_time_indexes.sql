-- A person's own entries in order: what the timer and the week ask for (audit of 2027-01-01).
CREATE INDEX time_entries_person ON time_entries (person_id, start_at);
