// The abuse cases of ABUSE-CASES.md that had no test of their own. The others are named there, next to the test that proves each.
import test from 'node:test';
import assert from 'node:assert/strict';
import { hub, token } from './helpers.mjs';

test('bodies: null, a list, a word, a number, broken JSON and a huge one are refused before anything is read', async () => {
  const { worker, env, all } = await hub();
  const post = async (body, more = {}) => (await worker.fetch(new Request('https://hub.test/api/rows/clients', { method: 'POST', body,
    headers: { 'Cf-Access-Jwt-Assertion': await token('owner@x.co'), Origin: 'https://hub.test', 'Content-Type': 'application/json', ...more } }), env)).status;
  for (const bad of ['null', '[]', '[{"name":"x","status":"active"}]', '"x"', '7', '{"name":', '']) assert.equal(await post(bad), 400, bad);
  // Too big by what it says, and too big without saying so.
  assert.equal(await post('{}', { 'Content-Length': String(3 * 1048576) }), 413);
  assert.equal(await post(JSON.stringify({ name: 'x'.repeat(2 * 1048576 + 10), status: 'active' })), 413);
  assert.equal(all('SELECT count(*) AS n FROM clients')[0].n, 2);
  assert.equal(all('SELECT count(*) AS n FROM errors')[0].n, 0);
});

test('errors: a failure answers one plain line, and only the owners read what it was', async () => {
  const { call, db, all } = await hub();
  db.sql.exec('ALTER TABLE prefs RENAME TO prefs_gone');
  const r = await call('lead@x.co', 'GET', '/api/all');
  assert.deepEqual([r.status, r.data], [500, { error: 'Something went wrong on our side' }]);
  assert.ok(!/prefs|sqlite|table/i.test(r.text));
  db.sql.exec('ALTER TABLE prefs_gone RENAME TO prefs');
  assert.deepEqual(all('SELECT source, place, email FROM errors'), [{ source: 'server', place: 'GET /api/all', email: null }]);
  assert.match(all('SELECT message FROM errors')[0].message, /prefs/);
  // A page that broke on someone's screen: kept with their login, cut to size, and twenty an hour at most.
  assert.equal((await call('ana@x.co', 'POST', '/api/client-error', { message: 'x'.repeat(900), place: '#time', email: 'owner@x.co', source: 'server' })).status, 200);
  assert.deepEqual(all("SELECT source, place, email, length(message) AS n FROM errors WHERE source = 'page'"), [{ source: 'page', place: '#time', email: 'ana@x.co', n: 300 }]);
  for (const bad of [{}, { message: 7 }, { message: '' }]) assert.equal((await call('ana@x.co', 'POST', '/api/client-error', bad)).status, 400);
  for (let i = 0; i < 25; i += 1) await call('ana@x.co', 'POST', '/api/client-error', { message: `again ${i}` });
  assert.equal(all("SELECT count(*) AS n FROM errors WHERE email = 'ana@x.co'")[0].n, 20);
  assert.equal((await call(null, 'POST', '/api/client-error', { message: 'x' })).status, 401);
  assert.equal((await call('owner@x.co', 'GET', '/api/all')).data.errors.length, 21);
  for (const who of ['lead@x.co', 'ana@x.co', 'sol@x.co']) assert.equal((await call(who, 'GET', '/api/all')).data.errors, undefined, who);
  // Only the newest 300 stay.
  db.sql.exec(`INSERT INTO errors (at, source, message) SELECT '2026-01-01T00:00:00.000Z', 'server', 'old' FROM json_each('[${Array(400).fill(0).join(',')}]')`);
  await call('beto@x.co', 'POST', '/api/client-error', { message: 'newest' });
  assert.equal(all('SELECT count(*) AS n FROM errors')[0].n, 300);
});

test('without a login every address of the API answers the same, real or made up, and no other site is let in', async () => {
  const { call } = await hub();
  const shut = await Promise.all(['/api/all', '/api/made-up', '/api/rows/users', '/api/rows/nothing', '/api/admin', '/api/debug'].map(async (p) => { const r = await call(null, 'GET', p); return `${r.status} ${r.text}`; }));
  assert.equal(new Set(shut).size, 1);
  assert.ok(shut[0].startsWith('401'));
  // No answer ever names another origin as allowed, asked nicely or not.
  for (const [method, path] of [['OPTIONS', '/api/all'], ['GET', '/api/all'], ['POST', '/api/rows/clients']]) {
    const r = await call('owner@x.co', method, path, method === 'POST' ? { name: 'x', status: 'active' } : undefined, { headers: { Origin: 'https://example.org', 'Access-Control-Request-Method': 'POST' } });
    assert.equal(r.headers.get('Access-Control-Allow-Origin'), null, `${method} ${path}`);
    if (method !== 'GET') assert.equal(r.status, 403);
  }
});

test('every answer of the API says which build gave it', async () => {
  const { call } = await hub();
  const build = (await call('owner@x.co', 'GET', '/api/all')).headers.get('X-Hub-Build');
  assert.match(build, /^[a-z0-9]{6,}$/);
  assert.equal((await call('owner@x.co', 'GET', '/api/made-up')).headers.get('X-Hub-Build'), build);
  assert.equal((await call('owner@x.co', 'POST', '/api/rows/clients', { status: 'active' })).headers.get('X-Hub-Build'), build);
});
