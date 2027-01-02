-- The invoice a client reads, in English, made from the legal one in the billing system. Owners only.
-- What the billing system says about an invoice besides its total: lines, taxes and who it is for, as JSON.
CREATE TABLE invoice_details (invoice_id INTEGER PRIMARY KEY, body TEXT NOT NULL);
-- The words an owner wrote for each line. Amounts always come from the invoice; approved is the paper as it was approved, to notice a later change.
CREATE TABLE invoice_words (client_id INTEGER NOT NULL, number TEXT NOT NULL, words TEXT NOT NULL, by_name TEXT NOT NULL, at TEXT NOT NULL, approved TEXT, approved_by TEXT, approved_at TEXT, sent_by TEXT, sent_at TEXT, PRIMARY KEY (client_id, number));
-- How each client wants to read itself on an invoice. Empty: what the billing system says.
CREATE TABLE client_billing (client_id INTEGER PRIMARY KEY, name TEXT, address TEXT, tax_id TEXT, email TEXT);
