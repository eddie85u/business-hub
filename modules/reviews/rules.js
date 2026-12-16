// Reviews: day 30, day 60, then one a quarter. Weekends move to Monday. Our own meeting comes about 10 days before the client's.
import { addDays, addMonths, onWeekday } from '../../core/dates.js';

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
// The lowest score decides how the review goes.
export const path = (scores) => { const s = scores.filter(Boolean); if (!s.length) return 'steady'; const low = Math.min(...s); return low <= 6 ? 'fix' : low <= 8 ? 'steady' : 'grow'; };
