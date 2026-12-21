// The list of a month: what to invoice (in) and what to pay (out), each with how it was worked out and whether it is done.
import { addDays, dayOf, monthEnd, nextMonth } from '../../core/dates.js';
import { payer } from '../../core/names.js';
import { planned } from '../financials/rules.js';
import { HOURLY, issueDate, payBill, payDate, seatBill } from '../services/rules.js';

const find = (list, id) => (list ?? []).find((x) => x.id === id);
const plain = (s) => (s ?? '').toLowerCase().trim();

/* Finds the document each line already has in the billing system, among the ones of the same client or person.
   Linked by hand first, then the same amount, then the only one left. Anything else is shown to a person, never guessed. */
function pair(lines, docs) {
  const left = new Set(docs);
  const take = (l, d) => { l.doc = d; left.delete(d); };
  for (const l of lines) { const d = docs.find((x) => left.has(x) && l.seat && x.engagement_id === l.seat); if (d) take(l, d); }
  const free = () => [...left].filter((d) => !d.engagement_id);
  for (const l of lines.filter((x) => !x.doc && x.amount !== null)) { const d = free().find((x) => Math.abs(x.amount_cents - l.amount) <= 100); if (d) take(l, d); }
  const open = lines.filter((l) => !l.doc);
  // Hours are often billed the month after, so one left over may be for other hours: only the amount can link it.
  const hourly = open.some((l) => l.how.basis === HOURLY);
  if (open.length === 1 && free().length === 1 && !hourly) take(open[0], free()[0]);
  else if (open.length > 1 && free().length === 1 && Math.abs(open.reduce((t, l) => t + (l.amount ?? 0), 0) - free()[0].amount_cents) <= 100) { const [d] = free(); for (const l of open) { l.doc = d; l.together = true; } left.delete(d); }
  for (const l of lines) if (!l.doc) l.maybe = [...left].map((d) => ({ name: d.number ?? d.label, amount: d.amount_cents }));
}
// What someone wrote down about the real payment. All of it is typed, none of it is worked out.
const paidHow = (m) => ({ paid_on: m?.paid_on ?? null, local_cents: m?.local_cents ?? null, paid_from: m?.paid_from ?? null });
const byKey = (list, f) => { const out = new Map(); for (const x of list) out.set(f(x), [...(out.get(f(x)) ?? []), x]); return out; };

export function monthList(month, d) {
  const out = [];
  // Hours worked and not approved yet: while there are some, the amount is not final.
  const waits = (b, f) => (b.basis === HOURLY ? Math.round((d.waiting ?? []).filter(f).reduce((t, w) => t + w.hours, 0) * 100) / 100 : 0);
  for (const s of d.engagements ?? []) {
    const b = seatBill(s, month, d);
    const pays = payer(d.clients, s.client_id);
    if (b) out.push({ key: `seat:${s.id}`, side: 'in', who: find(d.clients, pays)?.name ?? '?', what: pays === s.client_id ? s.role : `${find(d.clients, s.client_id)?.name}, ${s.role}`, amount: b.amount, how: b, date: addDays(issueDate(s, month), b.basis === HOURLY ? 1 : 0), seat: s.id, group: pays, waiting: waits(b, (w) => w.engagement_id === s.id) });
  }
  for (const t of d.pay_terms ?? []) {
    const b = payBill(t, month, d);
    const seat = find(d.engagements, t.engagement_id);
    if (b) out.push({ key: `pay:${t.id}`, side: 'out', who: find(d.people, t.person_id)?.name ?? '?', what: seat ? `${find(d.clients, seat.client_id)?.name}, ${seat.role}` : 'All their work', amount: b.amount, how: b, date: payDate(t, month), group: `person:${t.person_id}`, waiting: waits(b, (w) => w.person_id === t.person_id && (!t.engagement_id || w.engagement_id === t.engagement_id)) });
  }
  // Someone with their own pay that month is not paid again from the plan.
  const paid = new Set(out.map((l) => l.group));
  for (const i of d.plan_items ?? []) {
    const amount = i.kind === 'revenue' || (i.person_id && paid.has(`person:${i.person_id}`)) ? 0 : planned(i, month);
    if (amount) out.push({ key: `plan:${i.id}`, side: 'out', who: i.label, what: i.category ?? i.kind, amount, how: { basis: 'plan', every: i.every }, date: dayOf(i.pay_month === 'month after' ? nextMonth(month) : month, i.pay_day || 28), group: i.person_id ? `person:${i.person_id}` : `what:${plain(i.category || i.label)}` });
  }
  const clients = byKey((d.invoices ?? []).filter((x) => x.period === month && x.status !== 'void'), (x) => x.client_id);
  for (const [id, lines] of byKey(out.filter((l) => l.side === 'in'), (l) => l.group)) pair(lines, clients.get(id) ?? []);
  const costs = byKey((d.costs ?? []).filter((x) => x.month === month), (c) => (c.person_id ? `person:${c.person_id}` : `what:${plain(c.category || c.label)}`));
  for (const [id, lines] of byKey(out.filter((l) => l.side === 'out'), (l) => l.group)) pair(lines, costs.get(id) ?? []);
  for (const x of d.month_extras ?? []) if (x.month === month) out.push({ key: `extra:${x.id}`, extra: x.id, side: x.side, who: x.who, what: x.what, amount: x.amount_cents, how: { basis: 'extra' }, date: x.due_date ?? monthEnd(month) });

  const marks = new Map((d.month_marks ?? []).filter((x) => x.month === month).map((x) => [x.line, x]));
  const lines = out.map(({ doc, seat, group, ...l }) => {
    const mark = marks.get(l.key);
    marks.delete(l.key);
    const found = doc && { name: doc.number ?? doc.label, amount: doc.amount_cents, status: doc.status };
    const ready = Boolean(doc && (l.side === 'in' ? ['sent', 'paid'] : ['paid']).includes(doc.status));
    return { ...l, found: found ?? null, ready, done: ready || mark?.done === 1, ticked: mark?.done === 1, by: mark?.by_name ?? null, at: mark?.at ?? null, note: mark?.note ?? null, ...paidHow(mark),
      // Ticked for one amount, and the contract or the hours say another one now.
      was: mark?.done === 1 && mark.amount_cents !== l.amount ? mark.amount_cents : null,
      off: found && !l.together && l.amount !== null && Math.abs(found.amount - l.amount) > 100 ? found.amount - l.amount : null };
  }).sort((a, b) => a.date.localeCompare(b.date) || a.who.localeCompare(b.who));
  // Ticked or noted lines whose contract no longer covers the month.
  const gone = [...marks.values()].filter((x) => x.done === 1 || x.note).map((x) => ({ side: x.side, label: x.label, done: x.done === 1, note: x.note, amount: x.amount_cents, ...paidHow(x) }));
  // People working that month with no pay set.
  const active = (a) => a.start_date <= monthEnd(month) && (!a.end_date || a.end_date >= `${month}-01`);
  const unset = [...new Set((d.assignments ?? []).filter(active).map((a) => a.person_id))].filter((id) => !out.some((l) => l.group === `person:${id}`)).map((id) => find(d.people, id)?.name);
  return { month, lines, gone, unset };
}
