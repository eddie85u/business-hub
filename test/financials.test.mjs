import test from 'node:test';
import assert from 'node:assert/strict';
import { hub } from './helpers.mjs';
import { actual, alerts, cashflow, compare, forecast, kpis, margins, movements, planned, summary } from '../modules/financials/rules.js';
import { forecastLines as deals } from '../modules/crm/rules.js';
import { forecastLines as seats } from '../modules/services/rules.js';

const settings = { revenue_share_pct: 0, revenue_share_name: 'Partner', target_gross_pct: 40, flux_pct: 10, flux_amount_cents: 10000, concentration_pct: 90, cash_floor_cents: 0 };
const clients = [{ id: 1, name: 'A' }, { id: 2, name: 'B' }];
const people = [{ id: 1, name: 'Ana' }];
const base = { settings, clients, people };
const inv = (id, client_id, period, amount_cents, status, more = {}) => ({ id, client_id, period, amount_cents, status, engagement_id: null, due_date: null, paid_date: null, ...more });
const cost = (id, month, label, amount_cents, kind = 'expense', more = {}) => ({ id, month, label, amount_cents, kind, category: null, person_id: null, status: 'paid', due_date: null, paid_date: null, ...more });
const pay = (id, direction, date, amount_cents, more = {}) => ({ id, direction, date, amount_cents, invoice_id: null, cost_id: null, ...more });

test('the statement: gross margin, EBITDA and net, each after its own costs', () => {
  const d = { ...base, settings: { ...settings, revenue_share_pct: 10 }, invoices: [inv(1, 1, '2026-11', 100000, 'paid'), inv(2, 2, '2026-11', 50000, 'sent'), inv(3, 2, '2026-11', 999, 'draft'), inv(4, 2, '2026-11', 999, 'void')],
    costs: [cost(1, '2026-11', 'Ana', 60000, 'direct cost', { person_id: 1 }), cost(2, '2026-11', 'Rent', 20000), cost(3, '2026-11', 'Tax', 5000, 'below EBITDA')] };
  const s = summary(actual('2026-11', d));
  assert.deepEqual([s.revenue, s.gross, s.ebitda, s.net], [150000, 90000, 90000 - 20000 - 15000, 50000]);
  assert.equal(s.grossPct, 0.6);
  // Once the partner's share is recorded as a real cost, it is not estimated on top.
  d.costs.push(cost(4, '2026-11', 'Transfer', 14000, 'expense', { category: 'partner' }));
  assert.equal(summary(actual('2026-11', d)).expense, 34000);
  assert.equal(summary(actual('2026-01', d)).grossPct, null);
});

test('planned items follow their rhythm', () => {
  const item = { amount_cents: 100, start_month: '2026-11', end_month: null };
  const on = (every, months) => months.map((m) => planned({ ...item, every }, m));
  assert.deepEqual(on('month', ['2026-10', '2026-11', '2027-05']), [0, 100, 100]);
  assert.deepEqual(on('quarter', ['2026-11', '2026-12', '2027-02']), [100, 0, 100]);
  assert.deepEqual(on('year', ['2026-11', '2027-02', '2027-11']), [100, 0, 100]);
  assert.deepEqual(on('once', ['2026-11', '2026-12']), [100, 0]);
  assert.equal(planned({ ...item, every: 'month', end_month: '2026-12' }, '2027-01'), 0);
});

test('the forecast: seats in full, deals by their chance, and no deal counted twice', () => {
  const stages = [{ id: 1, outcome: 'open', win_pct: 50 }, { id: 2, outcome: 'won', win_pct: 100 }, { id: 3, outcome: 'lost', win_pct: 0 }];
  const deal = (id, stage_id, more = {}) => ({ id, title: `D${id}`, stage_id, amount_cents: 310000, billing: 'monthly', cost_cents: 155000, expected_start: '2027-01-17', client_id: null, ...more });
  const d = { ...base, stages, deals: [deal(1, 1), deal(2, 2), deal(3, 3), deal(4, 1, { expected_start: null }), deal(5, 1, { billing: 'once', amount_cents: 100000, cost_cents: null })] };
  const at = (m, data) => deals(m, data).map((l) => [l.deal, l.kind, l.amount]);
  assert.deepEqual(at('2027-01', { ...d, engagements: [] }), [[1, 'revenue', 75000], [1, 'direct cost', 37500], [5, 'revenue', 50000]]);
  assert.deepEqual(at('2027-02', { ...d, engagements: [] }), [[1, 'revenue', 155000], [1, 'direct cost', 77500]]);
  assert.deepEqual(at('2027-02', d).filter((x) => x[0] === 2), [[2, 'revenue', 310000], [2, 'direct cost', 155000]], 'without seats, a won deal brings its own revenue');
  const seat = { id: 7, client_id: 1, role: 'Clerk', fee_cents: 200000, start_date: '2026-06-01', end_date: null };
  const items = [{ id: 1, label: 'Ana', person_id: 1, kind: 'direct cost', amount_cents: 80000, every: 'month', start_month: '2026-06', pay_day: 31, pay_month: 'month after' }];
  const all = { ...d, engagements: [seat], plan_items: items, settings: { ...settings, revenue_share_pct: 10 } };
  const lines = forecast('2027-01', all, [...seats('2027-01', all), ...deals('2027-01', all)]);
  const s = summary(lines);
  assert.equal(s.revenue, 200000 + 75000 + 50000);
  assert.equal(s.expense, 32500);
  assert.equal(summary(lines.filter((l) => !l.likely)).expense, 20000, 'the share of a deal is only likely');
  assert.equal(lines.find((l) => l.name === 'Ana').cash, '2027-02-28');
});

test('comparing: helps or hurts, and only what is big enough is flagged', () => {
  const l = (kind, key, amount) => ({ kind, key, name: key, amount });
  const r = compare([l('revenue', 'a', 1000), l('expense', 'x', 100), l('expense', 'y', 100)], [l('revenue', 'a', 1200), l('expense', 'x', 200), l('expense', 'z', 50)], { pct: 10, amount: 60 });
  assert.deepEqual(r.map((x) => [x.key, x.diff, x.good, x.big]), [['a', 200, true, true], ['x', 100, false, true], ['y', -100, true, true], ['z', 50, false, false]]);
  assert.equal(r.find((x) => x.key === 'z').pct, null);
});

test('paid is not the same as billed', () => {
  const d = { ...base, invoices: [inv(1, 1, '2026-10', 100000, 'paid'), inv(2, 1, '2026-11', 40000, 'paid', { paid_date: '2026-12-03' })], costs: [cost(1, '2026-11', 'Rent', 20000, 'expense', { status: 'to pay' })],
    payments: [pay(1, 'in', '2026-11-05', 60000, { invoice_id: 1 }), pay(2, 'in', '2026-12-01', 40000, { invoice_id: 1 }), pay(3, 'out', '2026-12-02', 5000, { cost_id: 1 }), pay(4, 'in', '2026-12-02', 700)] };
  assert.equal(summary(actual('2026-11', d, 'paid')).revenue, 60000);
  const dec = summary(actual('2026-12', d, 'paid'));
  assert.deepEqual([dec.revenue, dec.expense], [80000, 5000], 'an invoice marked paid counts once, on its paid date');
  assert.equal(movements(d).length, 5);
});

test('margins: days decide the split, nothing is guessed, cents add up', () => {
  const d = { ...base,
    engagements: [{ id: 1, client_id: 1 }, { id: 2, client_id: 2 }],
    assignments: [[1, 1, 1], [2, 2, 1]].map(([id, engagement_id, person_id]) => ({ id, engagement_id, person_id, start_date: '2026-11-01' })),
    worklogs: [[1, '2026-12-01'], [2, '2026-12-02'], [2, '2026-12-03'], [1, '2026-11-03']].map(([assignment_id, date]) => ({ assignment_id, date, days: 1 })),
    invoices: [inv(1, 1, '2026-12', 100000, 'sent'), inv(2, 2, '2026-12', 200000, 'sent')],
    costs: [cost(1, '2026-12', 'Ana', 100000, 'direct cost', { person_id: 1 }), cost(2, '2026-12', 'Licence for B', 3000, 'direct cost', { client_id: 2 }), cost(3, '2026-12', 'Office', 7000)] };
  assert.deepEqual(margins('2026-12', d).rows.map((r) => [r.name, r.cost]), [['B', 69667], ['A', 33333]]);
  const none = margins('2026-12', { ...d, worklogs: [] });
  assert.deepEqual(none.unassigned, [{ label: 'Ana', amount: 100000 }]);
});

test('cash by week: starts from the bank, counts each thing once, and finds the tight week', () => {
  const today = '2026-12-16'; // a Wednesday
  const d = { ...base, engagements: [],
    invoices: [inv(1, 1, '2026-12', 50000, 'sent', { due_date: '2026-12-10' }), inv(2, 2, '2026-12', 70000, 'sent', { due_date: '2026-12-30' }), inv(3, 1, '2026-11', 30000, 'paid')],
    costs: [cost(1, '2026-12', 'Rent', 20000, 'expense', { status: 'to pay', due_date: '2026-12-18' })],
    payments: [pay(1, 'in', '2026-12-09', 30000, { invoice_id: 3 }), pay(2, 'out', '2026-12-15', 4000), pay(3, 'in', '2026-12-14', 10000, { invoice_id: 2 })],
    balances: [{ id: 1, account: 'Main', date: '2026-12-14', amount_cents: 100000 }, { id: 2, account: 'Main', date: '2026-11-01', amount_cents: 5 }] };
  // Rent is already recorded for December, so the plan adds it from January. A likely deal stays apart.
  const plan = (m) => [{ kind: 'expense', key: 'what:rent', name: 'Rent', amount: 20000, cash: `${m}-18` }, ...(m === '2027-01' ? [{ kind: 'expense', key: 'what:big', name: 'Big', amount: 150000, cash: '2027-01-20' }, { kind: 'revenue', key: 'deals', name: 'New', amount: 9000, cash: '2027-01-28', likely: true }] : [])];
  const flow = cashflow({ today, d, linesFor: plan });
  const week = (s) => flow.weeks.find((w) => w.start === s);
  assert.equal(flow.weeks.length, 17);
  assert.equal(flow.today, 96000, 'the balance of the 14th less what left on the 15th');
  assert.equal(week('2026-12-07').close, 100000 - 10000, 'before Monday the 14th, without what came in that day');
  assert.equal(week('2026-11-30').close, 60000);
  assert.equal(week('2026-12-14').close, 96000 - 20000);
  assert.equal(week('2026-12-21').close, 76000 + 50000, 'the late invoice is placed a week from today');
  assert.equal(week('2026-12-28').close, 126000 + 60000, 'only what is left of a part-paid invoice');
  assert.equal(week('2027-01-18').close, 186000 - 20000 - 150000);
  assert.equal(week('2027-01-25').likelyClose, 16000 + 9000);
  assert.equal(flow.low.close, flow.weeks.at(-1).close);
  assert.equal(flow.weeks.flatMap((w) => w.items).filter((x) => x.name === 'Rent' && x.date < '2027-01-01').length, 1);
  assert.equal(cashflow({ today, d: { ...d, balances: [] }, linesFor: plan }).known, false);
  const evening = cashflow({ today, d: { ...d, balances: [{ id: 3, account: 'Main', date: '2026-12-17', amount_cents: 80000 }] }, linesFor: plan });
  assert.deepEqual([evening.known, evening.today, evening.asOf], [true, 80000, today], 'a balance read at night carries the UTC day, tomorrow');
});

test('alerts say what moved, stop once it is explained, and stay quiet without costs', () => {
  const two = (a, b) => [cost(1, '2026-10', 'Ana', a, 'direct cost', { person_id: 1 }), cost(2, '2026-11', 'Ana', b, 'direct cost', { person_id: 1 })];
  const d = { ...base, invoices: [inv(1, 1, '2026-10', 100000, 'paid'), inv(2, 1, '2026-11', 100000, 'sent', { due_date: '2026-11-20' })], costs: two(40000, 70000), engagements: [], month_notes: [] };
  const run = (data) => alerts({ month: '2026-11', d: data, today: '2026-12-16', linesFor: () => [], fmt: String, week: String, share: (x) => `${Math.round(x * 100)}%` }).map((a) => a.text);
  const all = run(d);
  for (const part of ['late from clients', 'Gross margin 30%', 'fell 30 points', 'Ana up 75%', 'A is 100% of revenue']) assert.ok(all.some((t) => t.includes(part)), part);
  assert.ok(!run({ ...d, month_notes: [{ month: '2026-11', line: 'direct cost|person:1', body: 'Extra days' }] }).some((t) => t.includes('Ana up')));
  assert.ok(!run({ ...d, costs: [] }).some((t) => t.includes('margin')));
  assert.equal(kpis('2026-11', d, '2026-12-16', () => []).late.amount, 100000);
});

test('a locked plan keeps its numbers when the forecast changes', async () => {
  const { call, all } = await hub();
  const item = { label: 'Rent', kind: 'expense', amount_cents: 45000, every: 'month', start_month: '2026-12', pay_month: 'same month' };
  const { data: { id } } = await call('owner@x.co', 'POST', '/api/rows/plan_items', item);
  assert.equal((await call('lead@x.co', 'POST', '/api/lock-plan', { name: 'P', start: '2026-12' })).status, 403);
  assert.equal((await call('owner@x.co', 'POST', '/api/lock-plan', { name: '', start: '2026-12' })).status, 400);
  assert.equal((await call('owner@x.co', 'POST', '/api/lock-plan', { name: 'Plan', start: '2026-12' })).status, 200);
  await call('owner@x.co', 'PUT', `/api/rows/plan_items/${id}`, { ...item, amount_cents: 90000 });
  const body = JSON.parse(all('SELECT body FROM plans')[0].body);
  assert.equal(Object.keys(body).length, 12);
  assert.equal(body['2026-12'].find((l) => l.name === 'Rent').amount, 45000);
  assert.equal(body['2027-01'].filter((l) => l.kind === 'revenue').reduce((s, l) => s + l.amount, 0), 860000);
  assert.equal((await call('owner@x.co', 'PUT', '/api/rows/plans/1', { name: 'x', start_month: '2026-12' })).status, 403);
});
