-- How each person arranged their own tabs and blocks (core/arrange.js). It changes what they look at, never what they may see.
CREATE TABLE prefs (email TEXT PRIMARY KEY COLLATE NOCASE, view TEXT NOT NULL);
