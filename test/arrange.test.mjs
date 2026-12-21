import test from 'node:test';
import assert from 'node:assert/strict';
import { hub } from './helpers.mjs';
import { arrange, cleanView, reorder, shown } from '../core/arrange.js';

const T = ['today', 'deals', 'time', 'setup'].map((id) => ({ id }));
const ids = (list) => list.map((x) => x.id).join(' ');

test('tabs keep the order a person chose, and a new one lands next to its neighbour', () => {
  assert.equal(ids(arrange(T, undefined)), 'today deals time setup');
  assert.equal(ids(arrange(T, { order: ['setup', 'today', 'gone', 'deals'], hide: [] })), 'setup today deals time');
  assert.equal(ids(shown(T, { order: ['time', 'today'], hide: ['deals'] })), 'time setup today');
  assert.equal(reorder(T, { order: [], hide: ['deals'] }, ['time', 'today', 'setup']).join(' '), 'time deals today setup', 'a hidden one keeps its place');
  assert.equal(reorder(T, { order: ['gone', 'today'], hide: [] }, ['setup', 'today', 'deals', 'time']).join(' '), 'gone setup today deals time', 'so does one that is empty today');
  assert.equal(cleanView({ tabs: { order: ['<b>'], hide: [] } }), null);
  assert.equal(cleanView({ tabs: { order: 'x', hide: [] } }), null);
  assert.equal(cleanView({ blocks: { __proto__: null, today: { order: [1], hide: [] } } }), null);
});

test('each person saves only their own order, whatever their role', async () => {
  const { call } = await hub();
  const view = { tabs: { order: ['time', 'today'], hide: ['deals'] }, blocks: { today: { order: ['next'], hide: ['alerts'] } } };
  for (const who of ['owner@x.co', 'ana@x.co']) assert.equal((await call(who, 'PUT', '/api/prefs', view)).status, 200, who);
  assert.deepEqual((await call('owner@x.co', 'GET', '/api/all')).data.prefs, view);
  assert.deepEqual((await call('lead@x.co', 'GET', '/api/all')).data.prefs, { tabs: { order: [], hide: [] }, blocks: {} });
  assert.equal((await call('owner@x.co', 'PUT', '/api/prefs', { tabs: { order: ['a b'], hide: [] } })).status, 400);
  assert.equal((await call('owner@x.co', 'PUT', '/api/prefs', null)).status, 200, 'nothing sent is the original order');
});
