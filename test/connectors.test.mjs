import test from 'node:test';
import assert from 'node:assert/strict';
import { hub } from './helpers.mjs';
import alegra, { credits, translate } from '../connectors/alegra/connector.js';
import { alegra as fakeAlegra, seed } from '../demo/company.js';
import { date, dateOrder, guess, number, parse, toItems } from '../connectors/csv/csv.js';

const opts = { local: 'COP', today: '2026-12-16' };
const keys = { ALEGRA_EMAIL: 'a@b.co', ALEGRA_TOKEN: 'secret-token' };
const usd = { code: 'USD', symbol: '$', exchangeRate: 4000 };
const sync = async (call, who = 'owner@x.co') => { let r; do { r = await call(who, 'POST', '/api/sync', { name: 'alegra' }); } while (r.data.more); return r; };
// Answers each list once, as Alegra would.
const answers = (lists) => async (url) => { const u = new URL(url); return Response.json(u.searchParams.get('start') === '0' ? lists[u.pathname.split('/').at(-1)] ?? [] : []); };

test('Alegra documents become our shapes', () => {
  // Shape from Alegra's public docs, data invented.
  const i = { id: '1', date: '2026-11-02', dueDate: '2026-11-07', status: 'open', client: { id: '5', name: 'Acme LLC' }, numberTemplate: { prefix: 'A-', number: 520 }, currency: usd, total: 609, totalPaid: 9, balance: 600, payments: [{ id: '125', number: '150', date: '2026-11-03', amount: '9', status: 'open' }] };
  const a = translate.invoices([i], opts);
  assert.deepEqual([a.invoices[0].number, a.invoices[0].status, a.invoices[0].currency, a.invoices[0].local.per], ['A-520', 'sent', 'USD', 4000]);
  assert.deepEqual([a.payments[0].invoice, a.payments[0].amount, a.payments[0].direction], ['invoice:1', 9, 'in']);
  // Closed and nothing paid: a credit note cancelled it. Closed and paid, or with an advance, is paid.
  const closed = (o) => translate.invoices([{ ...i, status: 'closed', payments: [], ...o }], opts).invoices[0].status;
  assert.deepEqual([closed({ totalPaid: 0, balance: 0 }), closed({ totalPaid: 609 }), closed({ totalPaid: 0, totalAdvances: 609 }), closed({ totalPaid: undefined })], ['void', 'paid', 'paid', 'paid']);
  // A bill with two categories and tax on top: two costs that add up to its total, and its payment shared the same way.
  const b = { id: '7', date: '2026-11-02', dueDate: '2026-11-12', status: 'closed', provider: { id: '1', name: 'Office Co' }, total: 1190, payments: [{ id: '3', date: '2026-11-10', amount: 1190, status: 'open' }], purchases: { categories: [{ id: '1', name: 'Rent', total: 700 }, { id: '2', name: 'Cleaning', total: 300 }] } };
  const c = translate.bills([b], opts);
  assert.deepEqual(c.costs.map((x) => [x.category, x.amount, x.status]), [['Rent', 833, 'paid'], ['Cleaning', 357, 'paid']]);
  assert.equal(c.payments.reduce((s, x) => s + x.amount, 0), 1190);
  // Payments of invoices and bills came with them already; the rest are costs of their own.
  const p = translate.payments([{ id: '1', type: 'in', date: '2026-11-03', amount: '9', invoices: [{ id: '1' }] }, { id: '2', type: 'out', date: '2026-11-04', status: 'open', client: { name: 'Bank' }, bankAccount: { name: 'Main' }, categories: [{ id: '9', name: 'Bank fees', price: 12, quantity: 2 }] }, { id: '3', type: 'out', status: 'void', date: '2026-11-04', amount: '5', categories: [] }], opts);
  assert.deepEqual(p.costs.map((x) => [x.external_id, x.amount, x.void]), [['payment:2', 24, false], ['payment:3', 5, true]]);
  assert.deepEqual(translate.accounts([{ id: 1, name: 'Card', type: 'credit-card', balance: -5 }, { id: 2, name: 'Main', type: 'bank', balance: 10 }, { id: 3, name: 'Old', type: 'bank' }], opts).balances.map((x) => x.account), ['Main']);
});

test('it reads page by page, stops at old documents and says what went wrong', async () => {
  const page = (start, date) => Array.from({ length: 30 }, (_, i) => ({ id: String(start + i), date, dueDate: date, status: 'open', client: { id: '1', name: 'A' }, total: 1 }));
  const ask = (list, status = 200, env = keys) => alegra.page({ step: 'invoices', start: 30, since: '2026-01-01', today: '2026-12-16', env, settings: { alegra_currency: 'COP' }, fetch: async (url, { headers }) => { ask.url = url; ask.auth = headers.Authorization; return Response.json(list, { status }); } });
  assert.equal((await ask(page(1, '2026-05-01'))).next, 60);
  assert.ok(ask.url.startsWith('https://api.alegra.com/api/v1/invoices?start=30&limit=30'));
  assert.equal(atob(ask.auth.slice(6)), 'a@b.co:secret-token');
  // The new kind of key goes alone, without the email.
  await ask([], 200, { ...keys, ALEGRA_TOKEN: 'eyJhbGci.eyJleHAi.c2ln\n' });
  assert.equal(ask.auth, 'Bearer eyJhbGci.eyJleHAi.c2ln');
  const old = await ask(page(1, '2025-05-01'));
  assert.deepEqual([old.next, old.items.invoices.length], [null, 0]);
  await assert.rejects(ask({}, 401), /refused the key/);
  await assert.rejects(ask({}, 429), /slow down/);
});

test('a sync can run twice, links payments, matches names and keeps what people changed', async () => {
  const lists = {
    invoices: [{ id: '1', date: '2026-12-01', dueDate: '2026-12-06', status: 'open', client: { id: '5', name: 'ACME, S.A.S.' }, numberTemplate: { number: 10 }, currency: usd, total: 2000, payments: [] }, { id: '2', date: '2026-12-02', status: 'open', client: { id: '6', name: 'New Client' }, currency: usd, total: 100 }],
    bills: [{ id: '1', date: '2026-12-03', dueDate: '2026-12-10', status: 'open', provider: { name: 'Ana' }, total: 4000000, payments: [], purchases: { categories: [{ id: '1', name: 'Fees', total: 4000000 }] } }],
    payments: [{ id: '8', type: 'out', status: 'open', date: '2026-12-04', amount: '400000', client: { name: 'Landlord' }, categories: [{ id: '2', name: 'Rent', price: 400000, quantity: 1 }] }],
    'bank-accounts': [{ id: '1', name: 'Main', type: 'bank', balance: 8000000 }],
  };
  const { call, all, db } = await hub({ env: { ...keys, FETCH: (...a) => answers(lists)(...a) } });
  db.sql.exec("DELETE FROM costs; INSERT INTO rates (month, currency, per_unit) VALUES ('2026-12', 'COP', 4000)");
  assert.equal((await call('lead@x.co', 'POST', '/api/sync', { name: 'alegra' })).status, 403);
  assert.equal((await sync(call)).data.message, 'Up to date');
  assert.deepEqual(all('SELECT client_id, number, amount_cents, currency, original_cents FROM invoices ORDER BY id'), [{ client_id: 1, number: '10', amount_cents: 200000, currency: 'USD', original_cents: 200000 }, { client_id: 3, number: null, amount_cents: 10000, currency: 'USD', original_cents: 10000 }]);
  assert.deepEqual(all('SELECT label, kind, person_id, amount_cents, status FROM costs ORDER BY id'), [{ label: 'Ana', kind: 'direct cost', person_id: 1, amount_cents: 100000, status: 'to pay' }, { label: 'Landlord', kind: 'expense', person_id: null, amount_cents: 10000, status: 'paid' }]);
  assert.equal(all('SELECT count(*) AS n FROM payments WHERE cost_id = 2')[0].n, 1);
  // An owner sorts a category and moves an invoice to another month. The client pays. Alegra voids an expense.
  const cat = all("SELECT id FROM categories WHERE name = 'Rent'")[0];
  await call('owner@x.co', 'PUT', `/api/rows/categories/${cat.id}`, { name: 'Rent', kind: 'direct cost' });
  db.sql.exec("UPDATE invoices SET period = '2026-11' WHERE id = 1");
  Object.assign(lists.invoices[0], { status: 'closed', payments: [{ id: '77', date: '2026-12-09', amount: '2000', status: 'open' }] });
  lists.payments[0].status = 'void';
  await sync(call);
  assert.deepEqual(all('SELECT period, status FROM invoices WHERE id = 1'), [{ period: '2026-11', status: 'paid' }]);
  assert.deepEqual(all('SELECT invoice_id, amount_cents, direction FROM payments'), [{ invoice_id: 1, amount_cents: 200000, direction: 'in' }]);
  assert.equal(all('SELECT count(*) AS n FROM invoices')[0].n, 2);
  assert.equal(all('SELECT count(*) AS n FROM costs')[0].n, 1);
  assert.equal(all('SELECT count(*) AS n FROM clients')[0].n, 3);
});

test('without a rate a document waits; with odd amounts it is not counted', async () => {
  const lists = { bills: [{ id: '1', date: '2026-12-03', status: 'open', provider: { name: 'X' }, total: 400000, payments: [{ id: '5', date: '2026-12-04', amount: 400000, status: 'open' }] }],
    invoices: [{ id: '9', date: '2026-12-03', status: 'closed', client: { id: '5', name: 'Acme' }, currency: usd, total: 10, payments: [{ id: '6', date: '2026-12-04', amount: 40000, status: 'open' }] }] };
  const { call, all } = await hub({ env: { ...keys, FETCH: answers(lists) } });
  await sync(call);
  const { held } = (await call('owner@x.co', 'GET', '/api/all')).data;
  assert.deepEqual(held.map((x) => [x.kind, x.reason]).sort(), [['costs', 'No COP exchange rate for 2026-12'], ['payments', 'No COP exchange rate for 2026-12'], ['payments', 'The payment is larger than its document']]);
  assert.equal(all("SELECT count(*) AS n FROM costs WHERE source = 'alegra'")[0].n, 0);
  await call('owner@x.co', 'POST', '/api/rows/rates', { month: '2026-12', currency: 'cop', per_unit: 4000 });
  assert.deepEqual(all("SELECT amount_cents FROM costs WHERE source = 'alegra'"), [{ amount_cents: 10000 }]);
  assert.equal(all('SELECT count(*) AS n FROM held')[0].n, 1);
});

test('the key never leaves the server, and a failed sync carries on later', async () => {
  let fail = true;
  const { call, all, worker, env, db } = await hub({ env: { ...keys, FETCH: async (u) => { if (fail && u.includes('/bills')) throw new Error('secret-token leaked'); return Response.json([]); } } });
  const r = await sync(call);
  assert.match(r.data.message, /could not be read/);
  const { text, data } = await call('owner@x.co', 'GET', '/api/all');
  assert.ok(!text.includes('secret-token') && !JSON.stringify(all('SELECT * FROM connections')).includes('secret-token'));
  assert.equal(data.connectors[0].running, true);
  fail = false;
  db.count.queries = 0;
  await worker.scheduled({}, env);
  assert.ok(db.count.queries <= 50, `${db.count.queries} queries: a free plan allows 50`);
  assert.equal(all('SELECT message FROM connections')[0].message, 'Up to date');
  const lead = await call('lead@x.co', 'GET', '/api/all');
  for (const k of ['connectors', 'settings', 'held']) assert.ok(!(k in lead.data), k);
  const { call: noKey } = await hub();
  assert.equal((await noKey('owner@x.co', 'POST', '/api/sync', { name: 'alegra' })).status, 409);
});

test('an owner starts the first reading, and an invoice typed by hand is not counted twice', async () => {
  const one = { id: '9', numberTemplate: { fullNumber: 'FE4' }, client: { id: '1', name: 'Acme' }, date: '2026-12-01', dueDate: '2026-12-09', status: 'open', total: 900 };
  const { call, all, db, worker, env } = await hub({ settings: { alegra_currency: 'USD' }, env: { ...keys, FETCH: async (u) => Response.json(u.includes('/invoices') ? [one] : []) } });
  await worker.scheduled({}, env);
  assert.equal(all('SELECT count(*) AS n FROM connections')[0].n, 0, 'a key alone starts nothing');
  db.sql.exec("INSERT INTO invoices (client_id, period, number, amount_cents, status) VALUES (1, '2026-12', 'FE4', 50000, 'sent'), (1, '2026-12', 'FE4', 40000, 'sent')");
  await sync(call);
  assert.equal(all('SELECT sum(amount_cents) AS n FROM invoices')[0].n, 90000);
  assert.match(all('SELECT reason FROM held')[0].reason, /FE4 is already typed by hand/);
  db.sql.exec('DELETE FROM invoices');
  await sync(call);
  assert.deepEqual([all('SELECT sum(amount_cents) AS n FROM invoices')[0].n, all('SELECT count(*) AS n FROM held')[0].n], [90000, 0]);
});

test('the invented company of the demo adds up, on any day', async () => {
  for (const today of ['2026-12-16', '2027-01-02', '2027-03-31']) {
    const modules = ['financials', 'crm', 'services', 'month-end', 'workload', 'reviews', 'documents', 'hiring', 'guides'];
    const { call, all, db } = await hub({ rows: false, env: { ...keys, FETCH: fakeAlegra({ today, modules }) } });
    db.sql.exec(seed({ today, modules }));
    db.count.queries = 0;
    await sync(call, 'owner@demo.test');
    assert.equal(all('SELECT count(*) AS n FROM clients')[0].n, 4, 'no client is added twice');
    assert.equal(all("SELECT count(*) AS n FROM costs WHERE category = 'Consultants' AND person_id IS NULL")[0].n, 0);
    assert.deepEqual(all('SELECT reason FROM held').map((x) => x.reason.slice(0, 6)).filter((x) => x !== 'No EUR' && x !== 'Its in'), []);
  }
});

test('a CSV from anywhere: separators, dates, amounts and the same file twice', async () => {
  assert.deepEqual(['1.234,56', '1,234.56', '1.234', '12,5', '$ 4.100.000', '(50.00)', '-3'].map(number), [1234.56, 1234.56, 1234, 12.5, 4100000, -50, -3]);
  assert.deepEqual([date('31/12/2026', 'dmy'), date('12/31/2026', 'mdy'), date('2026-12-31', 'mdy'), date('31/12/2026', 'mdy')], ['2026-12-31', '2026-12-31', '2026-12-31', null]);
  assert.deepEqual([dateOrder(['01/02/2026']), dateOrder(['13/02/2026']), dateOrder(['01/22/2026']), dateOrder(['2026-01-02'])], [null, 'dmy', 'mdy', 'dmy']);
  const file = parse('Número;Cliente;Fecha;Vencimiento;Total;Estado\r\n10;"Acme; Inc";13/11/2026;18/11/2026;1.500,00;Pagada\r\n11;Birch;14/11/2026;;700;Por cobrar\r\n;Birch;ayer;;1;\r\n');
  const map = guess('invoices', file.names);
  const { items, bad } = toItems('invoices', file, map, { order: 'dmy', currency: 'USD' });
  assert.deepEqual(items.map((x) => [x.client.name, x.date, x.due_date, x.amount, x.status]), [['Acme; Inc', '2026-11-13', '2026-11-18', 1500, 'paid'], ['Birch', '2026-11-14', null, 700, 'sent']]);
  assert.deepEqual(bad, [{ line: 4, why: 'the date' }]);
  const { call, all } = await hub();
  const send = (who, list) => call(who, 'POST', '/api/import', { kind: 'invoices', items: list });
  assert.equal((await send('lead@x.co', items)).status, 403);
  assert.equal((await call('owner@x.co', 'POST', '/api/import', { kind: 'users', items })).status, 400);
  assert.deepEqual((await send('owner@x.co', items)).data, { saved: 2, held: 0 });
  await send('owner@x.co', items);
  assert.deepEqual(all('SELECT client_id, amount_cents FROM invoices'), [{ client_id: 1, amount_cents: 150000 }, { client_id: 2, amount_cents: 70000 }]);
});

test('a credit note takes its part off the invoice, and a whole one voids it', async () => {
  // Shape from Alegra's API (credit note: status, invoices: [{ id, amount }]), data invented.
  const inv = (id, total, more) => ({ id, date: '2026-11-02', dueDate: '2026-11-07', status: 'open', client: { id: '5', name: 'Acme LLC' }, numberTemplate: { prefix: 'A-', number: id }, total, totalPaid: 0, ...more });
  const notes = [{ id: '1', date: '2026-11-20', status: 'open', invoices: [{ id: '1', amount: 100 }] }, { id: '2', date: '2026-11-21', status: 'closed', invoices: [{ id: 1, amount: '50.5' }, { id: '2', amount: 300 }] },
    { id: '3', date: '2026-11-22', status: 'void', invoices: [{ id: '3', amount: 40 }] }, { id: '4', date: '2026-11-23', status: 'draft', invoices: [{ id: '3', amount: 40 }] }];
  const asked = [];
  const r = await alegra.page({ step: 'invoices', start: 0, since: '2026-01-01', today: '2026-12-16', env: keys, settings: { alegra_currency: 'COP' },
    fetch: async (url) => { asked.push(url); return Response.json(url.includes('/credit-notes') ? notes : [inv('1', 609), inv('2', 300), inv('3', 80)]); } });
  assert.equal(asked.filter((u) => u.includes('/credit-notes')).length, 1);
  // 609 less 100 and 50.5. The second is cancelled whole. A void or draft note takes nothing.
  assert.deepEqual(r.items.invoices.map((i) => [i.number, i.amount, i.credited, i.status]), [['A-1', 458.5, 150.5, 'sent'], ['A-2', 0, 300, 'void'], ['A-3', 80, undefined, 'sent']]);
  assert.equal(credits([{ status: 'open' }]).size, 0);
  // The other steps do not ask for them, and a key without that permission says so.
  const bills = [];
  await alegra.page({ step: 'bills', start: 0, since: '2026-01-01', today: '2026-12-16', env: keys, settings: { alegra_currency: 'COP' }, fetch: async (url) => { bills.push(url); return Response.json([]); } });
  assert.equal(bills.length, 1);
  await assert.rejects(alegra.page({ step: 'invoices', start: 0, since: '2026-01-01', today: '2026-12-16', env: keys, settings: { alegra_currency: 'COP' }, fetch: async () => Response.json({}, { status: 403 }) }), /credit notes/);

  // In the hub: revenue and what is owed use what is left, and the client's copy keeps the legal total.
  const { call, all } = await hub({ settings: { alegra_currency: 'USD' }, env: { ...keys, FETCH: async (u) => Response.json(u.includes('/credit-notes') ? notes : u.includes('/invoices') ? [inv('1', 609, { items: [{ name: 'Accounting', price: 609, quantity: 1 }] })] : []) } });
  await sync(call);
  assert.deepEqual(all("SELECT amount_cents, status FROM invoices WHERE source = 'alegra'"), [{ amount_cents: 45850, status: 'sent' }]);
});
