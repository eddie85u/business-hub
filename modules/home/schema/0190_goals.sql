-- Goals of the business. Numbers are in the unit people say them: 100000 for money, 45 for a percentage.
-- measure: a number the hub works out (modules/home/rules.js), or 'typed' for one it cannot know. moves_*: other measures that push it.
CREATE TABLE goals (
  id INTEGER PRIMARY KEY, title TEXT NOT NULL, why TEXT, measure TEXT NOT NULL, unit_name TEXT,
  start_date TEXT NOT NULL, start_value REAL NOT NULL, due_date TEXT NOT NULL, target_value REAL NOT NULL,
  person_id INTEGER, moves_1 TEXT, moves_2 TEXT, moves_3 TEXT, status TEXT NOT NULL DEFAULT 'active');
-- Only for a typed measure: what it was on a day.
CREATE TABLE goal_values (id INTEGER PRIMARY KEY, goal_id INTEGER NOT NULL, date TEXT NOT NULL, value REAL NOT NULL, UNIQUE (goal_id, date));
-- The next steps of a goal are tasks of the hub. This only says which ones.
CREATE TABLE goal_steps (id INTEGER PRIMARY KEY, goal_id INTEGER NOT NULL, pending_id INTEGER NOT NULL, UNIQUE (goal_id, pending_id));
