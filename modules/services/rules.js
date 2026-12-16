// Seats: a person or a team working for a client at a monthly fee.
import { addDays, addMonths, daysBetween, monthEnd, monthStart } from '../../core/dates.js';

// The next renewal on or after today, and the last day to announce a fee change for it.
export function renewal(seat, today) {
  let n = 1;
  let date = addMonths(seat.start_date, seat.term_months);
  while (date < today) date = addMonths(seat.start_date, seat.term_months * ++n);
  return { date, notice_by: addDays(date, -seat.notice_days) };
}

// Fee for one month, by calendar days when the seat starts or ends inside it.
export function feeForMonth(seat, month) {
  const from = seat.start_date > monthStart(month) ? seat.start_date : monthStart(month);
  const to = seat.end_date && seat.end_date < monthEnd(month) ? seat.end_date : monthEnd(month);
  if (from > to) return 0;
  const inMonth = daysBetween(monthStart(month), monthEnd(month)) + 1;
  return Math.round((seat.fee_cents * (daysBetween(from, to) + 1)) / inMonth);
}
export const PAY_DAYS = 5; // an invoice is due five days after it is issued
export const issueDate = (seat, month) => (seat.start_date > monthStart(month) ? seat.start_date : monthStart(month));

// What the seats bring to the forecast of a month.
export const forecastLines = (month, d) => (d.engagements ?? []).map((s) => ({ kind: 'revenue', key: `client:${s.client_id}`, name: d.clients.find((c) => c.id === s.client_id)?.name ?? '?', amount: feeForMonth(s, month), monthly: s.end_date ? 0 : s.fee_cents, from: s.role, seat: s.id, cash: addDays(issueDate(s, month), PAY_DAYS) })).filter((l) => l.amount > 0);
