import test from 'node:test';
import assert from 'node:assert/strict';
import { hub } from './helpers.mjs';
import { linesOf, reuse, routingOk } from '../modules/client-invoices/rules.js';

const env = { ALEGRA_EMAIL: 'a@b.co', ALEGRA_TOKEN: 'secret-token' };
const answers = (lists) => async (url) => { const u = new URL(url); return Response.json(u.searchParams.get('start') === '0' ? lists[u.pathname.split('/').at(-1)] ?? [] : []); };
const sync = async (call) => { let r; do { r = await call('owner@x.co', 'POST', '/api/sync', { name: 'alegra' }); } while (r.data.more); };
const inv = (n, date, more = {}) => ({ id: `u-${n}`, date, dueDate: date, status: 'open', numberTemplate: { fullNumber: `FE${n}` }, currency: { code: 'USD', exchangeRate: 4000 }, client: { id: '5', name: 'Acme', identification: '123456789', email: 'ap@acme.test', address: { address: '1 Main St', city: 'Austin, TX' } }, total: 2400, totalPaid: 0, items: [{ id: '1', name: 'AP Clerk', description: 'Monthly fee', price: 2400, quantity: 1 }], ...more });
const ACH = { ach_name: 'Our Name', ach_bank: 'Example Bank', ach_routing: '021000021', ach_account: '000123' };

test('lines add up to the legal total or the invoice is not made; a routing number is checked', () => {
  assert.deepEqual((({ ok, tax_cents, total_cents }) => [ok, tax_cents, total_cents])(linesOf({ lines: [{ what: 'a', price: 80, qty: 5, tax: 16 }, { what: 'b', price: 125, qty: 1, tax: 16 }], total: 609 })), [true, 8400, 60900]);
  assert.equal(linesOf({ lines: [{ what: 'a', price: 100, qty: 1, discount: 10 }], total: 90 }).ok, true);
  assert.equal(linesOf({ lines: [{ what: 'a', price: 100, qty: 1 }], total: 96 }).ok, false);
  assert.equal(linesOf({ lines: [], total: 0 }).ok, false);
  assert.deepEqual(['021000021', '021000022', '000000000', '', null].map(routingOk), [true, false, false, false, false]);
  assert.equal(reuse('Clerk, December 2026', '2026-12', '2027-01'), 'Clerk, January 2027');
});

test('an Alegra invoice becomes one in English: same number and amounts, our words', async () => {
  const lists = { invoices: [inv(12, '2026-12-01')] };
  const { call, all } = await hub({ env: { ...env, FETCH: (...a) => answers(lists)(...a) } });
  await sync(call);
  const [{ id }] = all("SELECT id FROM invoices WHERE number = 'FE12'");
  const get = async (n = id, who = 'owner@x.co') => call(who, 'GET', `/api/client-invoice/${n}`);
  for (const who of ['lead@x.co', 'ana@x.co', 'sol@x.co']) assert.equal((await get(id, who)).status, 403, who);
  let { data } = await get();
  // One line and one seat that month: the hub writes it itself.
  assert.deepEqual([data.bill.number, data.bill.total_cents, data.originals[0].original, data.bill.lines[0].what, data.bill.to.tax_id, data.bill.period, data.bill.pay], ['FE12', 240000, 'AP Clerk, Monthly fee', 'Clerk', '12-3456789', 'December 2026', null]);
  assert.match(data.missing.join(), /ACH details/);
  await call('owner@x.co', 'PUT', '/api/settings', { ...ACH, ach_routing: '021000022' });
  data = (await get()).data;
  assert.equal(data.bill.pay, null);
  assert.match(data.missing.join(), /not a real one/);
  await call('owner@x.co', 'PUT', '/api/settings', ACH);
  // Someone who is not an owner never receives the account.
  assert.ok(!(await call('lead@x.co', 'GET', '/api/all')).text.includes('000123'));
  const key = data.originals[0].key;
  const to = { ...data.bill.to, name: 'Acme Holdings LLC' };
  assert.equal((await call('lead@x.co', 'POST', '/api/client-invoice', { id, to, words: { [key]: 'x' } })).status, 403);
  assert.equal((await call('owner@x.co', 'POST', '/api/client-invoice', { id, to, words: {} })).status, 400);
  data = (await call('owner@x.co', 'POST', '/api/client-invoice', { id, to, words: { [key]: 'Senior clerk, December 2026' }, total_cents: 1 })).data;
  assert.deepEqual([data.missing, data.bill.pay.account, data.bill.total_cents, data.bill.to.name], [[], '000123', 240000, 'Acme Holdings LLC']);
  // Next month the words and the name come by themselves, and what was saved survives another sync.
  lists.invoices.push(inv(13, '2027-01-01'));
  await sync(call);
  const next = (await get(all("SELECT id FROM invoices WHERE number = 'FE13'")[0].id)).data.bill;
  assert.deepEqual([next.lines[0].what, next.to.name], ['Senior clerk, January 2027', 'Acme Holdings LLC']);
  assert.equal((await get()).data.bill.lines[0].what, 'Senior clerk, December 2026');
  // Voided in Alegra: gone from here, with its lines.
  lists.invoices[0].status = 'void';
  await sync(call);
  const left = all('SELECT invoice_id FROM invoice_details').map((r) => r.invoice_id);
  assert.ok(left.every((x) => all('SELECT id FROM invoices').some((i) => i.id === x)));
});

test('paid, other currency, taxes and lines that do not add up', async () => {
  const lists = { invoices: [inv(1, '2026-12-01', { status: 'closed', totalPaid: 2400 }), inv(2, '2026-12-01', { total: 2300 }), inv(3, '2026-12-01', { currency: undefined, total: 119, items: [{ name: 'a', price: 100, quantity: 1, tax: [{ percentage: 19 }] }] }), inv(4, '2026-12-01', { totalPaid: 400 }), inv(5, '2026-12-01', { items: undefined })] };
  const { call, all, db } = await hub({ env: { ...env, FETCH: answers(lists) } });
  db.sql.exec("INSERT INTO rates (month, currency, per_unit) VALUES ('2026-12', 'COP', 4000)");
  await call('owner@x.co', 'PUT', '/api/settings', ACH);
  await sync(call);
  const of = async (n) => call('owner@x.co', 'GET', `/api/client-invoice/${all(`SELECT id FROM invoices WHERE number = 'FE${n}'`)[0].id}`);
  const one = (await of(1)).data.bill;
  assert.deepEqual([one.state, one.pay, one.paid_cents], ['paid', null, 240000]);
  assert.equal((await of(2)).status, 409);
  const pesos = (await of(3)).data.bill;
  assert.deepEqual([pesos.currency, pesos.total_cents, pesos.tax_cents, pesos.pay], ['COP', 11900, 1900, null]);
  assert.equal((await of(4)).data.bill.paid_cents, 40000);
  assert.match((await of(5)).data.error, /Sync now/);
});

test('rows typed by hand with one number are one invoice; drafts and invoices with no number are refused', async () => {
  const { call, db } = await hub();
  db.sql.exec(`INSERT INTO invoices (id, client_id, engagement_id, period, number, amount_cents, issue_date, status) VALUES (51, 1, 1, '2026-12', 'FE5', 240000, '2026-12-01', 'sent'), (52, 1, NULL, '2026-12', 'FE5', 10000, '2026-12-01', 'sent'), (53, 1, 1, '2026-12', NULL, 1, NULL, 'sent'), (54, 1, 1, '2026-12', 'FE6', 1, NULL, 'draft'), (55, 2, 2, '2026-12', 'FE5', 7, '2026-12-01', 'sent')`);
  const { bill, check } = (await call('owner@x.co', 'GET', '/api/client-invoice/52')).data;
  assert.deepEqual([bill.total_cents, bill.lines.map((l) => l.what)], [250000, ['Clerk', 'Accounting services']]);
  assert.match(check.join(), /compare its total/);
  for (const id of [53, 54]) assert.equal((await call('owner@x.co', 'GET', `/api/client-invoice/${id}`)).status, 409);
  assert.equal((await call('owner@x.co', 'GET', '/api/client-invoice/999')).status, 404);
});

test('nothing is sent without an approval, and a change asks for a new one', async () => {
  const two = [{ name: 'Senior Accountant', price: 1500, quantity: 1 }, { name: 'Senior Accountant', price: 900, quantity: 1 }];
  const lists = { invoices: [inv(21, '2026-12-01', { items: two })] };
  const { call, all } = await hub({ env: { ...env, FETCH: (...a) => answers(lists)(...a) } });
  await sync(call);
  const [{ id }] = all("SELECT id FROM invoices WHERE number = 'FE21'");
  const post = (path, body, who = 'owner@x.co') => call(who, 'POST', `/api/client-invoice${path}`, { id, ...body });
  let x = (await call('owner@x.co', 'GET', `/api/client-invoice/${id}`)).data;
  assert.match(x.check.join(), /say the same/);
  assert.equal((await post('-approve', { paper: x.paper })).status, 409, 'details are missing');
  await call('owner@x.co', 'PUT', '/api/settings', ACH);
  // Each of two equal lines keeps its own words, this month and the next.
  x = (await post('', { to: x.bill.to, words: Object.fromEntries(x.originals.map((o, i) => [o.key, `Senior Accountant, ${['North', 'South'][i]}`])) })).data;
  assert.deepEqual([x.missing, x.check, x.approved], [[], [], null]);
  assert.equal((await post('-sent')).status, 409);
  assert.equal((await post('-approve', { paper: 'another' })).status, 409);
  assert.equal((await post('-approve', { paper: x.paper }, 'lead@x.co')).status, 403);
  assert.equal((await post('-approve', { paper: x.paper })).data.approved.by, 'Owner');
  x = (await post('-sent')).data;
  assert.equal(x.sent.by, 'Owner');
  assert.match(x.email.body, /\$2,400\.00 USD/);
  assert.ok(!x.email.body.includes(ACH.ach_account), 'the account goes in the PDF, not in the text');
  lists.invoices.push(inv(22, '2027-01-01', { items: two }));
  // Paid later: still approved. Another amount: not any more.
  Object.assign(lists.invoices[0], { status: 'closed', totalPaid: 2400 });
  await sync(call);
  x = (await call('owner@x.co', 'GET', `/api/client-invoice/${id}`)).data;
  assert.deepEqual([x.bill.state, Boolean(x.approved), x.changed], ['paid', true, false]);
  const next = (await call('owner@x.co', 'GET', `/api/client-invoice/${all("SELECT id FROM invoices WHERE number = 'FE22'")[0].id}`)).data;
  assert.deepEqual(next.bill.lines.map((l) => l.what), ['Senior Accountant, North', 'Senior Accountant, South']);
  Object.assign(lists.invoices[0], { total: 2500, totalPaid: 2500, items: [two[0], { ...two[1], price: 1000 }] });
  await sync(call);
  x = (await call('owner@x.co', 'GET', `/api/client-invoice/${id}`)).data;
  assert.deepEqual([x.approved, x.sent, x.changed], [null, null, true]);
});

test('the approved invoice goes out once, to the saved address, with the PDF inside', async () => {
  const lists = { invoices: [inv(31, '2026-12-01', { client: { id: '5', name: 'Acme', email: 'ap@acme.test', address: { address: '<b>1 Main</b>' } } })] };
  const mails = []; const printed = []; let answer = 200;
  const FETCH = async (url, o) => {
    if (String(url).includes('oauth2')) return Response.json({ access_token: 'short' });
    if (String(url).includes('gmail')) { if (answer === 'silence') throw new Error('timeout'); mails.push(Buffer.from(JSON.parse(o.body).raw, 'base64url').toString()); return Response.json({}, { status: answer }); }
    return answers(lists)(url);
  };
  const BROWSER = { quickAction: async (what, o) => { printed.push(o.html); return new Response('%PDF-1.7 fake'); } };
  const ASSETS = { fetch: async (r) => new Response(r.url.endsWith('theme.css') ? "@font-face { src: url(fonts/a.woff2) }" : 'x') };
  const GMAIL_LOGIN = JSON.stringify({ client_id: 'c', client_secret: 'very-secret', refresh_token: 'very-long', from: 'cam@us.test' });
  const { call, all } = await hub({ env: { ...env, FETCH, BROWSER, ASSETS, GMAIL_LOGIN } });
  await sync(call);
  await call('owner@x.co', 'PUT', '/api/settings', ACH);
  const [{ id }] = all("SELECT id FROM invoices WHERE number = 'FE31'");
  const post = (path, body, who = 'owner@x.co') => call(who, 'POST', `/api/client-invoice${path}`, { id, ...body });
  let x = (await call('owner@x.co', 'GET', `/api/client-invoice/${id}`)).data;
  assert.equal(x.from, 'cam@us.test');
  assert.ok(!JSON.stringify(x).includes('very-'), 'the login never reaches the page');
  x = (await post('', { to: x.bill.to, words: { [x.originals[0].key]: 'Clerk' } })).data;
  const mail = () => ({ paper: x.paper, to: 'ap@acme.test', subject: 'Invoice\r\nBcc: spy@bad.test', text: 'Hola, señor' });
  assert.equal((await post('-send', mail())).status, 409, 'not approved');
  assert.equal((await call('owner@x.co', 'GET', `/api/client-invoice-pdf/${id}`)).status, 409);
  await post('-approve', { paper: x.paper });
  assert.equal((await post('-send', mail(), 'lead@x.co')).status, 403);
  assert.equal((await post('-send', { ...mail(), to: 'other@bad.test' })).status, 409);
  assert.equal((await post('-send', { ...mail(), text: '' })).status, 400);
  answer = 400;
  assert.equal((await post('-send', mail())).status, 502);
  assert.equal((await call('owner@x.co', 'GET', `/api/client-invoice/${id}`)).data.sent, null, 'refused: it can be tried again');
  answer = 200; mails.length = 0;
  const both = await Promise.all([post('-send', mail()), post('-send', mail())]);
  assert.deepEqual([both.map((r) => r.status).sort(), mails.length], [[200, 409], 1]);
  const [head] = mails[0].split('\r\n\r\n');
  assert.match(head, /^From: cam@us\.test\r\nTo: ap@acme\.test\r\nSubject: =\?UTF-8\?B\?/);
  assert.ok(!/^Bcc:/m.test(mails[0]));
  assert.ok(mails[0].includes(Buffer.from('%PDF-1.7 fake').toString('base64')) && mails[0].includes(Buffer.from('Hola, señor').toString('base64')));
  assert.ok(printed[0].includes('&lt;b&gt;1 Main') && !printed[0].includes('<b>1 Main') && !/(src=|url\()["']?(theme|fonts)\//.test(printed[0]));
  assert.equal((await post('-send', mail())).status, 409, 'already sent');
  // No answer from Gmail: it stays as sent, and the person is told to look.
  await post('', { to: x.bill.to, words: { [x.originals[0].key]: 'Senior clerk' } });
  x = (await call('owner@x.co', 'GET', `/api/client-invoice/${id}`)).data;
  await post('-approve', { paper: x.paper });
  answer = 'silence';
  assert.match((await post('-send', mail())).data.error, /cannot tell/);
  assert.equal((await post('-send', mail())).status, 409);
  assert.ok(!JSON.stringify(all('SELECT * FROM audit')).includes('very-'));
});
