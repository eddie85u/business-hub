-- Two meetings in each review: ours first, then the client's.
ALTER TABLE reviews ADD COLUMN internal_date TEXT;
ALTER TABLE reviews ADD COLUMN team_asks TEXT;
ALTER TABLE team_surveys ADD COLUMN for_client TEXT;
ALTER TABLE team_surveys ADD COLUMN share_ok TEXT;
UPDATE reviews SET status = 'team asked' WHERE status = 'surveys out';
