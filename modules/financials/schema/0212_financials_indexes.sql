-- The tables that grow every month, found by what the pages ask for (audit of 2027-01-01).
CREATE INDEX invoices_period ON invoices (period);
CREATE INDEX costs_month ON costs (month);
CREATE INDEX payments_invoice ON payments (invoice_id);
CREATE INDEX balances_day ON balances (date, account);
