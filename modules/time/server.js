// A timer for each person, and a week that someone else approves. Approved hours become days worked, which margins, invoices and pay already use.
// Only the timer and the owners who keep hours make time: everyone else reports what the timer missed, and an owner answers.
import { needed, pick } from '../../core/server/fields.js';
import { receive } from '../../core/server/sync.js';
import { addDays, daysBetween, monday, monthEnd, monthStart } from '../../core/dates.js';
import { LONG, agreed, hoursOf, tooLong } from './rules.js';

const STAFF = ['owner', 'lead'];
const SOURCE = 'timer';
const ENTRY = 'id, person_id, engagement_id, date, start_at, end_at, note, source, added_by, reason';
const REPORT = 'id, person_id, engagement_id, date, start_at, end_at, reason, sent_at, state, by_name, at, comment, entry_id';
const HOURS = 16 * 3600000; // the longest stretch anyone can have
const all = async (ctx, q, ...a) => (await ctx.db.prepare(q).bind(...a).all()).results;
const isDay = (d) => /^\d{4}-\d{2}-\d{2}$/.test(d ?? '') && !Number.isNaN(Date.parse(d)) && new Date(d).toISOString().startsWith(d);
const isTime = (t) => typeof t === 'string' && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}.*Z$/.test(t) && !Number.isNaN(Date.parse(t));
const isOwner = (ctx) => ctx.user.role === 'owner';
// An owner can be set (Team, logins) to not add time by hand.
const keeps = (ctx) => isOwner(ctx) && ctx.user.keeps_time !== 0;
const mustKeep = (ctx) => { if (!keeps(ctx)) throw new ctx.Refused(403, 'Your login does not add time by hand. An owner changes that in Team'); };

function me(ctx) {
  if (!ctx.user.person_id) throw new ctx.Refused(403, 'Your login is not linked to a person yet. Ask an owner');
  return ctx.user.person_id;
}
const runningOf = async (ctx, person) => (await all(ctx, `SELECT ${ENTRY} FROM time_entries WHERE person_id = ?1 AND end_at IS NULL`, person))[0] ?? null;
const weekOf = async (ctx, person, week) => (await all(ctx, 'SELECT * FROM time_weeks WHERE person_id = ?1 AND week_start = ?2', person, week))[0] ?? null;
const inWeek = (ctx, person, week) => all(ctx, `SELECT ${ENTRY} FROM time_entries WHERE person_id = ?1 AND date BETWEEN ?2 AND ?3 ORDER BY start_at`, person, week, addDays(week, 6));

/* A week that was sent or approved does not change under the person who reads it. An owner may still correct a sent one by hand
   (see `resend`); an approved one has to be opened again first, by anyone. */
async function mustBeOpen(ctx, person, date, byOwner = false) {
  const w = await weekOf(ctx, person, monday(date));
  if (w?.state === 'approved') throw new ctx.Refused(409, byOwner ? 'That week is approved. Open that week again first' : 'That week is approved. Ask whoever approved it to open it again');
  if (w?.state === 'sent' && !byOwner) throw new ctx.Refused(409, 'You already sent that week. Take it back to change it');
}
// After an owner changed a week that was already sent: its hours are counted again, and whoever had it open has to look once more.
async function resend(ctx, person, date) {
  const week = monday(date);
  const hours = hoursOf((await inWeek(ctx, person, week)).filter((e) => e.end_at));
  await ctx.db.prepare("UPDATE time_weeks SET hours = ?1, sent_at = ?2 WHERE person_id = ?3 AND week_start = ?4 AND state = 'sent'").bind(hours, new Date().toISOString(), person, week).run();
}
async function mustBeTheirs(ctx, person, seat, date) {
  if (seat === null) return;
  const ok = Number.isSafeInteger(seat) && (await all(ctx, "SELECT 1 AS x FROM assignments a JOIN engagements e ON e.id = a.engagement_id WHERE a.person_id = ?1 AND a.engagement_id = ?2 AND a.start_date <= ?3 AND COALESCE(a.end_date, '9999') >= ?3 AND COALESCE(e.end_date, '9999') >= ?3", person, seat, date)).length;
  if (!ok) throw new ctx.Refused(400, 'That person is not in that seat on that day');
}
// The person's own day can be one ahead of or behind UTC, never more.
function mustBeNear(ctx, date, time) {
  if (!isDay(date) || Math.abs(daysBetween(date, time.slice(0, 10))) > 1) throw new ctx.Refused(400, 'The date does not match the time');
}
function words(ctx, v, max = 400) {
  if (v !== undefined && v !== null && (typeof v !== 'string' || v.length > max)) throw new ctx.Refused(400, 'That note is too long');
  return v?.trim() || null;
}
/* What every stretch that does not come from the timer must pass, whoever asks for it: an owner adding it, a person reporting it,
   an owner accepting the report. skip: the entry being changed. */
async function fits(ctx, person, { engagement_id, date, start_at, end_at }, skip = 0) {
  if (!isTime(start_at) || !isTime(end_at)) throw new ctx.Refused(400, 'Say when it started and when it ended');
  const [from, to] = [new Date(start_at).toISOString(), new Date(end_at).toISOString()];
  const now = new Date().toISOString();
  mustBeNear(ctx, date, from);
  if (to <= from) throw new ctx.Refused(400, 'It must end after it starts');
  if (to > now) throw new ctx.Refused(400, 'That time has not happened yet');
  if (Date.parse(to) - Date.parse(from) > HOURS) throw new ctx.Refused(400, 'That is more than 16 hours in a row');
  const seat = engagement_id ?? null;
  await mustBeTheirs(ctx, person, seat, date);
  const [clash] = await all(ctx, 'SELECT id FROM time_entries WHERE person_id = ?1 AND id <> ?2 AND start_at < ?4 AND COALESCE(end_at, ?5) > ?3 LIMIT 1', person, skip, from, to, now);
  if (clash) throw new ctx.Refused(409, 'There is already time in those hours. One hour belongs to one client');
  return { engagement_id: seat, date, start_at: from, end_at: to };
}

/* ---------- the timer ---------- */
// end: only when the timer was left on and its owner says when they really stopped.
function stopping(ctx, run, now, end) {
  if (tooLong(run, now) && !end) throw new ctx.Refused(409, `The timer has been on for more than ${LONG} hours. Say when you stopped`);
  const at = end ?? now;
  const length = Date.parse(at) - Date.parse(run.start_at);
  if (!(length > 0 && length <= HOURS) || at > now) throw new ctx.Refused(400, 'It must stop after it started, less than 16 hours later, and not in the future');
  // A press by mistake leaves nothing behind.
  if (length < 60000) return { after: null, query: ctx.db.prepare('DELETE FROM time_entries WHERE id = ?1').bind(run.id) };
  const source = end ? 'typed' : run.source;
  return { after: { ...run, end_at: at, source }, query: ctx.db.prepare('UPDATE time_entries SET end_at = ?1, source = ?2 WHERE id = ?3').bind(at, source, run.id) };
}
async function start(ctx, body) {
  const person = me(ctx);
  const now = new Date().toISOString();
  const row = { person_id: person, engagement_id: body?.engagement_id ?? null, date: body?.date, start_at: now, note: words(ctx, body?.note) };
  mustBeNear(ctx, row.date, now);
  await mustBeTheirs(ctx, person, row.engagement_id, row.date);
  await mustBeOpen(ctx, person, row.date);
  // Changing client: the one before stops at the same moment.
  const run = await runningOf(ctx, person);
  const insert = ctx.db.prepare('INSERT INTO time_entries (person_id, engagement_id, date, start_at, note) VALUES (?, ?, ?, ?, ?)').bind(...Object.values(row));
  await ctx.db.batch(run ? [stopping(ctx, run, now).query, insert] : [insert]);
  await ctx.audit('start', 'time_entries', null, run, row);
  return { ok: true };
}
/* Left on for more than ten hours by someone who is not an owner: they say when they really stopped and why. The stretch does not
   count yet: it becomes a report an owner answers, in the same step, so the timer is free to start again at once. */
async function forgotten(ctx, run, now, end, body) {
  const reason = words(ctx, body?.reason);
  if (!end || !reason) throw new ctx.Refused(409, `The timer has been on for more than ${LONG} hours. Say when you stopped and what happened`);
  const length = Date.parse(end) - Date.parse(run.start_at);
  if (!(length > 0 && length <= HOURS) || end > now) throw new ctx.Refused(400, 'It must stop after it started, less than 16 hours later, and not in the future');
  const row = { person_id: run.person_id, engagement_id: run.engagement_id, date: run.date, start_at: run.start_at, end_at: end, reason, sent_at: now, state: 'waiting' };
  await ctx.db.batch([ctx.db.prepare('DELETE FROM time_entries WHERE id = ?1 AND end_at IS NULL').bind(run.id),
    ctx.db.prepare(`INSERT INTO time_reports (${Object.keys(row).join(', ')}) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`).bind(...Object.values(row))]);
  await ctx.audit('report', 'time_reports', null, run, row);
  return { ok: true, reported: true };
}
async function stop(ctx, body) {
  const run = await runningOf(ctx, me(ctx));
  if (!run) throw new ctx.Refused(409, 'The timer is not running');
  if (body?.end_at && !isTime(body.end_at)) throw new ctx.Refused(400, 'Say when you stopped');
  const end = body?.end_at && new Date(body.end_at).toISOString();
  const now = new Date().toISOString();
  if (!isOwner(ctx)) {
    if (tooLong(run, now)) return forgotten(ctx, run, now, end, body);
    // Only the timer says when a stretch ends. What it missed is reported.
    if (end) throw new ctx.Refused(403, 'The timer says when it stops. Stop it now, then report the time that is missing or delete what is too much');
  }
  const { after, query } = stopping(ctx, run, now, end);
  await query.run();
  await ctx.audit('stop', 'time_entries', run.id, run, after);
  return { ok: true, short: !after };
}
// What the running stretch is for can be said, or corrected, while it runs.
async function note(ctx, body) {
  const run = await runningOf(ctx, me(ctx));
  if (!run) throw new ctx.Refused(409, 'The timer is not running');
  const text = words(ctx, body?.note);
  await ctx.db.prepare('UPDATE time_entries SET note = ?1 WHERE id = ?2 AND end_at IS NULL').bind(text, run.id).run();
  await ctx.audit('change', 'time_entries', run.id, run, { ...run, note: text });
  return { ok: true };
}

/* ---------- time by hand: only owners. Everyone else says what a stretch was for, deletes it, or reports what is missing ---------- */
// Someone else's stretch looks the same as a missing one, except to an owner.
async function find(ctx, id) {
  const [row] = await all(ctx, `SELECT ${ENTRY} FROM time_entries WHERE id = ?1`, id ?? 0);
  if (!row || (!isOwner(ctx) && row.person_id !== me(ctx))) throw new ctx.Refused(404, 'Not found');
  return row;
}
// The note and the seat of their own stretch, never when it started, when it ended or how long it was.
async function retag(ctx, body, before) {
  if (!before.end_at) throw new ctx.Refused(409, 'Stop the timer first');
  for (const k of ['date', 'start_at', 'end_at', 'person_id']) if (body?.[k] !== undefined && body[k] !== before[k]) throw new ctx.Refused(403, 'Only an owner changes the times. Report the time that is missing');
  await mustBeOpen(ctx, before.person_id, before.date);
  const row = { engagement_id: body?.engagement_id === undefined ? before.engagement_id : body.engagement_id ?? null, note: body?.note === undefined ? before.note : words(ctx, body.note) };
  await mustBeTheirs(ctx, before.person_id, row.engagement_id, before.date);
  await ctx.db.prepare('UPDATE time_entries SET engagement_id = ?1, note = ?2 WHERE id = ?3').bind(row.engagement_id, row.note, before.id).run();
  await ctx.audit('change', 'time_entries', before.id, before, { ...before, ...row });
  return { id: before.id };
}
async function write(ctx, body, id) {
  if (!isOwner(ctx)) {
    me(ctx);
    if (!id) throw new ctx.Refused(403, 'Only an owner adds time by hand. Report the time you missed');
    return retag(ctx, body, await find(ctx, id));
  }
  mustKeep(ctx);
  const before = id ? await find(ctx, id) : null;
  if (before && !before.end_at) throw new ctx.Refused(409, 'That timer is running. It has to stop first');
  const person = before?.person_id ?? body?.person_id ?? ctx.user.person_id;
  if (!Number.isSafeInteger(person) || !(await all(ctx, 'SELECT 1 AS x FROM people WHERE id = ?1', person)).length) throw new ctx.Refused(400, 'Pick a person');
  // Time put in someone else's week comes with who did it and why, for them and for whoever approves.
  const other = person !== ctx.user.person_id;
  const reason = words(ctx, body?.reason);
  if (other && !reason) throw new ctx.Refused(400, 'Say why, so they and whoever approves know');
  const t = await fits(ctx, person, body ?? {}, id ?? 0);
  if (before) await mustBeOpen(ctx, person, before.date, true);
  await mustBeOpen(ctx, person, t.date, true);
  const timed = before && before.start_at === t.start_at && before.end_at === t.end_at;
  const mine = timed && !other;
  const row = { person_id: person, ...t, note: words(ctx, body.note), source: timed ? before.source : 'typed', added_by: mine ? before.added_by : ctx.user.name, reason: mine ? before.reason : reason };
  if (id) await ctx.db.prepare('UPDATE time_entries SET person_id = ?, engagement_id = ?, date = ?, start_at = ?, end_at = ?, note = ?, source = ?, added_by = ?, reason = ? WHERE id = ?').bind(...Object.values(row), id).run();
  else ({ id } = await ctx.insert('time_entries', row));
  await ctx.audit(before ? 'change' : 'add', 'time_entries', id, before, row);
  if (before && monday(before.date) !== monday(t.date)) await resend(ctx, person, before.date);
  await resend(ctx, person, t.date);
  return { id };
}
async function drop(ctx, body, id) {
  const before = await find(ctx, id);
  if (before.person_id !== ctx.user.person_id) mustKeep(ctx);
  const reason = words(ctx, body?.reason);
  if (before.person_id !== ctx.user.person_id && !reason) throw new ctx.Refused(400, 'Say why, so they and whoever approves know');
  await mustBeOpen(ctx, before.person_id, before.date, isOwner(ctx));
  await ctx.db.prepare('DELETE FROM time_entries WHERE id = ?1').bind(id).run();
  await ctx.audit('delete', 'time_entries', id, before, reason ? { reason } : null);
  if (isOwner(ctx)) await resend(ctx, before.person_id, before.date);
  return { ok: true };
}

/* ---------- missed time: reported by the person, answered by an owner. It counts for nothing until then ---------- */
async function report(ctx, body) {
  const person = me(ctx);
  const reason = words(ctx, body?.reason);
  if (!reason) throw new ctx.Refused(400, 'Say what happened, so the week is right');
  const t = await fits(ctx, person, body ?? {});
  // Into an approved week is fine: the owner opens it again before accepting. A sent one is still theirs to take back.
  if ((await weekOf(ctx, person, monday(t.date)))?.state === 'sent') throw new ctx.Refused(409, 'You already sent that week. Take it back to report time in it');
  if ((await all(ctx, "SELECT 1 AS x FROM time_reports WHERE person_id = ?1 AND state = 'waiting' AND start_at < ?3 AND end_at > ?2 LIMIT 1", person, t.start_at, t.end_at)).length) throw new ctx.Refused(409, 'You already reported those hours');
  const row = { person_id: person, ...t, reason, sent_at: new Date().toISOString(), state: 'waiting' };
  const { id } = await ctx.insert('time_reports', row);
  await ctx.audit('add', 'time_reports', id, null, row);
  return { id };
}
// { do: accept or decline, comment } and, to correct it before it counts, { engagement_id, date, start_at, end_at }.
async function answer(ctx, body, id) {
  if (!isOwner(ctx)) throw new ctx.Refused(403, 'Only an owner answers these');
  const [r] = await all(ctx, `SELECT ${REPORT} FROM time_reports WHERE id = ?1`, id ?? 0);
  if (!r) throw new ctx.Refused(404, 'Not found');
  if (r.state !== 'waiting') throw new ctx.Refused(409, 'That one was already answered');
  const comment = words(ctx, body?.comment, 2000);
  const { at, author } = ctx.stamp();
  // Only one answer wins when two owners press at once.
  const mark = async (state) => { if (!(await all(ctx, "UPDATE time_reports SET state = ?1, by_name = ?2, at = ?3, comment = ?4 WHERE id = ?5 AND state = 'waiting' RETURNING id", state, author, at, comment, r.id)).length) throw new ctx.Refused(409, 'That one was already answered'); };
  if (body?.do === 'decline') {
    if (!comment) throw new ctx.Refused(400, 'Say why, so they know');
    await mark('declined');
    await ctx.audit('decline', 'time_reports', r.id, r, { comment });
    return { ok: true };
  }
  if (body?.do !== 'accept') throw new ctx.Refused(400, 'Bad request');
  const pick = (k) => (body[k] === undefined ? r[k] : body[k]);
  const t = await fits(ctx, r.person_id, { engagement_id: pick('engagement_id'), date: pick('date'), start_at: pick('start_at'), end_at: pick('end_at') });
  await mustBeOpen(ctx, r.person_id, t.date, true);
  await mark('accepted');
  const row = { person_id: r.person_id, ...t, note: null, source: 'typed', added_by: author, reason: r.reason };
  let entry;
  try { entry = (await ctx.insert('time_entries', row)).id; } catch (e) { await ctx.db.prepare("UPDATE time_reports SET state = 'waiting' WHERE id = ?1").bind(r.id).run(); throw e; }
  await ctx.db.prepare('UPDATE time_reports SET entry_id = ?1 WHERE id = ?2').bind(entry, r.id).run();
  await ctx.audit('accept', 'time_reports', r.id, r, { ...row, entry_id: entry, comment });
  await resend(ctx, r.person_id, t.date);
  return { ok: true, id: entry };
}
async function withdraw(ctx, _body, id) {
  const gone = await all(ctx, `DELETE FROM time_reports WHERE id = ?1 AND person_id = ?2 AND state = 'waiting' RETURNING ${REPORT}`, id ?? 0, me(ctx));
  if (!gone.length) throw new ctx.Refused(404, 'Not found, or already answered');
  await ctx.audit('delete', 'time_reports', id, gone[0], null);
  return { ok: true };
}

/* ---------- the week ---------- */
// One item per seat and day, the same shape an outside time tracker sends. on = false takes the hours back.
async function pass(ctx, person, week, on) {
  const days = new Map();
  for (const e of await inWeek(ctx, person, week)) if (e.engagement_id) { const k = `${person}|${e.engagement_id}|${e.date}`; days.set(k, [...(days.get(k) ?? []), e]); }
  const items = [...days].map(([external_id, list]) => ({ external_id, date: list[0].date, person: { id: person }, engagement_id: list[0].engagement_id, hours: on ? hoursOf(list) : 0, note: notesOf(list).slice(0, 1000) || null }));
  return items.length ? items.length - (await receive(ctx, SOURCE, { hours: items })) : 0;
}
const notesOf = (list) => [...new Set(list.map((e) => e.note).filter(Boolean))].join('; ');

async function send(ctx, person, week, note) {
  const { at } = ctx.stamp();
  await mustBeOpen(ctx, person, week);
  if (week > addDays(at.slice(0, 10), 1)) throw new ctx.Refused(400, 'That week has not started');
  const list = await inWeek(ctx, person, week);
  if (list.some((e) => !e.end_at)) throw new ctx.Refused(409, 'Stop the timer first');
  if (!list.length && !note) throw new ctx.Refused(400, 'No hours this week. Say why in the note, such as time off');
  const before = await weekOf(ctx, person, week);
  await ctx.db.prepare(`INSERT INTO time_weeks (person_id, week_start, state, hours, note, sent_at) VALUES (?1, ?2, 'sent', ?3, ?4, ?5)
    ON CONFLICT (person_id, week_start) DO UPDATE SET state = 'sent', hours = ?3, note = ?4, sent_at = ?5`).bind(person, week, hoursOf(list), note, at).run();
  await ctx.audit('send', 'time_weeks', before?.id ?? null, before, { person_id: person, week_start: week, hours: hoursOf(list), note });
  return { ok: true };
}
async function takeBack(ctx, person, week) {
  const before = await weekOf(ctx, person, week);
  if (before?.state !== 'sent') throw new ctx.Refused(409, 'That week is not waiting for approval');
  // It may have been approved since the line above: then it stays.
  const gone = await all(ctx, "DELETE FROM time_weeks WHERE id = ?1 AND state = 'sent' RETURNING id", before.id);
  if (!gone.length) throw new ctx.Refused(409, 'That week was just approved. Ask whoever approved it to open it again');
  await ctx.audit('take back', 'time_weeks', before.id, before, null);
  return { ok: true };
}
async function decide(ctx, act, week, body, comment) {
  const person = body.person_id;
  if (!STAFF.includes(ctx.user.role)) throw new ctx.Refused(403, 'Not allowed');
  if (!Number.isSafeInteger(person)) throw new ctx.Refused(400, 'Pick a person');
  if (person === ctx.user.person_id && !keeps(ctx)) throw new ctx.Refused(403, 'Someone else has to approve your own week');
  const before = await weekOf(ctx, person, week);
  const from = act === 'reopen' ? 'approved' : 'sent';
  if (before?.state !== from) throw new ctx.Refused(409, act === 'reopen' ? 'That week is not approved' : 'That week is not waiting for approval');
  // They may have taken it back and sent something else while this page was open.
  if (act === 'approve' && body.sent_at !== before.sent_at) throw new ctx.Refused(409, 'They sent it again after you opened it. Look once more');
  if (act !== 'approve' && !comment) throw new ctx.Refused(400, 'Say what to change, so they know');
  if (act === 'approve') {
    const [{ n }] = await all(ctx, "SELECT count(*) AS n FROM time_reports WHERE person_id = ?1 AND state = 'waiting' AND date BETWEEN ?2 AND ?3", person, week, addDays(week, 6));
    if (n) throw new ctx.Refused(409, `${n === 1 ? 'A report of missed time in that week waits' : `${n} reports of missed time in that week wait`} for an owner. It has to be answered first`);
  }
  const state = act === 'approve' ? 'approved' : 'returned';
  const { at, author } = ctx.stamp();
  const mark = (to, was) => all(ctx, 'UPDATE time_weeks SET state = ?1, by_name = ?2, at = ?3, comment = ?4 WHERE id = ?5 AND state = ?6 AND sent_at = ?7 RETURNING id', to, author, at, comment, before.id, was, before.sent_at);
  // Opening again: the days leave first, while the week is still closed to its owner.
  let held = act === 'reopen' ? await pass(ctx, person, week, false) : 0;
  /* The state changes only if it is still what was read above, and the days are written after it: a week taken back or returned
     at the same moment never leaves days worked behind that its owner can then change. */
  // It did not change (someone else got there first): the days taken out above go back as they were.
  if (!(await mark(state, from)).length) { if (act === 'reopen') await pass(ctx, person, week, true); throw new ctx.Refused(409, 'That week just changed. Look once more'); }
  if (act === 'approve') {
    try { held = await pass(ctx, person, week, true); } catch (e) { await mark('sent', 'approved'); throw e; }
  }
  await ctx.audit(act, 'time_weeks', before.id, before, { state, comment });
  return { ok: true, held };
}
async function week(ctx, body) {
  const { do: act, week: w } = body ?? {};
  if (!isDay(w) || monday(w) !== w) throw new ctx.Refused(400, 'Pick a week');
  const comment = words(ctx, body.comment, 2000);
  if (act === 'send') return send(ctx, me(ctx), w, comment);
  if (act === 'back') return takeBack(ctx, me(ctx), w);
  if (['approve', 'return', 'reopen'].includes(act)) return decide(ctx, act, w, body, comment);
  throw new ctx.Refused(400, 'Bad request');
}

/* ---------- reading ---------- */
// A week: the person's own, and for owners and leads everyone else's.
async function open(ctx, _body, id) {
  const w = String(id ?? '').replace(/^(\d{4})(\d{2})(\d{2})$/, '$1-$2-$3');
  if (!isDay(w) || monday(w) !== w) throw new ctx.Refused(400, 'Pick a week');
  const end = addDays(w, 6);
  const staff = STAFF.includes(ctx.user.role);
  const mine = staff ? ctx.user.person_id : me(ctx);
  const own = (where) => (staff ? ['', []] : [` AND ${where} = ?3`, [mine]]);
  const some = async (q, who) => { const [and, args] = own(who); return all(ctx, q.replace('/*own*/', and), w, end, ...args); };
  const assignments = await all(ctx, "SELECT id, engagement_id, person_id, start_date, end_date, hours_week FROM assignments WHERE start_date <= ?2 AND COALESCE(end_date, '9999') >= ?1", w, end);
  const seats = await all(ctx, "SELECT e.id, e.role, e.hours_week, e.start_date, e.end_date, c.name AS client FROM engagements e JOIN clients c ON c.id = e.client_id WHERE e.start_date <= ?2 AND COALESCE(e.end_date, '9999') >= ?1", w, end);
  const entries = await some(`SELECT ${ENTRY} FROM time_entries WHERE date BETWEEN ?1 AND ?2/*own*/ ORDER BY start_at`, 'person_id');
  const weeks = await some('SELECT person_id, state, hours, note, sent_at, by_name, at, comment FROM time_weeks WHERE week_start BETWEEN ?1 AND ?2/*own*/', 'person_id');
  const reports = await some(`SELECT ${REPORT} FROM time_reports WHERE date BETWEEN ?1 AND ?2/*own*/ ORDER BY start_at`, 'person_id');
  // Someone with no seat, who only does internal work, is followed from the first week they sent.
  const used = new Set((await some('SELECT DISTINCT person_id FROM time_weeks WHERE week_start < ?1 AND ?2 = ?2/*own*/', 'person_id')).map((x) => x.person_id));
  const people = (await all(ctx, 'SELECT id, name FROM people ORDER BY name')).filter((p) => staff || p.id === mine);
  const person = (p) => {
    const theirs = assignments.filter((a) => a.person_id === p.id);
    const list = [...new Set(theirs.map((a) => a.engagement_id))].map((s) => seats.find((x) => x.id === s)).filter(Boolean).map((s) => {
      const parts = theirs.filter((a) => a.engagement_id === s.id).map((a) => agreed(a, s, assignments, w, end));
      return { id: s.id, client: s.client, role: s.role, name: `${s.client}: ${s.role}`, hours: parts.includes(null) ? null : parts.reduce((t, x) => t + x, 0) };
    });
    const { person_id, ...state } = weeks.find((x) => x.person_id === p.id) ?? { state: 'open' };
    return { id: p.id, name: p.name, seats: list, entries: entries.filter((e) => e.person_id === p.id), reports: reports.filter((r) => r.person_id === p.id), week: state, used: used.has(p.id) };
  };
  const my = people.find((p) => p.id === mine);
  return { week: w,
    me: my ? { ...person(my), running: await runningOf(ctx, mine) } : null,
    team: staff ? people.filter((p) => p.id !== mine).map(person).filter((p) => p.seats.length || p.entries.length || p.reports.length || p.used || p.week.state !== 'open') : null };
}
// Hours by person, seat and day of a month. The notes are there so a client can be shown what each hour was for.
async function monthLines(ctx, month) {
  const list = await all(ctx, `SELECT e.person_id, e.engagement_id, e.date, e.start_at, e.end_at, e.note, w.state FROM time_entries e
    LEFT JOIN time_weeks w ON w.person_id = e.person_id AND e.date BETWEEN w.week_start AND date(w.week_start, '+6 days')
    WHERE e.end_at IS NOT NULL AND e.date BETWEEN ?1 AND ?2 ORDER BY e.date, e.start_at`, monthStart(month), monthEnd(month));
  const days = new Map();
  for (const e of list) { const k = `${e.person_id}|${e.engagement_id}|${e.date}`; days.set(k, [...(days.get(k) ?? []), e]); }
  return [...days.values()].map((l) => ({ person_id: l[0].person_id, engagement_id: l[0].engagement_id, date: l[0].date, hours: hoursOf(l), approved: l[0].state === 'approved', note: notesOf(l) }));
}

export default {
  name: 'time',
  title: 'Time',
  adds: 'A timer for each person and client, and weeks you approve in a minute. Approved hours feed margins, invoices by the hour and pay.',
  needs: ['services'],
  entities: {
    // Read and written only through the routes below. It is listed so a person or a seat with hours cannot be deleted.
    time_entries: { one: 'Time', read: [], write: [], fields: [['person_id', 'ref', 'Person', { ref: 'people', required: true }], ['engagement_id', 'ref', 'Seat', { ref: 'engagements' }]] },
    time_weeks: { one: 'Week', read: ['owner', 'lead', 'member'], write: [], fields: [
      ['person_id', 'ref', 'Person', { ref: 'people', required: true }], ['week_start', 'date', 'Week', needed], ['state', 'pick', 'State', pick('sent', 'approved', 'returned')], ['hours', 'num', 'Hours']] },
    time_reports: { one: 'Missed time', read: ['owner', 'lead', 'member'], write: [], fields: [
      ['person_id', 'ref', 'Person', { ref: 'people', required: true }], ['engagement_id', 'ref', 'Seat', { ref: 'engagements' }], ['date', 'date', 'Day', needed], ['start_at', 'text', 'From'], ['end_at', 'text', 'To'], ['reason', 'long', 'What happened'],
      ['state', 'pick', 'State', pick('waiting', 'accepted', 'declined')], ['sent_at', 'text', 'Sent'], ['by_name', 'text', 'Answered by'], ['comment', 'long', 'Answer']] },
    internal_days: { one: 'Internal day', read: ['owner'], write: [], fields: [['person_id', 'ref', 'Person', { ref: 'people' }], ['date', 'date', 'Date'], ['hours', 'num', 'Hours']] },
  },
  own: { time_weeks: { where: 'person_id = ?1' }, time_reports: { where: 'person_id = ?1' } },
  // With a timer, days typed by hand are a way around the approval: only owners keep it.
  narrow: { worklogs: ['owner'] },
  async before(ctx, entity, row, before) {
    if (entity !== 'worklogs') return;
    if (isOwner(ctx)) mustKeep(ctx);
    if (before?.source === SOURCE) throw new ctx.Refused(409, 'These hours come from an approved week. Open that week again to change them');
    // One way of counting for each person and month, so nothing counts twice.
    if (row && (await all(ctx, 'SELECT 1 AS x FROM time_entries WHERE person_id = (SELECT person_id FROM assignments WHERE id = ?1) AND substr(date, 1, 7) = ?2 LIMIT 1', row.assignment_id, row.date.slice(0, 7))).length) throw new ctx.Refused(409, 'They use the timer that month. Add the time there');
  },
  // For the list of the month: while some hours wait for approval, an amount by the hour is not final.
  hoursWaiting: async (ctx, month) => [...(await monthLines(ctx, month)).filter((l) => !l.approved && l.engagement_id),
    ...(await all(ctx, "SELECT person_id, engagement_id, date, start_at, end_at FROM time_reports WHERE state = 'waiting' AND engagement_id IS NOT NULL AND date BETWEEN ?1 AND ?2", monthStart(month), monthEnd(month))).map((r) => ({ person_id: r.person_id, engagement_id: r.engagement_id, date: r.date, hours: hoursOf([r]), approved: false, reported: true }))],
  routes: {
    'GET time': open, // /api/time/20261214, a Monday
    'GET time-month': async (ctx, _body, id) => { // /api/time-month/202612
      if (!STAFF.includes(ctx.user.role)) throw new ctx.Refused(403, 'Not allowed');
      const month = String(id ?? '').replace(/^(\d{4})(\d{2})$/, '$1-$2');
      if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(month)) throw new ctx.Refused(400, 'Pick a month');
      return { month, lines: await monthLines(ctx, month) };
    },
    'POST time-start': start, // { engagement_id, note, date }: the person's own day
    'POST time-stop': stop, // { end_at, reason } only when it was left on
    'POST time-note': note, // { note } for the stretch that is running
    'POST time-entry': (ctx, body) => write(ctx, body, null), // owners: { person_id, engagement_id, date, start_at, end_at, note, reason }
    'PUT time-entry': write, // owners: the same. Everyone else, on their own: { engagement_id, note }
    'DELETE time-entry': drop, // { reason } when it is someone else's
    'POST time-report': report, // { engagement_id, date, start_at, end_at, reason }
    'PUT time-report': answer, // owners: { do: accept or decline, comment }, and what to correct before accepting
    'DELETE time-report': withdraw, // their own, while it waits
    'POST time-week': week, // { do: send, back, approve, return or reopen, week, comment, person_id, sent_at }
  },
};
