import test from 'node:test';
import assert from 'node:assert/strict';
import { ALL, hub } from './helpers.mjs';
import { MEASURES, TYPED, empty, goalSeries, lineAt, series, soFar, standing, trend, weeksAhead } from '../modules/home/rules.js';

const today = '2026-12-16';
const settings = { revenue_share_pct: 0 };
const invoice = (id, client_id, period, amount_cents, more = {}) => ({ id, client_id, period, amount_cents, status: 'paid', paid_date: `${period}-10`, ...more });
const base = { settings, clients: [{ id: 1, name: 'Acme' }, { id: 2, name: 'Birch' }], people: [], invoices: [invoice(1, 1, '2026-10', 600000), invoice(2, 2, '2026-10', 200000), invoice(3, 1, '2026-11', 600000), invoice(4, 2, '2026-11', 400000)], costs: [{ id: 1, month: '2026-11', kind: 'direct cost', label: 'Pay', amount_cents: 600000, status: 'paid', paid_date: '2026-11-28' }], payments: [], balances: [{ id: 1, account: 'Bank', date: '2026-12-15', amount_cents: 5000000 }], client_surveys: [], reviews: [], engagements: [], assignments: [] };
const x = (more = {}, linesFor = () => []) => ({ d: { ...base, ...more }, today, linesFor });
const goal = { id: 1, measure: 'revenue', start_date: '2026-10-31', start_value: 8000, due_date: '2027-10-31', target_value: 20000 };

test('each number says what it lacks instead of guessing', () => {
  assert.deepEqual(series('revenue', x(), today).past, [{ date: '2026-10-31', value: 8000 }, { date: '2026-11-30', value: 10000 }]);
  const margin = series('gross-margin', x(), today);
  assert.deepEqual(margin.past, [{ date: '2026-11-30', value: 40 }], 'October has no costs, so it has no margin');
  assert.deepEqual(series('top-client', x(), today).past.map((p) => Math.round(p.value)), [75, 60]);
  assert.equal(series('cash', x(), today).past.at(-1).value, 50000);
  for (const m of MEASURES) {
    const r = series(m.id, { d: { settings, clients: [], [m.needs]: [] }, today, linesFor: () => [] }, '2027-06-30');
    assert.equal(r.past.length, 0, m.id);
    assert.ok(r.lack, m.id);
    assert.ok(series(m.id, { d: { settings }, today, linesFor: () => [] }, today).lack, `${m.id} with its module off`);
  }
});

test('a goal is judged on the day of its last number, against a straight line', () => {
  assert.equal(Math.round(lineAt(goal, '2027-05-01')), 13984);
  const s = standing(goal, series('revenue', x(), goal.due_date), today);
  assert.equal(s.state, 'ahead');
  assert.equal(Math.round(s.should), 8986);
  assert.equal(s.months, 1);
  assert.equal(s.lands, null, 'two months are not a trend');
  // Going down is progress when the goal is lower than the start.
  const less = { ...goal, start_value: 75, target_value: 30 };
  assert.equal(standing(less, { past: [{ date: '2026-12-01', value: 60 }], ahead: [], lack: null }, today).state, 'ahead');
  assert.equal(standing(less, { past: [{ date: '2026-12-01', value: 80 }], ahead: [], lack: null }, today).state, 'behind');
  assert.equal(standing(goal, { past: [{ date: '2026-12-01', value: 9100 }], ahead: [], lack: null }, today).state, 'pace');
  assert.equal(standing(goal, { past: [{ date: '2026-12-01', value: 20000 }], ahead: [], lack: null }, today).state, 'reached');
  assert.equal(standing({ ...goal, due_date: '2026-12-01' }, { past: [{ date: '2026-11-30', value: 9000 }], ahead: [], lack: null }, today).state, 'missed');
  assert.equal(standing({ ...goal, start_date: '2027-01-01' }, { past: [{ date: today, value: 9000 }], ahead: [], lack: null }, today).state, 'soon');
  const none = standing(goal, { past: [], ahead: [], lack: 'Add it' }, today);
  assert.deepEqual([none.state, none.why, none.months], ['unknown', 'Add it', null]);
});

test('where it lands: the forecast when there is one, the last six months when not', () => {
  const lines = () => [{ kind: 'revenue', key: 'client:1', name: 'Acme', amount: 1500000, cash: '2027-01-05' }];
  const s = standing(goal, series('revenue', x({}, lines), goal.due_date), today);
  assert.deepEqual([s.lands, s.from], [15000, 'forecast']);
  const points = ['2026-09-30', '2026-10-31', '2026-11-30'].map((date, i) => ({ date, value: 10 + i }));
  assert.equal(trend(points.slice(1), '2027-01-30'), null);
  assert.equal(Math.round(trend(points, '2027-01-30')), 14);
});

test('a survey score waits for every client past its first two months', () => {
  const d = { engagements: [{ id: 1, client_id: 1, start_date: '2026-05-01' }, { id: 2, client_id: 2, start_date: '2026-05-01' }], reviews: [{ id: 1, client_id: 1 }, { id: 2, client_id: 2 }], client_surveys: [{ id: 1, review_id: 1, date: '2026-10-05', overall: 8 }] };
  assert.match(series('client-score', x(d), today).lack, /Birch/);
  const all = series('client-score', x({ ...d, client_surveys: [...d.client_surveys, { id: 2, review_id: 2, date: '2026-12-01', overall: 10 }] }), today);
  assert.deepEqual([all.lack, all.past.at(-1).value], [null, 9]);
});

test('cash by week adds up, and the month so far counts each thing once', () => {
  const d = { invoices: [...base.invoices, invoice(5, 1, '2026-12', 600000, { status: 'sent', paid_date: null, due_date: '2026-12-22' }), invoice(6, 2, '2026-12', 100000, { paid_date: '2026-12-15' })], costs: [...base.costs, { id: 2, month: '2026-12', kind: 'direct cost', label: 'Pay', amount_cents: 700000, status: 'to pay', due_date: '2026-12-28' }] };
  const flow = weeksAhead(x(d));
  assert.equal(flow.weeks.length, 8);
  assert.ok(flow.weeks[0].now);
  flow.weeks.forEach((w, i) => { assert.equal(w.open + w.in - w.out, w.close); if (i) assert.equal(w.open, flow.weeks[i - 1].close); });
  assert.equal(flow.weeks.at(-1).close, 5000000 + 600000 - 700000);
  assert.deepEqual(soFar(x(d)), { in: 100000, inAll: 700000, out: 0, outAll: 700000 });
});

test('a seat with nobody on it', () => {
  const seats = [{ id: 1, start_date: '2026-01-01' }, { id: 2, start_date: '2027-01-11' }, { id: 3, start_date: '2026-01-01', end_date: '2026-06-01' }];
  assert.deepEqual(empty({ engagements: seats, assignments: [{ engagement_id: 1, end_date: null }, { engagement_id: 2, end_date: '2026-12-31' }] }, today).map((s) => s.id), [2]);
});

test('a number typed by hand', () => {
  const g = { ...goal, measure: TYPED };
  const d = { goal_values: [{ goal_id: 1, date: '2026-12-01', value: 9 }, { goal_id: 1, date: '2026-11-01', value: 7 }, { goal_id: 2, date: '2026-12-01', value: 1 }] };
  assert.deepEqual(goalSeries(g, x(d)).past.map((p) => p.value), [7, 9]);
  assert.ok(goalSeries(g, x({ goal_values: [] })).lack);
});

const GOAL = { title: 'Reach it', measure: 'revenue', start_value: 8000, start_date: '2026-01-01', target_value: 20000, due_date: '2027-12-31', status: 'active' };
test('goals: owners only, in and out', async () => {
  const { call } = await hub();
  const { data } = await call('owner@x.co', 'POST', '/api/rows/goals', GOAL);
  assert.equal((await call('owner@x.co', 'POST', '/api/rows/goal_values', { goal_id: data.id, date: today, value: 3 })).status, 200);
  for (const who of ['lead@x.co', 'ana@x.co', 'sol@x.co']) {
    const all = await call(who, 'GET', '/api/all');
    for (const e of ['goals', 'goal_values', 'goal_steps']) {
      assert.equal(all.data.data?.[e], undefined, `${who} reads ${e}`);
      assert.equal(all.data.meta?.[e], undefined, `${who} knows ${e}`);
      assert.ok((await call(who, 'POST', `/api/rows/${e}`, e === 'goals' ? GOAL : { goal_id: data.id })).status >= 403, `${who} writes ${e}`);
      assert.ok((await call(who, 'PUT', `/api/rows/${e}/1`, GOAL)).status >= 403, `${who} changes ${e}`);
      assert.ok((await call(who, 'DELETE', `/api/rows/${e}/1`)).status >= 403, `${who} deletes ${e}`);
    }
    assert.ok(!all.text.includes('Reach it'));
  }
});

test('goals: what does not make sense is refused, and deleting one takes its numbers and not its tasks', async () => {
  const { call, all } = await hub();
  const post = (e, body) => call('owner@x.co', 'POST', `/api/rows/${e}`, body);
  for (const bad of [{ due_date: '2026-01-01' }, { target_value: 8000 }, { measure: 'luck' }, { measure: TYPED }, { moves_1: 'revenue' }]) assert.equal((await post('goals', { ...GOAL, ...bad })).status, 400, JSON.stringify(bad));
  const { id } = (await post('goals', { ...GOAL, measure: TYPED, unit_name: 'Referrals' })).data;
  const task = (await post('pendings', { title: 'Ask for referrals', who: 'Owner', status: 'open' })).data.id;
  assert.equal((await post('goal_steps', { goal_id: id, pending_id: task })).status, 200);
  assert.equal((await post('goal_steps', { goal_id: id, pending_id: task })).status, 409);
  assert.equal((await post('goal_steps', { goal_id: id, pending_id: 999 })).status, 400);
  assert.equal((await post('goal_values', { goal_id: id, date: today, value: 3 })).status, 200);
  assert.equal((await post('goal_values', { goal_id: id, date: today, value: 4 })).status, 409);
  assert.equal((await call('owner@x.co', 'PUT', '/api/rows/goal_values/1', { goal_id: id, date: today, value: 4 })).status, 200);
  assert.equal((await call('owner@x.co', 'DELETE', `/api/rows/goals/${id}`)).status, 200);
  assert.deepEqual([all('SELECT * FROM goal_values').length, all('SELECT * FROM goal_steps').length, all('SELECT * FROM pendings').length], [0, 0, 1]);
  const again = (await post('goals', GOAL)).data.id;
  await post('goal_steps', { goal_id: again, pending_id: task });
  assert.equal((await call('owner@x.co', 'DELETE', `/api/rows/pendings/${task}`)).status, 200, 'a task with a goal can still be deleted');
  assert.deepEqual([all('SELECT * FROM goal_steps').length, all('SELECT * FROM goals').length], [0, 1]);
});

test('the page still opens with room under the 50 questions a request may ask ', async () => {
  const { call, db } = await hub({ modules: ALL });
  db.count.queries = 0;
  assert.equal((await call('owner@x.co', 'GET', '/api/all')).status, 200);
  assert.ok(db.count.queries <= 45, String(db.count.queries));
});
