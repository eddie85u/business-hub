// Reviews: day 30, day 60, then one a quarter. Weekends move to Monday. Our own meeting comes about 10 days before the client's.
import { addDays, addMonths, daysBetween, onWeekday } from '../../core/dates.js';

export const firstReviews = (start) => [
  { kind: '30-day', due_date: onWeekday(addDays(start, 30)) },
  { kind: '60-day', due_date: onWeekday(addDays(start, 60)) }];
export const nextQuarterly = (due) => onWeekday(addMonths(due, 3));
// Ours moves with the client's date, unless someone set another one.
export const internalOn = (review) => review.internal_date ?? onWeekday(addDays(review.due_date, -10));
export const STATUS = ['planned', 'team asked', 'internal done', 'client asked', 'done'];
// The four steps, in order. A status is the number of steps already done.
export function steps(review) {
  const ours = internalOn(review);
  const ask = addDays(review.due_date, -7);
  return [['Team survey', addDays(ours, -7)], ['Internal review', ours], ['Client survey', ask < ours ? ours : ask], ['Client review', review.due_date]]
    .map(([name, date], i) => ({ name, date, status: STATUS[i + 1], done: STATUS.indexOf(review.status) > i, now: STATUS.indexOf(review.status) === i }));
}
// When one review moves, the later ones move the same number of days, so the time between them stays.
export const moved = (review, days) => ({ due_date: onWeekday(addDays(review.due_date, days)), internal_date: review.internal_date ? onWeekday(addDays(review.internal_date, days)) : null });
// Someone took a seat over: their first 30 days start again. Says who, the day, and the open review to move there, if there is one before it.
export function newcomer({ assignments = [], engagements = [], reviews = [] }, client_id, today) {
  const seats = engagements.filter((e) => e.client_id === client_id && (!e.end_date || e.end_date >= today)).map((e) => e.id);
  const [a] = assignments.filter((x) => seats.includes(x.engagement_id) && (!x.end_date || x.end_date >= today) && daysBetween(x.start_date, today) <= 45
    && assignments.some((y) => y.engagement_id === x.engagement_id && y.person_id !== x.person_id && y.start_date < x.start_date && y.end_date && y.end_date <= addDays(x.start_date, 14)))
    .sort((x, y) => y.start_date.localeCompare(x.start_date));
  if (!a) return null;
  const due = onWeekday(addDays(a.start_date, 30));
  const own = reviews.filter((r) => r.client_id === client_id);
  if (own.some((r) => { const gap = daysBetween(due, r.due_date); return gap >= -5 && gap <= 10; })) return null;
  const [review] = own.filter((r) => r.status !== 'done' && r.due_date < due).sort((x, y) => x.due_date.localeCompare(y.due_date));
  return { person_id: a.person_id, since: a.start_date, due, review: review ?? null };
}
// The lowest score decides how the review goes.
export const path = (scores) => { const s = scores.filter(Boolean); if (!s.length) return 'steady'; const low = Math.min(...s); return low <= 6 ? 'fix' : low <= 8 ? 'steady' : 'grow'; };
