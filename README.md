<img src="brand/icon-192.png" width="72" height="72" alt="Business Hub logo">

# Business Hub

**One private place where a business sees its clients, its work and its money, and what to decide next.**

**[See the website](https://eddie85u.github.io/business-hub/)** · [try it with an invented company](https://eddie85u.github.io/business-hub/demo/) · [choose your modules](https://eddie85u.github.io/business-hub/choose/) · [the small version, only money and deals](https://eddie85u.github.io/business-hub/starter/)

<picture><source media="(prefers-color-scheme: dark)" srcset="docs/dashboard-dark.png"><img src="docs/dashboard.png" alt="The dashboard: revenue, margin, EBITDA and cash, what needs a look, and what moved the result"></picture>

It reads the data from wherever it already lives, puts it in one shape, and turns it into a short list of decisions.

It is built from parts. A business takes the core, the modules it needs, the connectors for its systems and its own look.

**Status:** in use. The first live hub, at a services firm, has been online since December 2026. The demo and everything in this repo use invented data.

## Who it fits

| Fit | Business | Modules |
|---|---|---|
| Today | Services firms with monthly clients and people assigned to them: accounting, staffing and outsourcing, agencies, consultancies, IT support | All |
| Today, smaller | Almost any business that invoices: what comes in, what goes out, cash by week, margin, open deals | `financials`, `crm` |
| Only the start | Anyone who just wants a deals board and a trail of calls | `crm` |
| Not yet | Shops, restaurants, factories, clinics with bookings: they need stock, points of sale or appointments, which do not exist here | None |

Hubs are in English for now, and the CSV import reads column names in English and Spanish.

## The parts

**Pick yours:** the [Choose your modules](https://eddie85u.github.io/business-hub/choose/) page lists every module with what it needs, ticks the ones it depends on, and writes `hub.config.js`. A module joins that page by itself: its `title`, `adds` and `needs`.

| Part | What it gives | Needs |
|---|---|---|
| `core/` | Login check, roles, records with history, forms, charts, settings, the sync engine, People, Access and Setup, the Today page, "what you would get if you connect this", a weekly backup of the database when a bucket is bound (`core/server/backup.js`, restore with `restore.mjs`) and a copy outside Cloudflare, by hand or on a timer ([`examples/backup.yml`](examples/backup.yml)). A strip tells people when the connection drops or a newer version is out, and owners read what broke in Setup. The abuse cases and the test for each: [ABUSE-CASES.md](ABUSE-CASES.md) | |
| `modules/financials` | KPI dashboard, month against month, alerts, forecast, locked plan, actuals, forecast vs actual, cash by week, margin by client, invoices | |
| `modules/crm` | Clients, deals board with your own stages, trail of notes | |
| `modules/services` | Who works for which client, fees and pay (fixed or by the hour), days and hours worked, invoice drafts | |
| `modules/month-end` | Pick a month: what to invoice and what to pay, already worked out from the contracts, the start dates and the hours, with ticks and notes. An assistant can use only this page | `services` |
| `modules/time` | A timer for each person and client, missed time reported and answered by an owner, weeks approved by someone else, agreed against approved hours by month. Approved hours become the days and hours that invoices, pay and margins use | `services` |
| `modules/workload` | Weekly work per seat, and a warning when it grows past the agreement | `services` |
| `modules/reviews` | 30-day, 60-day and quarterly reviews. Each has an internal meeting first, then the client one, with surveys for both and an action plan | `services` |
| `modules/documents` | NDAs, agreements and offers that write themselves from [your own templates](modules/documents/templates/README.md) when a deal is won or someone is hired. A person checks each one, then sends it to sign online: each side signs by a private link, with no account, and the signed PDF carries its certificate (who, when, from where, and the fingerprint of the text) | |
| `modules/client-invoices` | The invoice your client reads: in English, with your look and your ACH details, made from the legal one of your billing system and approved by an owner before it goes | `financials` |
| `modules/hiring` | Board of candidates with your own stages. Once hired, they join your people | |
| `modules/guides` | The business's own processes and AI prompts | |
| `modules/home` | The whole business on one page: each goal against its own line, the cash of the next weeks, what needs a look | |
| `modules/pending` | Tasks: what each person has to answer or do, its stage and everybody's notes | |
| `modules/files` | Signed agreements and NDAs of each client, in a private bucket, with a record of who opened them | |
| `modules/portal` | The page a client or a partner reads: its seats, team, invoices and signed papers. Closed until an owner opens each one | `services` |
| `modules/ai` | People connect their own AI assistant, which can only read, with the same roles as the hub. A client is left out until it agrees | |
| `connectors/` | Alegra (invoices with their credit notes, bills, payments, bank balances) and CSV files. Others follow [one contract](connectors/README.md) | |
| `themes/` | [The look](themes/README.md): colours, letters and logo | |

**Must have for every owner:** Today plus `financials`. That is the least you need to decide: what came in, what it cost, what is left, how many weeks of cash, who owes you, and what changed. Everything else is optional.

Each module works alone and gets better with others. With deals, the forecast counts what you may win. With seats, it writes the monthly fees by itself. The hub tells the owner which missing source would give them what.

## Start a hub for a business

1. New private repo for that business. Copy `examples/starter/hub.config.js` and choose modules, connectors and settings. With `documents`, point `documents` in the config at a folder with your own templates.
2. `node copy-to.mjs <that repo>` puts a copy of this library in it. The copy says its version.
3. Add a `theme/` and, if it needs something of its own, `modules/` or `connectors/` next to the config. Those win over the ones here.
4. Put it online on Cloudflare: a Worker, a D1 database and Access for the login. All have free plans; check the limits for the size of the business.

`npm install`, `npm test`, `npm run site` builds the website and its demos in `dist/site`. Rules for changing the code: [AGENTS.md](AGENTS.md).

## Privacy

This repo holds only code and an invented company. Each business's data lives in its own private database, behind its own login, and its settings in its own private repo.

## License

None yet: you can read the code and try the demo, but please ask before using it. SortableJS, in `core/vendor/`, is MIT. The website's letters, Funnel Display and Funnel Sans, are under the [SIL Open Font License](site/OFL.txt).
