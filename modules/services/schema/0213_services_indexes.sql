-- Days worked are asked for by day and by seat (audit of 2027-01-01).
CREATE INDEX worklogs_day ON worklogs (date, assignment_id);
