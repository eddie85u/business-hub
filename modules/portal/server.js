// What a client or a partner reads: its own dashboard. Owners prepare it, look at it and open it; until then nobody outside gets in.
// Someone outside never becomes a hub user: the server gives them two addresses (`guest` below) and refuses every other one (core/server/hub.js).
import { needed, pick } from '../../core/server/fields.js';
import { clientView } from './view.js';
import { ABOUT_PEOPLE, ITEMS, ready, stillIn } from './rules.js';

const ownersOnly = (ctx) => { if (ctx.user.role !== 'owner') throw new ctx.Refused(403, 'Owners only'); };
const us = (s) => ({ name: s.portal_name || s.our_legal_name || '', contact: s.portal_contact || '', email: s.portal_email || '' });
const lastDay = '(SELECT max(end_date) FROM engagements WHERE client_id = c.id OR client_id IN (SELECT id FROM clients WHERE partner_id = c.id))';

/* ---------- someone outside ---------- */
// Read on every request, so closing it or taking a person off the list works at once.
async function find(db, email, today) {
  const c = await db.prepare(`SELECT l.id, l.name, l.last_seen, c.id AS client_id, c.status, ${lastDay} AS last_day, EXISTS (SELECT 1 FROM clients WHERE partner_id = c.id AND status <> 'lead') AS partner
    FROM portal_logins l JOIN portal_open o ON o.client_id = l.client_id JOIN clients c ON c.id = l.client_id WHERE l.email = ? AND c.partner_id IS NULL`).bind(email).first();
  return c && stillIn(c, today) ? { id: c.id, name: c.name, role: c.partner ? 'partner' : 'client', client_id: c.client_id, last_seen: c.last_seen } : null;
}
// Why a person on the list of a client gets no page: it is not open yet, or the work ended. Anyone else is not told a thing.
async function why(db, email) {
  const c = await db.prepare('SELECT c.status FROM portal_logins l JOIN clients c ON c.id = l.client_id WHERE l.email = ?').bind(email).first();
  return c && (c.status === 'ended' ? 'ended' : 'soon');
}
const has = (ctx) => (e) => Boolean(ctx.reg.entities[e]);
async function dashboard(ctx) {
  const { user, db } = ctx;
  if (user.last_seen !== ctx.today) await db.prepare('UPDATE portal_logins SET last_seen = ?1 WHERE id = ?2').bind(ctx.today, user.id).run();
  const s = await ctx.settings();
  const view = await clientView(db, user.client_id, ctx.today, has(ctx));
  if (!view) throw new ctx.Refused(404, 'Not found');
  return { guest: true, currency: s.currency ?? 'USD', user: { name: user.name, role: user.role }, meta: {}, data: {}, prefs: { tabs: { order: [], hide: [] }, blocks: {} }, us: us(s), view };
}
// Only a paper its own dashboard lists. Any other one looks the same as one that does not exist.
async function paper(ctx, _body, id) {
  const files = ctx.reg.modules.find((m) => m.name === 'files');
  const f = files && await ctx.db.prepare("SELECT * FROM files WHERE id = ?1 AND client_id = ?2 AND shown = 'yes' AND state = 'in use' AND kind <> 'tax form'").bind(id ?? 0, ctx.user.client_id).first();
  if (!f) throw new ctx.Refused(404, 'Not found');
  return files.serve(ctx, f);
}

/* ---------- owners ---------- */
// What each client and partner still needs. One question for each kind of fact, however many clients there are.
async function standing(ctx) {
  const { db } = ctx;
  const all = async (q, ...a) => (await db.prepare(q).bind(...a).all()).results;
  const clients = await all(`SELECT c.id, c.name, c.status, ${lastDay} AS last_day FROM clients c WHERE c.partner_id IS NULL AND c.status <> 'lead' ORDER BY c.name`);
  const all2 = await all("SELECT id, name, partner_id FROM clients WHERE status <> 'lead'");
  const payer = new Map(all2.map((c) => [c.id, c.partner_id ?? c.id]));
  const logins = await all('SELECT id, client_id, name, email, last_seen FROM portal_logins ORDER BY name');
  const open = await all('SELECT client_id, at, author FROM portal_open');
  const checks = await all('SELECT client_id, item, at, author FROM portal_checks');
  const seats = await all('SELECT client_id, count(*) AS n FROM engagements WHERE end_date IS NULL OR end_date >= ?1 GROUP BY client_id', ctx.today);
  const people = await all(`SELECT DISTINCT e.client_id, p.id, p.name FROM assignments a JOIN engagements e ON e.id = a.engagement_id JOIN people p ON p.id = a.person_id LEFT JOIN cards k ON k.person_id = p.id
    WHERE (a.end_date IS NULL OR a.end_date >= ?1) AND (e.end_date IS NULL OR e.end_date >= ?1) AND p.status <> 'ended' AND COALESCE(k.agreed, 'no') <> 'yes' ORDER BY p.name`, ctx.today);
  const invoices = has(ctx)('invoices') ? await all("SELECT client_id, sum(number IS NOT NULL) AS numbered, sum(number IS NULL) AS unnumbered FROM invoices WHERE status IN ('sent', 'paid') GROUP BY client_id") : [];
  const papers = has(ctx)('files') ? await all("SELECT client_id, count(*) AS n FROM files WHERE shown = 'yes' AND state = 'in use' AND kind <> 'tax form' GROUP BY client_id") : [];
  const { email: contact } = us(await ctx.settings());
  return clients.map((c) => {
    const mine = (list) => list.filter((x) => x.client_id === c.id);
    // Seats and people come with the projects of a partner. Invoices and papers are its own only, as in the dashboard.
    const under = (list) => list.filter((x) => payer.get(x.client_id) === c.id);
    const waiting = [...new Map(under(people).map((p) => [p.id, { id: p.id, name: p.name }])).values()];
    const [bill] = mine(invoices);
    const facts = { people: mine(logins).length, seats: under(seats).reduce((t, x) => t + x.n, 0), numbered: bill?.numbered ?? 0, unnumbered: bill?.unnumbered ?? 0, waiting: waiting.length, papers: mine(papers)[0]?.n ?? 0, contact };
    const { items, missing } = ready(facts, Object.fromEntries(mine(checks).map((x) => [x.item, { at: x.at, author: x.author }])));
    const [o] = mine(open);
    return { id: c.id, name: c.name, status: c.status, role: all2.some((x) => x.partner_id === c.id) ? 'partner' : 'client', projects: all2.filter((x) => x.partner_id === c.id).map((x) => x.name),
      open: o ? { at: o.at, author: o.author } : null, ended: !stillIn(c, ctx.today), logins: mine(logins).map(({ client_id, ...l }) => l), items, missing, waiting, unnumbered: facts.unnumbered };
  });
}
const list = async (ctx) => { ownersOnly(ctx); return { clients: await standing(ctx) }; };
async function one(ctx, id) {
  const c = Number.isInteger(id) && (await standing(ctx)).find((x) => x.id === id);
  if (!c) throw new ctx.Refused(404, 'Not found');
  return c;
}
async function check(ctx, body) {
  ownersOnly(ctx);
  const item = ITEMS.find((i) => i.id === body?.item && i.by === 'owner');
  if (!item || typeof body.done !== 'boolean') throw new ctx.Refused(400, 'Bad request');
  const c = await one(ctx, body.client_id);
  if (!body.done && c.open) throw new ctx.Refused(409, 'Close it first. People are reading it now');
  const { at, author } = ctx.stamp();
  if (body.done) await ctx.db.prepare('INSERT OR REPLACE INTO portal_checks (client_id, item, at, author) VALUES (?, ?, ?, ?)').bind(c.id, item.id, at, author).run();
  else await ctx.db.prepare('DELETE FROM portal_checks WHERE client_id = ? AND item = ?').bind(c.id, item.id).run();
  await ctx.audit(body.done ? 'confirm' : 'undo', 'portal_checks', c.id, null, { item: item.id });
  return { ok: true };
}
async function open(ctx, body) {
  ownersOnly(ctx);
  if (typeof body?.open !== 'boolean') throw new ctx.Refused(400, 'Bad request');
  const c = await one(ctx, body.client_id);
  if (body.open && c.ended) throw new ctx.Refused(409, 'This client ended more than 90 days ago');
  if (body.open && c.missing.length) throw new ctx.Refused(409, `Not yet. Missing: ${ITEMS.filter((i) => c.missing.includes(i.id)).map((i) => i.name.toLowerCase()).join(', ')}`);
  const { at, author } = ctx.stamp();
  if (body.open) await ctx.db.prepare('INSERT OR IGNORE INTO portal_open (client_id, at, author) VALUES (?, ?, ?)').bind(c.id, at, author).run();
  else await ctx.db.prepare('DELETE FROM portal_open WHERE client_id = ?').bind(c.id).run();
  await ctx.audit(body.open ? 'open' : 'close', 'portal_open', c.id, null, { people: c.logins.map((l) => l.email) });
  return { ok: true };
}
// The same page they read, for an owner to check first.
async function preview(ctx, _body, id) {
  ownersOnly(ctx);
  const client = await ctx.db.prepare('SELECT id, partner_id FROM clients WHERE id = ?').bind(id ?? 0).first();
  if (!client) throw new ctx.Refused(404, 'Not found');
  if (client.partner_id) throw new ctx.Refused(409, 'This client comes through a partner. Only the partner gets a dashboard');
  // What a project paid us directly is never shown to its partner; the owner should know it is left out.
  const direct = has(ctx)('invoices') ? (await ctx.db.prepare("SELECT count(*) AS n FROM invoices WHERE client_id IN (SELECT id FROM clients WHERE partner_id = ?) AND status IN ('sent', 'paid')").bind(client.id).first()).n : 0;
  const s = await ctx.settings();
  const access = (await standing(ctx)).find((c) => c.id === client.id) ?? null;
  return { view: await clientView(ctx.db, client.id, ctx.today, has(ctx)), currency: s.currency ?? 'USD', us: us(s), access, waiting: { people: access?.waiting ?? [], unnumbered: access?.unnumbered ?? 0, direct } };
}

export default {
  name: 'portal',
  title: 'Client dashboard',
  adds: 'The page a client or a partner reads: its seats, team, invoices and signed papers. Owners prepare it, check it and open it, one client at a time.',
  needs: ['services'],
  entities: {
    cards: { one: 'Team card', read: ['owner'], write: ['owner'], fields: [
      ['person_id', 'ref', 'Person', { ref: 'people', required: true, cascade: true }], ['line', 'text', 'One line for the client (languages, certificates)'],
      ['agreed', 'pick', 'They agreed that clients see their name and this line', pick('no', 'yes')]] },
    portal_logins: { one: 'Person of the client', later: true, read: ['owner'], write: ['owner'], fields: [
      ['client_id', 'ref', 'Client or partner', { ref: 'clients', required: true }], ['name', 'text', 'Name', needed], ['email', 'email', 'Email', needed], ['last_seen', 'date', 'Last visit', { auto: true }]] } },
  settings: [
    ['portal_name', 'text', 'Client dashboard: our name, as clients read it (empty: the legal name)', { default: '' }],
    ['portal_contact', 'text', 'Client dashboard: the person they can write to', { default: '' }],
    ['portal_email', 'text', 'Client dashboard: the email they can write to', { default: '' }]],
  async before(ctx, entity, row, before) {
    const { db, Refused } = ctx;
    if (entity === 'portal_logins' && row) {
      const c = await db.prepare('SELECT partner_id, status FROM clients WHERE id = ?').bind(row.client_id).first();
      if (c.partner_id) throw new Refused(400, 'This client comes through a partner. Only people of the partner get in');
      if (c.status === 'lead') throw new Refused(400, 'This one is not a client yet');
      if (await db.prepare('SELECT 1 AS x FROM users WHERE email = ? COLLATE NOCASE').bind(row.email).first()) throw new Refused(409, 'That email is already a login of the team');
      // Nobody new walks into a page that is open: it is closed, checked and opened again.
      const moved = !before || before.email.toLowerCase() !== row.email.toLowerCase() || before.client_id !== row.client_id;
      if (moved && await db.prepare('SELECT 1 AS x FROM portal_open WHERE client_id = ?').bind(row.client_id).first()) throw new Refused(409, 'Their page is open now. Close it, add the person, and open it again');
    }
    if (entity === 'users' && row && await db.prepare('SELECT 1 AS x FROM portal_logins WHERE email = ?').bind(row.email).first()) throw new Refused(409, 'That email belongs to a client. It cannot be a login of the team too');
    if (entity === 'clients' && row) {
      // Who a client comes through decides who reads its seats and fees. Never by accident, and never on a page someone is reading.
      const through = row.partner_id ?? null;
      if (through !== (before?.partner_id ?? null)) {
        if (ctx.user.role !== 'owner') throw new Refused(403, 'Only an owner can change who this client comes through');
        if (through && await db.prepare('SELECT 1 AS x FROM portal_open WHERE client_id = ?').bind(through).first()) throw new Refused(409, 'The page of that partner is open. Close it in Access, Clients, then add this client');
        if (through && before && await db.prepare('SELECT 1 AS x FROM portal_logins WHERE client_id = ?').bind(before.id).first()) throw new Refused(409, 'This client has people who read its own page. Take them off first, in Access, Clients');
      }
    }
  },
  async after(ctx, entity, row, before, id) {
    const { db } = ctx;
    const ask = (client, items) => db.prepare(`DELETE FROM portal_checks WHERE client_id = ? AND item IN (${items.map(() => '?').join(', ')})`).bind(client, ...items).run();
    const shut = async (client, why) => { if (await db.prepare('DELETE FROM portal_open WHERE client_id = ? RETURNING client_id').bind(client).first()) await ctx.audit('close', 'portal_open', client, null, { why }); };
    if (entity === 'clients') {
      // A partner with one more client has a page nobody has read yet.
      if (row.partner_id && row.partner_id !== before?.partner_id) await ask(row.partner_id, ['read']);
      // A client that comes back is opened again by an owner, not by its old yes.
      if (before?.status === 'ended' && row.status !== 'ended') await shut(id, 'it was ended');
    }
    if (entity !== 'portal_logins') return;
    if (before && before.email.toLowerCase() === row.email.toLowerCase() && before.client_id === row.client_id) return;
    // `before` already refused an open page. This closes it if it was opened in that same second.
    await shut(row.client_id, 'a new person');
    await ask(row.client_id, ABOUT_PEOPLE);
  },
  // Ids can come back: nothing of a deleted client stays for the next one.
  gone: ({ db }, entity, id) => (entity === 'clients' ? ['portal_open', 'portal_checks'].map((t) => db.prepare(`DELETE FROM ${t} WHERE client_id = ?`).bind(id)) : []),
  guest: { find, why, routes: { 'GET all': dashboard, 'GET file': paper }, files: ['/modules/portal/page.js', '/modules/portal/rules.js'] },
  routes: { 'GET client-view': preview, 'GET portal-access': list, 'POST portal-check': check, 'POST portal-open': open },
};
