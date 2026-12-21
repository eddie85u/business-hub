// What each kind of person meets, from the first page to the last address they should not reach.
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { hub } from './helpers.mjs';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';
// The modules folder next to this one, wherever the library sits: in its own repo or inside a business's.
const MODULES = fileURLToPath(new URL('../modules', import.meta.url));

// Ana works at Acme, Beto at Birch. Each mark says who may read it.
const SEED = `UPDATE clients SET contacts = 'STAFF-contacts', notes = 'STAFF-notes';
  UPDATE people SET email = 'STAFF@x.co', country = 'STAFF-country', notes = 'STAFF-person';
  UPDATE engagements SET fee_cents = 7123456, scope_triggers = 'STAFF-triggers';
  UPDATE pay_terms SET amount_cents = 7654321;
  INSERT INTO invoices (id, client_id, engagement_id, period, number, amount_cents, status) VALUES (1, 1, 1, '2026-12', 'A-1', 7123456, 'sent'), (2, 2, 2, '2026-12', 'B-1', 7123456, 'sent');
  INSERT INTO pendings (title, who, status, shared) VALUES ('OWNERS-task', 'Owner', 'open', 'no');
  INSERT INTO settings (key, value) VALUES ('ai_on', 'yes'), ('portal_name', 'Example <Co>'), ('portal_contact', 'Olivia'), ('portal_email', 'olivia@x.co');
  INSERT INTO ai_logins (user_id, allowed) SELECT id, 'yes' FROM users WHERE role = 'owner';
  INSERT INTO ai_clients (client_id, allowed, approved_on, proof) VALUES (1, 'yes', '2026-12-16', 'OWNERS-proof');
  INSERT INTO ai_log (at, email, app, tool, result, items) VALUES ('2026-12-16T00:00:00Z', 'owner@x.co', 'OWNERS-app', 'about', 'ok', 0);
  INSERT INTO portal_logins (client_id, name, email) VALUES (1, 'OWNERS-Pat', 'pat@acme.co'), (2, 'Bo', 'bo@birch.co');
  INSERT INTO portal_open VALUES (1, '2026-12-01', 'Owner');`;
const setup = async () => { const x = await hub(); x.db.sql.exec(SEED); return x; };
// Every address any module names, so a new one is tested without anyone remembering.
const reads = () => { const out = new Set(); for (const m of readdirSync(MODULES)) { const f = join(MODULES, m, 'server.js'); if (existsSync(f)) for (const [, n] of readFileSync(f, 'utf8').matchAll(/'GET ([a-z-]+)'/g)) out.add(n); } return [...out, 'all']; };

test('no address gives a person of the team what belongs to others', async () => {
  const { call } = await setup();
  const NOT = {
    'lead@x.co': ['OWNERS', '7654321', '98765', '54321'],
    'ana@x.co': ['OWNERS', 'STAFF', '7654321', '7123456', '98765', 'Birch', 'Beto'],
    'beto@x.co': ['OWNERS', 'STAFF', '7654321', '7123456', '98765', 'Acme', 'Ana'],
    'lost@x.co': ['OWNERS', 'STAFF', '7654321', '7123456', '98765', 'Acme', 'Ana', 'Birch', 'Beto'],
  };
  const names = reads();
  assert.ok(names.length > 5);
  for (const [who, marks] of Object.entries(NOT)) for (const n of names) for (const path of [`/api/${n}`, `/api/${n}/1`, `/api/${n}/2`, `/api/${n}?month=2026-12`]) {
    const r = await call(who, 'GET', path);
    for (const m of marks) assert.ok(!r.text.includes(m), `${who} ${path} reads ${m}: ${r.text.slice(Math.max(0, r.text.indexOf(m) - 60), r.text.indexOf(m) + 20)}`);
  }
});

test('AI access: the lists of who, which clients and what was read are for owners', async () => {
  const { call } = await setup();
  assert.match((await call('owner@x.co', 'GET', '/api/ai-owners')).text, /OWNERS-proof.*OWNERS-app/);
  for (const [who, status] of [['lead@x.co', 403], ['ana@x.co', 403], ['sol@x.co', 403], ['pat@acme.co', 404], ['bo@birch.co', 403], ['stranger@x.co', 403], [null, 401]]) {
    const r = await call(who, 'GET', '/api/ai-owners');
    assert.equal(r.status, status, String(who));
    assert.ok(!r.text.includes('OWNERS'));
    for (const e of ['ai_logins', 'ai_clients']) assert.ok([401, 403, 404].includes((await call(who, 'POST', `/api/rows/${e}`, { user_id: 3, client_id: 2, allowed: 'yes', approved_on: '2026-12-16', proof: 'x' })).status), `${who} ${e}`);
  }
  assert.equal((await call('ana@x.co', 'GET', '/api/all')).data.ai.address, '', 'nor the address, until an owner lets them in');
});

test('someone with nothing to open is told why and what to do, and nothing about the hub', async () => {
  const { call, db } = await setup();
  const says = async (who, text, status = 403) => {
    const r = await call(who, 'GET', '/');
    assert.equal(r.status, status, who);
    assert.match(r.text, text);
    assert.match(r.headers.get('Content-Type'), /text\/html/);
    assert.match(r.headers.get('Content-Security-Policy'), /frame-ancestors 'none'/);
    for (const m of ['OWNERS', 'STAFF', 'Acme', 'Birch', '<script', 'app.js', '<Co>']) assert.ok(!r.text.includes(m), `${who} reads ${m}`);
    return r.text;
  };
  const t = await says('stranger@x.co', /There is no page for this email yet/);
  for (const s of ['stranger@x.co', 'Example &lt;Co&gt;', 'olivia@x.co', '/cdn-cgi/access/logout']) assert.ok(t.includes(s), s);
  await says('gone@x.co', /switched off/);
  await says('bo@birch.co', /almost ready/);
  db.sql.exec("UPDATE clients SET status = 'ended' WHERE id = 1; UPDATE engagements SET end_date = '2026-01-01' WHERE client_id = 1");
  await says('pat@acme.co', /Your page is closed/);
  await says(null, /sign in again/, 401);
  await says("<script>x@x.co", /&lt;script&gt;/);
  // Its look comes with it, and not one line of the hub's code.
  for (const p of ['/theme/theme.css', '/core/base.css']) assert.equal((await call('stranger@x.co', 'GET', p)).status, 200, p);
  for (const p of ['/app.js', '/guest.js', '/core/kernel.js', '/modules/ai/page.js', '/theme/../app.js', '/theme/%2e%2e/app.js', '/theme/..%2fapp.js']) assert.equal((await call('stranger@x.co', 'GET', p)).status, 403, p);
  assert.equal((await call(null, 'GET', '/theme/theme.css')).status, 401);
  assert.deepEqual((await call('stranger@x.co', 'GET', '/api/all')).data, { error: 'This email has no access. Ask an owner to add it' });
});

test('the welcome page is open to anyone and says nothing of what is inside', async () => {
  const { call } = await setup();
  for (const who of [null, 'owner@x.co']) {
    const r = await call(who, 'GET', '/welcome');
    assert.equal(r.status, 200);
    assert.match(r.headers.get('Content-Type'), /text\/html/);
    assert.match(r.headers.get('Content-Security-Policy'), /default-src 'self'/);
    assert.match(r.text, /href="\/\?signin"/);
    assert.match(r.text, /Example &lt;Co&gt;/);
    assert.match(r.text, /olivia@x\.co/);
    assert.match(r.text, /noreply@notify\.cloudflare\.com/, 'says who sends the code');
    for (const m of ['OWNERS', 'STAFF', 'Acme', 'Birch', '<script', '<style', 'style=', 'app.js', '<Co>', '—']) assert.ok(!r.text.includes(m), `welcome reads ${m}`);
  }
  assert.match((await call(null, 'GET', '/welcome/welcome.css')).headers.get('Content-Type'), /text\/css/);
  for (const f of ['theme.css', 'mark.svg', 'fonts/dm-sans-normal-400.woff2']) assert.equal((await call(null, 'GET', `/welcome/${f}`)).status, 200, f);
  for (const p of ['/welcome/app.js', '/welcome/../app.js', '/welcome/index.html', '/welcome/theme/theme.css', '/welcome/x']) {
    const r = await call(null, 'GET', p);
    assert.ok([401, 404].includes(r.status), `${p} ${r.status}`);
    assert.ok(!r.text.includes('page'), `${p} gave a file`);
  }
  assert.equal((await call(null, 'POST', '/welcome', {})).status, 401, 'only reading is open');
  assert.equal((await call(null, 'GET', '/')).status, 401, 'the hub itself still needs a login');
});
