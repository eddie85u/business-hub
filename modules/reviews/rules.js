// Reviews: day 30, day 60, then one a quarter. Weekends move to Monday.
import { addDays, addMonths, onWeekday } from '../../core/dates.js';

export const firstReviews = (start) => [
  { kind: '30-day', due_date: onWeekday(addDays(start, 30)) },
  { kind: '60-day', due_date: onWeekday(addDays(start, 60)) }];
export const nextQuarterly = (due) => onWeekday(addMonths(due, 3));
// The lowest score decides how the review goes.
export const path = (scores) => { const s = scores.filter(Boolean); if (!s.length) return 'steady'; const low = Math.min(...s); return low <= 6 ? 'fix' : low <= 8 ? 'steady' : 'grow'; };
