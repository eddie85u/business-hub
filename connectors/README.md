# Connectors

A connector reads another system and says what it found in a few common shapes. It knows nothing about our tables, and it never writes to the other system. That is why a new billing system is one file, and nothing else changes.

| Connector | State |
|---|---|
| `alegra/` | Built against Alegra's public docs and tested with invented answers. Not yet run with a real account |
| `csv/` | Built. For any system that can export a table: invoices, costs, hours worked and bank balances |
| QuickBooks Online, Xero, Siigo, Stripe, a bank | Not built. Write one when a business needs it, with the contract below |

## The contract

`connectors/<name>/connector.js` exports:

| Key | What it is |
|---|---|
| `name`, `title`, `gives`, `howto` | What people read on the Connections page |
| `secrets` | Names of the Cloudflare secrets it needs. No secret, no sync. They are never stored in the database or shown |
| `settings` | Its own settings, as `[key, type, label, { default }]`. `<name>_from` is the first date to read |
| `steps` | The lists it reads, in order. Documents before the payments that point at them |
| `page({ step, start, since, today, env, settings, fetch })` | Reads one page and returns `{ items, next }`. `next` is where the next page starts, or `null` |

The core calls `page` once per request and remembers where it was, so a long history never hits the limits of a free Cloudflare plan. An owner starts the first sync, on the Setup page; after it, it runs by itself once a day. An invoice whose number is already typed by hand waits, so nothing counts twice. A sync can run twice with no harm: the same `external_id` updates the same row.

For an error people should read, throw `Object.assign(new Error(text), { friendly: text })`. Any other error is logged and shown as "could not be read".

## The shapes (`items`)

Every item has `external_id` (text, unique in that system), `date` (`YYYY-MM-DD`), `amount` (a plain number, not cents) and `currency`. `void: true` removes it here.

| Kind | Also has |
|---|---|
| `invoices` | `client: { external_id, name }`, `number`, `due_date`, `status`: draft, sent, paid, void. `amount` is what is left after credit notes, and `credited` what they took off. For the client's copy, `detail`: `{ lines: [{ what, price, qty, discount, tax }], paid, client: { name, tax_id, email, address } }`, with discount and tax in % |
| `costs` | `vendor`, `label`, `category`, `due_date`, `status`: open, paid |
| `payments` | `direction`: in, out; `invoice` or `cost` with the `external_id` it pays; `label`, `account` |
| `balances` | `account` |
| `hours` | No amount or currency. `person: { name, email }`, `client: { name }` or null, `hours`, `note`. One item per person, client and day |

**Another currency:** send `currency`, and if the document carries its own rate, `local: { currency, per }` (units of the local currency for one unit of the document's). With no rate, the hub uses the month's rate an owner typed. With none of the two, the document is held and shown, never guessed.

## Check it
Write a test with answers copied in shape from the official docs and invented data (`test/connectors.test.mjs`). Then, with a real account, compare one closed month with the report of that system before anyone trusts the numbers.
