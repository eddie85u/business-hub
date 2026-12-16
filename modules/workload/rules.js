import { monday } from '../../core/dates.js';

// Baseline = first four logged weeks; now = last four. Needs six weeks before it says anything.
export const METRICS = { hours: 'Hours', transactions: 'Transactions', bills: 'Bills', invoices: 'Invoices', accounts: 'Accounts reconciled', properties: 'Properties' };
/* Hours by week from the days worked, when they have hours. They win: a number typed for the week only fills a week with none. Only whole weeks, and not for a
   seat billed by the hour: there, more hours are already paid. */
export function withHours(weeks, seat, { assignments = [], worklogs = [] }, thisWeek) {
  if (seat.billing === 'by the hour') return weeks;
  const team = new Set(assignments.filter((a) => a.engagement_id === seat.id).map((a) => a.id));
  const sums = new Map();
  for (const w of worklogs) { const k = monday(w.date); if (team.has(w.assignment_id) && w.hours && k < thisWeek && k >= seat.start_date) sums.set(k, (sums.get(k) ?? 0) + w.hours); }
  const out = weeks.map((w) => ({ ...w, hours: sums.get(w.week_start) ?? w.hours ?? null }));
  for (const [week_start, hours] of sums) if (!weeks.some((w) => w.week_start === week_start)) out.push({ week_start, hours });
  return out;
}
export function scopeCheck(weeks) {
  const sorted = [...weeks].sort((a, b) => a.week_start.localeCompare(b.week_start));
  const avg = (list, k) => { const v = list.map((w) => w[k]).filter((x) => x !== null && x !== undefined); return v.length ? v.reduce((a, b) => a + b, 0) / v.length : null; };
  const out = { weeks: sorted.length, ready: sorted.length >= 6, metrics: [], extras: sorted.filter((w) => w.extra).map((w) => ({ week: w.week_start, text: w.extra })) };
  for (const k of Object.keys(METRICS)) {
    const base = avg(sorted.slice(0, 4), k);
    const now = avg(sorted.slice(-4), k);
    if (base !== null) out.metrics.push({ key: k, base, now, change: out.ready && base && now !== null ? now / base - 1 : null });
  }
  out.grew = out.metrics.some((m) => m.change !== null && m.change >= 0.15);
  return out;
}
