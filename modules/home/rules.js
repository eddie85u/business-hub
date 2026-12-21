/* What a goal is measured with, where it stands and where it lands. No database and no clock.
   A point is { date, value } in the unit people say: 82400 for money, 41.9 for a percentage. A month's result sits on its last day.
   x holds { d, today, linesFor }: the hub's rows, the day, and the forecast lines of a month. */
import { daysBetween, monday, monthEnd, monthOf, monthRange, monthsBetween } from '../../core/dates.js';
import { actual, cashflow, grouped, movements, summary } from '../financials/rules.js';

export const TYPED = 'typed';
const MONTH = 365.25 / 12;
const total = (list, f) => list.reduce((s, x) => s + f(x), 0);
const on = (date) => (r) => r.start_date <= date && (!r.end_date || r.end_date >= date);
const seats = (x, date) => (x.d.engagements ?? []).filter(on(date));
const biggest = (lines) => { const pay = grouped(lines).filter((l) => l.kind === 'revenue'); const all = total(pay, (l) => l.amount); const own = pay.filter((l) => l.key.startsWith('client:')); return all > 0 && own.length ? (Math.max(...own.map((l) => l.amount)) / all) * 100 : null; };
const costed = (f) => (s) => (s.direct > 0 && s.revenue > 0 ? f(s) : null);

/* Months that ended, from the first with an invoice, and the months ahead from the forecast. f reads one month's lines; null is a month it cannot know. */
const monthly = (f) => (x, to) => {
  const now = monthOf(x.today);
  const known = (x.d.invoices ?? []).filter((i) => i.status === 'sent' || i.status === 'paid').map((i) => i.period).filter((m) => m < now).sort();
  const past = known.length ? monthRange(known[0], monthsBetween(known[0], now)) : [];
  const points = (months, lines) => months.map((m) => ({ date: monthEnd(m), value: f(lines(m), x, m) })).filter((p) => p.value !== null);
  return { past: points(past, (m) => actual(m, x.d)), ahead: points(to > x.today ? monthRange(now, monthsBetween(now, monthOf(to)) + 1) : [], x.linesFor) };
};
// What the dates of the records say on the last day of each month, and today. Ahead: only what is already agreed.
const counted = (f, from) => (x, to) => {
  const first = (x.d[from] ?? []).map((r) => r.start_date).sort()[0];
  if (!first || first > x.today) return { past: [], ahead: [] };
  const now = monthOf(x.today);
  const months = monthRange(monthOf(first), monthsBetween(monthOf(first), now));
  const point = (date) => ({ date, value: f(x, date) });
  return { past: [...months.map((m) => point(monthEnd(m))), point(x.today)], ahead: to > x.today ? monthRange(now, monthsBetween(now, monthOf(to)) + 1).map((m) => monthEnd(m)).filter((e) => e > x.today).map(point) : [] };
};
// Cash at the end of each week. Back in time only as far as the movements we have.
function cash(x, to) {
  const moves = movements(x.d).map((m) => m.date).sort();
  const back = moves.length ? Math.min(104, Math.max(0, Math.ceil(daysBetween(moves[0], x.today) / 7))) : 0;
  const flow = cashflow({ ...x, back, ahead: Math.max(1, Math.min(104, Math.ceil(daysBetween(monday(x.today), to) / 7) + 1)) });
  if (!flow.known) return { past: [], ahead: [] };
  return { past: [...flow.weeks.filter((w) => w.past).map((w) => ({ date: w.end, value: w.close / 100 })), { date: x.today, value: flow.today / 100 }], ahead: flow.weeks.filter((w) => !w.past).map((w) => ({ date: w.end, value: w.close / 100 })) };
}
/* The last score of each client we work for, averaged. An answer counts for six months.
   Without one from every client past its first two months, the average would speak for the ones who did not answer. */
const FRESH = 183;
function scoresOn(x, date) {
  const review = new Map((x.d.reviews ?? []).map((r) => [r.id, r.client_id]));
  const said = new Map();
  for (const s of [...(x.d.client_surveys ?? [])].filter((r) => r.overall && r.date && r.date <= date && daysBetween(r.date, date) <= FRESH).sort((a, b) => a.date.localeCompare(b.date))) {
    const id = review.get(s.review_id);
    const had = said.get(id);
    said.set(id, had?.review === s.review_id ? { review: s.review_id, list: [...had.list, s.overall] } : { review: s.review_id, list: [s.overall] });
  }
  return said;
}
const settled = (x) => [...new Set(seats(x, x.today).filter((s) => daysBetween(s.start_date, x.today) > 60).map((s) => s.client_id))];
const average = (x, date) => { const all = [...scoresOn(x, date).values()].flatMap((s) => s.list); return all.length ? total(all, (v) => v) / all.length : null; };
function score(x) {
  const first = (x.d.client_surveys ?? []).filter((s) => s.overall && s.date).map((s) => s.date).sort()[0];
  if (!first || first > x.today) return { past: [], ahead: [] };
  const months = monthRange(monthOf(first), monthsBetween(monthOf(first), monthOf(x.today)));
  const silent = settled(x).filter((id) => !scoresOn(x, x.today).has(id)).map((id) => x.d.clients.find((c) => c.id === id)?.name ?? '?');
  return { past: [...months.map((m) => monthEnd(m)), x.today].map((date) => ({ date, value: average(x, date) })).filter((p) => p.value !== null), ahead: [], lack: silent.length ? `No answer in six months from ${silent.join(', ')}. Send the survey from Reviews to place this goal.` : null };
}

const people = (x, date) => new Set((x.d.assignments ?? []).filter(on(date)).map((a) => a.person_id)).size;
const perSeat = (field) => (lines, x, m) => { const n = seats(x, monthEnd(m)).length; const v = summary(lines)[field]; return n && v > 0 ? v / 100 / n : null; };
const COSTS = 'Add the costs of each month to see it.';
const SEATS = 'Add your seats to see it.';
// needs: the record it is worked out from; without it, nothing to choose. mark: the colour it has everywhere in the hub.
export const MEASURES = [
  { id: 'revenue', name: 'Revenue a month', unit: 'money', mark: 'rev', needs: 'invoices', lack: 'It shows after the first month with an invoice.', go: 'financials', read: monthly((l) => { const v = summary(l).revenue; return v > 0 ? v / 100 : null; }) },
  { id: 'gross-margin', name: 'Gross margin', unit: 'pct', mark: 'gm', needs: 'costs', lack: COSTS, go: 'financials', read: monthly((l) => costed((s) => s.grossPct * 100)(summary(l))) },
  { id: 'ebitda', name: 'EBITDA a month', unit: 'money', mark: 'ebitda', needs: 'costs', lack: COSTS, go: 'financials', read: monthly((l) => costed((s) => s.ebitda / 100)(summary(l))) },
  { id: 'cash', name: 'Cash in the bank', unit: 'money', mark: 'cash', needs: 'balances', lack: 'Add a bank balance to see it.', go: 'financials/cash', read: cash },
  { id: 'top-client', name: 'Share of the biggest client', unit: 'pct', mark: 'rev', needs: 'invoices', lack: 'It shows after the first month with an invoice.', go: 'financials/clients', read: monthly(biggest) },
  { id: 'fee-per-seat', name: 'Fee per seat', unit: 'money', mark: 'rev', needs: 'engagements', lack: SEATS, go: 'financials', read: monthly(perSeat('revenue')) },
  { id: 'cost-per-seat', name: 'Direct cost per seat', unit: 'money', mark: 'cost', needs: 'engagements', lack: COSTS, go: 'financials', read: monthly(perSeat('direct')) },
  { id: 'clients', name: 'Clients with a seat', unit: 'num', needs: 'engagements', lack: SEATS, go: 'clients', read: counted((x, date) => new Set(seats(x, date).map((s) => s.client_id)).size, 'engagements') },
  { id: 'seats', name: 'Seats', unit: 'num', needs: 'engagements', lack: SEATS, go: 'clients', read: counted((x, date) => seats(x, date).length, 'engagements') },
  { id: 'people', name: 'People with a client', unit: 'num', needs: 'assignments', lack: SEATS, go: 'people', read: counted(people, 'assignments') },
  { id: 'client-score', name: 'Client survey score', unit: 'score', needs: 'client_surveys', lack: 'It shows after the first client survey.', go: 'reviews', read: score }];
export const measure = (id) => MEASURES.find((m) => m.id === id);

// Everything known about one measure: { past, ahead, lack }. lack: why a goal cannot be judged yet.
export function series(id, x, to) {
  const m = measure(id);
  if (!m || !x.d[m.needs]) return { past: [], ahead: [], lack: 'The part of the hub that knows this number is not turned on.' };
  const r = m.read(x, to);
  return { ...r, lack: r.past.length ? r.lack ?? null : m.lack };
}
export function goalSeries(goal, x, to = goal.due_date) {
  if (goal.measure !== TYPED) return series(goal.measure, x, to);
  const past = (x.d.goal_values ?? []).filter((v) => v.goal_id === goal.id && v.date <= x.today).sort((a, b) => a.date.localeCompare(b.date)).map(({ date, value }) => ({ date, value }));
  return { past, ahead: [], lack: past.length ? null : 'Type the first number to place this goal.' };
}

// The straight line from the start to the goal, on a day.
export function lineAt(goal, date) {
  const part = daysBetween(goal.start_date, date) / daysBetween(goal.start_date, goal.due_date);
  return goal.start_value + (goal.target_value - goal.start_value) * Math.min(1, Math.max(0, part));
}
// The newest point on or before a day, and the value on a day between two points.
const upTo = (points, date) => points.filter((p) => p.date <= date).at(-1);
function between(points, date) {
  const b = points.find((p) => p.date >= date);
  const a = upTo(points, date);
  if (!a || !b) return null;
  return a.date === b.date ? a.value : a.value + ((b.value - a.value) * daysBetween(a.date, date)) / daysBetween(a.date, b.date);
}
// Where the last six months point, when there is no forecast. Fewer than three points say nothing.
export function trend(points, date) {
  const last = points.at(-1);
  const list = last ? points.filter((p) => daysBetween(p.date, last.date) <= 186) : [];
  if (list.length < 3) return null;
  const t = list.map((p) => daysBetween(list[0].date, p.date));
  const [mt, mv] = [total(t, (v) => v) / t.length, total(list, (p) => p.value) / list.length];
  const slope = list.reduce((s, p, i) => s + (t[i] - mt) * (p.value - mv), 0) / t.reduce((s, v) => s + (v - mt) ** 2, 0);
  return last.value + slope * daysBetween(last.date, date);
}

/* Where a goal stands: its last number against the straight line on that same day.
   CLOSE: within 5 points of the whole journey it is on pace. months: how far ahead (or behind, below zero) it is, in time. */
export const CLOSE = 0.05;
export const STATES = { reached: ['Reached', 'good'], ahead: ['Ahead', 'good'], pace: ['On pace', ''], behind: ['Behind', 'bad'], missed: ['Date passed', 'bad'], soon: ['Just starting', ''], unknown: ['Not enough data', ''] };
export function standing(goal, { past, ahead, lack }, today) {
  const now = past.at(-1) ?? null;
  const reach = goal.target_value - goal.start_value;
  const span = daysBetween(goal.start_date, goal.due_date);
  const landing = now && !lack ? between([now, ...ahead.filter((p) => p.date > now.date)], goal.due_date) : null;
  const guess = now && !lack && landing === null && goal.due_date > now.date ? trend(past, goal.due_date) : null;
  const out = { now, lands: landing ?? guess, from: landing !== null ? 'forecast' : guess !== null ? 'trend' : null, months: null, should: null };
  if (!now || lack) return { ...out, state: 'unknown', why: lack };
  const progress = (now.value - goal.start_value) / reach;
  if (progress >= 1) return { ...out, state: 'reached', part: progress };
  if (today > goal.due_date) return { ...out, state: 'missed', part: progress };
  // A number from before the start cannot be ahead or behind yet.
  if (now.date <= goal.start_date) return { ...out, state: 'soon', why: 'The first number after it started is still to come.', part: progress };
  const gap = progress - daysBetween(goal.start_date, now.date) / span;
  return { ...out, part: progress, should: lineAt(goal, now.date), months: Math.round(((gap * span) / MONTH) * 10) / 10, state: gap > CLOSE ? 'ahead' : gap < -CLOSE ? 'behind' : 'pace' };
}

/* ---------- the business today ---------- */
// The cash of the next weeks, the first one being this week. low: the week that ends with least.
export const weeksAhead = (x, n = 8) => cashflow({ ...x, back: 0, ahead: n });
// This month: what came in and went out, and what it should add up to with what is still due.
export function soFar(x) {
  const month = monthOf(x.today);
  const items = cashflow({ ...x, back: 6, ahead: 6 }).weeks.flatMap((w) => w.items).filter((i) => monthOf(i.date) === month && i.status !== 'likely');
  const add = (way, real) => total(items.filter((i) => i.in === way && (!real || i.status === 'real')), (i) => i.amount);
  return { in: add(true, true), inAll: add(true), out: add(false, true), outAll: add(false) };
}
// Seats with nobody on them, today or from the day they start.
export const empty = (d, today) => (d.engagements ?? []).filter((s) => (!s.end_date || s.end_date >= today) && !(d.assignments ?? []).some((a) => a.engagement_id === s.id && (!a.end_date || a.end_date >= (s.start_date > today ? s.start_date : today))));
