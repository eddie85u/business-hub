/* The money rules, with no database and no clock, so every number can be tested. Money is whole cents of the hub's currency.
   d holds the hub's rows: clients, people, invoices, costs, payments, plan_items, balances, and settings.
   A line is { kind, key, name, amount, from }. The same thing has the same key in a forecast and in what really happened,
   which is what makes them comparable. */
import { payer } from '../../core/names.js';
import { addDays, dayOf, monday, monthEnd, monthOf, monthStart, monthsBetween, nextMonth, shiftMonth, split } from '../../core/dates.js';

export const COST_KINDS = ['direct cost', 'expense', 'below EBITDA'];
export const KINDS = ['revenue', ...COST_KINDS];
const plain = (s) => (s ?? '').toLowerCase().trim();
const total = (list, f = (x) => x.amount) => list.reduce((s, x) => s + f(x), 0);
const nameOf = (list, id) => (list ?? []).find((x) => x.id === id)?.name ?? '?';

const clientLine = (d, id) => ({ kind: 'revenue', key: `client:${id}`, name: nameOf(d.clients, id) });
const costLine = (d, c) => (c.person_id ? { kind: c.kind, key: `person:${c.person_id}`, name: nameOf(d.people, c.person_id) } : { kind: c.kind, key: `what:${plain(c.category || c.label)}`, name: c.category || c.label });

// Adds up lines that are the same thing.
export function grouped(lines) {
  const out = new Map();
  for (const l of lines) {
    const k = `${l.kind}|${l.key}`;
    const had = out.get(k);
    if (had) had.amount += l.amount; else out.set(k, { kind: l.kind, key: l.key, name: l.name, amount: l.amount });
  }
  return [...out.values()];
}

/* Revenue, minus direct costs (they exist because of the client work) = gross margin.
   Minus expenses (running the company) = EBITDA. Minus taxes, interest and depreciation = net. */
export function summary(lines) {
  const sum = (kind) => total(lines.filter((l) => l.kind === kind));
  const [revenue, direct, expense, below] = KINDS.map(sum);
  const gross = revenue - direct;
  const ebitda = gross - expense;
  const of = (v) => (revenue > 0 ? v / revenue : null);
  return { revenue, direct, expense, below, gross, ebitda, net: ebitda - below, grossPct: of(gross), ebitdaPct: of(ebitda) };
}

// A partner's share of revenue is an expense. Once someone records it as a real cost, that replaces this estimate.
function withShare(lines, d) {
  const { revenue_share_pct: pct, revenue_share_name: name } = d.settings ?? {};
  const amount = Math.round((total(lines.filter((l) => l.kind === 'revenue')) * (pct || 0)) / 100);
  if (!amount || lines.some((l) => l.key === `what:${plain(name)}`)) return lines;
  return [...lines, { kind: 'expense', key: `what:${plain(name)}`, name, amount, from: `${pct}% of revenue` }];
}

/* ---------- forecast ---------- */
const EVERY = { month: 1, quarter: 3, year: 12 };
export function planned(item, month) {
  const n = monthsBetween(item.start_month, month);
  if (n < 0 || (item.end_month && month > item.end_month)) return 0;
  return (item.every === 'once' ? n === 0 : n % EVERY[item.every] === 0) ? item.amount_cents : 0;
}
// extra: lines other modules bring for that month (fees of seats, deals weighted by their chance).
export function forecast(month, d, extra = []) {
  // Someone whose pay is set in their own record does not count twice.
  const paid = new Set(extra.filter((l) => l.kind === 'direct cost' && !l.likely).map((l) => l.key));
  const items = (d.plan_items ?? []).filter((i) => !(i.person_id && i.kind === 'direct cost' && paid.has(`person:${i.person_id}`))).map((i) => ({ i, amount: planned(i, month) })).filter((x) => x.amount > 0).map(({ i, amount }) => ({
    ...(i.kind === 'revenue' ? { ...(i.client_id ? clientLine(d, i.client_id) : { kind: 'revenue', key: `what:${plain(i.label)}`, name: i.label }) } : costLine(d, i)),
    amount, from: 'Plan', item: i.id, cash: dayOf(i.pay_month === 'month after' ? nextMonth(month) : month, i.pay_day || 28) }));
  // The share of a deal we may win is as uncertain as the deal.
  const sure = [...extra.filter((l) => !l.likely), ...items];
  const likely = withShare(extra.filter((l) => l.likely), d).map((l) => ({ ...l, likely: true }));
  return [...withShare(sure, d), ...likely].map((l) => ({ cash: monthEnd(month), ...l }));
}

/* ---------- what really happened ---------- */
const issued = (i) => i.status === 'sent' || i.status === 'paid';
// Every real movement of money. A document marked paid without a payment counts on its paid or due date.
export function movements(d) {
  const { invoices = [], costs = [], payments = [] } = d;
  const invoice = new Map(invoices.map((i) => [i.id, i]));
  const cost = new Map(costs.map((c) => [c.id, c]));
  const out = payments.map((p) => {
    const i = invoice.get(p.invoice_id);
    const c = cost.get(p.cost_id);
    const line = i ? clientLine(d, i.client_id) : c ? costLine(d, c) : { kind: null, key: 'loose', name: p.label || 'Payment with no document' };
    return { ...line, date: p.date, amount: p.amount_cents, in: p.direction === 'in', label: i?.number ?? c?.label ?? p.label };
  });
  const paidI = new Set(payments.map((p) => p.invoice_id));
  const paidC = new Set(payments.map((p) => p.cost_id));
  for (const i of invoices) if (i.status === 'paid' && !paidI.has(i.id)) out.push({ ...clientLine(d, i.client_id), date: i.paid_date ?? i.due_date ?? monthEnd(i.period), amount: i.amount_cents, in: true, label: i.number });
  for (const c of costs) if (c.status === 'paid' && !paidC.has(c.id)) out.push({ ...costLine(d, c), date: c.paid_date ?? c.due_date ?? monthEnd(c.month), amount: c.amount_cents, in: false, label: c.label });
  return out;
}
// basis 'billed': what was invoiced and owed for the month. 'paid': the money that moved in that month.
export function actual(month, d, basis = 'billed') {
  if (basis === 'paid') return movements(d).filter((x) => x.kind && monthOf(x.date) === month).map((x) => ({ ...x, from: x.label }));
  return withShare([
    ...(d.invoices ?? []).filter((i) => i.period === month && issued(i)).map((i) => ({ ...clientLine(d, i.client_id), amount: i.amount_cents, from: i.number ?? 'Invoice' })),
    ...(d.costs ?? []).filter((c) => c.month === month).map((c) => ({ ...costLine(d, c), amount: c.amount_cents, from: c.label }))], d);
}

/* ---------- comparing two sets of lines ---------- */
// big: worth explaining. limits = { pct, amount }: both must be passed.
export function compare(before, after, limits = { pct: 10, amount: 0 }) {
  const a = grouped(before);
  const b = grouped(after);
  const keys = new Map([...a, ...b].map((l) => [`${l.kind}|${l.key}`, l]));
  const at = (list, l) => list.find((x) => x.kind === l.kind && x.key === l.key)?.amount ?? 0;
  return [...keys.values()].map((l) => {
    const was = at(a, l);
    const is = at(b, l);
    const diff = is - was;
    const pct = was ? diff / was : null;
    return { kind: l.kind, key: l.key, name: l.name, was, is, diff, pct, good: l.kind === 'revenue' ? diff >= 0 : diff <= 0, big: diff !== 0 && Math.abs(diff) >= limits.amount && (pct === null || Math.abs(pct) * 100 >= limits.pct) };
  }).sort((x, y) => KINDS.indexOf(x.kind) - KINDS.indexOf(y.kind) || Math.max(y.was, y.is) - Math.max(x.was, x.is));
}

/* ---------- margins by client ----------
   A person's direct cost follows the hours they logged at each client (a day with no hours counts as eight). No days logged: it goes to
   their only client that month; with several clients it stays unassigned, never guessed. */
const OWN = 'own';
export function margins(month, d) {
  const { engagements = [], assignments = [], worklogs = [], costs = [] } = d;
  const seatClient = new Map(engagements.map((e) => [e.id, payer(d.clients, e.client_id)]));
  const per = new Map();
  const at = (id) => { if (!per.has(id)) per.set(id, { client_id: id, name: nameOf(d.clients, id), revenue: 0, cost: 0 }); return per.get(id); };
  for (const i of d.invoices ?? []) if (i.period === month && issued(i)) at(i.client_id).revenue += i.amount_cents;
  const unassigned = [];
  const internal = [];
  for (const c of costs.filter((x) => x.month === month && x.kind === 'direct cost')) {
    const mine = assignments.filter((a) => c.person_id && a.person_id === c.person_id);
    const days = new Map(c.client_id ? [[payer(d.clients, c.client_id), 1]] : []);
    if (!days.size) {
      for (const w of worklogs) {
        const a = w.date.startsWith(month) && mine.find((x) => x.id === w.assignment_id);
        if (a) { const id = seatClient.get(a.engagement_id); days.set(id, (days.get(id) ?? 0) + (w.hours ?? w.days * 8)); }
      }
      // Approved time for the company itself: no client pays for it.
      const own = total((d.internal_days ?? []).filter((x) => x.person_id === c.person_id && x.date.startsWith(month)), (x) => x.hours);
      if (own > 0) days.set(OWN, own);
    }
    if (!days.size) {
      const active = new Set(mine.filter((a) => a.start_date <= monthEnd(month) && (!a.end_date || a.end_date >= monthStart(month))).map((a) => seatClient.get(a.engagement_id)));
      if (active.size === 1) days.set([...active][0], 1);
    }
    if (!days.size) { unassigned.push({ label: c.label, amount: c.amount_cents }); continue; }
    const ids = [...days.keys()];
    split(c.amount_cents, ids.map((i) => days.get(i))).forEach((cents, i) => { if (ids[i] === OWN) internal.push({ label: c.label, amount: cents }); else at(ids[i]).cost += cents; });
  }
  const rows = [...per.values()].map((r) => ({ ...r, gross: r.revenue - r.cost, pct: r.revenue ? (r.revenue - r.cost) / r.revenue : null })).sort((a, b) => b.revenue - a.revenue);
  return { month, rows, unassigned, internal };
}

/* ---------- cash by week ----------
   Real movements up to today, then what is owed, then what the forecast expects and nobody has billed or recorded yet.
   linesFor(month) gives the forecast lines. Deals not won yet are kept apart (likely), never mixed with committed money. */
export const LATE_DAYS = 7; // a late invoice is assumed to arrive a week from today, until it does
export function cashflow({ today, d, linesFor, back = 4, ahead = 13 }) {
  const { invoices = [], costs = [], payments = [], balances = [] } = d;
  const first = addDays(monday(today), -7 * back);
  const last = addDays(first, 7 * (back + ahead) - 1);
  const paidOn = (field, id) => total(payments.filter((p) => p[field] === id), (p) => p.amount_cents);
  const real = movements(d).map((x) => ({ ...x, status: 'real' }));
  const due = [];
  for (const i of invoices.filter((x) => x.status === 'sent' || x.status === 'draft')) {
    const left = i.amount_cents - paidOn('invoice_id', i.id);
    const on = i.due_date ?? monthEnd(i.period);
    if (left > 0) due.push({ ...clientLine(d, i.client_id), label: i.number, in: true, amount: left, date: on < today ? addDays(today, LATE_DAYS) : on, status: i.status === 'draft' ? 'draft' : on < today ? 'late' : 'owed' });
  }
  for (const c of costs.filter((x) => x.status === 'to pay')) {
    const left = c.amount_cents - paidOn('cost_id', c.id);
    const on = c.due_date ?? monthEnd(c.month);
    if (left > 0) due.push({ ...costLine(d, c), label: c.label, in: false, amount: left, date: on < today ? today : on, status: on < today ? 'late' : 'owed' });
  }
  // Forecast lines that a real document already covers are not counted twice.
  const covered = (l, month) => (l.kind === 'revenue'
    ? invoices.some((i) => i.period === month && i.status !== 'void' && (l.seat ? i.engagement_id === l.seat || (!i.engagement_id && l.key === `client:${i.client_id}`) : l.key === `client:${i.client_id}`))
    : costs.some((c) => c.month === month && costLine(d, c).key === l.key && c.kind === l.kind));
  for (let m = shiftMonth(monthOf(today), -1); m <= monthOf(last); m = nextMonth(m)) {
    for (const l of linesFor(m)) {
      if (l.cash < monthStart(monthOf(today)) || (!l.likely && covered(l, m))) continue;
      due.push({ kind: l.kind, key: l.key, name: l.name, label: l.from, in: l.kind === 'revenue', amount: l.amount, date: l.cash < today ? today : l.cash, status: l.likely ? 'likely' : 'planned' });
    }
  }
  // The newest balance of each account. Real movements take it back to the start and up to today.
  // The server writes UTC days, so a balance read in the evening of the Americas carries tomorrow's date: it is today's.
  const newest = new Map();
  for (const b of [...balances].sort((x, y) => x.date.localeCompare(y.date) || x.id - y.id)) if (b.date <= addDays(today, 1)) newest.set(plain(b.account), b.date > today ? { ...b, date: today } : b);
  const known = newest.size > 0;
  const asOf = known ? [...newest.values()].map((b) => b.date).sort().at(-1) : addDays(first, -1);
  const signed = (x) => (x.in ? x.amount : -x.amount);
  const between = (from, to) => total(real.filter((x) => x.date > from && x.date <= to), signed);
  const balance = total([...newest.values()], (b) => b.amount_cents);
  const before = addDays(first, -1);
  let close = before < asOf ? balance - between(before, asOf) : balance + between(asOf, before);
  let likelyClose = close;
  const weeks = [];
  for (let start = first; start <= last; start = addDays(start, 7)) {
    const end = addDays(start, 6);
    const items = [...real.filter((x) => x.date <= today), ...due].filter((x) => x.date >= start && x.date <= end).sort((x, y) => x.date.localeCompare(y.date));
    const sure = items.filter((x) => x.status !== 'likely');
    const open = close;
    close += total(sure, signed);
    likelyClose += total(items, signed);
    weeks.push({ start, end, open, in: total(sure.filter((x) => x.in)), out: total(sure.filter((x) => !x.in)), likely: total(items.filter((x) => x.status === 'likely'), signed), close, likelyClose, items, past: end < today, now: start <= today && end >= today });
  }
  const future = weeks.filter((w) => !w.past);
  const low = future.reduce((a, b) => (b.close < a.close ? b : a));
  return { weeks, known, asOf, today: balance + (known ? between(asOf, today) : 0), low };
}

/* ---------- the numbers an owner decides with ---------- */
export function kpis(month, d, today, linesFor) {
  const now = summary(actual(month, d));
  const prev = summary(actual(shiftMonth(month, -1), d));
  const by = grouped(actual(month, d)).filter((l) => l.kind === 'revenue').sort((a, b) => b.amount - a.amount);
  const late = (d.invoices ?? []).filter((i) => i.status === 'sent' && i.due_date && i.due_date < today);
  const left = (i) => i.amount_cents - total((d.payments ?? []).filter((p) => p.invoice_id === i.id), (p) => p.amount_cents);
  // Fees that come back every month, from the current forecast, without deals that are only likely.
  const recurring = total(linesFor(monthOf(today)).filter((l) => l.kind === 'revenue' && l.monthly), (l) => l.monthly);
  return { now, prev, top: by[0] && now.revenue ? { name: by[0].name, pct: by[0].amount / now.revenue } : null, late: { count: late.length, amount: total(late, left) }, recurring };
}

// What changed and needs a look, worst first. Each one says why and where to go.
export function alerts({ month, d, today, linesFor, fmt, week, share }) {
  const s = d.settings;
  const limits = { pct: s.flux_pct, amount: s.flux_amount_cents };
  const k = kpis(month, d, today, linesFor);
  const out = [];
  const add = (tone, text, why, go, id) => out.push({ tone, text, why, go, id });
  const hasCosts = k.now.direct > 0 && k.prev.direct > 0;
  const flow = cashflow({ today, d, linesFor });
  if (flow.known && flow.low.close < s.cash_floor_cents) add('bad', `Cash drops to ${fmt(flow.low.close)} in the week of ${week(flow.low.start)}`, `Your minimum is ${fmt(s.cash_floor_cents)}. See what is due that week`, 'cash', 'low');
  if (k.late.count) add('bad', `${fmt(k.late.amount)} is late from clients`, `${k.late.count} invoice${k.late.count === 1 ? '' : 's'} past the due date`, 'cash', 'late');
  if (hasCosts && k.now.ebitda < 0) add('bad', `EBITDA was negative: ${fmt(k.now.ebitda)}`, 'The month cost more than it brought in', 'dashboard');
  if (hasCosts && k.now.grossPct !== null && k.now.grossPct * 100 < s.target_gross_pct) add('bad', `Gross margin ${share(k.now.grossPct)}, under your ${s.target_gross_pct}% target`, 'Look at the margin of each client', 'clients');
  const byClient = margins(month, d);
  if (hasCosts && !byClient.unassigned.length) for (const r of byClient.rows) if (r.pct !== null && r.cost > 0 && r.pct * 100 < s.target_gross_pct) add('warn', `${r.name}: margin ${share(r.pct)}`, `Under your ${s.target_gross_pct}% target. Check the fee and the hours`, 'clients');
  if (hasCosts && k.prev.grossPct !== null && k.now.grossPct !== null && k.now.grossPct - k.prev.grossPct <= -0.03) add('warn', `Gross margin fell ${Math.round((k.prev.grossPct - k.now.grossPct) * 100)} points`, `From ${share(k.prev.grossPct)} to ${share(k.now.grossPct)}`, 'dashboard');
  for (const r of compare(actual(shiftMonth(month, -1), d), actual(month, d), limits).filter((x) => x.big && (k.prev.direct > 0 || x.kind === 'revenue'))) {
    const how = r.was === 0 ? 'is new' : r.is === 0 ? 'stopped' : `${r.diff > 0 ? 'up' : 'down'} ${share(Math.abs(r.pct))}`;
    if (!(d.month_notes ?? []).some((n) => n.month === month && n.line === `${r.kind}|${r.key}`)) add(r.good ? 'good' : 'warn', `${r.name} ${how}: ${fmt(Math.abs(r.diff))} ${r.diff > 0 ? 'more' : 'less'} ${r.kind === 'revenue' ? 'revenue' : 'cost'}`, 'Not explained yet. Add a short note', 'dashboard');
  }
  if (k.top && k.top.pct * 100 >= s.concentration_pct) add('warn', `${k.top.name} is ${share(k.top.pct)} of revenue`, 'Losing one client would hurt. Weigh it when you pick the next deals', 'clients');
  const loose = (d.payments ?? []).filter((p) => !p.invoice_id && !p.cost_id);
  if (loose.length) add('warn', `${loose.length} payment${loose.length === 1 ? '' : 's'} with no invoice or cost`, 'They count in cash but not in the margins until you link them', 'actuals');
  const order = { bad: 0, warn: 1, good: 2 };
  return out.sort((a, b) => order[a.tone] - order[b.tone]);
}
