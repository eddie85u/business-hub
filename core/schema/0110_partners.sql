-- A client we serve through another firm: that firm (also a row here) signs with them and is the one that pays us.
ALTER TABLE clients ADD COLUMN partner_id INTEGER;
-- Owners only. 1: adds time by hand and approves their own week. 0: neither, such as an owner who does not work by the hour.
ALTER TABLE users ADD COLUMN keeps_time INTEGER DEFAULT 1;
