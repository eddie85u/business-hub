import test from 'node:test';
import assert from 'node:assert/strict';
import { hub } from './helpers.mjs';

const row = { title: 'Hidden question', who: 'Sam', detail: 'Pay', advice: 'Yes', due_date: null, status: 'open', answer: null };
const OTHERS = ['lead@x.co', 'ana@x.co', 'sol@x.co'];
const post = (call, who, path, body) => call(who, 'POST', `/api/${path}`, body);

test("a task is only for owners until it is shared, and an answer needs words", async () => {
  const { call, all } = await hub();
  const { data } = await post(call, 'owner@x.co', 'rows/pendings', row);
  await post(call, 'owner@x.co', 'task-note', { id: data.id, body: 'Hidden note' });
  for (const who of OTHERS) {
    const { text } = await call(who, 'GET', '/api/all');
    assert.ok(!text.includes('Hidden'), who);
    assert.notEqual((await call(who, 'PUT', `/api/rows/pendings/${data.id}`, row)).status, 200, who);
    assert.equal((await call(who, 'DELETE', `/api/rows/pendings/${data.id}`)).status, who === 'lead@x.co' ? 404 : 403, who);
    for (const [path, body] of [['task-note', { body: 'x' }], ['task-stage', { status: 'done' }], ['task-seen', {}]]) assert.equal((await post(call, who, path, { id: data.id, ...body })).status, 404, `${who} ${path}`);
  }
  assert.equal((await post(call, 'ana@x.co', 'rows/pendings', row)).status, 403);
  assert.equal((await call('owner@x.co', 'PUT', `/api/rows/pendings/${data.id}`, { ...row, status: 'answered' })).status, 400);
  assert.equal((await post(call, 'owner@x.co', 'task-stage', { id: data.id, status: 'answered' })).status, 400);
  assert.equal((await post(call, 'owner@x.co', 'task-stage', { id: data.id, status: 'gone' })).status, 400);
  assert.equal((await post(call, 'owner@x.co', 'task-stage', { id: data.id, status: 'answered', answer: 'Yes' })).status, 200);
  assert.deepEqual(all('SELECT status, answer, shared FROM pendings')[0], { status: 'answered', answer: 'Yes', shared: 'no' });
  assert.deepEqual(all('SELECT body FROM pending_notes ORDER BY id').map((n) => n.body), ['Added it for Sam', 'Hidden note', 'Answered: Yes']);
  assert.equal(all("SELECT count(*) AS n FROM audit WHERE entity = 'pendings' AND action = 'change'")[0].n, 1);
  assert.equal((await call('owner@x.co', 'DELETE', `/api/rows/pendings/${data.id}`)).status, 200);
  assert.equal(all('SELECT count(*) AS n FROM pending_notes')[0].n, 0);
});

test('a shared task reaches the leads and the people of its client, and only its person moves it', async () => {
  const { call, all } = await hub();
  const add = async (who, more) => (await post(call, who, 'rows/pendings', { ...row, ...more })).data.id;
  const acme = await add('owner@x.co', { title: 'For Acme', client_id: 1, shared: 'yes' });
  const hers = await add('owner@x.co', { title: 'For Ana', who: null, person_id: 1, shared: 'yes' });
  const birch = await add('lead@x.co', { title: 'For Birch', client_id: 2, shared: 'no' });
  assert.deepEqual(all('SELECT who, shared FROM pendings WHERE id > 1'), [{ who: 'Ana', shared: 'yes' }, { who: 'Sam', shared: 'yes' }], 'a lead cannot hide a task, and the person gives the name');
  const sees = async (who) => (await call(who, 'GET', '/api/all')).data.data.pendings.map((p) => p.title);
  assert.deepEqual(await sees('lead@x.co'), ['For Acme', 'For Ana', 'For Birch']);
  assert.deepEqual(await sees('ana@x.co'), ['For Acme', 'For Ana']);
  assert.deepEqual(await sees('beto@x.co'), ['For Birch']);
  assert.deepEqual(await sees('lost@x.co'), []);
  assert.equal((await post(call, 'ana@x.co', 'task-note', { id: acme, body: 'Half way' })).status, 200);
  assert.equal((await post(call, 'ana@x.co', 'task-note', { id: birch, body: 'x' })).status, 404);
  assert.equal((await post(call, 'ana@x.co', 'task-note', { id: acme, body: '  ' })).status, 400);
  assert.equal((await post(call, 'ana@x.co', 'task-stage', { id: acme, status: 'done' })).status, 403);
  assert.equal((await post(call, 'ana@x.co', 'task-stage', { id: hers, status: 'doing' })).status, 200);
  assert.equal((await call('lead@x.co', 'DELETE', `/api/rows/pendings/${acme}`)).status, 403);
  assert.equal((await post(call, 'owner@x.co', 'rows/pendings', { ...row, who: null })).status, 400);
  // When Ana stops working there, the tasks of that client go away.
  all("UPDATE assignments SET end_date = '2026-01-01' WHERE person_id = 1 RETURNING id");
  assert.deepEqual(await sees('ana@x.co'), ['For Ana']);
});

test('what others wrote is new until you open it, for you alone', async () => {
  const { call, db } = await hub();
  const { id } = (await post(call, 'owner@x.co', 'rows/pendings', { ...row, person_id: 1, shared: 'yes' })).data;
  const tasks = async (who) => { const t = (await call(who, 'GET', '/api/all')).data.tasks; return t.notes.filter((n) => !n.mine && n.id > (t.seen[id] ?? 0)).length; };
  assert.deepEqual([await tasks('owner@x.co'), await tasks('ana@x.co'), await tasks('lead@x.co')], [0, 1, 1]);
  await post(call, 'ana@x.co', 'task-seen', { id });
  await post(call, 'ana@x.co', 'task-note', { id, body: 'Done today' });
  assert.deepEqual([await tasks('owner@x.co'), await tasks('ana@x.co'), await tasks('lead@x.co')], [1, 0, 2]);
  assert.ok(!(await call('ana@x.co', 'GET', '/api/all')).text.includes('owner@x.co'), 'no email goes out with a note');
  db.count.queries = 0;
  await call('owner@x.co', 'GET', '/api/all');
  assert.ok(db.count.queries <= 50, `${db.count.queries} queries`);
});

test('it works without the seats', async () => {
  const { call } = await hub({ modules: ['pending'] });
  await post(call, 'owner@x.co', 'rows/pendings', { ...row, person_id: 1, shared: 'yes' });
  assert.equal((await call('ana@x.co', 'GET', '/api/all')).data.data.pendings.length, 1);
});
