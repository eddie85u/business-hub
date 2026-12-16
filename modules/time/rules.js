// Hours from the timer. No clock and no database in here: whoever calls says what time it is.
import { addDays, monthEnd, monthStart } from '../../core/dates.js';

export const LONG = 10; // hours in a row, or in a day, that need a second look
const OFF = 0.15; // how far from the agreed hours is worth a question
const FULL = 50; // agreed hours a week, over all seats, that one person can hardly give

const ms = (e, now) => Date.parse(e.end_at ?? now) - Date.parse(e.start_at);
const round = (x) => Math.round(x * 100) / 100;
export const hoursOf = (list, now) => round(list.reduce((t, e) => t + ms(e, now), 0) / 3600000);
export const tooLong = (e, now) => !e.end_at && ms(e, now) > LONG * 3600000;

const weekdays = (from, to) => { let n = 0; for (let d = from; d <= to; d = addDays(d, 1)) if (![0, 6].includes(new Date(`${d}T00:00:00Z`).getUTCDay())) n += 1; return n; };
const later = (a, b) => (a > b ? a : b);
const earlier = (a, b) => (b && b < a ? b : a);
/* The hours someone should give a seat between two dates, from the hours a week agreed. Their own number if they have one;
   if not, the seat's, as long as they are the only person in it. Null: nobody has said. */
export function agreed(a, seat, assignments, from, to) {
  const start = later(later(from, a.start_date), seat.start_date);
  const end = earlier(earlier(to, a.end_date), seat.end_date);
  if (start > end) return 0;
  const alone = !assignments.some((x) => x.person_id !== a.person_id && x.engagement_id === seat.id && x.start_date <= end && (!x.end_date || x.end_date >= start));
  const week = a.hours_week ?? (alone ? seat.hours_week : null);
  return week === null || week === undefined ? null : round((week * weekdays(start, end)) / 5);
}

// What to look at before approving a week. seats: [{ id, name, hours }], hours being the agreed ones. Empty: nothing strange.
export function weekCheck({ entries, seats }) {
  const out = [];
  const sum = (f) => hoursOf(entries.filter((e) => e.end_at && f(e)));
  const total = round(seats.reduce((t, s) => t + (s.hours ?? 0), 0));
  if (total > FULL) out.push(`Agreed for ${total} hours a week over ${seats.length} seats`);
  for (const s of seats) {
    const h = sum((e) => e.engagement_id === s.id);
    if (s.hours && Math.abs(h / s.hours - 1) > OFF) out.push(`${s.name}: ${h} hours, ${s.hours} agreed`);
  }
  for (const d of [...new Set(entries.map((e) => e.date))].sort()) {
    const h = sum((e) => e.date === d);
    if (h > LONG) out.push(`${new Date(`${d}T12:00:00Z`).toLocaleDateString('en-US', { weekday: 'long', timeZone: 'UTC' })}: ${h} hours in one day`);
  }
  if (sum((e) => e.source === 'typed') > sum(() => true) / 2) out.push('More than half was typed, not timed');
  return out;
}

// Agreed against approved, by person and seat, for a month. lines: [{ person_id, engagement_id, date, hours, approved }].
export function monthTable(month, { lines, assignments, engagements }) {
  const out = new Map();
  const at = (person, seat) => { const k = `${person}|${seat ?? ''}`; if (!out.has(k)) out.set(k, { person_id: person, engagement_id: seat, agreed: null, approved: 0, waiting: 0 }); return out.get(k); };
  for (const a of assignments) {
    const seat = engagements.find((e) => e.id === a.engagement_id);
    const n = seat ? agreed(a, seat, assignments, monthStart(month), monthEnd(month)) : 0;
    if (n === 0) continue;
    const r = at(a.person_id, seat.id);
    if (n !== null) r.agreed = (r.agreed ?? 0) + n;
  }
  for (const l of lines) at(l.person_id, l.engagement_id)[l.approved ? 'approved' : 'waiting'] += l.hours;
  return [...out.values()].map((r) => ({ ...r, approved: round(r.approved), waiting: round(r.waiting) }));
}

// A spreadsheet runs a cell that starts with = + - or @ as a formula: those get a quote in front, so a note can never act.
const cell = (v) => { const s = String(v ?? ''); const safe = /^[=+\-@\t\r]/.test(s) ? `'${s}` : s; return /[",\n\r]/.test(safe) ? `"${safe.replaceAll('"', '""')}"` : safe; };
// The hours of one seat as lines a client can read. lines: [{ date, hours, note, person }]. The person only shows when there are several.
export function hoursCsv(lines) {
  const several = new Set(lines.map((l) => l.person)).size > 1;
  const row = (date, person, hours, note) => [date, ...(several ? [person] : []), hours, note].map(cell).join(',');
  const sorted = [...lines].sort((a, b) => a.date.localeCompare(b.date) || String(a.person).localeCompare(String(b.person)));
  return [row('Date', 'Person', 'Hours', 'Note'), ...sorted.map((l) => row(l.date, l.person, l.hours, l.note)), row('Total', '', round(lines.reduce((t, l) => t + l.hours, 0)), '')].join('\n');
}
