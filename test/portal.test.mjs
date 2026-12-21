import test from 'node:test';
import assert from 'node:assert/strict';
import { ALL, hub } from './helpers.mjs';
import { clientView } from '../modules/portal/view.js';
import { invoiceState, ready, stillIn } from '../modules/portal/rules.js';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';
// The modules folder next to this one, wherever the library sits: in its own repo or inside a business's.
const MODULES = fileURLToPath(new URL('../modules', import.meta.url));

/* Two direct clients that share Ana, and a partner (3) with two end clients (4, 5). Whatever a client must never read holds LEAK.
   Each client's own facts carry its name, so a mix-up shows. */
const SEED = `DELETE FROM clients; DELETE FROM people; DELETE FROM engagements; DELETE FROM assignments; DELETE FROM pay_terms; DELETE FROM costs; DELETE FROM reviews; DELETE FROM team_surveys; DELETE FROM deals;
  INSERT INTO clients (id, name, legal_name, billing_name, status, contacts, systems, notes, partner_id) VALUES
    (1, 'Acme', 'LEAK', 'LEAK', 'active', 'LEAK', 'LEAK', 'LEAK', NULL), (2, 'Birch', NULL, NULL, 'active', NULL, NULL, 'LEAK', NULL), (3, 'Partner', NULL, NULL, 'active', 'LEAK', NULL, 'LEAK', NULL),
    (4, 'Cedar', NULL, NULL, 'active', NULL, NULL, 'LEAK', 3), (5, 'Dogwood', NULL, NULL, 'ended', NULL, NULL, 'LEAK', 3), (6, 'LEAK still a lead', NULL, NULL, 'lead', NULL, NULL, NULL, 3);
  INSERT INTO people (id, name, email, country, billing_name, notes) VALUES (1, 'Ana', 'LEAK@x.co', 'LEAK', 'LEAK', 'LEAK'), (2, 'LEAK Beto did not agree', NULL, NULL, NULL, NULL), (3, 'Carla', NULL, NULL, NULL, 'LEAK');
  INSERT INTO cards (person_id, line, agreed) VALUES (1, 'English C1', 'yes'), (2, 'LEAK', 'no'), (3, NULL, 'yes');
  INSERT INTO engagements (id, client_id, role, agreement_no, entity, billing, fee_cents, rate_cents, hours_week, start_date, end_date, scope, scope_triggers) VALUES
    (1, 1, 'Acme clerk', 'LEAK', 'LEAK', 'fixed', 240000, NULL, 20, '2026-06-01', NULL, 'LEAK', 'LEAK'), (2, 2, 'Birch clerk', NULL, NULL, 'fixed', 260000, NULL, 20, '2026-07-01', NULL, NULL, NULL),
    (3, 4, 'Cedar senior', NULL, NULL, 'by the hour', 777777, 2800, 40, '2026-08-01', NULL, NULL, NULL), (4, 5, 'Dogwood clerk', NULL, NULL, 'fixed', 250000, NULL, 40, '2026-05-01', '2026-09-30', NULL, NULL);
  INSERT INTO assignments (id, engagement_id, person_id, start_date, end_date, hours_week, notes) VALUES (1, 1, 1, '2026-06-01', NULL, 13, 'LEAK'), (2, 2, 1, '2026-07-01', NULL, 17, 'LEAK'), (3, 3, 3, '2026-08-01', NULL, NULL, 'LEAK'), (4, 1, 2, '2026-09-01', NULL, NULL, NULL), (5, 2, 3, '2026-07-01', '2026-07-31', NULL, NULL);
  INSERT INTO worklogs (assignment_id, date, days, hours, note) VALUES (1, '2026-12-01', 1, 7.77, 'LEAK');
  INSERT INTO pay_terms (person_id, amount_cents, start_date, notes) VALUES (1, 987654, '2026-06-01', 'LEAK');
  INSERT INTO costs (month, label, client_id, amount_cents) VALUES ('2026-11', 'LEAK', 1, 876543);
  INSERT INTO notes (client_id, body, at, author, email) VALUES (1, 'LEAK', '2026-12-01', 'LEAK', 'LEAK');
  INSERT INTO invoices (id, client_id, engagement_id, period, number, amount_cents, issue_date, due_date, paid_date, status, notes) VALUES
    (1, 1, 1, '2026-11', 'ACME-1', 240000, '2026-11-01', '2026-11-06', '2026-11-05', 'paid', 'LEAK'), (2, 1, 1, '2026-12', 'ACME-2', 240000, '2026-12-01', '2026-12-06', NULL, 'sent', 'LEAK'),
    (3, 1, 1, '2027-01', 'LEAK draft', 1, NULL, NULL, NULL, 'draft', NULL), (4, 1, 1, '2026-10', 'LEAK void', 1, '2026-10-01', NULL, NULL, 'void', NULL), (5, 1, 1, '2026-12', NULL, 999, '2026-12-02', NULL, NULL, 'sent', 'LEAK'),
    (6, 2, 2, '2026-12', 'BIRCH-1', 260000, '2026-12-01', '2026-12-20', NULL, 'sent', NULL), (7, 3, 3, '2026-12', 'PART-1', 112000, '2026-12-01', '2027-01-30', NULL, 'sent', NULL), (8, 1, 2, '2026-09', 'ACME-0', 100, '2026-09-01', NULL, NULL, 'sent', NULL),
    (9, 4, 3, '2026-03', 'LEAK billed to the project itself', 1, '2026-03-01', NULL, NULL, 'sent', NULL);
  INSERT INTO files (id, client_id, kind, title, state, shown, file_key, size, sha256, added_on, added_by) VALUES
    (1, 1, 'agreement', 'Acme agreement', 'in use', 'yes', 'LEAK1', 1, 'LEAK', '2026-12-01', 'LEAK'), (2, 1, 'NDA', 'LEAK not shown', 'in use', 'no', 'LEAK2', 1, 'b', '2026-12-01', 'LEAK'), (3, 1, 'tax form', 'LEAK', 'in use', 'no', 'LEAK3', 1, 'c', '2026-12-01', 'LEAK'),
    (4, 2, 'agreement', 'Birch agreement', 'in use', 'yes', 'LEAK4', 1, 'd', '2026-12-01', 'LEAK'), (5, 3, 'agreement', 'Partner agreement', 'in use', 'yes', 'LEAK5', 1, 'e', '2026-12-01', 'LEAK'), (6, 4, 'agreement', 'LEAK signed with the end client', 'in use', 'yes', 'LEAK6', 1, 'f', '2026-12-01', 'LEAK');`;
const DAY = '2026-12-16';
const setup = async () => { const x = await hub(); x.db.sql.exec(SEED); return x; };

test('each client reads its own facts, and nothing that is ours or of another client', async () => {
  const { db } = await setup();
  const MINE = { 1: ['Acme', 'ACME'], 2: ['Birch', 'BIRCH'], 3: ['Partner', 'PART-', 'Cedar', 'Dogwood'] };
  for (const id of [1, 2, 3]) {
    const text = JSON.stringify(await clientView(db, id, DAY));
    for (const s of ['LEAK', '777777', '7.77', '987654', '876543', '999']) assert.ok(!text.includes(s), `${id} reads ${s}`);
    for (const [other, names] of Object.entries(MINE)) for (const s of names) assert.equal(text.includes(s), Number(other) === id, `${id}: ${s}`);
  }
  for (const id of [4, 5, 6, 99, null]) assert.equal(await clientView(db, id, DAY), null, `${id} has no dashboard`);
});

test('the answer has exactly these parts, so a new column never slips in', async () => {
  const { db } = await setup();
  const v = await clientView(db, 1, DAY);
  const keys = (o) => Object.keys(o).sort().join(' ');
  assert.equal(keys(v), 'invoices more name papers partner projects seats team');
  assert.equal(keys(v.seats[0]), 'billing hours_week notice_days price_cents project role since term_months');
  assert.equal(keys(v.team[0]), 'line name project role since');
  assert.equal(keys(v.invoices[0]), 'amount_cents due_date issue_date lines number period state');
  assert.equal(keys(v.invoices[0].lines[0]), 'amount_cents concept project');
  assert.equal(keys(v.papers[0]), 'id kind signed_on title');
  assert.equal(keys((await clientView(db, 3, DAY)).projects[0]), 'name seats since status');
});

test('a direct client: invoices with their state, its shared person, its signed papers', async () => {
  const { db } = await setup();
  const v = await clientView(db, 1, DAY);
  assert.deepEqual(v.invoices.map((i) => `${i.number} ${i.state} ${i.lines[0].concept}`), ['ACME-2 overdue Acme clerk', 'ACME-0 open null', 'ACME-1 paid Acme clerk'], 'a seat of someone else on an invoice by mistake is not named');
  assert.deepEqual(v.team.map((t) => [t.name, t.since]), [['Ana', '2026-06-01']]);
  assert.equal(v.seats[0].hours_week, 20, 'the hours of the seat, never how one person splits the week');
  assert.deepEqual(v.papers.map((p) => p.id), [1]);
  assert.equal(v.partner, false);
});

test('a partner: the same by project, with its rate and never our estimate', async () => {
  const { db } = await setup();
  const v = await clientView(db, 3, DAY);
  assert.deepEqual(v.projects, [{ name: 'Cedar', status: 'active', seats: 1, since: '2026-08-01' }, { name: 'Dogwood', status: 'ended', seats: 0, since: null }]);
  assert.deepEqual(v.seats.map((s) => [s.project, s.billing, s.price_cents]), [['Cedar', 'by the hour', 2800]]);
  assert.deepEqual(v.invoices.map((i) => [i.number, i.lines[0].project]), [['PART-1', 'Cedar']]);
  assert.deepEqual(v.team.map((t) => [t.name, t.project]), [['Carla', 'Cedar']]);
});

test('one invoice kept as two rows is read as one', async () => {
  const { db } = await setup();
  db.sql.exec("INSERT INTO invoices (client_id, engagement_id, period, number, amount_cents, issue_date, due_date, paid_date, status) VALUES (3, NULL, '2026-12', 'PART-1', 8000, '2026-12-01', '2026-12-10', NULL, 'sent'), (2, 2, '2026-12', 'PART-1', 5, NULL, NULL, NULL, 'sent')");
  const { invoices } = await clientView(db, 3, DAY);
  assert.deepEqual(invoices.map((i) => [i.number, i.amount_cents, i.state]), [['PART-1', 120000, 'overdue']], 'and the same number of another client never joins it');
  assert.deepEqual(invoices[0].lines.map((l) => [l.project, l.amount_cents]).sort((a, b) => a[1] - b[1]), [[null, 8000], ['Cedar', 112000]]);
});

test('the preview is for owners only, and tells them what is missing', async () => {
  const { call, db } = await setup();
  for (const who of ['lead@x.co', 'ana@x.co', 'sol@x.co']) {
    assert.equal((await call(who, 'GET', '/api/client-view/1')).status, 403);
    assert.ok(!('cards' in (await call(who, 'GET', '/api/all')).data.data));
  }
  db.count.queries = 0;
  const { data } = await call('owner@x.co', 'GET', '/api/client-view/1');
  assert.ok(db.count.queries <= 50);
  assert.deepEqual(data.waiting, { people: [{ id: 2, name: 'LEAK Beto did not agree' }], unnumbered: 1, direct: 0 });
  assert.equal((await call('owner@x.co', 'GET', '/api/client-view/3')).data.waiting.direct, 1, 'an owner learns what a partner will not see');
  assert.equal((await call('owner@x.co', 'GET', '/api/client-view/4')).status, 409);
  assert.equal((await call('owner@x.co', 'GET', '/api/client-view/99')).status, 404);
  assert.equal((await call('owner@x.co', 'GET', '/api/client-view')).status, 404);
  const small = await hub({ modules: ['services', 'portal'] });
  assert.equal((await small.call('owner@x.co', 'GET', '/api/client-view/1')).status, 200, 'without invoices or files');
});

test('where an invoice stands', () => {
  const s = (o) => invoiceState({ status: 'sent', due_date: null, paid_date: null, ...o }, DAY);
  assert.deepEqual([s({}), s({ due_date: '2026-12-15' }), s({ due_date: DAY }), s({ due_date: '2026-12-23' }), s({ due_date: '2026-12-24' }), s({ status: 'paid', due_date: '2026-01-01' }), s({ paid_date: DAY, due_date: '2026-01-01' })], ['open', 'overdue', 'due soon', 'due soon', 'open', 'paid', 'paid']);
});

/* ---------- someone outside ---------- */
// pat reads Acme (1), dana reads the partner (3). bo belongs to Birch (2), whose page is closed.
const OUT = `INSERT INTO portal_logins (id, client_id, name, email) VALUES (1, 1, 'Pat', 'pat@acme.co'), (2, 2, 'Bo', 'bo@birch.co'), (3, 3, 'Dana', 'dana@partner.co');
  INSERT INTO portal_open (client_id, at, author) VALUES (1, '2026-12-01', 'Owner'), (3, '2026-12-01', 'Owner');`;
const outside = async (more) => { const x = await hub(more); x.db.sql.exec(SEED); x.db.sql.exec(OUT); for (const i of [1, 2, 3, 4, 5, 6]) await x.env.FILES.put(`LEAK${i}`, new Uint8Array([37, 80, 68, 70, 45, i])); return x; };
const MARKS = ['LEAK', '777777', '7.77', '987654', '876543', '999'];

test('a client and a partner read their own page and nothing else', async () => {
  const { call, db } = await outside();
  const MINE = { 'pat@acme.co': ['Acme', 'ACME'], 'bo@birch.co': ['Birch', 'BIRCH'], 'dana@partner.co': ['PART-', 'Cedar', 'Dogwood'] };
  for (const who of ['pat@acme.co', 'dana@partner.co']) {
    db.count.queries = 0;
    const r = await call(who, 'GET', '/api/all');
    assert.equal(r.status, 200);
    assert.ok(db.count.queries <= 50);
    for (const s of MARKS) assert.ok(!r.text.includes(s), `${who} reads ${s}`);
    for (const [other, names] of Object.entries(MINE)) for (const s of names) assert.equal(r.text.includes(s), other === who, `${who}: ${s}`);
    assert.equal(Object.keys(r.data).sort().join(' '), 'currency data guest meta prefs us user view');
    assert.deepEqual([r.data.meta, r.data.data, Object.keys(r.data.user).sort().join(' ')], [{}, {}, 'name role']);
    assert.equal((await call(who, 'GET', '/')).status, 200);
  }
  assert.equal((await call('pat@acme.co', 'GET', '/api/all')).data.user.role, 'client');
  assert.equal((await call('dana@partner.co', 'GET', '/api/all')).data.user.role, 'partner');
  // Capitals in the email are the same person.
  assert.equal((await call('PAT@acme.co', 'GET', '/api/all')).data.view.name, 'Acme');
});

test('every other address of the hub is closed to them, whatever the module', async () => {
  const { call, all } = await outside();
  const { readFileSync, readdirSync, existsSync } = await import('node:fs');
  // Every address named in any module, so a new one is tested without anyone remembering.
  const named = new Set(['GET rows', 'PUT settings', 'PUT prefs', 'POST sync', 'POST import']);
  for (const m of readdirSync(MODULES)) { const f = join(MODULES, m, 'server.js'); if (existsSync(f)) for (const [, v, n] of readFileSync(f, 'utf8').matchAll(/'(GET|POST|PUT|DELETE) ([a-z-]+)'/g)) named.add(`${v} ${n}`); }
  assert.ok(named.size > 25);
  const before = JSON.stringify(all('SELECT * FROM users') .concat(all('SELECT * FROM portal_open'), all('SELECT * FROM portal_checks'), all('SELECT * FROM settings')));
  for (const who of ['pat@acme.co', 'dana@partner.co']) {
    for (const x of named) {
      const [method, name] = x.split(' ');
      for (const path of [`/api/${name}`, `/api/${name}/1`, `/api/${name}/3`]) {
        if (method === 'GET' && (name === 'all' || name === 'file')) continue;
        const r = await call(who, method, path, { client_id: 1, item: 'billing', done: true, open: true, email: who, role: 'owner' });
        assert.equal(r.status, 404, `${who} ${method} ${path}`);
        for (const s of MARKS) assert.ok(!r.text.includes(s));
      }
    }
    for (const e of ['clients', 'people', 'users', 'invoices', 'files', 'cards', 'portal_logins', 'pendings', 'costs', 'settings']) for (const [m, p] of [['GET', ''], ['POST', ''], ['PUT', '/1'], ['DELETE', '/1']]) assert.equal((await call(who, m, `/api/rows/${e}${p}`, { name: 'x' })).status, 404);
    for (const p of ['/api/all/1/2', '/api/file/1/2', '/api/', '/api/constructor', '/api/__proto__']) assert.equal((await call(who, 'GET', p)).status, 404, p);
  }
  assert.equal(JSON.stringify(all('SELECT * FROM users') .concat(all('SELECT * FROM portal_open'), all('SELECT * FROM portal_checks'), all('SELECT * FROM settings'))), before);
});

test('papers: only the ones on their page, and each opening is kept', async () => {
  const { call, all } = await outside();
  const can = async (who) => { const ok = []; for (let i = 0; i <= 8; i += 1) { const r = await call(who, 'GET', `/api/file/${i}`); if (r.status === 200) ok.push(i); else assert.equal(r.status, 404); } return ok; };
  assert.deepEqual(await can('pat@acme.co'), [1]);
  assert.deepEqual(await can('dana@partner.co'), [5]);
  assert.deepEqual(all("SELECT email, row_id FROM audit WHERE entity = 'files' AND action = 'open'"), [{ email: 'pat@acme.co', row_id: 1 }, { email: 'dana@partner.co', row_id: 5 }]);
  assert.equal((await call('owner@x.co', 'GET', '/api/file/2')).status, 200, 'an owner still opens every one');
  assert.equal((await call('lead@x.co', 'GET', '/api/file/1')).status, 403);
});

test('who gets in is decided on every request', async () => {
  const { call, db } = await outside();
  const st = async (who = 'pat@acme.co') => (await call(who, 'GET', '/api/all')).status;
  assert.equal(await st('bo@birch.co'), 403, 'a closed page');
  assert.equal((await call('bo@birch.co', 'GET', '/')).status, 403);
  assert.equal(await st('nobody@acme.co'), 403);
  assert.equal(await st(null), 401);
  for (const [sql, back] of [["UPDATE clients SET status = 'lead' WHERE id = 1", "UPDATE clients SET status = 'active' WHERE id = 1"], ['UPDATE clients SET partner_id = 3 WHERE id = 1', 'UPDATE clients SET partner_id = NULL WHERE id = 1'], ['DELETE FROM portal_open WHERE client_id = 1', "INSERT INTO portal_open VALUES (1, '2026-12-01', 'Owner')"]]) {
    assert.equal(await st(), 200);
    db.sql.exec(sql);
    assert.equal(await st(), 403, sql);
    db.sql.exec(back);
  }
  // A login of the team that was switched off never comes back as a client.
  db.sql.exec("UPDATE portal_logins SET email = 'gone@x.co' WHERE id = 1");
  assert.equal(await st('gone@x.co'), 403);
  const without = await hub({ modules: ['services'] });
  assert.equal((await without.call('pat@acme.co', 'GET', '/api/all')).status, 403);
  assert.deepEqual([stillIn({ status: 'ended', last_day: '2026-09-17' }, DAY), stillIn({ status: 'ended', last_day: '2026-09-16' }, DAY), stillIn({ status: 'ended', last_day: null }, DAY), stillIn({ status: 'active' }, DAY)], [true, false, false, true]);
});

test('it opens only when nothing is missing, and only an owner opens it', async () => {
  const { call, db, all } = await outside();
  const get = async (id) => (await call('owner@x.co', 'GET', '/api/portal-access')).data.clients.find((c) => c.id === id);
  const check = (item, done = true, id = 2) => call('owner@x.co', 'POST', '/api/portal-check', { client_id: id, item, done });
  const open = (on = true, id = 2) => call('owner@x.co', 'POST', '/api/portal-open', { client_id: id, open: on });
  for (const who of ['lead@x.co', 'ana@x.co', 'sol@x.co']) for (const [m, p] of [['GET', 'portal-access'], ['POST', 'portal-check'], ['POST', 'portal-open']]) assert.equal((await call(who, m, `/api/${p}`, { client_id: 2, item: 'read', done: true, open: true })).status, 403);
  db.count.queries = 0;
  assert.deepEqual((await get(2)).missing, ['billing', 'read', 'agreed', 'list']);
  assert.ok(db.count.queries <= 50);
  assert.deepEqual((await call('owner@x.co', 'GET', '/api/portal-access')).data.clients.map((c) => [c.name, c.role]), [['Acme', 'client'], ['Birch', 'client'], ['Partner', 'partner']], 'never an end client of a partner, nor a lead');
  assert.deepEqual((await get(1)).waiting.map((p) => p.id), [2]);
  assert.ok((await get(1)).missing.includes('invoices'), 'one has no number');
  assert.equal((await open()).status, 409);
  assert.equal((await check('people')).status, 400, 'what the hub works out cannot be ticked');
  for (const i of ['billing', 'read', 'agreed', 'list']) assert.equal((await check(i)).status, 200);
  // A new person asks for two of them again.
  const add = (body) => call('owner@x.co', 'POST', '/api/rows/portal_logins', body);
  assert.equal((await add({ client_id: 2, name: 'Kim', email: 'kim@birch.co' })).status, 200);
  assert.deepEqual((await get(2)).missing, ['agreed', 'list']);
  for (const i of ['agreed', 'list']) await check(i);
  assert.equal((await call('kim@birch.co', 'GET', '/api/all')).status, 403);
  assert.equal((await open()).status, 200);
  assert.equal((await call('kim@birch.co', 'GET', '/api/all')).status, 200);
  assert.equal((await check('read', false)).status, 409, 'not while it is open');
  assert.equal((await add({ client_id: 2, name: 'New', email: 'new@birch.co' })).status, 409, 'nobody new walks into an open page');
  assert.equal((await open(false)).status, 200);
  assert.equal((await call('kim@birch.co', 'GET', '/api/all')).status, 403);
  assert.deepEqual(all("SELECT action FROM audit WHERE entity = 'portal_open' ORDER BY id").map((a) => a.action), ['open', 'close']);
  for (const id of [4, 6, 99, '2', null]) assert.equal((await open(true, id)).status, 404, `${id}`);
});

test('one email is one person: of the team or of a client, never both', async () => {
  const { call, db, all } = await outside();
  const add = (body) => call('owner@x.co', 'POST', '/api/rows/portal_logins', body);
  for (const [body, status] of [[{ client_id: 1, name: 'Z', email: 'LEAD@x.co' }, 409], [{ client_id: 2, name: 'Z', email: 'Pat@acme.co' }, 409], [{ client_id: 4, name: 'Z', email: 'z@z.co' }, 400], [{ client_id: 6, name: 'Z', email: 'z@z.co' }, 400], [{ client_id: 99, name: 'Z', email: 'z@z.co' }, 400]]) assert.equal((await add(body)).status, status, body.email);
  assert.equal((await call('owner@x.co', 'POST', '/api/rows/users', { email: 'pat@acme.co', name: 'Pat', role: 'owner', active: 1 })).status, 409);
  assert.equal((await call('lead@x.co', 'POST', '/api/rows/portal_logins', { client_id: 2, name: 'Z', email: 'z@z.co' })).status, 403);
  assert.ok(!('portal_logins' in (await call('lead@x.co', 'GET', '/api/all')).data.data));
  assert.equal((await call('owner@x.co', 'PUT', '/api/rows/clients/1', { name: 'Acme', status: 'active', partner_id: 3 })).status, 409, 'its people would lose their page without a word');
  // A deleted client leaves nothing open for whoever takes its number.
  db.sql.exec("INSERT INTO clients (id, name, status) VALUES (50, 'Short', 'active'); INSERT INTO portal_checks VALUES (50, 'read', 'x', 'x')");
  assert.equal((await call('owner@x.co', 'DELETE', '/api/rows/clients/50')).status, 200);
  assert.deepEqual(all('SELECT * FROM portal_checks WHERE client_id = 50'), []);
});

test('what others change never puts something new on an open page', async () => {
  const { call, db, all } = await outside();
  const put = (who, id, body) => call(who, 'PUT', `/api/rows/clients/${id}`, body);
  const before = (await call('dana@partner.co', 'GET', '/api/all')).text;
  // Birch under the partner would show Birch's seat and fee to it.
  assert.equal((await put('lead@x.co', 2, { name: 'Birch', status: 'active', partner_id: 3 })).status, 403);
  assert.equal((await call('lead@x.co', 'POST', '/api/rows/clients', { name: 'New', status: 'active', partner_id: 3 })).status, 403);
  assert.equal((await call('owner@x.co', 'POST', '/api/rows/clients', { name: 'New', status: 'active', partner_id: 3 })).status, 409);
  assert.equal((await call('dana@partner.co', 'GET', '/api/all')).text, before);
  assert.equal((await put('lead@x.co', 4, { name: 'Cedar', status: 'active', partner_id: 3 })).status, 200, 'a lead still edits it when that stays the same');
  // Closed, it goes in, and the page has to be read again.
  db.sql.exec("DELETE FROM portal_open WHERE client_id = 3; INSERT INTO portal_checks VALUES (3, 'read', 'x', 'x')");
  assert.equal((await call('owner@x.co', 'POST', '/api/rows/clients', { name: 'New', status: 'active', partner_id: 3 })).status, 200);
  assert.deepEqual(all('SELECT * FROM portal_checks WHERE client_id = 3'), []);
  // A delete that is refused changes nothing.
  assert.equal((await call('lead@x.co', 'DELETE', '/api/rows/clients/1')).status, 409);
  assert.equal((await call('pat@acme.co', 'GET', '/api/all')).status, 200);
  // Ended long ago: out. Back as a client: still out until an owner opens it.
  db.sql.exec("UPDATE clients SET status = 'ended' WHERE id = 1; UPDATE engagements SET end_date = '2025-01-01' WHERE client_id = 1");
  assert.equal((await call('pat@acme.co', 'GET', '/api/all')).status, 403);
  assert.equal((await put('lead@x.co', 1, { name: 'Acme', status: 'paused' })).status, 200);
  assert.equal((await call('pat@acme.co', 'GET', '/api/all')).status, 403);
  assert.equal(all("SELECT count(*) AS n FROM audit WHERE entity = 'portal_open' AND action = 'close'")[0].n, 1);
});

test('they get a small app, not the code of the hub', async () => {
  const asked = [];
  const { call } = await outside({ env: { ASSETS: { fetch: async (r) => { asked.push(new URL(r.url).pathname); return new Response('x'); } } } });
  for (const p of ['/', '/app.js', '/core/kernel.js', '/theme/theme.css', '/modules/portal/page.js', '/modules/portal/rules.js']) assert.equal((await call('pat@acme.co', 'GET', p)).status, 200, p);
  for (const p of ['/modules/financials/page.js', '/modules/hiring/rules.js', '/connectors/csv/csv.js', '/core/../modules/crm/page.js', '/core/%2e%2e/modules/crm/page.js']) assert.equal((await call('pat@acme.co', 'GET', p)).status, 404, p);
  assert.ok(asked.includes('/guest.js') && !asked.includes('/app.js'));
  assert.equal((await call('owner@x.co', 'GET', '/app.js')).status, 200);
  assert.equal(asked.at(-1), '/app.js');
});

test('the last 60 invoices, each one whole', async () => {
  const { db } = await setup();
  db.sql.exec(Array.from({ length: 70 }, (_, i) => `INSERT INTO invoices (client_id, period, number, amount_cents, issue_date, due_date, status) VALUES (2, '2025-01', 'B${i}', 100, '2025-01-0${1 + (i % 9)}', '2025-02-01', 'paid'), (2, '2025-01', 'B${i}', 900, '2025-01-0${1 + (i % 9)}', '2025-02-01', 'paid');`).join(''));
  const { invoices } = await clientView(db, 2, DAY);
  assert.equal(invoices.length, 60);
  assert.equal(invoices[0].number, 'BIRCH-1', 'what is to pay stays');
  assert.ok(invoices.slice(1).every((i) => i.amount_cents === 1000));
});

test('the list of what is missing', () => {
  const full = { people: 1, seats: 1, numbered: 2, unnumbered: 0, waiting: 0, papers: 1 };
  const by = Object.fromEntries(['billing', 'read', 'agreed', 'list'].map((i) => [i, { at: 'x', author: 'Owner' }]));
  assert.deepEqual(ready(full, by).missing, []);
  assert.deepEqual(ready({ ...full, waiting: 2, papers: 0 }, by).missing, [], 'good to have, not needed');
  assert.deepEqual(ready({ people: 0, seats: 0, numbered: 0, unnumbered: 1, waiting: 0, papers: 0 }, {}).missing, ['people', 'seats', 'invoices', 'billing', 'read', 'agreed', 'list']);
});

test('with more invoices than the page holds, it says so and cuts none in half', async () => {
  const { db } = await setup();
  assert.equal((await clientView(db, 1, DAY)).more, false);
  for (let n = 0; n < 65; n += 1) db.sql.exec(`INSERT INTO invoices (client_id, engagement_id, period, number, amount_cents, issue_date, paid_date, status) VALUES (1, 1, '2026-01', 'OLD-${n}', 100, '2026-01-01', '2026-01-02', 'paid'), (1, 1, '2026-01', 'OLD-${n}', 50, '2026-01-01', '2026-01-02', 'paid')`);
  const v = await clientView(db, 1, DAY);
  assert.equal(v.more, true);
  assert.equal(v.invoices.length, 60);
  assert.ok(v.invoices.some((i) => i.number === 'ACME-2'), 'one to pay is never the one left out');
  for (const i of v.invoices.filter((x) => x.number.startsWith('OLD'))) assert.equal(i.amount_cents, 150);
});

test('the page someone outside gets never carries the name of the hub', async () => {
  const { call } = await outside({ env: { ASSETS: { fetch: async () => new Response('<title>Inner Hub</title><h1>Inner Hub</h1>', { headers: { ETag: 'x' } }) } } });
  for (const path of ['/', '/index.html']) {
    const r = await call('pat@acme.co', 'GET', path);
    assert.ok(r.status === 200 && !r.text.includes('Inner Hub'), path);
    assert.equal(r.headers.get('ETag'), null);
  }
  assert.ok((await call('owner@x.co', 'GET', '/')).text.includes('Inner Hub'));
});
