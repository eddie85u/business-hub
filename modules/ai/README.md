# AI access

People connect their own AI assistant (Claude, ChatGPT, Claude Code or any tool that speaks MCP over HTTP with OAuth) and ask the hub questions. Read only.

## How it works
1. The assistant calls `https://<the AI address>/mcp`. Cloudflare Access stops it and opens a login: the person's email and a one-time code. There is no key to create, keep or leak.
2. Access lets it through with a signed note of who it is. Our server checks the signature, then that the hub has AI on, that an owner let this person in, and that they accepted the terms. It checks on every call, so switching someone off works at once. Someone of the team with a step missing (terms, let in, or the whole hub off) can connect and see the names of the tools, but every tool only answers what is missing, who fixes it and where, and reads nothing. An error there would only show as "can't connect". An email that is not of the team gets nothing. Refusals go to the Worker's logs with the reason, never with who or what.
3. The tool reads with the same roles as the hub, leaves out the clients that did not agree, writes the read in the log and answers.

| File | What it holds |
|---|---|
| `mcp.js` | The AI server: the checks, the tools and what each one gives, field by field |
| `rules.js` | Limits, terms, the list of tools and what is never there. The page and the server both use it |
| `server.js`, `page.js` | The hub's side: who, which clients, terms, the log, and the steps to connect |

**Tools:** `about`, `month_summary`, `list_clients`, `list_invoices`, `who_works_where`, `open_items`. The server tells each assistant what they take and how to behave (`guide` in `mcp.js`), so it needs no other manual.

An invoice to a partner that names no seat could be for a project nobody approved. While that partner has one, those invoices stay out and the answer says how many (`excluded_invoices`).

**Never there, for anyone:** costs, margins, pay, tax papers, files, notes, contacts, surveys, and the owners' list.

**Words that make sense on their own:** someone may use it with no one to explain. So an empty answer carries a `note` (no client approved yet), `about` gives the address of the help, going too fast is said in words, and the page in the hub ends with "If something does not work".

## Why a server and an address of its own
The permission an assistant gets opens everything in its Access application. On the hub's own address it would also open the addresses that change records. Here it opens six questions and nothing else, and it has no key of any other system. Access also needs the root of the address for the OAuth login.

## Turn it on (once for each business)
1. `ai` in the modules of `hub.config.js`, and the settings `ai_address` and `ai_name` (what assistants show). Run the migration `0180` by hand, before the push.
2. A second wrangler file (`main = "dist/ai.js"`): the same database, a rate limit called `LIMITER`, and `AI_HOST`, `ACCESS_TEAM_DOMAIN` and `ACCESS_AUD`. Anything missing: everyone is refused. `HUB_URL` is the hub's address, for the messages.
3. Cloudflare Zero Trust > Access controls > Applications > a new self-hosted one for the AI address. Policy: the emails typed one by one, one-time code only. Session: 24 hours.
4. In its Advanced settings, turn on **Managed OAuth**. Redirect addresses allowed: `https://claude.ai/api/mcp/auth_callback`, `https://chatgpt.com/connector_platform_oauth_redirect`, `https://chatgpt.com/connector/oauth/*`, and localhost only if someone uses Claude Code (loopback stays off). Access token: 15 minutes. Grant: 1 week.
5. Copy the application's audience tag to `ACCESS_AUD` and deploy.
6. In the hub: Access > AI > Turn on, let people in, and mark the clients that agreed.

**Check before real use** (the first live hub passed on 2026-12-16: an address not on the list is refused, PKCE is required, and the screen names the app even with a login already open): the login shows a screen with the name of the app that asks, every time a new one connects. If it lets a new app in without asking, do not use it: a link could then connect a stranger's app with your login.

**To stop someone:** Switch off in Access, AI. Then Zero Trust > Team & resources > Users > revoke their session, and take the email off the policy.

## Limits and cost
30 calls a minute and 300 a day for each person, 1,000 a day for everyone, and at most 500,000 rows read a day: a tenth of what Cloudflare's free plan gives the whole account. Past a limit the assistant is told to wait; nobody is charged and the hub keeps working.

Checked 2026-12-16: the free plan gives 100,000 requests and 5 million rows read a day for the whole account, and past that it stops until 00:00 UTC, it does not bill. The paid plan is $5 a month for the whole account, with 10 million requests and 25 billion rows a month. Logins are free up to 50 people, then $7 a person a month. So logins cost first, not AI. Each person pays for their own assistant.

## Not done
- Writing (phase 2): the assistant proposes, a person accepts in the hub.
- The 2026-07-28 version of MCP. The server speaks 2025-03-26 to 2025-11-25, which newer assistants fall back to.
- The month end list, so the role `assistant` only gets `about`.
