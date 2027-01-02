import test from 'node:test';
import assert from 'node:assert/strict';
import { hub } from './helpers.mjs';
import { checks } from '../modules/files/rules.js';
import { kindOf } from '../modules/files/drive.js';

const FOLDER = 'application/vnd.google-apps.folder';
const keys = { GOOGLE_CLIENT_ID: 'id', GOOGLE_CLIENT_SECRET: 'secret-google', GOOGLE_REFRESH_TOKEN: 'refresh-google' };
// A small Drive: the main folder holds one folder per client. `tree` can change between readings.
function fakeDrive(tree) {
  const calls = [];
  const FETCH = async (url, init = {}) => {
    calls.push(String(url));
    if (String(url).startsWith('https://oauth2.googleapis.com/token')) return Response.json({ access_token: 'tok' });
    assert.equal(init.headers?.Authorization, 'Bearer tok');
    const m = /'([^']+)' in parents/.exec(decodeURIComponent(String(url)));
    if (m) return Response.json({ files: tree[m[1]] ?? [] });
    const open = /files\/([^?]+)\?alt=media/.exec(String(url));
    if (open) return tree.pdfs?.[open[1]] ? new Response(tree.pdfs[open[1]], { headers: { 'Content-Type': 'application/pdf' } }) : new Response('no', { status: 404 });
    throw new Error(`unexpected ${url}`);
  };
  return { FETCH, calls };
}
const pdf = (id, name, size = 10) => ({ id, name, mimeType: 'application/pdf', size: String(size), md5Checksum: `m${id}` });
const start = async (tree) => {
  const drive = fakeDrive(tree);
  const h = await hub({ env: { ...keys, FETCH: drive.FETCH } });
  h.db.sql.exec("INSERT OR REPLACE INTO settings (key, value) VALUES ('drive_folder', 'top')");
  const acme = h.all('SELECT id, name FROM clients ORDER BY id')[0];
  return { ...h, drive, acme };
};

test('the daily reading turns PDFs in Drive into owners-only rows, and says what does not fit', async () => {
  const tree = { top: [], c1: [], sub: [] };
  const { worker, env, all, db, call, acme, drive } = await start(tree);
  tree.top.push({ id: 'c1', name: acme.name.toUpperCase(), mimeType: FOLDER }, { id: 'x', name: 'Someone we lost', mimeType: FOLDER }, pdf('loose', 'stray.pdf'));
  tree.c1.push(pdf('a1', 'Services Agreement - signed.pdf'), pdf('n1', 'Mutual NDA.pdf'), { id: 'd1', name: 'Agreement draft', mimeType: 'application/vnd.google-apps.document' }, { id: 'sub', name: 'Signed', mimeType: FOLDER });
  tree.sub.push(pdf('w9', 'W-9 2026.pdf'));
  db.count.queries = 0;
  await worker.scheduled({}, env);
  assert.ok(db.count.queries <= 50, `${db.count.queries} queries`);
  const rows = all("SELECT client_id, kind, title, state, shown, added_by FROM files WHERE added_by = 'Drive' ORDER BY title");
  assert.deepEqual(rows.map((r) => [r.kind, r.title, r.state, r.shown]), [['NDA', 'Mutual NDA', 'in use', 'no'], ['agreement', 'Services Agreement - signed', 'in use', 'no'], ['tax form', 'W-9 2026', 'in use', 'no']]);
  assert.ok(rows.every((r) => r.client_id === acme.id));
  const report = JSON.parse(all("SELECT value FROM settings WHERE key = 'drive_report'")[0].value);
  assert.deepEqual(report.strayFolders, ['Someone we lost']);
  assert.deepEqual(report.looseFiles, ['stray.pdf']);
  assert.deepEqual(report.notPdf, [{ client_id: acme.id, name: 'Agreement draft' }]);
  assert.ok(report.missingFolder.length >= 1 && !report.missingFolder.includes(acme.id));
  // The page gets the report, never the Drive ids or the secrets.
  const page = await call('owner@x.co', 'GET', '/api/all');
  assert.equal(page.data.drive.on, true);
  for (const secret of ['drive:', '"a1"', 'secret-google', 'refresh-google']) assert.ok(!page.text.includes(secret), secret);
  // Once a day: a second run the same day reads nothing.
  const before = drive.calls.length;
  await worker.scheduled({}, env);
  assert.equal(drive.calls.length, before, 'nothing read twice in a day');
});

test('a paper gone from Drive turns old, an owner keeps their own kind, and a check reads again at once', async () => {
  const tree = { top: [], c1: [] };
  const { call, all, acme } = await start(tree);
  tree.top.push({ id: 'c1', name: acme.name, mimeType: FOLDER });
  tree.c1.push(pdf('a1', 'Agreement signed.pdf'), pdf('o1', 'Order.pdf'));
  assert.equal((await call('owner@x.co', 'POST', '/api/drive-check')).data.added, 2);
  const order = all("SELECT * FROM files WHERE title = 'Order'")[0];
  assert.equal((await call('owner@x.co', 'PUT', `/api/rows/files/${order.id}`, { ...order, kind: 'agreement', file_key: undefined })).status, 200);
  tree.c1.splice(0, 1);
  const r = (await call('owner@x.co', 'POST', '/api/drive-check')).data;
  assert.deepEqual([r.added, r.gone], [0, 1]);
  assert.equal(all("SELECT state FROM files WHERE title = 'Agreement signed'")[0].state, 'old');
  assert.equal(all("SELECT kind FROM files WHERE title = 'Order'")[0].kind, 'agreement', 'the owner chose it');
  for (const who of ['lead@x.co', 'ana@x.co']) assert.equal((await call(who, 'POST', '/api/drive-check')).status, 403, who);
});

test('a PDF from Drive opens through the hub only, is never deleted from here, and nothing is uploaded around Drive', async () => {
  const tree = { top: [], c1: [], pdfs: { a1: '%PDF-1.7 from drive' } };
  const { call, all, acme } = await start(tree);
  tree.top.push({ id: 'c1', name: acme.name, mimeType: FOLDER });
  tree.c1.push(pdf('a1', 'Agreement signed.pdf'));
  await call('owner@x.co', 'POST', '/api/drive-check');
  const f = all("SELECT * FROM files WHERE added_by = 'Drive'")[0];
  const open = await call('owner@x.co', 'GET', `/api/file/${f.id}`);
  assert.equal(open.status, 200);
  assert.equal(open.text, '%PDF-1.7 from drive');
  assert.match(open.headers.get('Content-Security-Policy'), /sandbox/);
  assert.equal((await call('lead@x.co', 'GET', `/api/file/${f.id}`)).status, 403);
  await call('owner@x.co', 'PUT', `/api/rows/files/${f.id}`, { ...f, state: 'old' });
  assert.equal((await call('owner@x.co', 'DELETE', `/api/rows/files/${f.id}`)).status, 409);
  const up = await call('owner@x.co', 'POST', '/api/file', new TextEncoder().encode('%PDF-1.7 x'), { headers: { 'Content-Type': 'application/pdf', 'X-About': encodeURIComponent(JSON.stringify({ client_id: acme.id, kind: 'NDA', title: 'NDA' })) } });
  assert.equal(up.status, 409);
  assert.match(up.data.error, /Drive is the master copy/);
});

test('a refused Google login is said plainly and keeps the last reading', async () => {
  const { call, all, db } = await start({ top: [] });
  db.sql.exec("INSERT OR REPLACE INTO settings (key, value) VALUES ('drive_report', '{\"at\":\"2026-12-01T00:00:00Z\",\"added\":1}')");
  const r = await call('owner@x.co', 'POST', '/api/drive-check', {}, { env: { FETCH: async () => new Response('no', { status: 400 }) } });
  assert.match(r.data.error, /refused the login/);
  assert.equal(JSON.parse(all("SELECT value FROM settings WHERE key = 'drive_report'")[0].value).added, 1);
});

test('what needs a look for one client', () => {
  const c = { id: 1, name: 'Acme' };
  const f = (title, kind, more = {}) => ({ client_id: 1, title, kind, state: 'in use', from_drive: true, ...more });
  const report = { missingFolder: [], notPdf: [{ client_id: 1, name: 'Draft' }] };
  const out = checks(c, [f('Agreement v1 signed', 'agreement'), f('Agreement v2 signed', 'agreement'), f('NDA', 'NDA'), f('Old copy', 'agreement', { from_drive: false, state: 'old' }), f('Hub copy', 'tax form', { from_drive: false })], report);
  assert.ok(out.some((t) => /2 agreements: .*different seat/.test(t)));
  assert.deepEqual(checks({ ...c, partner_id: 9 }, [], { missingFolder: [1] }), [], 'an end client signs with its partner');
  assert.ok(out.some((t) => /"NDA" may not be signed/.test(t)));
  assert.ok(out.some((t) => /"Draft" in its folder is not a PDF/.test(t)));
  assert.ok(out.some((t) => /"Hub copy" is kept only in the hub/.test(t)));
  assert.ok(!out.some((t) => /Old copy/.test(t)));
  assert.deepEqual(checks(c, [], { missingFolder: [1] }), ['No folder in Drive named "Acme"']);
  assert.deepEqual(checks(c, [], null), []);
  assert.deepEqual(['Signed Mutual NDA.pdf', 'W8-BEN-E.pdf', 'Amendment 1.pdf', 'Master Services Agreement.pdf', 'Invoice.pdf'].map(kindOf), ['NDA', 'tax form', 'amendment', 'agreement', 'other']);
});

test('a paper moved to another client stops being shown, and a reading that left part out takes nothing as gone', async () => {
  const tree = { top: [], c1: [], c2: [] };
  const { call, all, db, acme } = await start(tree);
  const other = all('SELECT id, name FROM clients ORDER BY id')[1];
  tree.top.push({ id: 'c1', name: acme.name, mimeType: FOLDER }, { id: 'c2', name: other.name, mimeType: FOLDER });
  tree.c1.push(pdf('a1', 'Agreement signed.pdf'), pdf('n1', 'NDA signed.pdf'));
  assert.equal((await call('owner@x.co', 'POST', '/api/drive-check')).data.added, 2);
  db.sql.exec("UPDATE files SET shown = 'yes'");
  // Same folder, read again: what was shown stays shown.
  await call('owner@x.co', 'POST', '/api/drive-check');
  assert.deepEqual(all('SELECT DISTINCT shown FROM files').map((f) => f.shown), ['yes']);
  tree.c2.push(tree.c1.shift());
  await call('owner@x.co', 'POST', '/api/drive-check');
  const moved = all("SELECT client_id, shown FROM files WHERE title = 'Agreement signed'")[0];
  assert.deepEqual([moved.client_id, moved.shown], [other.id, 'no']);
  assert.equal(all("SELECT shown FROM files WHERE title = 'NDA signed'")[0].shown, 'yes');
});

test('a folder too long to read whole says so, and nothing in it turns old', async () => {
  const tree = { top: [], c1: [] };
  const drive = fakeDrive(tree);
  let cut = false;
  const FETCH = async (url, init) => { const res = await drive.FETCH(url, init); if (!cut || !String(url).includes('c1')) return res; return Response.json({ files: [], nextPageToken: 'more' }); };
  const h = await hub({ env: { ...keys, FETCH } });
  h.db.sql.exec("INSERT OR REPLACE INTO settings (key, value) VALUES ('drive_folder', 'top')");
  const acme = h.all('SELECT id, name FROM clients ORDER BY id')[0];
  tree.top.push({ id: 'c1', name: acme.name, mimeType: FOLDER });
  tree.c1.push(pdf('a1', 'Agreement signed.pdf'));
  assert.equal((await h.call('owner@x.co', 'POST', '/api/drive-check')).data.added, 1);
  cut = true;
  const r = (await h.call('owner@x.co', 'POST', '/api/drive-check')).data;
  assert.deepEqual([r.gone, r.skipped], [0, 1]);
  assert.equal(h.all('SELECT state FROM files')[0].state, 'in use');
});
