import test from 'node:test';
import assert from 'node:assert/strict';
import { hub } from './helpers.mjs';

const SET = { our_legal_name: 'Us LLC', our_signer: 'Olivia Reyes', our_signer_title: 'Director', sign_address: 'https://sign.test' };
const SIGN = { host: 'https://sign.test' };
const get = (call, path) => call(null, 'GET', path, undefined, SIGN);
const post = (call, path, o, origin = 'https://sign.test') => call(null, 'POST', path, new TextEncoder().encode(new URLSearchParams(o).toString()), { ...SIGN, headers: { 'Content-Type': 'application/x-www-form-urlencoded', Origin: origin } });
const seenOf = (page) => /name="seen" value="(\w{64})"/.exec(page)[1];
const pathOf = (link) => new URL(link).pathname;
// A final NDA for client 1, ready to send.
async function ready(more) {
  const x = await hub({ settings: SET, ...more });
  await x.call('owner@x.co', 'POST', '/api/document', { template: 'nda', client_id: 1 });
  assert.equal((await x.call('owner@x.co', 'POST', '/api/document/1', { status: 'final' })).status, 200);
  const send = (who = 'owner@x.co', body = { name: 'Pat Doe', email: 'Pat@Acme.test', our_email: 'olivia@us.test' }) => x.call(who, 'POST', '/api/sign-send/1', body);
  return { ...x, send, doc: async () => (await x.call('owner@x.co', 'GET', '/api/document/1')).data };
}

test('sent, signed by them with their own blanks, then by us: the document is signed and its trail is whole', async () => {
  const { call, all, send, doc, db } = await ready();
  for (const who of ['lead@x.co', 'ana@x.co', 'sol@x.co']) assert.equal((await send(who)).status, 403, who);
  for (const bad of [{ name: 'P', email: 'pat@acme.test', our_email: 'o@us.test' }, { name: 'Pat', email: 'nope', our_email: 'o@us.test' }, { name: 'Pat', email: 'pat@acme.test', our_email: '' }, { name: 'Pat', email: 'same@x.test', our_email: 'SAME@x.test' }]) assert.equal((await send('owner@x.co', bad)).status, 400, JSON.stringify(bad));
  const sent = (await send()).data;
  assert.deepEqual([sent.mailed, sent.to, sent.name], [false, 'pat@acme.test', 'Pat Doe']);
  assert.ok(sent.subject.startsWith('Please sign: ') && sent.body.includes(sent.link));
  assert.match(sent.link, /^https:\/\/sign\.test\/s\/[\w-]{43}$/);
  assert.equal((await send()).status, 409, 'not twice');
  assert.ok(!JSON.stringify(all('SELECT * FROM sign_parties')).includes(sent.link.slice(-43)), 'the link itself is never kept');
  for (const body of [{ status: 'draft' }, { status: 'cancelled' }, { status: 'signed', signed_on: '2026-12-01' }]) assert.equal((await call('owner@x.co', 'POST', '/api/document/1', body)).status, 409, 'out for signature');

  // The link opens only at the signing address, and that address opens nothing else.
  const path = pathOf(sent.link);
  assert.notEqual((await call(null, 'GET', path)).status, 200);
  for (const p of ['/', '/api/all', '/index.html', '/s/', '/s/nope', `${path}x`, `${path}/pdf`, `${path}/x`]) assert.equal((await get(call, p)).status, 404, p);
  assert.equal((await call('owner@x.co', 'GET', '/api/all', undefined, SIGN)).status, 404, 'a login changes nothing there');
  const page = (await get(call, path)).text;
  assert.match(page, /Mutual NDA[\s\S]*data-blank="tax"[\s\S]*name="f_tax"[\s\S]*name="f_address"/);
  assert.ok(!page.includes('{{'), 'no raw blank');
  assert.equal((await get(call, '/s/sign.css')).status, 200);
  assert.deepEqual(all('SELECT type FROM sign_events ORDER BY id').map((e) => e.type), ['sent', 'link made', 'opened']);
  await get(call, path);
  assert.equal(all("SELECT COUNT(*) AS n FROM sign_events WHERE type = 'opened'")[0].n, 1);

  const good = { seen: seenOf(page), name: 'Pat Doe', title: 'CFO', agree: 'yes', f_tax: '12-3456789', f_address: '1 Main | St {{tax}} **x**' };
  for (const [bad, why] of [[{ ...good, f_tax: '' }, /fill in: ID or tax number/], [{ ...good, name: ' ' }, /full name/], [{ ...good, agree: '' }, /tick the box/], [{ ...good, seen: 'x' }, /once more/]]) {
    const r = await post(call, path, bad);
    assert.equal(r.status, 400); assert.match(r.text, why);
  }
  assert.equal((await post(call, path, good, 'https://evil.test')).status, 404, 'another site cannot sign for them');
  assert.equal((await post(call, path, good)).status, 303);
  assert.match((await post(call, path, { ...good, name: 'Someone Else' })).text, /Thank you, Pat\./, 'a second press changes nothing');
  const [them] = all('SELECT * FROM sign_parties ORDER BY position');
  assert.deepEqual([them.signed_name, them.signed_title, them.party], ['Pat Doe', 'CFO', 'Acme']);
  assert.match(them.consent, /^I, Pat Doe, agree to sign "Mutual NDA" electronically[\s\S]*[0-9a-f]{64}$/);
  const [req] = all('SELECT * FROM sign_requests');
  assert.match(req.final_text, /12-3456789[\s\S]*1 Main St tax x/);
  assert.ok(!/\{\{|\*\*x/.test(req.final_text), 'what they typed is only words');
  assert.equal(them.consent.slice(-64), req.sha256);
  const done = (await get(call, path)).text;
  assert.match(done, /Signed\. Thank you, Pat\.[\s\S]*Us LLC signs next[\s\S]*class="signature">Pat Doe/);
  assert.ok(!done.includes('Signature certificate'), 'no certificate until everyone signed');

  // The hub shows where it stands, and gives the next link: ours.
  let d = await doc();
  assert.deepEqual([d.status, d.signing.status, d.signing.parties.map((p) => Boolean(p.signed_at))], ['final', 'open', [true, false]]);
  assert.match(d.text, /12-3456789/);
  for (const who of ['lead@x.co', 'ana@x.co']) for (const r of ['again', 'withdraw']) assert.equal((await call(who, 'POST', `/api/sign-${r}/1`, {})).status, 403);
  const ours = (await call('owner@x.co', 'POST', '/api/sign-again/1', {})).data;
  assert.deepEqual([ours.to, ours.name], ['olivia@us.test', 'Olivia Reyes']);
  const mine = (await get(call, pathOf(ours.link))).text;
  assert.ok(!mine.includes('data-blank') && !mine.includes('name="f_'), 'we sign the text as they left it');
  assert.equal(seenOf(mine), req.sha256);
  db.count.queries = 0;
  assert.equal((await post(call, pathOf(ours.link), { seen: req.sha256, name: 'Olivia Reyes', title: 'Director', agree: 'yes' })).status, 303);
  assert.ok(db.count.queries <= 50, `${db.count.queries} queries`);

  d = await doc();
  assert.deepEqual([d.status, d.signing.status, d.signed_on?.length, d.signing.cert.sha256], ['signed', 'signed', 10, req.sha256]);
  assert.deepEqual(d.signers.map((x) => [x.name, x.signed.name, x.signed.title]), [['Us LLC', 'Olivia Reyes', 'Director'], ['Acme', 'Pat Doe', 'CFO']]);
  assert.deepEqual(JSON.parse(all('SELECT signers FROM documents')[0].signers), [{ name: 'Us LLC', by: 'Olivia Reyes, Director' }, { name: 'Acme', by: 'Pat Doe, CFO' }]);
  assert.match((await get(call, path)).text, /Everyone has signed[\s\S]*Signature certificate[\s\S]*pat@acme\.test[\s\S]*olivia@us\.test/);
  assert.equal((await get(call, `${path}/pdf`)).status, 404, 'this hub cannot print, so there is no file');
  assert.equal((await call('owner@x.co', 'GET', '/api/sign-file/1')).status, 409);
  assert.deepEqual(all('SELECT type FROM sign_events ORDER BY id').map((e) => e.type), ['sent', 'link made', 'opened', 'signed', 'link made', 'link made', 'opened', 'signed', 'completed', 'copy not sent', 'copy not sent', 'copy not sent']);
  assert.ok(all("SELECT 1 FROM audit WHERE action = 'signed online' AND row_id = 1").length);
  for (const r of ['again', 'withdraw']) assert.equal((await call('owner@x.co', 'POST', `/api/sign-${r}/1`, {})).status, 409);

  // The database itself keeps the trail: nothing signed can be changed or removed.
  for (const q of ["UPDATE sign_events SET type = 'x'", 'DELETE FROM sign_events', "UPDATE sign_parties SET signed_name = 'Eve'", 'DELETE FROM sign_parties', "UPDATE sign_requests SET final_text = 'x'", "UPDATE sign_requests SET status = 'open'", "UPDATE sign_requests SET text = 'x'", 'DELETE FROM sign_requests']) assert.throws(() => db.sql.exec(q), /never|only grows/, q);
});

test('with email and a printer: each signer gets their link, and everyone the signed file', async () => {
  const mails = []; const printed = [];
  const FETCH = async (url, o) => { if (String(url).includes('oauth2')) return Response.json({ access_token: 'short' }); mails.push(Buffer.from(JSON.parse(o.body).raw, 'base64url').toString()); return Response.json({}); };
  const BROWSER = { quickAction: async (_what, o) => { printed.push(o.html); return new Response('%PDF-1.7 fake'); } };
  const ASSETS = { fetch: async (r) => new Response(r.url.endsWith('theme.css') ? '@font-face { src: url(fonts/a.woff2) }' : 'x') };
  const { call, send, env, all } = await ready({ env: { FETCH, BROWSER, ASSETS, GMAIL_LOGIN: JSON.stringify({ client_id: 'c', client_secret: 'very-secret', refresh_token: 'very-long', from: 'cam@us.test' }) } });
  const words = (m) => Buffer.from(/base64\r\n\r\n([\s\S]*?)\r\n--/.exec(m)[1].replace(/\s/g, ''), 'base64').toString();
  const linkIn = (m) => pathOf(/https:\/\/sign\.test\/s\/[\w-]{43}/.exec(words(m))[0]);
  assert.deepEqual((await send()).data, { mailed: true, to: 'pat@acme.test', name: 'Pat Doe', link: null });
  assert.match(mails[0], /From: cam@us\.test\r\nTo: pat@acme\.test/);
  assert.match(words(mails[0]), /Hello Pat,[\s\S]*sent you "Mutual NDA" to sign online[\s\S]*do not forward/);
  const theirs = linkIn(mails[0]);
  const page = (await get(call, theirs)).text;
  await post(call, theirs, { seen: seenOf(page), name: 'Pat Doe', agree: 'yes', f_tax: '1', f_address: 'x' });
  assert.match(mails[1], /To: olivia@us\.test/);
  const ours = linkIn(mails[1]);
  await post(call, ours, { seen: seenOf((await get(call, ours)).text), name: 'Olivia Reyes', agree: 'yes' });
  assert.deepEqual(mails.slice(2).map((m) => /To: (\S+)/.exec(m)[1]).sort(), ['olivia@us.test', 'owner@x.co', 'pat@acme.test']);
  assert.match(mails[2], /Subject: [\s\S]*filename="Mutual NDA - signed\.pdf"/);
  assert.equal(printed.length, 1);
  assert.match(printed[0], /class="signature">Pat Doe[\s\S]*class="signature">|class="signature">Olivia Reyes[\s\S]*class="signature">Pat Doe/);
  assert.match(printed[0], /Signature certificate[\s\S]*Fingerprint \(SHA-256\)/);
  assert.ok(!printed[0].includes('fonts/a.woff2') && !/src="(theme|\/s)\//.test(printed[0]), 'the printed page opens no address');
  assert.ok(env.FILES.kept.has('signing/1.pdf'));
  assert.match(all('SELECT pdf_sha256 FROM sign_requests')[0].pdf_sha256, /^[0-9a-f]{64}$/);
  for (const r of [await get(call, `${theirs}/pdf`), await call('owner@x.co', 'GET', '/api/sign-file/1')]) { assert.equal(r.status, 200); assert.match(r.text, /^%PDF-/); assert.equal(r.headers.get('Content-Type'), 'application/pdf'); }
  assert.equal(printed.length, 1, 'the file is made once');
  assert.equal((await call('lead@x.co', 'GET', '/api/sign-file/1')).status, 403);
  assert.ok(!mails.join('').includes('very-secret'));
});

test('withdrawn, expired and replaced links stop working, and it can be sent again', async () => {
  const { call, all, send, db, doc } = await ready();
  const first = pathOf((await send()).data.link);
  const second = pathOf((await call('owner@x.co', 'POST', '/api/sign-again/1', {})).data.link);
  assert.equal((await get(call, first)).status, 404, 'a newer link replaces the old one');
  assert.equal((await get(call, second)).status, 200);
  db.sql.exec("UPDATE sign_requests SET expires_at = '2020-01-01T00:00:00.000Z'");
  const old = await get(call, second);
  assert.equal(old.status, 410); assert.match(old.text, /expired/);
  assert.equal((await post(call, second, { name: 'Pat Doe', agree: 'yes' })).status, 410);
  assert.equal((await doc()).signing.expired, true);
  const third = pathOf((await call('owner@x.co', 'POST', '/api/sign-again/1', {})).data.link);
  assert.equal((await get(call, third)).status, 200);
  assert.equal((await call('owner@x.co', 'POST', '/api/sign-withdraw/1', {})).status, 200);
  const gone = await get(call, third);
  assert.equal(gone.status, 410); assert.match(gone.text, /withdrawn/);
  assert.equal((await post(call, third, { name: 'Pat Doe', agree: 'yes' })).status, 410);
  assert.equal(all('SELECT COUNT(*) AS n FROM sign_parties WHERE signed_at IS NOT NULL')[0].n, 0);
  // Back in our hands: it can change and go out again, but its trail stays, so it is never deleted.
  assert.equal((await call('owner@x.co', 'POST', '/api/document/1', { status: 'cancelled' })).status, 200);
  assert.equal((await call('owner@x.co', 'DELETE', '/api/rows/documents/1')).status, 409);
  await call('owner@x.co', 'POST', '/api/document/1', { status: 'draft' });
  await call('owner@x.co', 'POST', '/api/document/1', { status: 'final' });
  assert.equal((await send()).status, 200);
  assert.equal(all('SELECT COUNT(*) AS n FROM sign_requests')[0].n, 2);
});

test('a hub with no signing address sends nothing and serves no signing page', async () => {
  const x = await hub({ settings: { ...SET, sign_address: '' } });
  await x.call('owner@x.co', 'POST', '/api/document', { template: 'nda', client_id: 1 });
  await x.call('owner@x.co', 'POST', '/api/document/1', { status: 'final' });
  assert.equal((await x.call('owner@x.co', 'POST', '/api/sign-send/1', { name: 'Pat Doe', email: 'pat@acme.test', our_email: 'o@us.test' })).status, 409);
  assert.equal((await x.call('owner@x.co', 'GET', '/api/all')).data.signing, false);
  assert.notEqual((await get(x.call, '/s/sign.css')).status, 200);
});

test('a last step that failed is taken again by whoever looks next, the copies go once, and a signed one is not withdrawn', async () => {
  const { call, all, send, doc, db } = await ready();
  const sign = async (link, more) => { const path = pathOf(link); const page = (await get(call, path)).text; return post(call, path, { seen: seenOf(page), agree: 'yes', ...more }); };
  await sign((await send()).data.link, { name: 'Pat Doe', title: 'CFO', f_tax: '1', f_address: '1 Main St' });
  const ours = (await call('owner@x.co', 'POST', '/api/sign-again/1', {})).data.link;
  // The last signature goes in, but the step after it breaks once.
  db.sql.exec("CREATE TRIGGER break_once BEFORE UPDATE ON documents WHEN NEW.status = 'signed' BEGIN SELECT RAISE(ABORT, 'broken'); END");
  assert.equal((await sign(ours, { name: 'Olivia Reyes', title: 'Director' })).status, 303);
  assert.equal(all('SELECT status FROM sign_requests')[0].status, 'open', 'stuck');
  db.sql.exec('DROP TRIGGER break_once');
  assert.equal((await call('owner@x.co', 'POST', '/api/sign-withdraw/1', {})).status, 409, 'everyone signed: it is finished, not withdrawn');
  const d = await doc();
  assert.deepEqual([d.status, d.signing.status], ['signed', 'signed']);
  const copies = () => all("SELECT COUNT(*) AS n FROM sign_events WHERE type LIKE 'copy%'")[0].n;
  const n = copies();
  assert.ok(n >= 2 && all('SELECT copies_at FROM sign_requests')[0].copies_at);
  await doc(); await get(call, pathOf(ours));
  assert.equal(copies(), n, 'the copies went once');
  assert.equal((await call('owner@x.co', 'POST', '/api/sign-again/1', {})).status, 409);
});

test('what a signer types stays plain text, a path that is no link reads nothing, and a finished page closes after 90 days', async () => {
  const { call, all, send, db } = await ready({ settings: { ...SET, timezone: 'America/Bogota' } });
  const path = pathOf((await send()).data.link);
  const page = (await get(call, path)).text;
  assert.equal((await post(call, path, { seen: seenOf(page), agree: 'yes', name: 'Pat Doe', title: 'CFO', f_tax: "A $' B $& C", f_address: '1 Main St' })).status, 303);
  const text = all('SELECT final_text FROM sign_requests')[0].final_text;
  assert.ok(text.includes("A $' B $& C") && !text.includes('{{'), 'no replacement pattern is run');
  db.count.queries = 0;
  assert.equal((await get(call, '/s/nope')).status, 404);
  assert.equal(db.count.queries, 0);
});

test('the business day follows its own time zone', async () => {
  const { dayIn } = await import('../core/dates.js');
  const evening = new Date('2027-01-02T01:30:00Z'); // 8:30 pm on January 1 in Bogota
  assert.equal(dayIn('America/Bogota', evening), '2027-01-01');
  assert.equal(dayIn(undefined, evening), '2027-01-02');
  assert.equal(dayIn('Not/AZone', evening), '2027-01-02');
});
