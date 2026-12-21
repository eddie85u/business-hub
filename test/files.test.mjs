import test from 'node:test';
import assert from 'node:assert/strict';
import { hub } from './helpers.mjs';
import { MAX } from '../modules/files/rules.js';

const pdf = (text = 'one') => new TextEncoder().encode(`%PDF-1.7 ${text}`);
const about = (more = {}) => ({ 'Content-Type': 'application/pdf', 'X-About': encodeURIComponent(JSON.stringify({ client_id: 1, kind: 'agreement', title: 'Señor & Co. "agreement"', signed_on: '2026-12-01', ...more })) });
const put = (call, body = pdf(), more = {}, who = 'owner@x.co', headers = {}) => call(who, 'POST', '/api/file', body, { headers: { ...about(more), ...headers } });
const row = { client_id: 1, kind: 'agreement', title: 'Agreement', signed_on: '2026-12-01', state: 'in use', shown: 'no' };

test('an owner keeps a signed PDF and opens it, and both leave a trace', async () => {
  const { call, all, env } = await hub();
  const { status, data } = await put(call);
  assert.equal(status, 200);
  const r = await call('owner@x.co', 'GET', `/api/file/${data.id}`);
  assert.equal(r.status, 200);
  assert.equal(r.text, '%PDF-1.7 one');
  assert.equal(r.headers.get('Content-Type'), 'application/pdf');
  assert.equal(r.headers.get('Content-Disposition'), 'inline; filename="Senor  Co. agreement.pdf"');
  assert.equal(r.headers.get('X-Content-Type-Options'), 'nosniff');
  assert.match(r.headers.get('Content-Security-Policy'), /default-src 'none'.*sandbox/);
  assert.equal(r.headers.get('Cache-Control'), 'private, no-store');
  assert.deepEqual(all("SELECT action, email FROM audit WHERE entity = 'files'"), [{ action: 'add', email: 'owner@x.co' }, { action: 'open', email: 'owner@x.co' }]);
  const [key] = env.FILES.kept.keys();
  assert.match(key, /^files\/[0-9a-f-]{36}\.pdf$/, 'nothing someone typed goes into the name');
  assert.ok(!(await call('owner@x.co', 'GET', '/api/all')).text.includes(key), 'and the page never learns it');
});

test('nobody but an owner sees, opens, adds or changes a file', async () => {
  const { call } = await hub();
  const { data } = await put(call, pdf(), { title: 'Hidden paper' });
  for (const who of ['lead@x.co', 'ana@x.co', 'sol@x.co', 'lost@x.co']) {
    assert.ok(!(await call(who, 'GET', '/api/all')).text.includes('Hidden paper'), who);
    assert.equal((await call(who, 'GET', `/api/file/${data.id}`)).status, 403, who);
    assert.equal((await put(call, pdf('two'), {}, who)).status, 403, who);
    assert.equal((await call(who, 'PUT', `/api/rows/files/${data.id}`, row)).status, 403, who);
    assert.equal((await call(who, 'DELETE', `/api/rows/files/${data.id}`)).status, 403, who);
  }
  for (const who of [null, 'stranger@x.co', 'gone@x.co']) assert.ok([401, 403].includes((await call(who, 'GET', `/api/file/${data.id}`)).status));
});

test('only a real PDF of at most 5 MB, sent from the hub itself, gets in', async () => {
  const { call, env } = await hub();
  const bad = async (...a) => (await put(call, ...a)).status;
  assert.equal(await bad(new TextEncoder().encode('<html>%PDF-')), 400);
  assert.equal(await bad(new Uint8Array(0)), 400);
  const big = new Uint8Array(MAX + 1); big.set(pdf());
  assert.equal(await bad(big), 413);
  assert.equal(await bad(pdf(), {}, 'owner@x.co', { 'Content-Type': 'text/html' }), 415);
  assert.equal(await bad(pdf(), {}, 'owner@x.co', { Origin: 'https://evil.test' }), 403);
  assert.equal(await bad(pdf(), {}, 'owner@x.co', { 'X-About': '%7Bnot json' }), 400);
  assert.equal(await bad(pdf(), {}, 'owner@x.co', { 'X-About': '' }), 400);
  assert.equal(await bad(pdf(), { client_id: 99 }), 400);
  assert.equal(await bad(pdf(), { kind: 'passport' }), 400);
  assert.equal(await bad(pdf(), { title: '' }), 400);
  assert.equal(await bad(pdf(), { signed_on: '2999-01-01' }), 400);
  assert.equal(env.FILES.kept.size, 0, 'nothing refused is kept');
  assert.equal((await call('owner@x.co', 'POST', '/api/rows/files', row)).status, 409, 'a record with no PDF');
  // Other routes still take JSON only.
  assert.equal((await call('owner@x.co', 'POST', '/api/rows/clients', pdf(), { headers: about() })).status, 415);
});

test('replacing keeps the one before as old, and the same file never enters twice', async () => {
  const { call, all } = await hub();
  const { data: a } = await put(call);
  assert.equal((await put(call)).status, 409);
  await call('owner@x.co', 'PUT', `/api/rows/files/${a.id}`, { ...row, shown: 'yes' });
  assert.equal((await put(call, pdf('two'), { replaces: a.id, client_id: 2 })).status, 409, 'not across clients');
  const { data: b } = await put(call, pdf('two'), { replaces: a.id });
  assert.deepEqual(all('SELECT id, state, shown FROM files'), [{ id: a.id, state: 'old', shown: 'no' }, { id: b.id, state: 'in use', shown: 'no' }]);
  assert.equal((await put(call, pdf('three'), { replaces: a.id })).status, 409, 'already replaced');
});

test('a save that fails half way leaves nothing behind, and only owners get to send bytes', async () => {
  const { call, all, db, env } = await hub();
  const { data: a } = await put(call);
  db.sql.exec("CREATE TRIGGER broken BEFORE UPDATE ON files BEGIN SELECT RAISE(ABORT, 'broken'); END");
  assert.equal((await put(call, pdf('two'), { replaces: a.id })).status, 500);
  assert.deepEqual(all('SELECT id, state FROM files'), [{ id: a.id, state: 'in use' }]);
  assert.equal(env.FILES.kept.size, 1);
  // A lead is turned away before the size is even looked at.
  assert.equal((await put(call, new Uint8Array(MAX + 1), {}, 'lead@x.co')).status, 403);
});

test('what a client may see: never a tax form, an old paper, or one that just changed client', async () => {
  const { call } = await hub();
  const { data } = await put(call);
  const save = async (more) => (await call('owner@x.co', 'PUT', `/api/rows/files/${data.id}`, { ...row, ...more })).status;
  assert.equal(await save({ shown: 'yes', kind: 'tax form' }), 400);
  assert.equal(await save({ shown: 'yes', state: 'old' }), 400);
  assert.equal(await save({ shown: 'yes' }), 200);
  assert.equal(await save({ shown: 'yes', client_id: 2 }), 400);
  assert.equal(await save({ shown: 'no', client_id: 2 }), 200);
});

test('deleting takes two steps and takes the PDF with it', async () => {
  const { call, env } = await hub();
  const { data } = await put(call);
  const remove = async () => (await call('owner@x.co', 'DELETE', `/api/rows/files/${data.id}`)).status;
  assert.equal(await remove(), 409);
  assert.equal(env.FILES.kept.size, 1);
  assert.equal((await call('owner@x.co', 'DELETE', '/api/rows/clients/1')).status, 409, 'a client with papers stays');
  await call('owner@x.co', 'PUT', `/api/rows/files/${data.id}`, { ...row, state: 'old' });
  assert.equal(await remove(), 200);
  assert.equal(env.FILES.kept.size, 0);
  assert.equal((await call('owner@x.co', 'GET', `/api/file/${data.id}`)).status, 404);
});

test('with no storage turned on the hub works and says so', async () => {
  const { call } = await hub({ env: { FILES: undefined } });
  assert.equal((await call('owner@x.co', 'GET', '/api/all')).data.storage, false);
  assert.equal((await put(call)).status, 503);
  assert.ok(!('storage' in (await call('lead@x.co', 'GET', '/api/all')).data));
});
