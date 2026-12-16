import test from 'node:test';
import assert from 'node:assert/strict';
import { hub } from './helpers.mjs';
import { monthList } from '../modules/month-end/rules.js';
import { forecast } from '../modules/financials/rules.js';
import { forecastLines } from '../modules/services/rules.js';
import { guess, hours, parse, toItems } from '../connectors/csv/csv.js';
import { alegra as fakeAlegra, seed } from '../demo/company.js';

const d = {
  clients: [{ id: 1, name: 'Acme' }, { id: 2, name: 'Birch' }], people: [{ id: 1, name: 'Ana' }, { id: 2, name: 'Beto' }, { id: 3, name: 'Cami' }],
  engagements: [{ id: 1, client_id: 1, role: 'Clerk', billing: 'fixed', fee_cents: 310000, start_date: '2026-10-01' }, { id: 2, client_id: 2, role: 'Controller', billing: 'by the hour', fee_cents: 400000, rate_cents: 5000, start_date: '2026-12-14' }],
  assignments: [{ id: 1, engagement_id: 1, person_id: 1, start_date: '2026-10-01' }, { id: 2, engagement_id: 2, person_id: 2, start_date: '2026-12-14' }, { id: 3, engagement_id: 1, person_id: 3, start_date: '2026-12-01' }],
  worklogs: [{ assignment_id: 2, date: '2026-12-15', days: 1, hours: 7.5 }, { assignment_id: 2, date: '2026-12-16', days: 1, hours: 4.25 }, { assignment_id: 2, date: '2026-12-17', days: 1, hours: null }],
  pay_terms: [{ id: 1, person_id: 1, basis: 'fixed', amount_cents: 124000, start_date: '2026-12-17', pay_month: 'same month' }, { id: 2, person_id: 2, basis: 'by the hour', amount_cents: 2000, hours_month: 80, start_date: '2026-12-01', pay_day: 5, pay_month: 'month after' }],
};
const find = (list, key) => list.lines.find((l) => l.key === key);

test('each amount is worked out by its own rule: full month, part of a month, or hours', () => {
  const dec = monthList('2026-12', d);
  assert.equal(find(dec, 'seat:1').amount, 310000);
  assert.deepEqual([find(dec, 'pay:1').amount, find(dec, 'pay:1').how.days, find(dec, 'pay:1').date], [60000, 15, '2026-12-31']);
  assert.deepEqual([find(dec, 'seat:2').amount, find(dec, 'seat:2').how.hours, find(dec, 'seat:2').how.blank], [58750, 11.75, 1]);
  assert.deepEqual([find(dec, 'pay:2').amount, find(dec, 'pay:2').date], [23500, '2027-01-05']);
  assert.deepEqual(dec.unset, ['Cami'], 'someone with no pay set is said, not skipped');
  const jan = monthList('2027-01', d);
  assert.equal(find(jan, 'seat:2').amount, null, 'no hours is no amount, never zero');
  const left = monthList('2026-12', { ...d, engagements: [{ ...d.engagements[0], end_date: '2026-12-10' }] });
  assert.equal(find(left, 'seat:1').amount, 100000);
  assert.equal(find(monthList('2026-11', d), 'seat:2'), undefined);
});

test('a line is done when its document is, and a doubt is shown, not guessed', () => {
  const inv = (id, amount_cents, status, more) => ({ id, client_id: 1, engagement_id: null, period: '2026-12', number: `N${id}`, amount_cents, status, ...more });
  const at = (invoices, more) => monthList('2026-12', { ...d, invoices, ...more });
  assert.deepEqual([find(at([inv(1, 310000, 'sent')]), 'seat:1').done, find(at([inv(1, 310000, 'draft')]), 'seat:1').done, find(at([inv(1, 310000, 'void')]), 'seat:1').found], [true, false, null]);
  assert.equal(find(at([inv(1, 290000, 'sent')]), 'seat:1').off, -20000, 'billed for less');
  const two = [...d.engagements, { id: 3, client_id: 1, role: 'Senior', billing: 'fixed', fee_cents: 500000, start_date: '2026-10-01' }];
  const one = at([inv(1, 444400, 'sent')], { engagements: two });
  assert.deepEqual([find(one, 'seat:1').done, find(one, 'seat:3').done, find(one, 'seat:1').maybe.length], [false, false, 1]);
  assert.ok(at([inv(1, 810000, 'sent')], { engagements: two }).lines.filter((l) => l.side === 'in' && l.who === 'Acme').every((l) => l.done && l.off === null), 'one invoice for both seats');
  const hourly = monthList('2026-12', { ...d, invoices: [{ ...inv(1, 99900, 'sent'), client_id: 2 }] });
  assert.deepEqual([find(hourly, 'seat:2').found, find(hourly, 'seat:2').maybe.length], [null, 1], 'it may be for other hours');
  const costs = [{ id: 1, month: '2026-12', label: 'Ana', person_id: 1, kind: 'direct cost', amount_cents: 60000, status: 'paid' }];
  assert.equal(find(monthList('2026-12', { ...d, costs }), 'pay:1').done, true);
});

test('pay is counted once in the forecast, also when the old plan has it', () => {
  const plan_items = [{ id: 1, label: 'Ana', kind: 'direct cost', person_id: 1, amount_cents: 999, every: 'month', start_month: '2026-01', pay_month: 'same month' }, { id: 2, label: 'Rent', kind: 'expense', amount_cents: 45000, every: 'month', start_month: '2026-01', pay_month: 'same month', pay_day: 5 }];
  const all = { ...d, plan_items };
  assert.deepEqual(monthList('2026-12', all).lines.filter((l) => l.key.startsWith('plan:')).map((l) => [l.who, l.date]), [['Rent', '2026-12-05']]);
  const ana = forecast('2027-01', all, forecastLines('2027-01', all)).filter((l) => l.key === 'person:1');
  assert.deepEqual(ana.map((l) => l.amount), [124000]);
});

test('who sees the list: the assistant gets results, a lead no pay, a member nothing', async () => {
  const { call, db } = await hub();
  const open = (who, month = 202612) => call(who, 'GET', `/api/month-end/${month}`);
  db.count.queries = 0;
  const sol = await open('sol@x.co');
  assert.ok(db.count.queries <= 50);
  assert.deepEqual(sol.data.lines.map((l) => l.side).sort(), ['in', 'in', 'out']);
  const everything = await call('sol@x.co', 'GET', '/api/all');
  assert.deepEqual(Object.keys(everything.data.data), ['month_extras']);
  const lead = await open('lead@x.co');
  assert.ok(lead.data.lines.length === 2 && !lead.text.includes('87654') && !lead.text.includes('98765'));
  assert.ok(!(await call('lead@x.co', 'GET', '/api/all')).text.includes('87654'));
  assert.equal((await open('ana@x.co')).status, 403);
  assert.equal((await open('owner@x.co', 202613)).status, 400);
  const pay = { person_id: 2, basis: 'fixed', amount_cents: 1, start_date: '2026-12-14', pay_month: 'same month' };
  for (const who of ['sol@x.co', 'lead@x.co', 'ana@x.co']) assert.equal((await call(who, 'POST', '/api/rows/pay_terms', pay)).status, 403);
  for (const t of ['clients', 'engagements', 'worklogs', 'costs', 'invoices']) assert.equal((await call('sol@x.co', 'POST', `/api/rows/${t}`, {})).status, 403, t);
});

test('ticks and notes are signed, and a tick shows when the amount changed later', async () => {
  const { call, all } = await hub();
  const mark = (who, body) => call(who, 'POST', '/api/month-end', { month: '2026-12', line: 'seat:2', done: true, note: null, ...body });
  const seat = async () => (await call('owner@x.co', 'GET', '/api/month-end/202612')).data.lines.find((l) => l.key === 'seat:2');
  assert.equal((await mark('ana@x.co')).status, 403);
  assert.equal((await mark('lead@x.co', { line: 'pay:1' })).status, 404, 'a lead cannot tick what they do not see');
  assert.equal((await mark('sol@x.co', { line: 'seat:99' })).status, 404);
  assert.equal((await mark('sol@x.co', { note: 'Sent by email' })).status, 200);
  assert.deepEqual([(await seat()).done, (await seat()).by, (await seat()).note], [true, 'Sol', 'Sent by email']);
  await call('owner@x.co', 'PUT', '/api/rows/engagements/2', { client_id: 2, role: 'Controller', billing: 'fixed', fee_cents: 310000, start_date: '2026-12-14', term_months: 12, notice_days: 60 });
  assert.equal((await seat()).was, 360000);
  await mark('owner@x.co', { note: 'Agreed a new fee' });
  assert.deepEqual([(await seat()).was, (await seat()).by], [360000, 'Sol'], 'a note does not sign the new amount');
  await mark('owner@x.co', { accept: true });
  assert.deepEqual([(await seat()).was, (await seat()).by], [null, 'Owner']);
  await mark('sol@x.co', { done: false });
  assert.equal((await seat()).done, false);
  assert.ok(all("SELECT count(*) AS n FROM audit WHERE entity = 'month_marks'")[0].n >= 4);
  const line = { month: '2026-12', side: 'out', who: 'Printer', amount_cents: 5000 };
  const { data: { id } } = await call('sol@x.co', 'POST', '/api/rows/month_extras', line);
  await mark('sol@x.co', { line: `extra:${id}` });
  await call('sol@x.co', 'PUT', `/api/rows/month_extras/${id}`, { ...line, month: '2027-01' });
  assert.equal((await call('sol@x.co', 'GET', '/api/month-end/202701')).data.lines.find((l) => l.extra === id).done, true);
  assert.equal((await call('sol@x.co', 'GET', '/api/month-end/202612')).data.gone.length, 0);
});

test('pay cannot overlap, and a seat by the hour needs its rate', async () => {
  const { call } = await hub();
  const add = (more) => call('owner@x.co', 'POST', '/api/rows/pay_terms', { person_id: 1, basis: 'fixed', amount_cents: 1, start_date: '2027-01-01', pay_month: 'same month', ...more }).then((r) => r.status);
  assert.equal(await add(), 409);
  assert.equal(await add({ engagement_id: 1 }), 409, 'one seat inside all their work');
  assert.equal(await add({ start_date: '2026-01-01', end_date: '2026-11-22' }), 200);
  assert.equal(await add({ person_id: 2, start_date: '2026-12-31', end_date: '2026-12-01' }), 400);
  assert.equal((await call('owner@x.co', 'POST', '/api/rows/engagements', { client_id: 2, role: 'x', billing: 'by the hour', fee_cents: 1, start_date: '2026-12-01', term_months: 12, notice_days: 60 })).status, 400);
});

test('hours from a tracker: added up by day, never over what someone typed, and safe to send twice', async () => {
  assert.deepEqual(['7.5', '7,5', '7:30', '7:30:00'].map(hours), [7.5, 7.5, 7.5, 7.5]);
  const file = parse('Member,Project,Date,Duration\nAna,Acme,2026-12-01,3:30:00\nAna,Acme,2026-12-01,4:00:00\nBeto,Birch,2026-12-15,6\nAna,Acme,2026-12-02,8\nZoe,Acme,2026-12-02,8\nAna,Birch,2026-12-03,8\nAna,Acme,2026-12-04,\n');
  const { items, bad } = toItems('hours', file, guess('hours', file.names), { order: 'mdy' });
  assert.deepEqual([items.length, bad], [5, [{ line: 8, why: 'the hours' }]]);
  const { call, all } = await hub();
  await call('owner@x.co', 'POST', '/api/rows/worklogs', { assignment_id: 1, date: '2026-12-02', days: 0.5, hours: 4 });
  const send = () => call('owner@x.co', 'POST', '/api/import', { kind: 'hours', items });
  assert.deepEqual((await send()).data, { saved: 2, held: 3 });
  await send();
  assert.deepEqual(all('SELECT assignment_id, date, hours FROM worklogs ORDER BY date'), [{ assignment_id: 1, date: '2026-12-01', hours: 7.5 }, { assignment_id: 1, date: '2026-12-02', hours: 4 }, { assignment_id: 2, date: '2026-12-15', hours: 6 }]);
});

test('the demo: last month is half done, with something of each kind', async () => {
  for (const [today, last] of [['2026-12-16', 202611], ['2027-01-02', 202612], ['2027-03-31', 202702]]) {
    const modules = ['financials', 'crm', 'services', 'month-end', 'time', 'workload', 'reviews', 'documents', 'hiring', 'guides'];
    const { call, db } = await hub({ rows: false, env: { ALEGRA_EMAIL: 'a', ALEGRA_TOKEN: 'b', FETCH: fakeAlegra({ today, modules }) } });
    db.sql.exec(seed({ today, modules }));
    for (let more = true; more;) ({ data: { more } } = await call('owner@demo.test', 'POST', '/api/sync', { name: 'alegra' }));
    const { data } = await call('assistant@demo.test', 'GET', `/api/month-end/${last}`);
    const open = data.lines.filter((l) => !l.done).map((l) => l.key);
    assert.ok(open.includes('seat:4') && open.includes('pay:5') && open.includes('seat:5'), `${today}: ${open}`);
    assert.ok(data.lines.filter((l) => l.done).length >= 6, `${today}: ${JSON.stringify(data.lines.map((l) => [l.key, l.done, l.off, l.maybe]))}`);
    assert.deepEqual([data.unset, data.gone], [[], []]);
    const before = (await call('owner@demo.test', 'GET', `/api/month-end/${last % 100 === 1 ? last - 89 : last - 1}`)).data;
    assert.equal(before.lines.find((l) => l.key === 'seat:4').done, true, 'the hours match the invoice');
  }
});
