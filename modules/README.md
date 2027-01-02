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
| `own` | Which rows a member may see and write. A function `(modules) => ...` when it depends on which modules are on |
| `routes` | Its own addresses: `'POST move-deal': fn` |
| `takes` | Routes that receive a file instead of JSON: `{ 'POST file': { type: 'application/pdf', max } }`. The route gets `{ bytes, about }`; `about` is the JSON the page sent in the header `X-About`. A route that gives a file returns a `Response` |
| `receive` | Takes `invoices`, `costs`, `payments`, `balances` or `hours` from a connector or a file. Returns what it had to hold, with the reason |
| `billed(ctx, source, list)` | After each page of invoices a connector gave, with what each says besides its total (`detail`) |
| `forecast(month, data)` | Lines this module adds to the forecast |
| `won(ctx, deal_id)`, `hired(ctx, { candidate_id, person_id })` | Once each time a deal is won or someone is hired. Any module can add one of its own with `tell` (core/server/board.js) |
| `facts(ctx, document)` | What a document can take from this module: `{ 'deal.amount': '$2,600' }` |
| `gives(ctx)` | More for the page, next to the records. It may ask the database |
| `later: true` (on a record) | Left out of the first load, which has room for few questions to the database: its own page asks for it |
| `small: true` (on a record) | For a list that stays short: all of them are read together, in one question to the database |
| `only` (on a record) | What a role sees of a record it does not see whole: `{ lead: "shared = 'yes'" }` |
| `gone(ctx, entity, id)` | Statements that delete what the module keeps about a record, run together with its delete |
| `guest` | People outside the business (a client): `{ find(db, email, today), routes }`. `find` says who they are, or null. `routes` are the only addresses they have, all `GET`; everything else answers 404 |
| `open` | An address of its own with no login, for people outside: `{ here(url, env, config), fetch(request, ctx, exec) }`. When `here` says yes the module answers everything at that address, so nothing of the hub is served there. `config` is the settings of `hub.config.js` as written (also `ctx.reg.config`). Documents use it for the pages where people sign |
| `settings` | `[key, type, label, { default }]` |
| `hoursWaiting(ctx, month)` | Hours of a month that are not final yet: `[{ person_id, engagement_id, hours }]`. While a seat billed by the hour has some, its invoice draft waits and the month end list says how many. Read with `hoursWaiting` from `core/server/records.js` |
| `narrow` | `{ worklogs: ['owner'] }`: takes the writing of another module's record away from every role not listed, when this module brings a better way. The server and the buttons follow by themselves |

## Slots (page.js)

Each is a function that returns a list. Nothing to say: return nothing.

| Slot | Where it shows |
|---|---|
| `pages` | The pages: `{ id, name, group, show, draw }`. `group` (Money, Clients, Team, This hub) is its subject, in the row, the list at the side and the Menu button; none goes in the first, which has no title. `first: true` is for the page a person starts on, and `first: 2` goes before those |
| `guestPages` | The same as `pages`, for someone outside. They get these and no other |
| `today` | Extra blocks of Today, `[id, name, view]`, after Next up. Home shows them too, under its own Next up |
| `nextUp`, `replaces` | `nextUp`: the Next up list, for a first page that takes Today's place. `replaces`: `['today']` from the module whose page does, for the people it does it for |
| `access` | A tab of the Access page, `{ id, name, long, draw }`, only for who may open it. `long` is the page's name when it is the person's only tab |
| `renamed`, `moved` | Old addresses: `renamed` `{ old: 'new' }` for a page with a new id (its place and hiding in Customize follow it), `moved` `{ old: 'page/part' }` for one that is now inside another |
| `summary`, `stats`, `todos`, `overview` | Today: the month in short, numbers, what is next, wide blocks. `summary` and `stats` give `stat` tiles (and, after them, a line of links): the two share one grid when they are neighbours |
| `todayMore` | What Today shows under its lists, for a first page that takes its place: `{ month, numbers, missing, clients, dates }` |
| `header` | Something for the top of every page, before the person's name: the Start timer button |
| `alerts`, `urgent` | Today: what needs a look, and how many of those cannot wait (said even when the person hid the block) |
| `health`, `signals(client)` | How each client is doing, with a colour |
| `coverage` | What we have and what we would get: `{ have, need, get, go }` |
| `setup` | Blocks on the Setup page |
| `clientCard(client)`, `clientActions(client)` (small buttons in the head of a card), `clientButtons`, `timeline(client, from, to)` | The Clients page |
| `forecast(month)` | The same lines as the server hook |
| `mine`, `workPage` | What a member sees about their own work |
| `afterWon(deal, client)`, `wonHint`, `afterHired(candidate, person)` | What to do after a deal is won or someone is hired |
| `papers({ deal_id, client_id, candidate_id, person_id })` | The documents of a deal, client, candidate or person |
| `clock` | A person's own timer and week. When a module gives it, it is the first thing on My work in place of "Days worked", and the days typed by hand on Scope fold away as history |
| `invoicePage(id)`, `invoiceLink(invoice)` | One invoice opened from Invoices (`#invoices/12`), and its link in the list |
| `personSeats(person)`, `invoiceButtons`, `actionButton`, `formNote(entity)`, `labels` | Small pieces inside other pages |

A board with stages, like deals or candidates, comes from `core/board.js` (page) and `core/server/board.js` (server).

`home` is the first page of an owner: goals on one line of time, the cash of the next eight weeks and the business today. It asks nobody for a number another module has: a measure in its `rules.js` says which record it reads and what is missing. A new measure is one line in `MEASURES`.

To add a module: copy `guides/`, the smallest one, and add it to a `hub.config.js`. Then add it to the combinations in `test/modules.test.mjs`.
