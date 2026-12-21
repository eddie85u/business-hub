// Seats: a person or a team working for a client, for a fixed monthly fee or by the hour. And what each person earns.
import { payer } from '../../core/names.js';
import { addDays, addMonths, dayOf, daysBetween, monthEnd, monthStart, nextMonth } from '../../core/dates.js';

// The next renewal on or after today, and the last day to announce a fee change for it.
export function renewal(seat, today) {
  let n = 1;
  let date = addMonths(seat.start_date, seat.term_months);
  while (date < today) date = addMonths(seat.start_date, seat.term_months * ++n);
  return { date, notice_by: addDays(date, -seat.notice_days) };
}

const later = (a, b) => (a > b ? a : b);
const earlier = (a, b) => (!a ? b : !b || a < b ? a : b);
// The days of a month that fall between two dates (to: empty = still going). Null when there are none.
export function daysIn(month, from, to) {
  const first = later(from, monthStart(month));
  const last = earlier(to, monthEnd(month));
  return first > last ? null : { from: first, to: last, days: daysBetween(first, last) + 1, of: daysBetween(monthStart(month), monthEnd(month)) + 1 };
}
export const HOURLY = 'by the hour';

/* What a fee or a salary comes to in one month, and how it was worked out. Null when it does not apply to that month.
   Fixed: by calendar days when it starts or ends inside the month. By the hour: the hours logged; with none, the amount is null, never guessed. */
function bill({ basis, amount, from, to }, month, logs) {
  const span = daysIn(month, from, to);
  if (!span) return null;
  if (basis !== HOURLY) return { basis: 'fixed', base: amount, ...span, amount: Math.round((amount * span.days) / span.of) };
  const mine = logs.filter((w) => w.date >= span.from && w.date <= span.to);
  const hours = Math.round(mine.reduce((t, w) => t + (w.hours ?? 0), 0) * 100) / 100;
  return { basis: HOURLY, base: amount, ...span, hours, blank: mine.filter((w) => !w.hours).length, amount: hours ? Math.round(amount * hours) : null };
}
export function seatBill(seat, month, { assignments = [], worklogs = [] }) {
  const team = new Set(assignments.filter((a) => a.engagement_id === seat.id).map((a) => a.id));
  return bill({ basis: seat.billing, amount: seat.billing === HOURLY ? seat.rate_cents ?? 0 : seat.fee_cents, from: seat.start_date, to: seat.end_date }, month, worklogs.filter((w) => team.has(w.assignment_id)));
}
export function payBill(term, month, { engagements = [], assignments = [], worklogs = [] }) {
  const seat = term.engagement_id && engagements.find((e) => e.id === term.engagement_id);
  const mine = new Set(assignments.filter((a) => a.person_id === term.person_id && (!term.engagement_id || a.engagement_id === term.engagement_id)).map((a) => a.id));
  return bill({ basis: term.basis, amount: term.amount_cents, from: seat ? later(term.start_date, seat.start_date) : term.start_date, to: seat ? earlier(term.end_date, seat.end_date) : term.end_date }, month, worklogs.filter((w) => mine.has(w.assignment_id)));
}

// The agreed fee of a month. By the hour it is what the seat is expected to bring, for the forecast.
export const feeForMonth = (seat, month) => bill({ basis: 'fixed', amount: seat.fee_cents, from: seat.start_date, to: seat.end_date }, month, [])?.amount ?? 0;
export const PAY_DAYS = 5; // an invoice is due five days after it is issued
// A fixed fee is invoiced when the month (or the seat) starts. Hours are invoiced once the month is over.
export const issueDate = (seat, month) => (seat.billing === HOURLY ? monthEnd(month) : later(seat.start_date, monthStart(month)));
export const payDate = (term, month) => dayOf(term.pay_month === 'month after' ? nextMonth(month) : month, term.pay_day || 31);

// What the seats and the people bring to the forecast of a month.
export const forecastLines = (month, d) => [
  ...(d.engagements ?? []).map((s) => ({ kind: 'revenue', key: `client:${payer(d.clients, s.client_id)}`, name: d.clients.find((c) => c.id === payer(d.clients, s.client_id))?.name ?? '?', amount: feeForMonth(s, month), monthly: s.end_date ? 0 : s.fee_cents, from: s.role, seat: s.id, cash: addDays(issueDate(s, month), PAY_DAYS) })),
  ...(d.pay_terms ?? []).map((t) => {
    const usual = t.basis === HOURLY ? Math.round(t.amount_cents * (t.hours_month ?? 0)) : t.amount_cents;
    return { kind: 'direct cost', key: `person:${t.person_id}`, name: d.people.find((p) => p.id === t.person_id)?.name ?? '?', amount: payBill({ ...t, basis: 'fixed', amount_cents: usual }, month, d)?.amount ?? 0, from: 'Pay', cash: payDate(t, month) };
  }),
].filter((l) => l.amount > 0);
