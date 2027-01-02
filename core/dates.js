// Pure date rules. A date is 'YYYY-MM-DD', a month 'YYYY-MM'. No clock and no database in here.
const DAY = 86400000;
const t = (d) => Date.parse(`${d}T00:00:00Z`);
export const iso = (ms) => new Date(ms).toISOString().slice(0, 10);
export const addDays = (d, n) => iso(t(d) + n * DAY);
export const daysBetween = (a, b) => Math.round((t(b) - t(a)) / DAY);
export const monthOf = (d) => d.slice(0, 7);
export const monthStart = (m) => `${m}-01`;
const index = (m) => Number(m.slice(0, 4)) * 12 + Number(m.slice(5, 7)) - 1;
export const monthsBetween = (a, b) => index(b) - index(a);
export const shiftMonth = (m, n) => { const i = index(m) + n; return `${Math.floor(i / 12)}-${String((i % 12) + 1).padStart(2, '0')}`; };
export const nextMonth = (m) => shiftMonth(m, 1);
export const monthEnd = (m) => addDays(monthStart(nextMonth(m)), -1);
export const monthRange = (from, n) => Array.from({ length: n }, (_, i) => shiftMonth(from, i));
// The same day number in a month, or its last day when the month is shorter.
export const dayOf = (m, n) => `${m}-${String(Math.min(Math.max(1, n), Number(monthEnd(m).slice(8)))).padStart(2, '0')}`;
export const monday = (d) => addDays(d, -((new Date(t(d)).getUTCDay() + 6) % 7));
export const addMonths = (d, n) => dayOf(shiftMonth(monthOf(d), n), Number(d.slice(8)));
export const onWeekday = (d) => { const w = new Date(t(d)).getUTCDay(); return addDays(d, w === 6 ? 2 : w === 0 ? 1 : 0); };

// Split whole cents by weights with nothing lost to rounding.
export function split(cents, weights) {
  const total = weights.reduce((a, b) => a + b, 0);
  const raw = weights.map((w) => (cents * w) / total);
  const out = raw.map(Math.floor);
  let left = cents - out.reduce((a, b) => a + b, 0);
  for (const i of raw.map((r, i) => [r - out[i], i]).sort((a, b) => b[0] - a[0]).map((x) => x[1])) if (left-- > 0) out[i] += 1;
  return out;
}

// The calendar day in the business's own time zone (`timezone` in hub.config.js; UTC when it names none): after 7 pm in Bogota the UTC day is already tomorrow.
export const dayIn = (zone, at = new Date()) => { try { return new Intl.DateTimeFormat('en-CA', { timeZone: zone || 'UTC', year: 'numeric', month: '2-digit', day: '2-digit' }).format(at); } catch { return at.toISOString().slice(0, 10); } };
