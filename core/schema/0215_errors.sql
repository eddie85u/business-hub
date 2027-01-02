-- What broke, for the owners to see in Setup: on the server or on someone's page. The newest 300 are kept.
-- Never the stack or what was sent: the place, who was signed in, and one line.
CREATE TABLE errors (id INTEGER PRIMARY KEY, at TEXT NOT NULL, source TEXT NOT NULL, place TEXT, email TEXT, message TEXT NOT NULL);
