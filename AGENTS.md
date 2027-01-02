# AGENTS.md: business-hub

The library behind every hub. Owner's request, 2026-12-16: a core plus modules, so one business takes only what it needs. What it is and who it fits: [README.md](README.md).

**This repo is public.** Nothing about a real business goes in it: no names, numbers, emails, private links or plans, also not in commit messages. Each push to `main` tests and publishes the [demo page](https://eddie85u.github.io/business-hub/).

## Where a change goes
- **Useful to any business of that kind:** for now it is made and tested first in the live hub's repo, then its general part comes here with no real names (see "Not done yet"). A change here never reaches a live hub by itself: `node copy-to.mjs <business repo>` carries it, but it overwrites that repo's copy, so never run it over a hub with changes this library lacks.
- **Only one business wants it:** that business's repo, in its own `modules/`, `connectors/`, `theme/` or `hub.config.js`. Never an `if` with a business's name here.
- **Real client, people or money data:** nowhere in git, and never in a demo.

## Rules
- A module never imports another module's page or tables. They meet through [slots and hooks](modules/README.md), so any of them can be missing. The one exception is `rules.js`: plain functions anyone may use.
- Connectors only read. Secrets are Worker secrets, never in the database, logs or page.
- Money is whole cents. Never guess: with no exchange rate the document waits, with no costs there is no margin, with no days logged a shared person is "not tied to a client". Say what is missing.
- Time comes from the timer or from an owner. Nobody else types a start, an end or a length: they report what the timer missed, with a reason, and it counts once an owner accepts it. Nobody approves their own week.
- Roles: owner sees all, lead sees client work with no costs or money results, member sees only their own work, assistant sees only the Month end list (its results, never the contracts or margins behind them). The server decides, the page only hides buttons. A new permission or money rule comes with a test.
- Documents are owners only: agreements hold fees and pay. A final one keeps its exact text, a signed one never changes. Nothing leaves the hub by itself: a person presses "Send to sign" (`modules/documents/signing.js`: a private link for each signer at an address with no login, `sign_address`; the signed PDF with its certificate; a trail the database never lets change) or "Send" on a client's invoice (`modules/client-invoices`). Email goes from the Gmail login in `GMAIL_LOGIN`; without it, signing shows the link once with the email ready to send by hand.
- What a candidate asks or is offered: owners only. Being hired never opens a login.
- What a person answers about a client reaches the client, or a lead, only when that person said yes and an owner wrote it into the review.
- Every change to a record is kept in `audit`.
- At most 50 database queries per request or sync step (Cloudflare's free plan). A test counts them.
- Words people read are plain English, short, no jargon. Green, amber and red only mean status.
- Migrations are numbered across the whole library (`0001` core, `0010` crm, `0020` financials, `0030` services, `0040` workload, `0050` reviews, `0060` guides, `0070` month-end, `0080` time, `0090` documents, `0100` hiring, `0110` partners, `0120` reviews again, `0130` the order each person picks, `0140` files, `0141` cards, `0150` and `0171` to `0173` tasks, `0160` and `0170` month-end, `0180` ai, `0190` home goals, `0200` client invoices, `0210` and `0211` signing online, `0212` to `0214` indexes; look in `core/` and `modules/*/schema/` for the highest before adding one). Never edit one that a live hub already ran: add the next number.

## Why it is built this way
- **No framework and no page builder:** plain JavaScript, one small build script, two dependencies (`jose` for the login signature, SortableJS 1.15.7, MIT, for dragging). Little to update in ten hubs.
- **Why not an open-source CRM** (checked 2026-12-16): Twenty, EspoCRM, Frappe CRM and Krayin need a server that is always on; Atomic CRM (MIT) is React on Supabase. None covers seats, days, reviews and margins.
- **One database per business,** not one for all: a mistake in one hub can't show another's data.
- **A copy of the library in each business's repo:** Cloudflare builds it alone, and each hub moves to a new version when someone has tested it.

## Work on it
Any person or AI tool can: this file and the READMEs say all that is needed, and `CLAUDE.md` only points here.

`npm test` before every commit. `npm run site` builds the public site: the landing page at the root (`site/`), every module in `demo/`, the starter in `starter/`, and the module picker in `choose/` (`demo/choose.mjs`). The landing page reads the modules by itself; its words, its table of who sees what and its screens (`site/*.webp`) are written by hand, so check them when a role or a screen changes. `brand/` is the project's own logo and colours, not any hub's: a hub's look is its theme. Every colour of the site, the picker and the demo's theme is in `brand/palette.json`: change it there and run `node brand/palette.mjs` ([brand/README.md](brand/README.md)), then look at the light and the dark version. The two demos wear that brand through `examples/theme/`. After a change to it or to a screen, run `npm run site`, then `node site/shots.mjs <folder with playwright-core and sharp>`, then `npm run site` again: that retakes the page's screens. When tables or the invented company change, raise the versions in `demo/site.mjs`, so browsers start clean. `demo/build.mjs <config> <folder>` does the same for any hub: the real server code and an SQLite database run inside the browser. Look at it at 412, 820, 1440 and 2200 wide.

## The public site
It follows the owner's site standards as far as a free page in a folder of github.io can. `site/head.mjs` holds what each page says about itself (title, description, address, link preview, what it is) and writes `sitemap.xml`, `llms.txt`, `404.html` and `site.webmanifest`; a new page gets a line in `PAGES` there and a picture from `node brand/share.mjs <folder with playwright-core and sharp>`. `test/site.test.mjs` keeps it so.
- No cookies, no trackers, no request to another host: the demo's database engine (sql.js 1.10.3, MIT) is in `demo/vendor/` with its licence. So there is no cookie banner and no privacy page, only one line in the foot of the page.
- Left out on purpose: `robots.txt` and `security.txt` (they count only at the root of a host), response headers (GitHub Pages sets none of ours), forms, booking, payments, analytics.
- AI assistants and search engines may read all of it. Every link is relative or whole, never one that starts with `/`.
- The page must read whole with no script and with less motion. Screens come in light and dark (`site/shots.mjs` takes both).

## Not done yet
- Alegra ran with a real account for the first time on 2026-12-17 (the login header and a void invoice were fixed then). Still to confirm: the currency of a payment on a dollar invoice and the name of the bank balance field.
- A business's repo moves first and this library follows (2026-12-16 to 2026-12-21: brought in from the first live hub). Next time, compare with the commit in that repo's `business-hub/VERSION.md`.
- Balance sheet, taxes by country, stock, appointments, Spanish pages, more connectors. Build each when a business asks.
