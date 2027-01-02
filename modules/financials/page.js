// Financials (owners) and Invoices. Every number comes from rules.js; this file only shows it.
import { addDays, monthRange, shiftMonth } from '../../core/dates.js';
import { columns, line } from '../../core/charts.js';
import { S, add, api, at, attempt, blocks, can, closeDialog, copy, count, day, draw, get, h, has, kilo, label, money, monthName, openForm, owner, pct, refresh, rows, section, short, show, slot, staff, stat, table, tag, thisMonth, toast, today } from '../../core/kernel.js';
import { KINDS, actual, alerts, cashflow, compare, forecast, grouped, kpis, margins, planned, summary } from './rules.js';

const D = () => ({ ...S.data, settings: S.settings });
const linesFor = (m) => forecast(m, D(), slot('forecast', m));
const limits = () => ({ pct: S.settings.flux_pct, amount: S.settings.flux_amount_cents });
const isLate = (i) => i.status === 'sent' && i.due_date && i.due_date < today;
const axis = (v) => `${v < 0 ? '-' : ''}$${kilo(Math.abs(v))}`;
const mon = (m) => monthName(m).slice(0, 3);
const go = (part) => () => { location.hash = `#financials/${part}`; };
const key = (cls, t) => h('span', { class: `key ${cls}` }, t);
const sum = (list, f) => list.reduce((s, x) => s + f(x), 0);

// Months with something real in them, oldest first.
const months = () => [...new Set([...rows('invoices').filter((i) => i.status === 'sent' || i.status === 'paid').map((i) => i.period), ...rows('costs').map((c) => c.month)])].filter((m) => m <= thisMonth).sort();
let chosen = null;
// The last finished month is the one worth judging: the current one is still missing costs.
const month = () => { const all = months(); return all.includes(chosen) ? chosen : all.includes(shiftMonth(thisMonth, -1)) ? shiftMonth(thisMonth, -1) : all.at(-1); };
const pickMonth = () => h('select', { 'aria-label': 'Month', onchange: (e) => { chosen = e.target.value; draw(); } }, [...months()].reverse().map((m) => h('option', { value: m, selected: m === month() }, `${monthName(m)}${m === thisMonth ? ' (so far)' : ''}`)));
const change = (now, was) => (was ? (now - was) / Math.abs(was) : null);

/* One statement for every view: revenue, what it costs, and what is left after each step.
   sets: one list of lines per column. more: extra cells for a line or a total, as { heads, line(k), total(name) }. */
function statement(heads, sets, more) {
  const all = sets.map((s) => new Map(grouped(s).map((l) => [`${l.kind}|${l.key}`, l])));
  const sums = sets.map(summary);
  const lines = [...new Map(all.flatMap((m) => [...m])).entries()].map(([k, l]) => ({ k, ...l, values: all.map((m) => m.get(k)?.amount ?? 0) }));
  const num = (t, cls = '') => h('td', { class: `num ${cls}` }, t);
  const body = [];
  const total = (name, cls, f) => body.push(h('tr', { class: cls }, h('th', { scope: 'row' }, name), sums.map((s) => num(short(f(s)), f(s) < 0 ? 'below' : '')), more?.total?.(name, sums.map(f))));
  const titles = { revenue: 'Revenue', 'direct cost': 'Direct costs', expense: 'Expenses', 'below EBITDA': 'Taxes, interest and depreciation' };
  const field = { revenue: 'revenue', 'direct cost': 'direct', expense: 'expense', 'below EBITDA': 'below' };
  for (const kind of KINDS) {
    const list = lines.filter((l) => l.kind === kind).sort((a, b) => Math.max(...b.values) - Math.max(...a.values));
    if (!list.length && kind === 'below EBITDA') continue;
    total(titles[kind], 'group', (s) => s[field[kind]]);
    for (const l of list) body.push(h('tr', {}, h('td', { class: 'sub' }, l.name), l.values.map((v) => num(v ? short(v) : '')), more?.line?.(l)));
    if (kind === 'direct cost') total('Gross margin', 'result', (s) => s.gross);
    if (kind === 'expense') total('EBITDA', 'result', (s) => s.ebitda);
    if (kind === 'below EBITDA') total('Net', 'result', (s) => s.net);
  }
  return h('div', { class: 'scroll' }, h('table', { class: 'statement' }, h('thead', {}, h('tr', {}, h('th', {}, ''), heads.map((t) => h('th', { class: 'num' }, t)), more?.heads?.map((t) => h('th', { class: 'num' }, t)))), h('tbody', {}, body)));
}
// Two columns with the difference, coloured by whether it helps or hurts.
function versus(heads, was, is, note) {
  const list = compare(was, is, limits());
  const good = { Revenue: 1, 'Gross margin': 1, EBITDA: 1, Net: 1 };
  const cells = (diff, part, isGood, big, extra) => [h('td', { class: 'num' }, diff ? tag(`${diff > 0 ? '+' : '-'}${short(Math.abs(diff))}`, !big ? '' : isGood ? 'good' : 'bad') : ''), h('td', { class: 'num' }, part === null ? (diff ? 'new' : '') : diff ? `${diff > 0 ? '+' : ''}${pct(part)}` : ''), note && h('td', {}, extra)];
  return statement(heads, [was, is], {
    heads: ['Difference', '%', ...(note ? ['What happened'] : [])],
    line: (l) => { const r = list.find((x) => x.kind === l.kind && x.key === l.key); return cells(r.diff, r.pct, r.good, r.big, note?.(r)); },
    total: (name, [a, b]) => cells(b - a, change(b, a), good[name] ? b >= a : b <= a, Math.abs(b - a) >= limits().amount, ''),
  });
}
const explain = (m) => (r) => {
  const line = `${r.kind}|${r.key}`;
  const had = rows('month_notes').find((n) => n.month === m && n.line === line);
  const title = `${r.name}, ${monthName(m)}: what happened?`;
  if (had) return h('button', { class: 'plain', onclick: () => openForm('month_notes', had, title) }, had.body);
  return r.big && h('button', { class: 'small', onclick: () => openForm('month_notes', { month: m, line }, title) }, 'Explain');
};

/* ---------- dashboard ---------- */
const alertList = (list) => h('ul', { class: 'todo' }, list.map((a) => h('li', {}, h('button', { class: `alert ${a.tone}`, onclick: go(a.go) }, h('span', { class: 'due' }, { bad: 'Act now', warn: 'Check', good: 'Good news' }[a.tone]), h('span', {}, h('b', {}, a.text), h('small', {}, a.why))))));
const alertsFor = (m) => alerts({ month: m, d: D(), today, linesFor, fmt: short, week: day, share: pct });
// How the result went from one month to the next, step by step.
function bridge(was, is, names) {
  const steps = [[names[0], was.ebitda, 'total'], ['Revenue', is.revenue - was.revenue], ['Direct costs', was.direct - is.direct], ['Expenses', was.expense - is.expense], [names[1], is.ebitda, 'total']];
  let run = 0;
  const bars = steps.map(([name, v, total]) => { const from = total ? 0 : run; run = total ? v : run + v; return { name, v, total, lo: Math.min(from, run), hi: Math.max(from, run) }; });
  const lo = Math.min(0, ...bars.map((b) => b.lo));
  const span = Math.max(1, Math.max(...bars.map((b) => b.hi)) - lo);
  return bars.map((b) => h('div', { class: `step ${b.total ? 'total' : ''}` }, h('span', {}, b.name), h('div', {}, h('i', { class: b.total ? 'ebitda' : b.v < 0 ? 'neg' : 'up', style: { left: `${((b.lo - lo) / span) * 100}%`, width: `${((b.hi - b.lo) / span) * 100}%` } })), h('b', {}, `${!b.total && b.v > 0 ? '+' : ''}${short(b.v)}`)));
}
function dashboard() {
  if (!month()) return [section('Dashboard', null, h('p', { class: 'muted' }, 'Add an invoice or a cost, or connect your billing system in Setup, to see your numbers.'))];
  const m = month();
  return [h('div', { class: 'head' }, h('h2', {}, monthName(m)), h('div', { class: 'buttons' }, pickMonth(), h('button', { onclick: () => copy(asText(m)) }, 'Copy figures'))), blocks('financials', dashboardBlocks())];
}
function dashboardBlocks() {
  const m = month();
  if (!m) return [];
  const before = shiftMonth(m, -1);
  const d = D();
  const k = kpis(m, d, today, linesFor);
  const { now, prev } = k;
  const cash = cashflow({ today, d, linesFor });
  const shown = months().slice(-12);
  const all = shown.map((x) => summary(actual(x, d)));
  const list = alertsFor(m);
  const vs = (a, b, up = true) => { const c = change(a, b); return c === null ? ['', ''] : [`, ${c >= 0 ? 'up' : 'down'} ${pct(Math.abs(c))} on ${mon(before)}`, c === 0 ? '' : (c > 0) === up ? 'good' : 'bad']; };
  const known = now.direct > 0;
  const points = known && prev.direct > 0 && prev.grossPct !== null ? Math.round((now.grossPct - prev.grossPct) * 100) : null;
  const hasCost = all.map((s) => s.direct > 0);
  return [
    ['numbers', 'Numbers', h('div', { class: 'stats' },
      stat(short(now.revenue), `revenue${vs(now.revenue, prev.revenue)[0]}`, vs(now.revenue, prev.revenue)[1]),
      known ? stat(pct(now.grossPct), `gross margin, ${short(now.gross)}${points ? `, ${points > 0 ? 'up' : 'down'} ${Math.abs(points)} points` : ''}`, now.grossPct * 100 < S.settings.target_gross_pct ? 'bad' : 'good') : stat('Not yet', 'gross margin: no costs entered'),
      known ? stat(short(now.ebitda), `EBITDA, ${pct(now.ebitdaPct)} of revenue${prev.direct > 0 ? vs(now.ebitda, prev.ebitda)[0] : ''}`, now.ebitda < 0 ? 'bad' : 'good') : stat('Not yet', 'EBITDA'),
      cash.known ? stat(short(cash.today), `in the bank. Lowest in 13 weeks: ${short(cash.low.close)}`, cash.low.close < S.settings.cash_floor_cents ? 'bad' : 'good') : stat('Not yet', 'cash: add a bank balance'),
      k.recurring > 0 && stat(short(k.recurring), 'comes back every month'), k.late.count > 0 && stat(short(k.late.amount), 'late from clients', 'bad'))],
    ['look', 'What needs a look, and what moved EBITDA', h('div', { class: 'pair' },
      h('section', {}, h('h3', {}, 'What needs a look'), list.length ? alertList(list.slice(0, 7)) : h('p', { class: 'muted' }, 'Nothing out of the ordinary.')),
      h('section', { class: 'panel' }, h('h3', {}, `What moved EBITDA since ${mon(before)}`), known && prev.direct > 0 ? bridge(prev, now, [`${mon(before)}`, `${mon(m)}`]) : h('p', { class: 'muted' }, 'Both months need their costs for this.')))],
    ['charts', 'Charts', h('div', { class: 'pair' },
      h('section', { class: 'panel' }, h('h3', {}, 'Revenue and costs'), h('p', { class: 'keys' }, key('rev', 'Revenue'), key('cost', 'Direct costs and expenses')),
        columns({ label: 'Revenue and costs by month. The same numbers are in the table below.', labels: shown.map(mon), series: [{ name: 'Revenue', cls: 'rev', values: all.map((s) => s.revenue) }, { name: 'Costs', cls: 'cost', values: all.map((s) => s.direct + s.expense) }], fmt: short, axis })),
      h('section', { class: 'panel' }, h('h3', {}, 'What is left of each dollar'), h('p', { class: 'keys' }, key('gm', 'Gross margin'), key('ebitda', 'EBITDA')),
        line({ label: 'Gross margin and EBITDA as a share of revenue, by month.', labels: shown.map(mon), series: [{ name: 'Gross margin', cls: 'gm', values: all.map((s, i) => (hasCost[i] ? s.grossPct : null)) }, { name: 'EBITDA', cls: 'ebitda', values: all.map((s, i) => (hasCost[i] ? s.ebitdaPct : null)) }], fmt: pct, axis: pct, note: 'no costs entered' })))],
    ['months', 'This month against the one before', section(`${monthName(m)} against ${monthName(before)}`, null, h('p', { class: 'muted' }, `Coloured when a line moves ${limits().pct}% and ${short(limits().amount)} or more. Change the limits in Setup.`), versus([monthName(before), monthName(m)], actual(before, d), actual(m, d), explain(m)))],
    ['all', 'All months side by side', h('details', {}, h('summary', {}, 'All months side by side'), statement(shown.map(mon), shown.map((x) => actual(x, d))))],
  ].map(([id, name, view]) => ({ id, name, view }));
}
function asText(m) {
  const d = D();
  const s = summary(actual(m, d));
  return [`Month: ${monthName(m)}`, ...grouped(actual(m, d)).map((l) => `${l.kind}: ${l.name} ${money(l.amount)}`), `Revenue ${money(s.revenue)}`, `Gross margin ${money(s.gross)} (${pct(s.grossPct)})`, `EBITDA ${money(s.ebitda)} (${pct(s.ebitdaPct)})`, `Net ${money(s.net)}`, '', ...alertsFor(m).map((a) => `- ${a.text}. ${a.why}`)].join('\n');
}

/* ---------- forecast ---------- */
const openDeals = () => rows('deals').filter((x) => get('stages', x.stage_id)?.outcome === 'open');
function lockPlan() {
  const name = h('input', { id: 'plan-name', required: true, maxlength: 80, value: `Plan ${today.slice(0, 4) === thisMonth.slice(0, 4) && thisMonth.slice(5) > '09' ? Number(today.slice(0, 4)) + 1 : today.slice(0, 4)}` });
  const start = h('input', { id: 'plan-start', type: 'month', required: true, value: thisMonth });
  const error = h('p', { class: 'error', role: 'alert' });
  const send = async (e) => { e.preventDefault(); try { await api('POST', '/api/lock-plan', { name: name.value, start: start.value }); closeDialog(); await refresh(); toast('Plan locked'); } catch (x) { error.textContent = x.message; } };
  show(h('form', { onsubmit: send }, h('h2', {}, 'Lock this forecast as the plan'), h('p', {}, 'It saves the next twelve months as they look today. Your forecast keeps changing, the plan does not, and that is what makes the difference with the real numbers mean something.'),
    h('div', { class: 'fields' }, h('div', { class: 'field' }, h('label', { for: 'plan-name' }, 'Name'), name), h('div', { class: 'field' }, h('label', { for: 'plan-start' }, 'From'), start)), error,
    h('div', { class: 'buttons' }, h('button', { type: 'submit', class: 'primary' }, 'Lock the plan'), h('button', { type: 'button', onclick: closeDialog }, 'Cancel'))));
}
function forecastTab() {
  const range = monthRange(thisMonth, 12);
  const sets = range.map(linesFor);
  const sure = sets.map((l) => summary(l.filter((x) => !x.likely)));
  const whole = sets.map(summary);
  const gaps = [];
  const unplaced = openDeals().filter((x) => x.amount_cents && !x.expected_start);
  if (unplaced.length) gaps.push(['deals', `Not in the forecast, no expected start: ${unplaced.map((x) => x.title).join(', ')}.`]);
  const noCost = openDeals().filter((x) => x.amount_cents && x.expected_start && !x.cost_cents);
  if (noCost.length) gaps.push(['deals', `No expected cost, so they look better than they are: ${noCost.map((x) => x.title).join(', ')}.`]);
  const working = new Set(rows('assignments').filter((a) => !a.end_date || a.end_date >= today).map((a) => a.person_id));
  const unpaid = rows('people').filter((p) => working.has(p.id) && !rows('pay_terms').some((t) => t.person_id === p.id && (!t.end_date || t.end_date >= today)) && !rows('plan_items').some((i) => i.person_id === p.id && (planned(i, thisMonth) || i.start_month > thisMonth)));
  if (unpaid.length) gaps.push(['', `Working, with no planned cost: ${unpaid.map((p) => p.name).join(', ')}.`]);
  // Clients we invoiced last month that the next month does not expect: a forecast without them looks worse than it is.
  const last = shiftMonth(thisMonth, -1);
  const expected = new Set((sets[1] ?? []).filter((l) => l.kind === 'revenue').map((l) => l.key));
  const missing = [...new Map(actual(last, D()).filter((l) => l.kind === 'revenue' && l.key.startsWith('client:') && !expected.has(l.key)).map((l) => [l.key, l.name])).values()];
  if (missing.length) gaps.push(['', `Invoiced in ${monthName(last)}, with nothing in the next months: ${missing.join(', ')}. If they go on, add what they pay as a plan line that counts as revenue.`]);
  const items = [...rows('plan_items')].sort((a, b) => KINDS.indexOf(a.kind) - KINDS.indexOf(b.kind) || b.amount_cents - a.amount_cents);
  const year = sum(whole, (s) => s.ebitda);
  return [
    h('div', { class: 'head' }, h('h2', {}, 'The next twelve months'), h('div', { class: 'buttons' }, add('plan_items', 'Add a plan line', { kind: 'expense', every: 'month', start_month: thisMonth, pay_month: 'same month' }), h('button', { class: 'primary', onclick: lockPlan }, 'Lock as the plan'))),
    h('p', { class: 'muted' }, 'It writes itself: fees of your seats, deals by their chance to win, and the costs you plan below.'),
    h('div', { class: 'stats' }, stat(short(sum(whole, (s) => s.revenue)), `revenue, ${short(sum(sure, (s) => s.revenue))} of it already signed`), stat(pct(sum(whole, (s) => s.revenue) ? sum(whole, (s) => s.gross) / sum(whole, (s) => s.revenue) : null), 'gross margin'), stat(short(year), 'EBITDA', year < 0 ? 'bad' : 'good')),
    gaps.map(([to, t]) => h('p', { class: 'note' }, t, to && [' ', h('a', { href: `#${to}` }, 'Open deals')])),
    h('div', { class: 'pair' },
      h('section', { class: 'panel' }, h('h3', {}, 'Revenue'), h('p', { class: 'keys' }, key('rev', 'Signed'), key('rev likely', 'With deals, by their chance')), columns({ label: 'Forecast revenue by month, signed and with likely deals. The same numbers are in the table below.', labels: range.map(mon), series: [{ name: 'Signed', cls: 'rev', values: sure.map((s) => s.revenue) }, { name: 'With deals', cls: 'rev likely', values: whole.map((s) => s.revenue) }], fmt: short, axis })),
      h('section', { class: 'panel' }, h('h3', {}, 'EBITDA'), h('p', { class: 'keys' }, key('ebitda likely', 'With deals, by their chance'), key('ebitda', 'Only what is signed')), line({ label: 'Forecast EBITDA by month. The same numbers are in the table below.', labels: range.map(mon), series: [{ name: 'With deals', cls: 'ebitda likely', values: whole.map((s) => s.ebitda) }, { name: 'Signed', cls: 'ebitda', values: sure.map((s) => s.ebitda) }], fmt: short, axis }))),
    statement(range.map(mon), sets),
    section('What you add to the plan yourself', null, table('plan_items', items, [['What', (i) => i.label], ['Counts as', (i) => i.kind], ['Amount', (i) => money(i.amount_cents), 'num'], ['Every', (i) => i.every], ['From', (i) => monthName(i.start_month)], ['Until', (i) => (i.end_month ? monthName(i.end_month) : '')], ['Paid', (i) => (i.pay_day ? `day ${i.pay_day}${i.pay_month === 'month after' ? ', month after' : ''}` : '')]], 'Nothing yet. Office, software, taxes, and people whose pay is not set yet.')),
  ];
}

/* ---------- actuals ---------- */
let basis = 'billed';
function actualsTab() {
  const m = month() ?? thisMonth;
  const d = D();
  const lines = actual(m, d, basis);
  const s = summary(lines);
  const drafts = rows('invoices').filter((i) => i.period === m && i.status === 'draft');
  const loose = rows('payments').filter((p) => !p.invoice_id && !p.cost_id);
  const pick = (v, t) => h('button', { 'aria-pressed': String(basis === v), onclick: () => { basis = v; draw(); } }, t);
  const mine = rows('costs').filter((c) => c.month === m);
  const paid = rows('payments').filter((p) => p.date.startsWith(m)).sort((a, b) => b.date.localeCompare(a.date));
  const from = (x) => x.source && tag(x.source);
  return [
    h('div', { class: 'head' }, h('h2', {}, `What really happened, ${monthName(m)}`), h('div', { class: 'buttons' }, pick('billed', 'Billed and owed'), pick('paid', 'Paid'), pickMonth())),
    h('p', { class: 'muted' }, basis === 'billed' ? 'Counts each invoice and cost in the month it belongs to, paid or not.' : 'Counts only the money that moved in that month, whatever month it belongs to.'),
    drafts.length > 0 && basis === 'billed' && h('p', { class: 'note' }, `${count(drafts.length, 'draft invoice')} for ${money(sum(drafts, (i) => i.amount_cents))} not counted until sent.`),
    statement([monthName(m)], [lines], { heads: ['% of revenue'], line: (l) => h('td', { class: 'num' }, s.revenue ? pct(l.values[0] / s.revenue) : ''), total: (_n, [v]) => h('td', { class: 'num' }, s.revenue ? pct(v / s.revenue) : '') }),
    loose.length > 0 && section('Payments with no document', null, h('p', { class: 'muted' }, 'Link each one to its invoice or cost so it counts in the margins.'), table('payments', loose, [['Date', (p) => day(p.date)], ['What', (p) => p.label], ['Money', (p) => p.direction], ['Amount', (p) => money(p.amount_cents), 'num']], '')),
    section('Costs of the month', add('costs', 'Add cost', { month: m, kind: 'expense', status: 'paid' }), table('costs', mine, [['What', (c) => c.label], ['Category', (c) => c.category], ['Counts as', (c) => c.kind], ['Amount', (c) => money(c.amount_cents), 'num'], ['Status', (c) => tag(c.status, c.status === 'paid' ? 'good' : c.due_date && c.due_date < today ? 'bad' : 'warn')], ['From', from]], 'No costs for this month.')),
    section('Payments of the month', add('payments', 'Add payment', { direction: 'in', date: today }), table('payments', paid, [['Date', (p) => day(p.date)], ['For', (p) => (p.invoice_id ? label('invoices', get('invoices', p.invoice_id)) : p.cost_id ? get('costs', p.cost_id)?.label : p.label)], ['Money', (p) => tag(p.direction, p.direction === 'in' ? 'good' : '')], ['Amount', (p) => money(p.amount_cents), 'num'], ['Account', (p) => p.account], ['From', from]], 'No payments recorded for this month. An invoice or cost marked paid still counts on its paid date.')),
  ];
}

/* ---------- forecast vs actual ---------- */
let planId = null;
function compareTab() {
  const m = month();
  if (!m) return [section('Forecast vs actual', null, h('p', { class: 'muted' }, 'It needs at least one month of real numbers.'))];
  const d = D();
  const plans = [...rows('plans')].sort((a, b) => b.locked_at.localeCompare(a.locked_at));
  const plan = plans.find((p) => p.id === planId) ?? plans.find((p) => JSON.parse(p.body)[m]) ?? null;
  const body = plan && JSON.parse(plan.body);
  const from = body?.[m] ?? linesFor(m);
  const shown = months().filter((x) => !body || body[x]).slice(-12);
  const was = summary(from);
  const is = summary(actual(m, d));
  const choose = plans.length > 0 && h('select', { 'aria-label': 'Plan', onchange: (e) => { planId = Number(e.target.value); draw(); } }, plans.map((p) => h('option', { value: p.id, selected: p === plan }, `${p.name}, locked ${day(p.locked_at.slice(0, 10))}`)));
  const tone = (good) => (good ? 'good' : 'bad');
  return [
    h('div', { class: 'head' }, h('h2', {}, `Forecast vs actual, ${monthName(m)}`), h('div', { class: 'buttons' }, choose, pickMonth())),
    !body?.[m] && h('p', { class: 'note' }, plan ? `${plan.name} starts in ${monthName(plan.start_month)}, so this month is compared with today's forecast.` : "No locked plan yet, so this compares with today's forecast, which already knows what happened. ", !plan && h('button', { class: 'small', onclick: lockPlan }, 'Lock a plan')),
    h('div', { class: 'stats' }, [['Revenue', 'revenue'], ['Gross margin', 'gross'], ['EBITDA', 'ebitda']].map(([name, f]) => stat(is[f] === was[f] ? 'On plan' : `${is[f] > was[f] ? '+' : '-'}${short(Math.abs(is[f] - was[f]))}`, `${name}: ${short(is[f])} against ${short(was[f])} planned`, tone(is[f] >= was[f])))),
    shown.length > 1 && h('section', { class: 'panel' }, h('h3', {}, 'EBITDA, planned and real'), h('p', { class: 'keys' }, key('ebitda', 'Real'), key('plan', 'Planned')), line({ label: 'EBITDA by month, planned and real.', labels: shown.map(mon), series: [{ name: 'Real', cls: 'ebitda', values: shown.map((x) => { const a = summary(actual(x, d)); return a.direct > 0 ? a.ebitda : null; }) }, { name: 'Planned', cls: 'plan', values: shown.map((x) => summary(body?.[x] ?? linesFor(x)).ebitda) }], fmt: short, axis, note: 'no costs entered' })),
    versus(['Planned', 'Real'], from, actual(m, d), explain(m)),
    h('p', { class: 'muted' }, 'When a difference is here to stay, change it in the forecast, then lock a new plan. The old one stays in the list.'),
  ];
}

/* ---------- cash by week ---------- */
const openWeeks = new Set();
const STATUS = { real: ['moved', 'good'], owed: ['owed', ''], late: ['late', 'bad'], draft: ['draft', ''], planned: ['planned', ''], likely: ['if we win it', 'warn'] };
function cashTab() {
  const flow = cashflow({ today, d: D(), linesFor });
  const { weeks, known, low } = flow;
  const floor = S.settings.cash_floor_cents;
  const late = rows('invoices').filter(isLate);
  const future = weeks.filter((w) => !w.past);
  const labels = weeks.map((w) => day(w.start));
  const row = (w) => {
    const isOpen = openWeeks.has(w.start);
    const toggle = h('button', { class: 'small', 'aria-expanded': String(isOpen), 'aria-label': `What is in the week of ${day(w.start)}`, onclick: () => { if (isOpen) openWeeks.delete(w.start); else openWeeks.add(w.start); draw(); } }, isOpen ? 'Hide' : 'Show');
    return [h('tr', { class: w.now ? 'this-week' : w.past ? 'gone' : '' }, h('td', {}, day(w.start), w.now && [' ', tag('this week')]), h('td', { class: 'num' }, w.in ? short(w.in) : ''), h('td', { class: 'num' }, w.out ? short(w.out) : ''), h('td', { class: 'num' }, w.likely ? `${w.likely > 0 ? '+' : ''}${short(w.likely)}` : ''), h('td', { class: `num ${known && w.close < floor ? 'below' : ''}` }, h('b', {}, short(w.close))), h('td', { class: 'end' }, w.items.length > 0 && toggle)),
      isOpen && h('tr', { class: 'detail' }, h('td', { colspan: 6 }, h('ul', { class: 'moves' }, w.items.map((x) => h('li', {}, h('span', {}, day(x.date)), h('span', {}, h('b', {}, x.name), x.label && x.label !== x.name && ` ${x.label}`), tag(...STATUS[x.status]), h('span', { class: 'num' }, `${x.in ? '+' : '-'}${money(x.amount)}`))))))];
  };
  return [
    h('div', { class: 'head' }, h('h2', {}, 'Cash, week by week'), h('div', { class: 'buttons' }, add('balances', 'Add bank balance', { date: today }))),
    !known && h('p', { class: 'note' }, 'Add what each bank account has today. Until then this only shows the movement, starting from zero.'),
    h('div', { class: 'stats' }, known && stat(short(flow.today), `in the bank today, from the balance of ${day(flow.asOf)}`), stat(short(low.close), `lowest point, week of ${day(low.start)}`, known ? (low.close < floor ? 'bad' : 'good') : ''), stat(short(future.at(-1).close), 'in 13 weeks', known && future.at(-1).close < floor ? 'bad' : ''), late.length > 0 && stat(short(sum(late, (i) => i.amount_cents)), 'late from clients', 'bad')),
    h('section', { class: 'panel' }, h('p', { class: 'keys' }, key('cash', 'Cash at the end of the week'), key('cash likely', 'If the deals come in, by their chance')), line({ label: 'Cash at the end of each week, four weeks back and thirteen ahead. The same numbers are in the table below.', labels, series: [{ name: 'Cash', cls: 'cash', values: weeks.map((w) => w.close) }, { name: 'With deals', cls: 'cash likely', values: weeks.map((w) => (w.past ? null : w.likelyClose)) }], fmt: short, axis, limit: known && floor ? { value: floor, text: 'your minimum' } : null, now: weeks.findIndex((w) => w.now) })),
    h('div', { class: 'scroll' }, h('table', {}, h('thead', {}, h('tr', {}, ['Week of', 'In', 'Out', 'Deals, by chance', 'Cash at the end', ''].map((t, i) => h('th', { class: i && 'num' }, t)))), h('tbody', {}, weeks.flatMap(row)))),
    h('p', { class: 'muted' }, 'Late invoices are placed a week from today until they arrive. A planned cost leaves this list once its real cost is recorded.'),
    section('Bank balances', null, table('balances', [...rows('balances')].sort((a, b) => b.date.localeCompare(a.date)).slice(0, 12), [['Date', (b) => day(b.date)], ['Account', (b) => b.account], ['Balance', (b) => money(b.amount_cents), 'num'], ['From', (b) => b.source && tag(b.source)]], 'No balances yet.')),
  ];
}

/* ---------- margin by client ---------- */
function clientsTab() {
  const m = month();
  if (!m) return [section('Margin by client', null, h('p', { class: 'muted' }, 'Add an invoice or a cost to see margins.'))];
  const r = margins(m, D());
  const revenue = sum(r.rows, (x) => x.revenue);
  const cost = sum(r.rows, (x) => x.cost);
  const partial = !cost || r.unassigned.length > 0;
  const top = Math.max(...r.rows.map((x) => Math.max(x.revenue, x.cost)), 1);
  const bar = (cls, v) => h('div', { class: `hbar ${cls}` }, h('i', { style: { width: `calc((100% - 110px) * ${v / top})` } }), h('span', {}, money(v)));
  const shown = months().slice(-12);
  const history = shown.map((x) => margins(x, D()));
  const names = [...new Map(history.flatMap((x) => x.rows.map((y) => [y.client_id, y.name])))];
  const cell = (x, id) => { const y = x.rows.find((z) => z.client_id === id); return !y || y.pct === null ? '' : !y.cost ? h('span', { class: 'muted' }, 'no costs') : tag(pct(y.pct), y.pct * 100 < S.settings.target_gross_pct ? 'bad' : 'good'); };
  return [
    h('div', { class: 'head' }, h('h2', {}, `Margin by client, ${monthName(m)}`), h('div', { class: 'buttons' }, pickMonth())),
    h('p', { class: 'muted' }, `After direct costs, before expenses. Your target is ${S.settings.target_gross_pct}%. A person who works for several clients is split by the days they logged.`),
    r.unassigned.length > 0 && h('p', { class: 'note' }, `${money(sum(r.unassigned, (u) => u.amount))} is not tied to a client: ${r.unassigned.map((u) => u.label).join(', ')}. Log their days, or set the client on the cost.`),
    r.internal.length > 0 && h('p', { class: 'muted' }, `${money(sum(r.internal, (u) => u.amount))} more was paid for internal work, by approved hours: ${r.internal.map((u) => u.label).join(', ')}. It is in no client's margin.`),
    h('section', { class: 'panel' }, h('p', { class: 'keys' }, key('rev', 'Revenue'), key('cost', 'Direct cost')), r.rows.map((x) => h('div', { class: 'margin' }, h('h4', {}, x.name, ' ', partial ? tag('costs incomplete', 'warn') : tag(`${pct(x.pct)} margin`, x.pct !== null && x.pct * 100 < S.settings.target_gross_pct ? 'bad' : 'good'), revenue > 0 && h('small', {}, ` ${pct(x.revenue / revenue)} of revenue`)), bar('rev', x.revenue), bar('cost', x.cost)))),
    shown.length > 1 && section('Month by month', null, h('div', { class: 'scroll' }, h('table', {}, h('thead', {}, h('tr', {}, h('th', {}, 'Client'), shown.map((x) => h('th', { class: 'num' }, mon(x))))), h('tbody', {}, names.map(([id, name]) => h('tr', {}, h('td', {}, name), history.map((x) => h('td', { class: 'num' }, cell(x, id))))))))),
  ];
}

const TABS = [['dashboard', 'Dashboard', dashboard], ['forecast', 'Forecast', forecastTab], ['actuals', 'Actuals', actualsTab], ['compare', 'Forecast vs actual', compareTab], ['cash', 'Cashflow', cashTab], ['clients', 'Margin by client', clientsTab]];
function financialsPage() {
  const tab = TABS.find(([id]) => id === at()[1]) ?? TABS[0];
  return [h('nav', { class: 'tabs', 'aria-label': 'Financials' }, TABS.map((t) => h('a', { href: `#financials/${t[0]}`, 'aria-current': t === tab ? 'page' : null }, t[1]))), tab[2]()];
}

/* ---------- invoices (leads see this one too) ---------- */
function invoiceBar(m) {
  const live = rows('invoices').filter((i) => i.period === m);
  const parts = [['paid', 'good', (i) => i.status === 'paid'], ['sent', 'sent', (i) => i.status === 'sent' && !isLate(i)], ['late', 'bad', isLate], ['draft', 'draft', (i) => i.status === 'draft']].map(([name, cls, f]) => [name, cls, sum(live.filter(f), (i) => i.amount_cents)]).filter((p) => p[2] > 0);
  return parts.length > 0 && h('div', { class: 'panel' }, h('h3', {}, monthName(m)), h('div', { class: 'segments' }, parts.map(([, cls, v]) => h('i', { class: cls, style: { flexGrow: v } }))), h('p', { class: 'keys' }, parts.map(([name, cls, v]) => h('span', { class: `key ${cls}` }, `${name} `, h('b', {}, money(v))))));
}
const invoicesPage = () => [section('Invoices', [add('invoices', 'Add one', { period: thisMonth, status: 'draft' }), slot('invoiceButtons')],
  h('p', { class: 'muted' }, 'The legal invoice is still issued in your billing system. Drafts here are only a check before that.'),
  invoiceBar(thisMonth), table('invoices', [...rows('invoices')].sort((a, b) => b.period.localeCompare(a.period) || b.id - a.id), [['Month', (i) => monthName(i.period)], ['Client', (i) => get('clients', i.client_id)?.name], has('engagements') && ['Seat', (i) => get('engagements', i.engagement_id)?.role ?? 'All'], ['Number', (i) => i.number], ['Amount', (i) => money(i.amount_cents), 'num'], ['Due', (i) => day(i.due_date)], ['Status', (i) => (isLate(i) ? tag('late', 'bad') : tag(i.status, i.status === 'paid' ? 'good' : ''))], ['From', (i) => i.source && tag(i.source)], rows('invoices').some((i) => slot('invoiceLink', i).length) && ['In English', (i) => slot('invoiceLink', i)[0]]].filter(Boolean), 'No invoices yet.'))];

export default {
  labels: { invoices: (i) => `${get('clients', i.client_id)?.name ?? '?'} ${i.number ?? monthName(i.period)}`, costs: (c) => `${c.label}, ${monthName(c.month)}` },
  pages: () => [
    { id: 'financials', name: 'Financials', group: 'Money', show: owner, draw: financialsPage, blocks: dashboardBlocks },
    { id: 'invoices', name: 'Invoices', group: 'Money', show: () => staff(), draw: () => (at()[1] && slot('invoicePage', at()[1])[0]) || invoicesPage() }],
  stats() {
    if (!staff()) return [];
    const unpaid = sum(rows('invoices').filter((i) => i.status === 'sent'), (i) => i.amount_cents);
    return [stat(short(unpaid), 'sent, not paid', rows('invoices').some(isLate) ? 'bad' : '')];
  },
  // The first thing an owner reads: the last finished month and what changed.
  summary() {
    const m = owner() && month();
    if (!m) return [];
    const s = summary(actual(m, D()));
    // Tiles that say their own month, so they can share one band with the other numbers of the first page.
    const of = `in ${monthName(m)}`;
    return [stat(short(s.revenue), `revenue ${of}`), s.direct > 0 && stat(pct(s.grossPct), `gross margin ${of}`, s.grossPct * 100 < S.settings.target_gross_pct ? 'bad' : 'good'), s.direct > 0 && stat(short(s.ebitda), `EBITDA ${of}, ${pct(s.ebitdaPct)}`, s.ebitda < 0 ? 'bad' : 'good'),
      h('p', { class: 'stats-more' }, s.direct > 0 && h('a', { class: 'more', href: '#financials/clients' }, 'Margin by client', h('span', { 'aria-hidden': 'true' }, ' ›')), h('a', { class: 'more', href: '#financials' }, 'Open the dashboard', h('span', { 'aria-hidden': 'true' }, ' ›')))];
  },
  alerts() {
    const m = owner() && month();
    const list = m ? alertsFor(m) : [];
    return list.length > 0 && [section('What needs a look', null, alertList(list.slice(0, 4)))];
  },
  urgent: () => { const m = owner() && month(); return m ? [alertsFor(m).filter((a) => a.tone === 'bad').length] : []; },
  signals(c) {
    const mine = rows('invoices').filter((i) => i.client_id === c.id && i.status === 'sent');
    const late = mine.filter(isLate);
    return [['Payment', late.length ? `${short(sum(late, (i) => i.amount_cents))} late` : mine.length ? `${short(sum(mine, (i) => i.amount_cents))} due` : 'Up to date', late.length ? 'bad' : mine.length ? '' : 'good', 'invoices']];
  },
  todos: () => (!staff() ? [] : rows('invoices').filter(isLate).map((i) => ({ date: i.due_date, text: `${get('clients', i.client_id)?.name}: ${money(i.amount_cents)} unpaid`, why: `Invoice ${i.number ?? ''} for ${monthName(i.period)}`, go: () => openForm('invoices', i) }))),
  setup: () => owner() && [
    rows('categories').length > 0 && section('How each category counts', add('categories', 'Add category', { kind: 'expense' }), h('p', { class: 'muted' }, 'Categories from your billing system start as an expense. Change the ones that exist because of the client work to direct cost, and taxes or interest to below EBITDA.'), table('categories', rows('categories'), [['Category', (c) => c.name], ['Counts as', (c) => tag(c.kind)]], '')),
    section('Exchange rates', add('rates', 'Add rate', { month: thisMonth, currency: 'COP' }), table('rates', [...rows('rates')].sort((a, b) => b.month.localeCompare(a.month)), [['Month', (r) => monthName(r.month)], ['Currency', (r) => r.currency], [`For one ${S.currency}`, (r) => r.per_unit.toLocaleString('en-US'), 'num']], `Only needed for documents that are not in ${S.currency}.`))],
  coverage() {
    if (!owner()) return [];
    const last = shiftMonth(thisMonth, -1);
    const fresh = rows('balances').some((b) => b.date >= addDays(today, -10));
    return [
      { have: rows('invoices').length > 0, need: 'Your invoices', get: 'Revenue by month and who owes you', go: 'setup' },
      { have: rows('costs').some((c) => c.month === last), need: `The costs of ${monthName(last)}`, get: 'Gross margin, EBITDA and the changes that matter', go: 'financials/actuals' },
      { have: rows('pay_terms').length > 0 || rows('plan_items').some((i) => i.person_id), need: 'What each person costs a month', get: 'A forecast with margins, not only revenue', go: 'financials/forecast' },
      { have: rows('plan_items').some((i) => i.kind === 'expense'), need: 'Planned expenses: office, software, taxes', get: 'Next months of EBITDA', go: 'financials/forecast' },
      { have: fresh, need: 'A bank balance from the last ten days', get: 'Cash week by week, and the week it gets tight', go: 'financials/cash' },
      { have: rows('payments').length > 0, need: 'Payments in and out', get: 'What was really paid, and when', go: 'setup' },
      { have: rows('plans').length > 0, need: 'A locked plan', get: 'Forecast against real, month by month', go: 'financials/forecast' }];
  },
};
