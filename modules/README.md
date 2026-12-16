# Modules

A folder with up to four parts. Only `server.js` and `page.js` are required.

| File | What it holds |
|---|---|
| `server.js` | Name, title, `adds` (one sentence shown to owners who don't have it), `needs`, records, settings, hooks |
| `page.js` | What it draws, as slots |
| `rules.js` | Plain functions with no database or page: money, dates, checks. Used by server, page and tests |
| `schema/` | Its tables, numbered (AGENTS.md) |

**Records** (`entities`): `{ one, read, write, fields }`. A field is `[key, type, label, options]`. The server checks it and the page draws the form from it, so a new field is one migration and one line. A `ref` to a record whose module is missing disappears by itself.

## Hooks (server.js)

| Hook | When |
|---|---|
| `before(ctx, entity, row, before)` | Before any save or delete. Throw `ctx.Refused` to stop it |
| `after(ctx, entity, row, before, id)` | After it |
| `own` | Which rows a member may see and write |
| `routes` | Its own addresses: `'POST move-deal': fn` |
| `receive` | Takes `invoices`, `costs`, `payments`, `balances` or `hours` from a connector or a file. Returns what it had to hold, with the reason |
| `forecast(month, data)` | Lines this module adds to the forecast |
| `won(ctx, deal_id)`, `hired(ctx, { candidate_id, person_id })` | Once each time a deal is won or someone is hired. Any module can add one of its own with `tell` (core/server/board.js) |
| `facts(ctx, document)` | What a document can take from this module: `{ 'deal.amount': '$2,600' }` |
| `gives(ctx)` | More for the page, next to the records |
| `settings` | `[key, type, label, { default }]` |
| `hoursWaiting(ctx, month)` | Hours of a month that are not final yet: `[{ person_id, engagement_id, hours }]`. While a seat billed by the hour has some, its invoice draft waits and the month end list says how many. Read with `hoursWaiting` from `core/server/records.js` |
| `narrow` | `{ worklogs: ['owner'] }`: takes the writing of another module's record away from every role not listed, when this module brings a better way. The server and the buttons follow by themselves |

## Slots (page.js)

Each is a function that returns a list. Nothing to say: return nothing.

| Slot | Where it shows |
|---|---|
| `pages` | The menu: `{ id, name, show, draw }` |
| `summary`, `stats`, `todos`, `overview` | Today: the month in short, numbers, what is next, wide blocks |
| `health`, `signals(client)` | How each client is doing, with a colour |
| `coverage` | What we have and what we would get: `{ have, need, get, go }` |
| `setup` | Blocks on the Setup page |
| `clientCard(client)`, `clientButtons`, `timeline(client, from, to)` | The Clients page |
| `forecast(month)` | The same lines as the server hook |
| `mine`, `workPage` | What a member sees about their own work |
| `afterWon(deal, client)`, `wonHint`, `afterHired(candidate, person)` | What to do after a deal is won or someone is hired |
| `papers({ deal_id, client_id, candidate_id, person_id })` | The documents of a deal, client, candidate or person |
| `clock` | A person's own timer and week. When a module gives it, it is the first thing on My work in place of "Days worked", and the days typed by hand on Workload fold away as history |
| `personSeats(person)`, `invoiceButtons`, `actionButton`, `formNote(entity)`, `labels` | Small pieces inside other pages |

A board with stages, like deals or candidates, comes from `core/board.js` (page) and `core/server/board.js` (server).

To add a module: copy `guides/`, the smallest one, and add it to a `hub.config.js`. Then add it to the combinations in `test/modules.test.mjs`.
