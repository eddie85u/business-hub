-- Open questions and papers to complete, for the owners. who: the person who answers, also someone with no login (a lawyer).
CREATE TABLE pendings (
  id INTEGER PRIMARY KEY, title TEXT NOT NULL, who TEXT NOT NULL, detail TEXT, advice TEXT, due_date TEXT,
  status TEXT NOT NULL DEFAULT 'open', answer TEXT);
