import test from 'node:test';
import assert from 'node:assert/strict';
import { ALL, hub } from './helpers.mjs';
import { addMonths, dayOf, shiftMonth, split } from '../core/dates.js';
import { feeForMonth, renewal } from '../modules/services/rules.js';
import { firstReviews, internalOn, nextQuarterly, path, steps } from '../modules/reviews/rules.js';
import { scopeCheck } from '../modules/workload/rules.js';

const clerk = { fee_cents: 240000, start_date: '2026-11-23', term_months: 12, notice_days: 60 };
const controller = { fee_cents: 620000, start_date: '2026-12-14', term_months: 12, notice_days: 60 };

test('each module works without the ones it does not need', async () => {
  for (const modules of [['crm'], ['financials'], ['guides'], ['crm', 'financials'], ['services'], ['services', 'reviews'], ['services', 'month-end'], ['services', 'time'], ['services', 'workload', 'crm'], ['documents'], ['hiring'], ['crm', 'documents'], ['hiring', 'documents']]) {
    const { call } = await hub({ modules });
    for (const who of ['owner@x.co', 'lead@x.co', 'ana@x.co']) {
      const r = await call(who, 'GET', '/api/all');
      assert.equal(r.status, 200, `${modules} as ${who}`);
      for (const [name, m] of Object.entries(r.data.meta)) for (const [, type, , o] of m.fields) if (type === 'ref') assert.ok(r.data.meta[o.ref] ?? who !== 'owner@x.co', `${modules}: ${name} points at ${o.ref}`);
    }
    const { data } = await call('owner@x.co', 'GET', '/api/all');
    assert.equal(data.others.length, ALL.length - modules.length);
    assert.equal((await call('owner@x.co', 'POST', '/api/rows/clients', { name: 'New', status: 'active' })).status, 200);
    assert.equal((await call('owner@x.co', 'DELETE', '/api/rows/clients/3')).status, 200, String(modules));
  }
  await assert.rejects(hub({ modules: ['reviews'] }), /needs the services module/);
});

test('a business can start with its own settings', async () => {
  const { call } = await hub({ modules: ['financials'], settings: { target_gross_pct: 55, currency: 'COP' } });
  const get = async () => (await call('owner@x.co', 'GET', '/api/all')).data;
  assert.deepEqual([(await get()).settings.target_gross_pct, (await get()).currency], [55, 'COP']);
  assert.equal((await call('owner@x.co', 'PUT', '/api/settings', { target_gross_pct: 130 })).status, 400);
  assert.equal((await call('owner@x.co', 'PUT', '/api/settings', { target_gross_pct: 35 })).status, 200);
  assert.equal((await get()).settings.target_gross_pct, 35);
});

test('fees by calendar days, and dates that hold at the end of a month', () => {
  assert.equal(feeForMonth(controller, '2026-12'), 360000);
  assert.equal(feeForMonth(clerk, '2026-11'), 64000);
  assert.equal(feeForMonth(clerk, '2026-12'), 240000);
  assert.equal(feeForMonth(clerk, '2026-10'), 0);
  assert.equal(feeForMonth({ ...clerk, end_date: '2027-02-14' }, '2027-02'), 120000);
  assert.equal(feeForMonth({ ...clerk, end_date: '2027-02-14' }, '2027-03'), 0);
  assert.deepEqual([shiftMonth('2026-12', 1), shiftMonth('2026-01', -1), dayOf('2027-02', 31)], ['2027-01', '2025-12', '2027-02-28']);
  assert.deepEqual(split(100, [1, 1, 1]), [34, 33, 33]);
});

test('review and renewal dates', () => {
  assert.deepEqual(firstReviews('2026-11-23').map((r) => r.due_date), ['2026-12-23', '2027-01-22']);
  assert.equal(firstReviews('2026-12-04')[0].due_date, '2027-01-04', 'a Sunday moves to Monday');
  assert.equal(nextQuarterly('2027-02-12'), '2027-05-12');
  assert.equal(addMonths('2026-11-30', 3), '2027-02-28');
  assert.deepEqual(renewal(clerk, '2026-12-15'), { date: '2027-11-23', notice_by: '2027-09-24' });
  assert.equal(renewal(clerk, '2027-12-01').date, '2028-11-23');
});

test('the scope check waits for six weeks', () => {
  const weeks = (n, f) => Array.from({ length: n }, (_, i) => ({ week_start: `2026-0${1 + Math.floor(i / 4)}-${String(1 + (i % 4) * 7).padStart(2, '0')}`, bills: f(i), extra: i === 3 ? 'New report' : null }));
  assert.equal(scopeCheck(weeks(5, (i) => 10 * (i + 1))).grew, false);
  const grown = scopeCheck(weeks(8, (i) => (i < 4 ? 100 : 120)));
  assert.equal(grown.grew, true);
  assert.equal(grown.metrics.length, 1);
  assert.equal(grown.extras[0].text, 'New report');
  assert.equal(scopeCheck(weeks(8, () => 100)).grew, false);
  assert.deepEqual([path([]), path([9, 10]), path([10, 5]), path([8])], ['steady', 'grow', 'fix', 'steady']);
});

test('seats plan their reviews; closing the 60-day one starts the quarterly rhythm', async () => {
  const { call, db } = await hub();
  await call('lead@x.co', 'POST', '/api/rows/engagements', { client_id: 2, role: 'Clerk', billing: 'fixed', fee_cents: 1, start_date: '2027-01-04', term_months: 12, notice_days: 60 });
  const plan = () => db.sql.prepare('SELECT kind, due_date FROM reviews WHERE client_id = 2 AND id > 2').all().map((r) => `${r.kind} ${r.due_date}`);
  assert.deepEqual(plan(), ['30-day 2027-02-03', '60-day 2027-03-05']);
  const done = { client_id: 2, kind: '60-day', due_date: '2027-03-05', status: 'done' };
  await call('lead@x.co', 'PUT', '/api/rows/reviews/4', done);
  await call('lead@x.co', 'PUT', '/api/rows/reviews/4', done);
  assert.deepEqual(plan(), ['30-day 2027-02-03', '60-day 2027-03-05', 'quarterly 2027-06-07']);
});

test('drafting invoices twice makes one set', async () => {
  const { call, db } = await hub();
  assert.deepEqual((await call('lead@x.co', 'POST', '/api/draft-invoices', { month: '2026-12' })).data, { made: 2 });
  assert.deepEqual((await call('lead@x.co', 'POST', '/api/draft-invoices', { month: '2026-12' })).data, { made: 0 });
  assert.deepEqual(db.sql.prepare('SELECT amount_cents, due_date FROM invoices').all().map((r) => [r.amount_cents, r.due_date]), [[240000, '2026-12-06'], [360000, '2026-12-19']]);
  assert.equal((await call('lead@x.co', 'POST', '/api/draft-invoices', { month: '2026-13' })).status, 400);
});

test('a review has our own meeting first, and it moves with the client date', () => {
  const r = { due_date: '2027-01-06', status: 'team asked' };
  assert.equal(internalOn(r), '2026-12-28', 'ten days before is a Sunday, so Monday');
  assert.equal(internalOn({ ...r, internal_date: '2026-12-22' }), '2026-12-22');
  assert.deepEqual(steps(r).map((s) => `${s.name} ${s.date}${s.done ? ' done' : s.now ? ' now' : ''}`), ['Team survey 2026-12-21 done', 'Internal review 2026-12-28 now', 'Client survey 2026-12-30', 'Client review 2027-01-06']);
  assert.deepEqual(steps({ ...r, internal_date: '2027-01-04' })[2].date, '2027-01-04', 'the client is never asked before our own meeting');
});

test('what the team says reaches a lead only through the text an owner prepared', async () => {
  const { call } = await hub();
  assert.equal((await call('ana@x.co', 'POST', '/api/rows/team_surveys', { review_id: 1, person_id: 1, for_client: 'ana asks', share_ok: 'no, queda entre nosotros' })).status, 200);
  for (const path of ['/api/all', '/api/review/1']) assert.ok(!(await call('lead@x.co', 'GET', path)).text.includes('ana asks'), path);
  const review = { client_id: 1, kind: '30-day', due_date: '2026-12-23', status: 'internal done', team_asks: 'answers within two days' };
  assert.equal((await call('owner@x.co', 'PUT', '/api/rows/reviews/1', review)).status, 200);
  assert.ok((await call('lead@x.co', 'GET', '/api/review/1')).text.includes('answers within two days'));
  assert.ok(!(await call('ana@x.co', 'GET', '/api/all')).text.includes('answers within two days'), 'a member does not see it');
});
