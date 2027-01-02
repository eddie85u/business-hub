# Abuse cases

What happens when someone uses the hub the wrong way on purpose. One row per rule of the owner's standard 24 (abuse cases). Update it in the same change that adds an address or changes how one takes input: a case without a test comes back with the next edit.

Addresses: everything under `/api/` (behind the login), the signing pages at the signing address (`/s/<link>`, no login), `/welcome` (no login, no data), and the AI server (`modules/ai`, its own login). Last full review: 2027-01-01.

| # | Abuse case | Defence, or n/a and why | Test that proves it |
|---|---|---|---|
| 1 | Price, total, role or owner of a record changed in the request | Every save goes through the entity's field list (`core/server/fields.js`): a field not listed, or not writable by that role, is dropped. Invoices for clients take number and total from the billing system; a consultant's invoice amount is worked out on the server | access: "what only owners see survives when someone else saves", "other websites and odd input are refused"; client-invoices tests |
| 2 | Another ID shows or changes someone else's record | IDs count up on purpose: every record sits behind a login and a role, and `read` filters by the caller. Signing links are 256 random bits and only their SHA-256 is kept | journeys: "no address gives a person of the team what belongs to others"; portal: "each client reads its own facts, and nothing that is ours or of another client" |
| 3 | Admin or diagnostic routes answer without a login | Nothing answers without a login: every address of the API, real or made up, gives the same 401. No `/admin`, `/debug` or `/diag` exists. Signed in, an owner-only route answers 403 where a made-up one answers 404: accepted, the caller is a named person of the team | abuse: "without a login every address of the API answers the same" |
| 4 | No rate limit | The login is the identity provider's, with its own limits. The AI server counts calls per person per minute and per day. Errors sent by a page: 20 an hour per person. **Open:** the signing pages have no limit of their own (see Accepted risks 1) | ai: "limits of the day stop the work"; abuse: "errors: ..." |
| 5 | A provider's webhook is rate limited | n/a: the hub receives no webhook. It reads the billing system and the drive on its own timer | n/a |
| 6 | `null`, a list, a word, broken JSON or a huge body | `api` reads at most 2 MB, counted while reading (`readCapped`), and lets only a plain object through. A file route checks the role before reading a byte, then type and size | abuse: "bodies: ..."; files: "only a real PDF of at most 5 MB" |
| 7 | An error shows a trace, a path or an upstream body | Anything unexpected answers "Something went wrong on our side"; the line is kept in `errors`, which only owners read in Setup. Connectors answer with their own plain sentences | abuse: "errors: a failure answers one plain line"; ai: "errors say nothing of the inside" |
| 8 | A missing secret weakens a check | Without its key a connector is "not ready" and reads nothing. Without a signing address no signing page is served. Without the mail login nothing is sent and the hub says so | connectors: "no key" (409); signing: "a hub with no signing address sends nothing" |
| 9 | CORS echoes an origin | No CORS header is ever sent. Every request that is not a GET needs the hub's own origin and JSON | abuse: "no other site is let in"; access: "other websites and odd input are refused" |
| 10 | A parameter redirects off the site | No redirect takes its address from a parameter | n/a: nothing to send |
| 11 | Script, SQL, mail header or prompt text treated as code; unsafe upload | Every query binds its values. Pages are built with `h()` and text nodes. What a signer types stays plain text. Names given to AI are cleaned. A file must be a real PDF by its bytes | signing: "what a signer types stays plain text"; ai: "names carry no links, emails, lines or hidden characters"; files tests |
| 12 | `.env`, `.git`, config or the server code is served | Only `public/` is published; the server, the tables and the templates stay out of it (`build.mjs`). Someone outside gets a small app, not the hub's code | portal: "they get a small app, not the code of the hub"; access: "the local test login never works on a real address" |
| 13 to 17 | Payments and their webhooks | n/a: the hub takes no payment. Invoices are read from the billing system | n/a |
| 18 | A one-time thing used twice by two requests at once | One open signing request per document (unique index); the signed file is claimed by one statement; the copies go out once (`copies_at`) | signing: "a last step that failed is taken again by whoever looks next, the copies go once" |
| 19 to 21 | Bookings | n/a | n/a |
| 22 | A form mails someone it should not | Only an owner sends mail, to the signer or the billing address saved for that client; nothing public sends mail | signing and client-invoices tests |
| 23 | Bot check | n/a: no public form. The signing page needs its 256-bit link | n/a |
| 24 | A code can be guessed | Signing links: 256 random bits, expire, and stop when withdrawn or replaced | signing: "withdrawn, expired and replaced links stop working" |
| 25 | Someone gives themselves a role | Only owners write `users`; there is always an owner left; one email is one person | access: "costs, logins and team answers stay with the owners", "there is always an owner"; portal: "one email is one person" |

## Accepted risks
1. **The signing address has no rate limit in the code.** A link cannot be guessed, so nothing can be read or signed; a script could still use up the day's free requests. Where the hub sits behind a zone of its own, add a rate limiting rule for `/s/*` there.
2. **People inside.** An owner can read and change everything; every change leaves a line in `audit`.
3. **Most tests here pass on defences that were already in place.** Written on 2027-01-01 with the review: the body cap, the plain-object check and the error list were added then.
