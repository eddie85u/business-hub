import test from 'node:test';
import assert from 'node:assert/strict';
import { hub } from './helpers.mjs';
import { addDays, monday } from '../core/dates.js';
import { margins } from '../modules/financials/rules.js';
import { agreed, hoursCsv, monthTable, weekCheck } from '../modules/time/rules.js';
import { withHours } from '../modules/workload/rules.js';

// Seats that started long ago and a whole week that is over, so nothing depends on the day the test runs.
const W = addDays(monday(new Date().toISOString().slice(0, 10)), -14);
const id = (w) => w.replaceAll('-', '');
const at = (n, time) => `${addDays(W, n)}T${time}:00.000Z`;
const WHO = { 'ana@x.co': 1, 'beto@x.co': 2, 'lead@x.co': 3, 'zed@x.co': 4 };
async function timed() {
  const x = await hub();
  // Leo, a lead who logs time, and Zed, who has a login and no seat: only internal work.
  x.db.sql.exec("UPDATE engagements SET start_date = '2026-01-01', hours_week = 40; UPDATE assignments SET start_date = '2026-01-01'; UPDATE pay_terms SET start_date = '2026-01-01'; INSERT INTO people (id, name) VALUES (3, 'Leo'), (4, 'Zed'); UPDATE users SET person_id = 3 WHERE email = 'lead@x.co'; INSERT INTO users (email, name, role, person_id) VALUES ('zed@x.co', 'Zed', 'member', 4);");
  const post = (who, path, body, method = 'POST') => x.call(who, method, `/api/${path}`, body);
  const stretch = (seat, n, from, to, more) => ({ engagement_id: seat, date: addDays(W, n), start_at: at(n, from), end_at: at(n, to), ...more });
  // Time by hand is the owner's: this is how the tests fill a week for someone.
  const add = (who, seat, n, from, to, more) => post('owner@x.co', 'time-entry', { person_id: WHO[who], reason: 'They asked', note: null, ...stretch(seat, n, from, to, more) });
  const week = (who, act, more) => post(who, 'time-week', { do: act, week: W, ...more });
  const open = async (who, w = W) => (await x.call(who, 'GET', `/api/time/${id(w)}`)).data;
  return { ...x, post, add, stretch, week, open };
}
const ago = (hours) => new Date(Date.now() - hours * 3600000).toISOString();

test('the timer: one at a time, changing client stops the one before', async () => {
  const { post, all, db, open } = await timed();
  const date = new Date().toISOString().slice(0, 10);
  const start = (who, engagement_id, more) => post(who, 'time-start', { engagement_id, date, note: null, ...more });
  assert.equal((await start('ana@x.co', 2)).status, 400, 'not their seat');
  assert.equal((await start('lost@x.co', 1)).status, 403, 'a login with no person');
  assert.equal((await start('ana@x.co', 1, { date: '2026-01-05' })).status, 400);
  assert.equal((await post('ana@x.co', 'time-note', { note: 'x' })).status, 409, 'nothing is running');
  assert.equal((await start('ana@x.co', 1, { note: 'Bills' })).status, 200);
  assert.equal((await post('ana@x.co', 'time-note', { note: 'Bills and calls' })).status, 200);
  assert.equal((await open('ana@x.co', monday(date))).me.running.note, 'Bills and calls', 'the note can change while it runs');
  db.sql.exec("UPDATE time_entries SET start_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '-2 hours')");
  assert.equal((await post('ana@x.co', 'time-stop', { end_at: ago(1) })).status, 403, 'only the timer says when it stops');
  assert.equal((await start('ana@x.co', null)).status, 200, 'internal work has no client');
  assert.deepEqual(all('SELECT engagement_id, end_at IS NULL AS running FROM time_entries ORDER BY id'), [{ engagement_id: 1, running: 0 }, { engagement_id: null, running: 1 }]);
  assert.equal((await open('ana@x.co', monday(date))).me.running.engagement_id, null);
  assert.deepEqual((await post('ana@x.co', 'time-stop')).data, { ok: true, short: true }, 'under a minute leaves nothing');
  assert.equal((await post('ana@x.co', 'time-stop')).status, 409);
});

test('a timer left on: the person says when they stopped and why, and an owner answers', async () => {
  const { post, all, db } = await timed();
  const date = new Date().toISOString().slice(0, 10);
  const left = (person) => db.sql.exec(`DELETE FROM time_entries; INSERT INTO time_entries (person_id, engagement_id, date, start_at) VALUES (${person}, NULL, date('now', '-14 hours'), strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '-14 hours'))`);
  left(1);
  assert.equal((await post('ana@x.co', 'time-stop')).status, 409);
  assert.equal((await post('ana@x.co', 'time-start', { engagement_id: null, date })).status, 409);
  assert.equal((await post('ana@x.co', 'time-stop', { end_at: ago(6) })).status, 409, 'and why');
  assert.equal((await post('ana@x.co', 'time-stop', { end_at: new Date(Date.now() + 60000).toISOString(), reason: 'Fell asleep' })).status, 400);
  assert.deepEqual((await post('ana@x.co', 'time-stop', { end_at: ago(6), reason: 'Fell asleep' })).data, { ok: true, reported: true });
  assert.deepEqual([all('SELECT count(*) AS n FROM time_entries')[0].n, all('SELECT state, reason, person_id FROM time_reports')], [0, [{ state: 'waiting', reason: 'Fell asleep', person_id: 1 }]], 'nothing counts until an owner answers');
  assert.equal((await post('ana@x.co', 'time-start', { engagement_id: null, date })).status, 200, 'and the timer is free again at once');
  // An owner on their own timer sets the end.
  db.sql.exec("UPDATE users SET person_id = 2 WHERE email = 'owner@x.co'");
  left(2);
  assert.equal((await post('owner@x.co', 'time-stop', { end_at: ago(6) })).status, 200);
  assert.deepEqual(all('SELECT source, person_id FROM time_entries'), [{ source: 'typed', person_id: 2 }], 'an end said by hand is not a timed one');
});

test('time by hand: only owners, with who and why. Everyone else changes the note and the seat, or deletes', async () => {
  const { add, post, stretch, all } = await timed();
  assert.equal((await post('ana@x.co', 'time-entry', stretch(1, 0, '09:00', '12:00'))).status, 403, 'a member cannot add time');
  assert.equal((await post('lead@x.co', 'time-entry', { ...stretch(1, 0, '09:00', '12:00'), person_id: 1, reason: 'x' })).status, 403, 'nor a lead, for anyone');
  assert.equal((await post('owner@x.co', 'time-entry', { ...stretch(1, 0, '09:00', '12:00'), person_id: 1 })).status, 400, 'for someone else, say why');
  assert.equal((await post('owner@x.co', 'time-entry', { ...stretch(1, 0, '09:00', '12:00'), person_id: 99, reason: 'x' })).status, 400);
  const { data } = await add('ana@x.co', 1, 0, '09:00', '12:00');
  assert.deepEqual(all('SELECT source, added_by, reason FROM time_entries'), [{ source: 'typed', added_by: 'Owner', reason: 'They asked' }]);
  for (const [from, to, why] of [['11:00', '13:00', 'overlap'], ['08:00', '09:01', 'overlap'], ['09:30', '10:00', 'inside']]) assert.equal((await add('ana@x.co', null, 0, from, to)).status, 409, why);
  assert.equal((await add('ana@x.co', 1, 0, '12:00', '13:00')).status, 200, 'one after the other is fine');
  assert.equal((await add('beto@x.co', 2, 0, '09:00', '12:00')).status, 200, 'another person at the same time is fine');
  assert.equal((await add('ana@x.co', 1, 1, '12:00', '11:00')).status, 400);
  assert.equal((await add('ana@x.co', 1, 1, '01:00', '18:00')).status, 400, 'more than 16 hours');
  assert.equal((await add('ana@x.co', 1, 40, '09:00', '12:00')).status, 400, 'future');
  assert.equal((await add('ana@x.co', 2, 1, '09:00', '12:00')).status, 400, 'not their seat');
  assert.equal((await add('ana@x.co', 1, 1, '09:00', '12:00', { date: addDays(W, 4) })).status, 400);
  // The person it belongs to: what it was for, never when or how long.
  const put = (who, body) => post(who, `time-entry/${data.id}`, body, 'PUT');
  for (const who of ['beto@x.co', 'lead@x.co']) assert.equal((await put(who, { note: 'mine now' })).status, 404, `${who} cannot change it`);
  assert.equal((await put('ana@x.co', { note: 'Bills', engagement_id: null })).status, 200);
  for (const change of [{ start_at: at(0, '08:00') }, { end_at: at(0, '12:30') }, { date: addDays(W, 1) }, stretch(1, 0, '09:00', '11:00')]) assert.equal((await put('ana@x.co', { note: 'Bills', ...change })).status, 403, JSON.stringify(change));
  assert.equal((await put('ana@x.co', { engagement_id: 2 })).status, 400, 'not their seat');
  assert.deepEqual(all(`SELECT engagement_id, note, start_at, end_at FROM time_entries WHERE id = ${data.id}`), [{ engagement_id: null, note: 'Bills', start_at: at(0, '09:00'), end_at: at(0, '12:00') }]);
  assert.equal((await put('owner@x.co', stretch(1, 0, '09:00', '11:30'))).status, 400, 'an owner says why');
  assert.equal((await put('owner@x.co', { ...stretch(1, 0, '09:00', '11:30'), reason: 'The call ended at 11:30' })).status, 200);
  assert.equal((await post('lead@x.co', `time-entry/${data.id}`, {}, 'DELETE')).status, 404);
  assert.equal((await post('owner@x.co', `time-entry/${data.id}`, {}, 'DELETE')).status, 400, 'an owner says why');
  assert.equal((await post('ana@x.co', `time-entry/${data.id}`, {}, 'DELETE')).status, 200, 'their own, in an open week');
  assert.equal(JSON.parse(all("SELECT before FROM audit WHERE entity = 'time_entries' AND action = 'delete'")[0].before).reason, 'The call ended at 11:30', 'the trace keeps who and why');
  assert.ok(all("SELECT count(*) AS n FROM audit WHERE entity = 'time_entries'")[0].n >= 6);
  // With a timer, days typed by hand are the owner's too.
  const day = { assignment_id: 1, date: '2026-01-05', days: 1 };
  for (const who of ['ana@x.co', 'lead@x.co']) assert.equal((await post(who, 'rows/worklogs', day)).status, 403, who);
  assert.equal((await post('owner@x.co', 'rows/worklogs', day)).status, 200);
});

test('missed time: reported with a reason, worth nothing until an owner accepts or declines', async () => {
  const { add, post, stretch, week, open, call, all } = await timed();
  await add('ana@x.co', 1, 0, '09:00', '12:00');
  const report = (who, n, from, to, more) => post(who, 'time-report', { ...stretch(who === 'beto@x.co' ? 2 : 1, n, from, to), reason: 'The timer was off during the call', ...more });
  assert.equal((await report('ana@x.co', 0, '13:00', '14:00', { reason: ' ' })).status, 400, 'say what happened');
  assert.equal((await report('ana@x.co', 0, '11:00', '14:00')).status, 409, 'over time they already have');
  assert.equal((await report('ana@x.co', 40, '13:00', '14:00')).status, 400, 'future');
  assert.equal((await report('ana@x.co', 0, '13:00', '14:00', { engagement_id: 2 })).status, 400, 'not their seat');
  assert.equal((await report('lost@x.co', 0, '13:00', '14:00')).status, 403);
  const { data } = await report('ana@x.co', 0, '13:00', '14:00');
  assert.equal((await report('ana@x.co', 0, '13:30', '14:30')).status, 409, 'already reported');
  const other = (await report('beto@x.co', 0, '13:00', '14:00')).data.id;
  const mine = (await open('ana@x.co')).me;
  assert.deepEqual([mine.reports.map((r) => [r.state, r.reason]), mine.entries.length], [[['waiting', 'The timer was off during the call']], 1], 'it shows, and counts for nothing');
  assert.ok(!(await call('ana@x.co', 'GET', '/api/all')).data.data.time_reports.some((r) => r.person_id !== 1), 'each one sees only theirs');
  const put = (who, n, body) => post(who, `time-report/${n}`, body, 'PUT');
  for (const who of ['ana@x.co', 'lead@x.co', 'sol@x.co']) assert.equal((await put(who, data.id, { do: 'accept' })).status, 403, `${who} cannot answer`);
  // A week with a report waiting cannot be approved, and a sent week takes no new report.
  await week('ana@x.co', 'send');
  const seen = (await open('lead@x.co')).team.find((p) => p.id === 1);
  assert.deepEqual([seen.reports.length, seen.week.hours], [1, 3], 'a lead sees it');
  assert.equal((await week('lead@x.co', 'approve', { person_id: 1, sent_at: seen.week.sent_at })).status, 409, 'answer it first');
  assert.equal((await report('ana@x.co', 1, '09:00', '10:00')).status, 409, 'take the week back to report in it');
  assert.equal((await put('owner@x.co', other, { do: 'decline' })).status, 400, 'say why');
  assert.equal((await put('owner@x.co', other, { do: 'decline', comment: 'That call was on Tuesday' })).status, 200);
  assert.equal((await put('owner@x.co', other, { do: 'accept' })).status, 409, 'answered once');
  assert.equal((await put('owner@x.co', data.id, { do: 'accept', end_at: at(0, '10:00') })).status, 400, 'the same checks as any time by hand');
  // Accepted with a correction: it becomes a stretch, and the week that was sent is counted again for whoever approves.
  assert.equal((await put('owner@x.co', data.id, { do: 'accept', end_at: at(0, '13:45'), comment: 'The invite says 45 minutes' })).status, 200);
  const after = (await open('lead@x.co')).team.find((p) => p.id === 1);
  assert.deepEqual([after.week.hours, after.week.sent_at !== seen.week.sent_at, after.reports[0].state, after.reports[0].entry_id === after.entries[1].id], [3.75, true, 'accepted', true]);
  assert.deepEqual([after.entries[1].added_by, after.entries[1].reason, after.entries[1].source], ['Owner', 'The timer was off during the call', 'typed']);
  assert.equal((await week('lead@x.co', 'approve', { person_id: 1, sent_at: seen.week.sent_at })).status, 409, 'it changed: look again');
  assert.equal((await week('lead@x.co', 'approve', { person_id: 1, sent_at: after.week.sent_at })).status, 200);
  // Into an approved week a report is fine, but it cannot be accepted until the week is open again.
  const late = (await report('ana@x.co', 1, '09:00', '10:00')).data.id;
  assert.equal((await put('owner@x.co', late, { do: 'accept' })).status, 409, 'open that week again first');
  assert.equal((await post('beto@x.co', `time-report/${late}`, {}, 'DELETE')).status, 404, 'only their own');
  assert.equal((await post('ana@x.co', `time-report/${late}`, {}, 'DELETE')).status, 200, 'withdrawn while it waits');
  assert.equal((await post('ana@x.co', `time-report/${data.id}`, {}, 'DELETE')).status, 404, 'not once answered');
  assert.equal(all('SELECT count(*) AS n FROM time_reports')[0].n, 2);
});

test('a week: sent, approved by someone else, and only then it counts as days worked', async () => {
  const { add, week, open, call, all, post, db } = await timed();
  const first = (await add('ana@x.co', 1, 0, '09:00', '12:00', { note: 'Bills' })).data.id;
  await add('ana@x.co', 1, 0, '13:00', '17:30', { note: 'Coding' });
  await add('ana@x.co', null, 1, '09:00', '11:00');
  const logs = () => all('SELECT assignment_id, hours, days, note, source FROM worklogs');
  assert.equal((await week('lead@x.co', 'approve', { person_id: 1 })).status, 409, 'not sent yet');
  assert.equal((await week('beto@x.co', 'send')).status, 400, 'an empty week needs a reason');
  assert.equal((await week('beto@x.co', 'send', { comment: 'Time off' })).status, 200);
  assert.equal((await week('ana@x.co', 'send')).status, 200);
  assert.equal((await post('ana@x.co', `time-entry/${first}`, { note: 'Other' }, 'PUT')).status, 409, 'a sent week does not change');
  assert.equal((await post('ana@x.co', `time-entry/${first}`, {}, 'DELETE')).status, 409);
  assert.equal((await week('ana@x.co', 'back')).status, 200);
  assert.equal((await post('ana@x.co', `time-entry/${first}`, { note: 'Bills' }, 'PUT')).status, 200);
  await week('ana@x.co', 'send');
  // An owner corrects a sent week by hand: its hours are counted again and whoever had it open has to look once more.
  const old = (await open('lead@x.co')).team.find((p) => p.id === 1).week;
  assert.equal((await add('ana@x.co', 1, 2, '09:00', '10:00')).status, 200);
  assert.equal((await week('lead@x.co', 'approve', { person_id: 1, sent_at: old.sent_at })).status, 409, 'it changed while they looked');
  const seen = (await open('lead@x.co')).team.find((p) => p.id === 1);
  assert.deepEqual([old.hours, seen.week.hours, seen.entries.length, seen.seats[0].hours], [9.5, 10.5, 4, 40]);
  const approve = { person_id: 1, sent_at: seen.week.sent_at };
  for (const who of ['ana@x.co', 'beto@x.co', 'sol@x.co']) assert.equal((await week(who, 'approve', approve)).status, 403, who);
  assert.equal((await week('lead@x.co', 'approve', { ...approve, sent_at: 'before' })).status, 409, 'it changed while they looked');
  assert.equal((await week('lead@x.co', 'return', { person_id: 1 })).status, 400, 'say why');
  assert.equal(logs().length, 0);
  db.count.queries = 0;
  assert.deepEqual((await week('lead@x.co', 'approve', approve)).data, { ok: true, held: 0 });
  assert.ok(db.count.queries <= 50);
  assert.deepEqual(logs(), [{ assignment_id: 1, hours: 7.5, days: 0.94, note: 'Bills; Coding', source: 'timer' }, { assignment_id: 1, hours: 1, days: 0.13, note: null, source: 'timer' }]);
  assert.deepEqual(all('SELECT person_id, hours FROM internal_days'), [{ person_id: 1, hours: 2 }]);
  // Approved hours are closed, on both sides, also to an owner.
  assert.equal((await add('ana@x.co', 1, 3, '09:00', '10:00')).status, 409);
  assert.equal((await post('owner@x.co', `time-entry/${first}`, { reason: 'x' }, 'DELETE')).status, 409);
  assert.equal((await week('ana@x.co', 'back')).status, 409);
  const row = { assignment_id: 1, date: W, days: 1 };
  assert.equal((await call('owner@x.co', 'PUT', '/api/rows/worklogs/1', row)).status, 409);
  assert.equal((await call('owner@x.co', 'DELETE', '/api/rows/worklogs/1')).status, 409);
  assert.equal((await call('owner@x.co', 'POST', '/api/rows/worklogs', { ...row, date: addDays(W, 3) })).status, 409, 'one way of counting a month');
  assert.equal((await call('owner@x.co', 'DELETE', '/api/rows/people/1')).status, 409);
  // Opening it again takes the days back until it is approved again.
  assert.equal((await week('lead@x.co', 'reopen', { person_id: 1, comment: 'One call is missing' })).status, 200);
  assert.deepEqual([logs().length, (await open('ana@x.co')).me.week.comment], [0, 'One call is missing']);
  assert.equal((await add('ana@x.co', 1, 3, '09:00', '10:00')).status, 200);
});

test('a week taken back at the very moment it is approved leaves no days behind', async () => {
  const { add, week, open, db, all } = await timed();
  await add('ana@x.co', 1, 0, '09:00', '12:00');
  await week('ana@x.co', 'send');
  const { sent_at } = (await open('lead@x.co')).team.find((p) => p.id === 1).week;
  // What a take-back does, slipped in right before the first query that touches the days worked.
  const { prepare } = db;
  let done = false;
  db.prepare = (q, ...a) => { if (!done && /worklogs/.test(q)) { done = true; db.sql.exec("DELETE FROM time_weeks WHERE state = 'sent'"); } return prepare(q, ...a); };
  await week('lead@x.co', 'approve', { person_id: 1, sent_at });
  db.prepare = prepare;
  assert.deepEqual([all('SELECT state FROM time_weeks'), all('SELECT count(*) AS n FROM worklogs')[0].n], [[{ state: 'approved' }], 1], 'approved first, so the take-back finds nothing to take');
  assert.equal((await week('ana@x.co', 'back')).status, 409);
});

test('an owner who keeps hours approves their own week; one who does not cannot, nor adds time by hand', async () => {
  const { add, week, open, call, db: { sql: db } } = await timed();
  db.exec("UPDATE users SET person_id = 2 WHERE email = 'owner@x.co'");
  await add('beto@x.co', 2, 0, '09:00', '12:00');
  await week('owner@x.co', 'send');
  const { sent_at } = (await open('owner@x.co')).me.week;
  db.exec("UPDATE users SET keeps_time = 0 WHERE email = 'owner@x.co'");
  assert.equal((await week('owner@x.co', 'approve', { person_id: 2, sent_at })).status, 403);
  assert.equal((await add('beto@x.co', 2, 1, '09:00', '12:00')).status, 403);
  assert.equal((await call('owner@x.co', 'POST', '/api/rows/worklogs', { assignment_id: 2, date: '2026-12-15', days: 1 })).status, 403);
  db.exec("UPDATE users SET keeps_time = 1 WHERE email = 'owner@x.co'");
  assert.equal((await week('owner@x.co', 'approve', { person_id: 2, sent_at })).status, 200);
});

test('leads and members never approve their own week, and each one sees only theirs', async () => {
  const { add, week, open, call } = await timed();
  await add('lead@x.co', null, 0, '09:00', '12:00');
  await add('beto@x.co', 2, 0, '09:00', '12:00', { note: 'beto private' });
  await week('lead@x.co', 'send');
  const { sent_at } = (await open('owner@x.co')).team.find((p) => p.id === 3).week;
  assert.equal((await week('lead@x.co', 'approve', { person_id: 3, sent_at })).status, 403);
  assert.equal((await week('owner@x.co', 'approve', { person_id: 3, sent_at })).status, 200);
  const mine = await call('ana@x.co', 'GET', `/api/time/${id(W)}`);
  assert.deepEqual([mine.data.team, mine.text.includes('beto private'), mine.text.includes('Birch')], [null, false, false]);
  assert.equal((await call('ana@x.co', 'GET', '/api/time-month/202612')).status, 403);
  assert.ok(!(await call('ana@x.co', 'GET', '/api/all')).text.includes('internal_days'));
  for (const who of ['owner@x.co', 'lead@x.co', 'ana@x.co', 'beto@x.co']) for (const s of ['240000', '620000', '87654']) assert.ok(!(await call(who, 'GET', `/api/time/${id(W)}`)).text.includes(s), 'no money here');
  assert.equal((await call('lost@x.co', 'GET', `/api/time/${id(W)}`)).status, 403);
  assert.equal((await call('ana@x.co', 'GET', `/api/time/${id(addDays(W, 1))}`)).status, 400, 'a week starts on Monday');
});

test('someone with a login and no seat: internal work, a week to send, and followed after the first one', async () => {
  const { post, add, week, open, db } = await timed();
  const date = new Date().toISOString().slice(0, 10);
  assert.equal((await post('zed@x.co', 'time-start', { engagement_id: null, date })).status, 200);
  assert.equal((await post('zed@x.co', 'time-start', { engagement_id: 1, date })).status, 400, 'no seat is theirs');
  db.sql.exec('DELETE FROM time_entries');
  const team = async (w) => (await open('lead@x.co', w)).team.map((p) => p.id);
  assert.ok(!(await team(W)).includes(4), 'not in the list before they use it');
  await add('zed@x.co', null, 0, '09:00', '12:00');
  assert.equal((await week('zed@x.co', 'send')).status, 200);
  const mine = (await open('zed@x.co')).me;
  assert.deepEqual([mine.seats, mine.week.state, mine.week.hours, mine.used], [[], 'sent', 3, false]);
  assert.ok((await team(W)).includes(4));
  const { sent_at } = (await open('lead@x.co')).team.find((p) => p.id === 4).week;
  assert.deepEqual((await week('lead@x.co', 'approve', { person_id: 4, sent_at })).data, { ok: true, held: 0 });
  // The week after, with nothing in it yet, they are there to be reminded like anyone else.
  const next = (await open('lead@x.co', addDays(W, 7))).team.find((p) => p.id === 4);
  assert.deepEqual([next.week.state, next.used, (await open('zed@x.co', addDays(W, 7))).me.used], ['open', true, true]);
});

test('hours nobody approved, and missed time nobody answered, hold back the invoice and show on the month end list', async () => {
  const { add, week, open, post, stretch, call, db, all } = await timed();
  db.sql.exec("UPDATE engagements SET billing = 'by the hour', rate_cents = 5000 WHERE id = 2");
  await add('beto@x.co', 2, 0, '09:00', '12:00');
  const month = W.slice(0, 7);
  const line = async () => (await call('sol@x.co', 'GET', `/api/month-end/${month.replace('-', '')}`)).data.lines.find((l) => l.key === 'seat:2');
  assert.deepEqual([(await line()).amount, (await line()).waiting], [null, 3]);
  const draft = () => call('owner@x.co', 'POST', '/api/draft-invoices', { month });
  await draft();
  assert.equal(all('SELECT count(*) AS n FROM invoices WHERE engagement_id = 2')[0].n, 0);
  await week('beto@x.co', 'send');
  const { sent_at } = (await open('owner@x.co')).team.find((p) => p.id === 2).week;
  await week('owner@x.co', 'approve', { person_id: 2, sent_at });
  assert.deepEqual([(await line()).amount, (await line()).waiting], [15000, 0]);
  // A report waiting for an answer is hours that may still come.
  const { data } = await post('beto@x.co', 'time-report', { ...stretch(2, 0, '13:00', '14:30'), reason: 'Call with no timer' });
  assert.deepEqual([(await line()).amount, (await line()).waiting], [15000, 1.5]);
  await post('owner@x.co', `time-report/${data.id}`, { do: 'decline', comment: 'Already in the morning stretch' }, 'PUT');
  assert.equal((await line()).waiting, 0);
});

test('the hours a client is shown: a note can never run as a formula in their spreadsheet', () => {
  const lines = [{ date: '2026-12-02', hours: 2.5, note: '=HYPERLINK("http://x","Bills")', person: 'Ana' }, { date: '2026-12-01', hours: 8, note: 'Bills, bank', person: 'Ana' }, { date: '2026-12-03', hours: 1, note: '+1 call\n@home', person: 'Ana' }, { date: '2026-12-04', hours: 1, note: '-late', person: 'Ana' }];
  assert.deepEqual(hoursCsv(lines).split('\n').slice(0, 3), ['Date,Hours,Note', '2026-12-01,8,"Bills, bank"', `2026-12-02,2.5,"'=HYPERLINK(""http://x"",""Bills"")"`]);
  assert.ok(hoursCsv(lines).includes(`"'+1 call`) && hoursCsv(lines).includes(`'-late`) && hoursCsv(lines).endsWith('Total,12.5,'));
  assert.equal(hoursCsv([...lines, { date: '2026-12-01', hours: 1, note: null, person: '@Leo' }]).split('\n')[1], "2026-12-01,'@Leo,1,");
});

test('what to look at before approving, and what was agreed', () => {
  const seat = { id: 1, start_date: '2026-01-01', hours_week: 40 };
  const ana = { id: 1, person_id: 1, engagement_id: 1, start_date: '2026-12-16' };
  assert.equal(agreed(ana, seat, [ana], '2026-12-14', '2026-12-20'), 24, 'three working days of five');
  assert.equal(agreed(ana, seat, [ana, { ...ana, id: 2, person_id: 2 }], '2026-12-14', '2026-12-20'), null, 'two people in one seat: nobody said how much each');
  assert.equal(agreed({ ...ana, hours_week: 10 }, seat, [], '2026-12-21', '2026-12-27'), 10);
  const e = (day, from, to, source = 'timer', engagement_id = 1) => ({ engagement_id, date: `2026-12-${day}`, start_at: `2026-12-${day}T${from}:00Z`, end_at: `2026-12-${day}T${to}:00Z`, source });
  assert.deepEqual(weekCheck({ entries: [e(14, '08:00', '16:00')], seats: [{ id: 1, name: 'Acme', hours: 8 }] }), []);
  const odd = weekCheck({ entries: [e(14, '08:00', '19:00', 'typed')], seats: [{ id: 1, name: 'Acme', hours: 40 }, { id: 2, name: 'Birch', hours: 40 }] });
  assert.deepEqual(odd, ['Agreed for 80 hours a week over 2 seats', 'Acme: 11 hours, 40 agreed', 'Birch: 0 hours, 40 agreed', 'Monday: 11 hours in one day', 'More than half was typed, not timed']);
  const [r] = monthTable('2026-12', { assignments: [ana], engagements: [seat], lines: [{ person_id: 1, engagement_id: 1, date: '2026-12-16', hours: 8, approved: true }, { person_id: 1, engagement_id: 1, date: '2026-12-17', hours: 7.5, approved: false }] });
  assert.deepEqual([r.agreed, r.approved, r.waiting], [96, 8, 7.5]);
});

test('approved hours split the cost of a person, with internal time apart', () => {
  const d = { clients: [{ id: 1, name: 'Acme' }, { id: 2, name: 'Birch' }], engagements: [{ id: 1, client_id: 1 }, { id: 2, client_id: 2 }], assignments: [{ id: 1, engagement_id: 1, person_id: 1, start_date: '2026-01-01' }, { id: 2, engagement_id: 2, person_id: 1, start_date: '2026-01-01' }],
    costs: [{ month: '2026-12', kind: 'direct cost', label: 'Ana', person_id: 1, amount_cents: 100000 }], invoices: [], worklogs: [{ assignment_id: 1, date: '2026-12-01', days: 0.5, hours: 4 }, { assignment_id: 2, date: '2026-12-01', days: 0.25, hours: 2 }], internal_days: [{ person_id: 1, date: '2026-12-01', hours: 2 }] };
  const r = margins('2026-12', d);
  assert.deepEqual(r.rows.map((x) => [x.name, x.cost]), [['Acme', 50000], ['Birch', 25000]]);
  assert.deepEqual([r.internal, r.unassigned], [[{ label: 'Ana', amount: 25000 }], []]);
});

test('the scope check takes hours from the approved days, and a typed number only where there are none', () => {
  const x = { assignments: [{ id: 1, engagement_id: 1 }], worklogs: [{ assignment_id: 1, date: '2026-12-01', hours: 5 }, { assignment_id: 1, date: '2026-12-02', hours: 6 }, { assignment_id: 1, date: '2026-12-08', hours: 7 }, { assignment_id: 1, date: '2026-12-15', hours: 9 }] };
  const seat = { id: 1, start_date: '2026-11-01' };
  assert.deepEqual(withHours([{ week_start: '2026-11-30', bills: 3, hours: null }, { week_start: '2026-12-07', bills: 4, hours: 40 }, { week_start: '2026-11-23', hours: 38 }], seat, x, '2026-12-14'),
    [{ week_start: '2026-11-30', bills: 3, hours: 11 }, { week_start: '2026-12-07', bills: 4, hours: 7 }, { week_start: '2026-11-23', hours: 38 }], 'approved hours win; a typed number only fills a week with none');
  assert.equal(withHours([], { ...seat, billing: 'by the hour' }, x, '2026-12-14').length, 0);
});
