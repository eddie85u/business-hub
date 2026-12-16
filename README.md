# Business Hub

One private place where a business sees its clients, its work and its money, and what to decide next. It reads the data from wherever it already lives, puts it in one shape, and turns it into a short list of decisions.

It is built from parts. A business takes the core, the modules it needs, the connectors for its systems and its own look.

**Status:** built and tested with invented data. No live hub yet. First business: Remote Accounting Team. Private demo: https://claude.ai/artifact/CrqEMQ2YCqCCPEG8iQbvZj

## Who it fits

| Fit | Business | Modules |
|---|---|---|
| Today | Services firms with monthly clients and people assigned to them: accounting, staffing and outsourcing, agencies, consultancies, IT support | All |
| Today, smaller | Almost any business that invoices: what comes in, what goes out, cash by week, margin, open deals | `financials`, `crm` |
| Only the start | Anyone who just wants a deals board and a trail of calls | `crm` |
| Not yet | Shops, restaurants, factories, clinics with bookings: they need stock, points of sale or appointments, which do not exist here | None |

Hubs are in English for now, and the CSV import reads column names in English and Spanish.

## The parts

| Part | What it gives | Needs |
|---|---|---|
| `core/` | Login check, roles, records with history, forms, charts, settings, the sync engine, the Today page and "what you would get if you connect this" | |
| `modules/financials` | KPI dashboard, month against month, alerts, forecast, locked plan, actuals, forecast vs actual, cash by week, margin by client, invoices | |
| `modules/crm` | Clients, deals board with your own stages, trail of notes | |
| `modules/services` | Who works for which client, fees, days worked, invoice drafts | |
| `modules/workload` | Weekly work per seat, and a warning when it grows past the agreement | `services` |
| `modules/reviews` | 30-day, 60-day and quarterly reviews, surveys, action plan | `services` |
| `modules/guides` | The business's own processes and AI prompts | |
| `connectors/` | Alegra and CSV files. Others follow [one contract](connectors/README.md) | |
| `themes/` | [The look](themes/README.md): colours, letters and logo | |

**Must have for every owner:** Today plus `financials`. That is the least you need to decide: what came in, what it cost, what is left, how many weeks of cash, who owes you, and what changed. Everything else is optional.

Each module works alone and gets better with others. With deals, the forecast counts what you may win. With seats, it writes the monthly fees by itself. The hub tells the owner which missing source would give them what.

## Start a hub for a business

1. New private repo for that business. Copy `examples/starter/hub.config.js` and choose modules, connectors and settings.
2. `node copy-to.mjs <that repo>` puts a copy of this library in it. The copy says its version.
3. Add a `theme/` and, if it needs something of its own, `modules/` or `connectors/` next to the config. Those win over the ones here.
4. Put it online on Cloudflare: a Worker, a D1 database and Access for the login. All have free plans; check the limits for the size of the business.

`npm install`, `npm test`, `npm run demo` builds a demo with an invented company in `dist/demo`. Rules for changing the code: [AGENTS.md](AGENTS.md).
