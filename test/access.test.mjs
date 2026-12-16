import test from 'node:test';
import assert from 'node:assert/strict';
import { ALL, hub, token, wrongKey } from './helpers.mjs';

test('nobody gets in without a valid login', async () => {
  const { call } = await hub();
  for (const p of ['/api/all', '/', '/app.js']) assert.equal((await call(null, 'GET', p)).status, 401, p);
  assert.equal((await call('stranger@x.co', 'GET', '/api/all')).status, 403);
  assert.equal((await call('gone@x.co', 'GET', '/api/all')).status, 403);
  for (const bad of [{ key: wrongKey }, { aud: 'other-app' }, { exp: '-1m' }, { iss: 'https://evil.test' }]) {
    const t = await token('owner@x.co', bad);
    assert.equal((await call(null, 'GET', '/api/all', null, { headers: { 'Cf-Access-Jwt-Assertion': t } })).status, 401, Object.keys(bad)[0]);
  }
  assert.equal((await call('owner@x.co', 'GET', '/api/all', null, { env: { ACCESS_AUD: '' } })).status, 503);
  assert.equal((await call('OWNER@x.co', 'GET', '/api/all')).status, 200);
});

test('the local test login never works on a real address', async () => {
  const { call } = await hub();
  const env = { DEV_LOGIN: 'owner@x.co' };
  assert.equal((await call(null, 'GET', '/api/all', null, { env })).status, 401);
  assert.equal((await call(null, 'GET', '/api/all', null, { env, host: 'http://localhost' })).status, 200);
});

test('costs, logins and team answers stay with the owners', async () => {
  const { call } = await hub();
  const lead = await call('lead@x.co', 'GET', '/api/all');
  for (const e of ['costs', 'payments', 'plan_items', 'plans', 'balances', 'users', 'team_surveys', 'guides']) assert.ok(!(e in lead.data.data) && !(e in lead.data.meta), e);
  for (const who of ['lead@x.co', 'ana@x.co']) {
    const r = await call(who, 'GET', '/api/all');
    assert.ok(!r.text.includes('98765') && !r.text.includes('54321') && !r.text.includes('beto private') && !r.text.includes('guide private'));
    assert.equal((await call(who, 'PUT', '/api/settings', { target_gross_pct: 1 })).status, 403);
    assert.equal((await call(who, 'POST', '/api/rows/costs', { month: '2026-12', label: 'x', kind: 'client', amount_cents: 1 })).status, 403);
    assert.equal((await call(who, 'PUT', '/api/rows/users/1', { email: 'a@b.co', name: 'x', role: 'owner', active: 1 })).status, 403);
    assert.equal((await call(who, 'DELETE', '/api/rows/costs/1')).status, 403);
  }
  assert.ok(!(await call('lead@x.co', 'GET', '/api/review/2')).text.includes('beto private'));
  assert.ok((await call('owner@x.co', 'GET', '/api/review/2')).text.includes('beto private'));
  const own = await call('owner@x.co', 'GET', '/api/review/1');
  assert.equal(own.status, 200);
  for (const s of ['98765', '987.65', '2,400', '240000', 'Acme', 'Ana']) assert.ok(!own.text.includes(s), `the packet leaves out ${s}`);
});

test('a member sees only their own seat, with no fees or notes', async () => {
  const { call } = await hub();
  const { data, text } = await call('ana@x.co', 'GET', '/api/all');
  assert.deepEqual(data.data.clients, [{ id: 1, name: 'Acme', status: 'active' }]);
  assert.deepEqual(data.data.people.map((p) => p.name), ['Ana']);
  assert.equal(data.data.engagements.length, 1);
  assert.ok(!('invoices' in data.data) && !('deals' in data.data));
  for (const s of ['240000', '620000', 'secret note', 'private note', 'Birch', 'Beto']) assert.ok(!text.includes(s), s);
  const lost = await call('lost@x.co', 'GET', '/api/all');
  assert.ok(Object.values(lost.data.data).every((rows) => rows.length === 0));
});

test('a member writes only their own days, workload and survey', async () => {
  // Without the timer: with it, days typed by hand are the owner's (test/time.test.mjs).
  const { call } = await hub({ modules: ALL.filter((m) => m !== 'time') });
  const day = (assignment_id, date = '2026-12-01') => ({ assignment_id, date, days: 1 });
  const status = async (...a) => (await call(...a)).status;
  assert.equal(await status('ana@x.co', 'POST', '/api/rows/worklogs', day(1)), 200);
  assert.equal(await status('ana@x.co', 'POST', '/api/rows/worklogs', day(1)), 409, 'same day twice');
  assert.equal(await status('ana@x.co', 'POST', '/api/rows/worklogs', day(2)), 403);
  assert.equal(await status('beto@x.co', 'PUT', '/api/rows/worklogs/1', day(2)), 404, "someone else's row");
  assert.equal(await status('ana@x.co', 'PUT', '/api/rows/worklogs/1', day(2)), 403, 'moving a row to someone else');
  assert.equal(await status('beto@x.co', 'DELETE', '/api/rows/worklogs/1'), 404);
  assert.equal(await status('ana@x.co', 'POST', '/api/rows/workloads', { engagement_id: 2, week_start: '2026-12-07' }), 403);
  assert.equal(await status('ana@x.co', 'POST', '/api/rows/team_surveys', { review_id: 1, person_id: 2 }), 403);
  assert.equal(await status('ana@x.co', 'POST', '/api/rows/team_surveys', { review_id: 2, person_id: 1 }), 403);
  assert.equal(await status('ana@x.co', 'POST', '/api/rows/team_surveys', { review_id: 1, person_id: 1 }), 200);
  assert.equal(await status('ana@x.co', 'PUT', '/api/rows/engagements/1', {}), 403);
  assert.equal(await status('ana@x.co', 'GET', '/api/review/1'), 403);
  assert.equal(await status('ana@x.co', 'POST', '/api/draft-invoices', { month: '2026-12' }), 403);
});

test('other websites and odd input are refused', async () => {
  const { call, db } = await hub();
  const row = { name: 'New', status: 'active' };
  const post = async (path, body, headers) => (await call('owner@x.co', 'POST', path, body, { headers })).status;
  assert.equal(await post('/api/rows/clients', row, { Origin: 'https://evil.test' }), 403);
  assert.equal(await post('/api/rows/clients', row, { 'Content-Type': 'text/plain' }), 415);
  assert.equal(await post('/api/rows/constructor', row), 404);
  assert.equal(await post('/api/rows/audit', row), 404);
  for (const bad of [{ status: 'active' }, { name: 'x', status: 'nope' }, { name: 5, status: 'active' }]) assert.equal(await post('/api/rows/clients', bad), 400);
  for (const date of ['2026-02-30', '2026-13-01', 'soon', 20261201]) assert.equal(await post('/api/rows/worklogs', { assignment_id: 1, date, days: 1 }), 400, String(date));
  assert.equal(await post('/api/rows/costs', { month: '2026-12', label: 'x', kind: 'expense', status: 'paid', amount_cents: 10.5 }), 400);
  assert.equal(await post('/api/rows/worklogs', { assignment_id: 99, date: '2026-12-01', days: 1 }), 400);
  assert.equal(db.sql.prepare('SELECT count(*) AS n FROM clients').get().n, 2);
});

test('there is always an owner, used records survive, and changes leave a trace', async () => {
  const { call, db } = await hub();
  assert.equal((await call('owner@x.co', 'DELETE', '/api/rows/users/1')).status, 400);
  assert.equal((await call('owner@x.co', 'PUT', '/api/rows/users/1', { email: 'owner@x.co', name: 'O', role: 'lead', active: 1 })).status, 400);
  assert.equal((await call('owner@x.co', 'DELETE', '/api/rows/clients/1')).status, 409);
  await call('lead@x.co', 'PUT', '/api/rows/clients/1', { name: 'Acme 2', status: 'active' });
  const a = db.sql.prepare('SELECT * FROM audit').all();
  assert.equal(a.length, 1);
  assert.equal(a[0].email, 'lead@x.co');
  assert.ok(a[0].before.includes('Acme') && a[0].after.includes('Acme 2'));
});

test('deals move between stages, keep their order and leave a trail', async () => {
  const { call, db } = await hub();
  const move = (who, body) => call(who, 'POST', '/api/move-deal', body);
  assert.equal((await move('ana@x.co', { id: 1, stage_id: 2 })).status, 403);
  assert.equal((await move('lead@x.co', { id: 1, stage_id: 99 })).status, 404);
  assert.equal((await move('lead@x.co', { id: 1, stage_id: '2' })).status, 400);
  assert.equal((await move('lead@x.co', { id: 1, stage_id: 2, before_id: 3 })).status, 200);
  const order = (s) => db.sql.prepare('SELECT id FROM deals WHERE stage_id = ? ORDER BY position').all(s).map((r) => r.id);
  assert.deepEqual(order(2), [1, 3]);
  await move('lead@x.co', { id: 1, stage_id: 2 });
  assert.deepEqual(order(2), [3, 1]);
  await move('lead@x.co', { id: 1, stage_id: 6, reason: 'Chose another firm' });
  const { data } = (await call('lead@x.co', 'GET', '/api/all')).data;
  assert.deepEqual(data.notes.map((n) => [n.kind, n.body, n.author]), [['moved', 'Lead to Call', 'Lead'], ['moved', 'Call to Lost: Chose another firm', 'Lead']]);
  assert.equal(data.deals[0].lost_reason, 'Chose another firm');
  // Changing the stage in the form counts as a move too.
  await call('lead@x.co', 'PUT', '/api/rows/deals/2', { title: 'Two', kind: 'new', billing: 'monthly', stage_id: 3 });
  assert.equal(db.sql.prepare('SELECT body FROM notes WHERE deal_id = 2').get().body, 'Lead to Proposal');
});

test('notes are signed by the login and cannot be rewritten', async () => {
  const { call, db } = await hub();
  const note = { deal_id: 1, kind: 'call', body: 'Spoke today', author: 'Somebody else', email: 'x@y.co' };
  const { data: { id } } = await call('lead@x.co', 'POST', '/api/rows/notes', note);
  assert.equal(db.sql.prepare('SELECT author FROM notes WHERE id = ?').get(id).author, 'Lead');
  assert.equal((await call('lead@x.co', 'PUT', `/api/rows/notes/${id}`, note)).status, 403);
  assert.equal((await call('owner@x.co', 'DELETE', `/api/rows/notes/${id}`)).status, 403);
  assert.equal((await call('ana@x.co', 'POST', '/api/rows/notes', note)).status, 403);
  assert.equal((await call('lead@x.co', 'POST', '/api/rows/notes', { kind: 'moved', body: 'x', deal_id: 1 })).status, 400);
  assert.equal((await call('lead@x.co', 'POST', '/api/rows/notes', { kind: 'note', body: 'x' })).status, 400);
  assert.equal((await call('lead@x.co', 'DELETE', `/api/rows/notes/${id}`)).status, 200);
});

test('stages can be renamed, added and reordered, never left without an outcome', async () => {
  const { call, db } = await hub();
  const { data: { stages } } = (await call('lead@x.co', 'GET', '/api/all')).data;
  const put = (who, list) => call(who, 'POST', '/api/stages', { stages: list });
  assert.equal((await put('ana@x.co', stages)).status, 403);
  assert.equal((await put('lead@x.co', stages.filter((s) => s.outcome !== 'won'))).status, 400);
  assert.equal((await put('lead@x.co', stages.filter((s) => s.id !== 1))).status, 409);
  assert.equal((await put('lead@x.co', [...stages, { ...stages[0], id: undefined }])).status, 400);
  const [lead, ...rest] = stages;
  assert.equal((await put('lead@x.co', [{ name: 'New enquiry', outcome: 'open', win_pct: 5, stale_days: 7 }, { ...lead, name: 'Qualified' }, ...rest.filter((s) => s.id !== 4)])).status, 200);
  assert.deepEqual(db.sql.prepare('SELECT name FROM stages ORDER BY position').all().map((s) => s.name), ['New enquiry', 'Qualified', 'Call', 'Proposal', 'Won', 'Lost']);
});

test('what only owners see survives when someone else saves', async () => {
  const { call, all } = await hub();
  const { data } = (await call('lead@x.co', 'GET', '/api/all')).data;
  assert.ok(!('cost_cents' in data.deals[0]));
  await call('lead@x.co', 'PUT', '/api/rows/deals/1', { title: 'One, again', kind: 'new', billing: 'monthly', stage_id: 1, cost_cents: 5 });
  assert.deepEqual(all('SELECT title, cost_cents FROM deals WHERE id = 1'), [{ title: 'One, again', cost_cents: 54321 }]);
});

test('deleting a deal takes its trail along; a client in use stays', async () => {
  const { call, all } = await hub();
  await call('lead@x.co', 'POST', '/api/rows/notes', { deal_id: 1, kind: 'note', body: 'x' });
  assert.equal((await call('lead@x.co', 'DELETE', '/api/rows/deals/1')).status, 200);
  assert.equal(all('SELECT count(*) AS n FROM notes')[0].n, 0);
});
