// Seats, the people in them, days worked and invoice drafts.
import { addDays, daysBetween, monthEnd, nextMonth } from '../../core/dates.js';
import { S, add, api, attempt, can, day, draw, get, h, has, label, modules, money, monthName, openForm, owner, refresh, rows, section, slot, staff, stat, table, tag, thisMonth, toast, today } from '../../core/kernel.js';
import { payer } from '../../core/names.js';
import { HOURLY, forecastLines, renewal } from './rules.js';

const liveSeats = () => rows('engagements').filter((e) => !e.end_date || e.end_date >= today);
const n = (v) => (v === null || v === undefined ? '' : v.toLocaleString('en-US'));
const draftMonth = () => (today.slice(8) >= '20' ? nextMonth(thisMonth) : thisMonth);

function timeline() {
  const from = `${addDays(`${thisMonth}-01`, -20).slice(0, 7)}-01`;
  const months = [from.slice(0, 7)];
  while (months.length < 6) months.push(nextMonth(months.at(-1)));
  const to = addDays(`${nextMonth(months.at(-1))}-01`, -1);
  const total = daysBetween(from, to) + 1;
  const at = (d) => `${Math.max(0, Math.min(100, (daysBetween(from, d) / total) * 100))}%`;
  const line = h('span', { class: 'now', style: { left: at(today) } });
  const row = (name, ...marks) => h('div', { class: 'tl-row' }, h('span', { class: 'tl-name' }, name), h('div', { class: 'tl-track' }, line.cloneNode(), marks));
  const clients = rows('clients').filter((c) => liveSeats().some((s) => s.client_id === c.id));
  return h('div', { class: 'scroll' }, h('div', { class: 'timeline', role: 'img', 'aria-label': 'Seats and reviews over six months. The same dates are in the lists on this page and in Reviews.' },
    h('div', { class: 'tl-row' }, h('span', { class: 'tl-name' }), h('div', { class: 'tl-track months' }, months.map((m) => h('span', { style: { left: at(`${m}-01`) } }, monthName(m).slice(0, 3))))),
    clients.flatMap((c) => [
      ...liveSeats().filter((s) => s.client_id === c.id).map((s) => { const start = s.start_date < from ? from : s.start_date; return row(label('engagements', s), h('span', { class: 'bar', style: { left: at(start), right: '0' } }, `since ${day(s.start_date)}`)); }),
      ...slot('timeline', c, from, to).map((t) => row(t.name, t.marks.map((m) => h('span', { class: `mark ${m.done ? 'done' : ''} ${m.soft ? 'soft' : ''}`, style: { left: at(m.date) } }, h('i'), m.text)))),
    ])));
}

const daysTable = () => {
  const list = [...rows('worklogs')].sort((a, b) => b.date.localeCompare(a.date));
  const sums = new Map();
  for (const w of list) if (w.date.startsWith(thisMonth)) sums.set(w.assignment_id, (sums.get(w.assignment_id) ?? 0) + w.days);
  return [sums.size ? h('p', {}, h('b', {}, `${monthName(thisMonth)}: `), [...sums].map(([id, n]) => `${label('assignments', get('assignments', id))}: ${Math.round(n * 100) / 100} day${n === 1 ? '' : 's'}`).join('; ')) : null,
    table('worklogs', list.slice(0, 15), [['Date', (w) => day(w.date)], ['Who and where', (w) => label('assignments', get('assignments', w.assignment_id))], ['Days', (w) => String(w.days), 'num'], ['Hours', (w) => n(w.hours), 'num'], ['Note', (w) => w.note], rows('worklogs').some((w) => w.source) && ['From', (w) => w.source && tag(w.source)]].filter(Boolean), 'No days logged yet.')];
};

const seatTable = (c) => {
  const seats = rows('engagements').filter((e) => e.client_id === c.id);
  return [
    table('engagements', seats, [['Seat', (s) => s.role], ['Person', (s) => rows('assignments').filter((a) => a.engagement_id === s.id && (!a.end_date || a.end_date >= today)).map((a) => get('people', a.person_id)?.name).join(', ') || tag('nobody', 'bad')], ['Agreement', (s) => s.agreement_no], ['Fee', (s) => (s.billing === HOURLY ? `${money(s.rate_cents)} an hour` : money(s.fee_cents)), 'num'], ['Hours', (s) => n(s.hours_week), 'num'], ['Since', (s) => day(s.start_date)], ['Renews', (s) => (s.end_date ? `ended ${day(s.end_date)}` : day(renewal(s, today).date))], ['Announce a fee change by', (s) => (s.end_date ? '' : day(renewal(s, today).notice_by))]], ['No seats yet. ', can('engagements') && h('button', { class: 'small', onclick: () => openForm('engagements', { client_id: c.id, billing: 'fixed', term_months: 12, notice_days: 60 }, `New seat at ${c.name}`) }, 'Add a seat here')]),];
};

const mineToday = async (id) => { await api('POST', '/api/rows/worklogs', { assignment_id: id, date: today, days: 1 }); await refresh(); toast('Today logged'); };
function minePage() {
  const mine = rows('assignments');
  // A module with a timer (slot `clock`) takes the place of the days typed by hand.
  const clock = slot('clock');
  return [clock.length ? clock : section('Days worked', [mine.length === 1 && h('button', { class: 'primary', onclick: attempt(() => mineToday(mine[0].id)) }, 'Log today'), add('worklogs', 'Add a day', { date: today, days: 1, assignment_id: mine[0]?.id })], daysTable()), slot('mine', mine)];
}

export default {
  labels: {
    engagements: (r) => `${get('clients', r.client_id)?.name ?? '?'}: ${r.role}`,
    assignments: (r) => `${get('people', r.person_id)?.name ?? '?'}, ${label('engagements', get('engagements', r.engagement_id))}`,
  },
  pages: () => [{ id: 'mine', name: 'My work', first: true, show: () => S.user.role === 'member', draw: minePage }],
  stats: () => { const seats = liveSeats(); return staff() && [stat(String(seats.length), 'seats running'), stat(money(seats.reduce((t, e) => t + e.fee_cents, 0)), 'a month in fees')]; },
  overview: () => [section('Seats and dates', null, liveSeats().length ? timeline() : h('p', { class: 'muted' }, 'No seats running yet. ', h('a', { href: '#clients' }, 'Add a client and a seat in Clients'), '.'))],
  clientButtons: () => [add('engagements', 'Add seat', { billing: 'fixed', term_months: 12, notice_days: 60 }), add('assignments', 'Assign a person')],
  clientCard: seatTable,
  // With a timer the days come from approved weeks, so this list folds away: it is history, and the place to type a day for someone with no timer.
  workPage: () => (modules.some((m) => m.clock) ? [h('details', { class: 'fold' }, h('summary', {}, `Days worked (${rows('worklogs').length})`), h('div', { class: 'head' }, h('p', { class: 'muted' }, 'Days come from the weeks approved in Time. Type one only for someone who does not use the timer.'), add('worklogs', 'Add a day', { date: today, days: 1 })), daysTable())]
    : [section('Days worked', add('worklogs', 'Add a day', { date: today, days: 1 }), daysTable())]),
  wonHint: () => [h('span', {}, 'Then add the seat.')],
  afterWon: (deal, client) => [h('button', { onclick: () => openForm('engagements', { client_id: client.id, billing: 'fixed', fee_cents: deal.amount_cents, start_date: deal.expected_start, term_months: 12, notice_days: 60 }, `New seat at ${client.name}`, () => { location.hash = `#clients/${client.id}`; }) }, 'Add the seat')],
  afterHired: (c, p) => [owner() && h('button', { onclick: () => openForm('pay_terms', { person_id: p.id, basis: 'fixed', amount_cents: c.pay_cents, start_date: c.expected_start }, `Pay of ${p.name}`) }, 'Add their pay'), h('button', { onclick: () => openForm('assignments', { person_id: p.id, start_date: c.expected_start }, `First seat of ${p.name}`) }, 'Put them in a seat')],
  personSeats: (p) => rows('assignments').filter((a) => a.person_id === p.id && (!a.end_date || a.end_date >= today)).map((a) => label('engagements', get('engagements', a.engagement_id))),
  invoiceButtons: () => { const month = h('input', { type: 'month', value: draftMonth(), 'aria-label': 'Month to prepare' }); return can('invoices') && [month, h('button', { class: 'primary', onclick: attempt(async () => { const r = await api('POST', '/api/draft-invoices', { month: month.value }); await refresh(); toast(r.made ? `${r.made} draft${r.made > 1 ? 's' : ''} ready to check` : 'Nothing left to prepare for that month'); }) }, 'Prepare drafts')]; },
  todos() {
    const out = [];
    if (!staff()) return out;
    const seats = liveSeats();
    if (can('invoices')) {
      const m = draftMonth();
      const missing = seats.filter((s) => s.start_date <= monthEnd(m) && s.billing !== HOURLY && !rows('invoices').some((i) => i.period === m && i.status !== 'void' && (i.engagement_id === s.id || (!i.engagement_id && i.client_id === payer(rows('clients'), s.client_id)))));
      if (missing.length) out.push({ date: `${m}-01`, text: `Prepare ${monthName(m)} invoices`, why: `${missing.length} seat${missing.length > 1 ? 's' : ''} not invoiced yet`, go: () => { location.hash = '#invoices'; } });
    }
    for (const s of seats) { const r = renewal(s, today); const left = daysBetween(today, r.notice_by); if (left >= 0 && left <= 60) out.push({ date: r.notice_by, text: `${label('engagements', s)}: last day to announce a fee change`, why: `Renews ${day(r.date)}`, go: () => openForm('engagements', s) }); }
    return out;
  },
  forecast: (month) => forecastLines(month, S.data),
  coverage: () => owner() && [
    { have: liveSeats().length > 0, need: 'Seats with their monthly fee', get: 'Next months of revenue without typing them', go: 'clients' },
    { have: rows('worklogs').some((w) => w.date.startsWith(thisMonth)), need: 'Days each person worked', get: 'The real margin of each client when someone works for several', go: 'scope' }],
};
