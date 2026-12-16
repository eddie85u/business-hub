// What to invoice and what to pay for a month. The server works the list out; this page shows it, ticks it and keeps the notes.
import { monthEnd, shiftMonth } from '../../core/dates.js';
import { S, add, api, attempt, can, closeDialog, copy, day, draw, get, h, has, label, money, monthName, openForm, owner, rows, section, short, show, soon, staff, stat, table, tag, thisMonth, toast, today } from '../../core/kernel.js';
import { monthList } from './rules.js';

// Until the 20th people are still closing the month before.
let month = today.slice(8) > '20' ? thisMonth : shiftMonth(thisMonth, -1);
let list;
const load = async () => { list = await api('GET', `/api/month-end/${month.replace('-', '')}`); };
const mark = async (l, more) => { await api('POST', '/api/month-end', { month, line: l.key, done: l.ticked, note: l.note, ...more }); await draw(); };
const sum = (lines) => lines.reduce((t, l) => t + (l.amount ?? 0), 0);

// In words, how each amount was worked out, so anyone can check it.
function how(l) {
  const b = l.how;
  if (b.basis === 'plan') return { month: 'Every month', quarter: 'Every quarter', year: 'Every year', once: 'Only this month' }[b.every];
  if (b.basis === 'extra') return 'Added by hand';
  const span = b.days < b.of ? `${day(b.from)} to ${day(b.to)}: ${b.days} of ${b.of} days` : '';
  if (b.basis === 'fixed') return span ? `${span} of ${money(b.base)}` : 'Full month';
  const blank = b.blank ? `. ${b.blank} day${b.blank > 1 ? 's' : ''} logged with no hours` : '';
  return `${b.hours ? `${b.hours.toLocaleString('en-US')} hours at ${money(b.base)}` : `No hours logged yet, at ${money(b.base)} an hour`}${span ? `, ${day(b.from)} to ${day(b.to)}` : ''}${blank}`;
}
function status(l) {
  const out = [];
  if (l.found) out.push(tag(`${l.found.name ?? 'recorded'}, ${l.found.status}`, l.ready ? 'good' : ''));
  if (l.ticked) out.push(tag(`done${l.by ? ` by ${l.by}` : ''}${l.at ? `, ${day(l.at.slice(0, 10))}` : ''}`, 'good'));
  if (l.off) out.push(tag(`the document says ${money(l.found.amount)}`, 'warn'));
  if (l.was !== null) out.push(tag(`it was ${money(l.was)} when ticked`, 'warn'), h('button', { class: 'small', onclick: attempt(() => mark(l, { accept: true })) }, 'Accept the new amount'));
  for (const m of l.maybe ?? []) if (!l.ticked) out.push(tag(`is it ${m.name ?? 'this one'}, ${money(m.amount)}?`, 'warn'));
  if (!l.done && l.waiting > 0) out.push(tag(`${l.waiting.toLocaleString('en-US')} more hours not approved yet`, 'warn'));
  if (!l.done && l.how.basis === 'by the hour' && monthEnd(month) >= today) out.push(tag('so far', ''));
  if (!l.done && l.amount !== null && l.date < today) out.push(tag('late', 'bad'));
  return out;
}
function noteForm(l) {
  const text = h('textarea', { id: 'me-note', rows: 5, maxlength: 2000 }, l.note ?? '');
  const error = h('p', { class: 'error', role: 'alert' });
  const send = async (e) => { e.preventDefault(); try { await mark(l, { note: text.value }); closeDialog(); toast('Saved'); } catch (x) { error.textContent = x.message; } };
  show(h('form', { onsubmit: send }, h('h2', {}, `${l.who}, ${monthName(month)}`), h('label', { for: 'me-note' }, 'Note'), text, error, h('div', { class: 'buttons' }, h('button', { type: 'submit', class: 'primary' }, 'Save'), h('button', { type: 'button', onclick: closeDialog }, 'Cancel'))));
}
const tick = (l) => h('input', { type: 'checkbox', class: 'tick', checked: l.done, disabled: l.ready || (l.amount === null && !l.ticked), 'aria-label': `${l.who}, ${l.what ?? ''}: done`, onchange: attempt(async () => { try { await mark(l, { done: !l.ticked }); } catch (e) { await draw(); throw e; } }) });
const line = (l) => h('li', { class: l.done ? 'is-done' : '' }, tick(l),
  h('div', { class: 'me-who' }, h('b', {}, l.who), h('span', {}, l.what), h('small', {}, how(l)), l.note && h('p', { class: 'pre me-note' }, l.note)),
  h('b', { class: 'me-amount' }, l.amount === null ? 'No amount yet' : money(l.amount)),
  h('span', { class: `me-date ${l.done ? '' : soon(l.date)}` }, l.side === 'in' ? 'Send ' : 'Pay ', day(l.date)),
  h('div', { class: 'me-status' }, status(l)),
  h('div', { class: 'buttons' }, l.extra && can('month_extras') && h('button', { class: 'small', onclick: () => openForm('month_extras', get('month_extras', l.extra)) }, 'Edit'), h('button', { class: 'small', onclick: () => noteForm(l) }, l.note ? 'Edit note' : 'Add note')));

function block(side, title, empty) {
  const lines = list.lines.filter((l) => l.side === side);
  const gone = list.gone.filter((g) => g.side === side);
  const done = lines.filter((l) => l.done).length;
  return section(title, lines.length > 0 && h('span', { class: 'me-count' }, h('span', { class: 'meter', role: 'img', 'aria-label': `${done} of ${lines.length} done` }, h('i', { style: { width: `${(done / lines.length) * 100}%` } })), `${done} of ${lines.length} done`),
    lines.length ? h('ul', { class: 'month-end' }, lines.map(line)) : h('p', { class: 'muted' }, empty),
    gone.map((g) => h('p', { class: 'note' }, `No longer in the contracts for this month: ${g.label}${g.amount ? `, ${money(g.amount)}` : ''}${g.done ? ', already ticked as done' : ''}.${g.note ? ` Note: ${g.note}` : ''}`)));
}
function asText() {
  const part = (side, title) => { const l = list.lines.filter((x) => x.side === side); return l.length ? [`${title}: ${money(sum(l))}`, ...l.map((x) => `[${x.done ? 'x' : ' '}] ${x.who}${x.what ? `, ${x.what}` : ''}: ${x.amount === null ? 'no amount yet' : money(x.amount)}. ${how(x)}. ${x.side === 'in' ? 'Send' : 'Pay'} ${day(x.date)}${x.note ? `. Note: ${x.note}` : ''}`), ''] : []; };
  return [`Month end, ${monthName(month)}`, '', ...part('in', 'To invoice'), ...part('out', 'To pay')].join('\n');
}
async function monthPage() {
  await load();
  const of = (side) => list.lines.filter((l) => l.side === side);
  const left = (side) => of(side).filter((l) => !l.done);
  const pays = S.user.role !== 'lead';
  const blank = list.lines.filter((l) => l.amount === null);
  return [
    h('div', { class: 'head' }, h('h2', {}, `Month end, ${monthName(month)}`), h('div', { class: 'buttons' },
      h('button', { 'aria-label': 'Month before', onclick: () => { month = shiftMonth(month, -1); draw(); } }, '‹'),
      h('input', { type: 'month', value: month, 'aria-label': 'Month', onchange: (e) => { if (e.target.value) { month = e.target.value; draw(); } } }),
      h('button', { 'aria-label': 'Month after', onclick: () => { month = shiftMonth(month, 1); draw(); } }, '›'),
      add('month_extras', 'Add a line', { month, side: 'out' }), h('button', { onclick: () => copy(asText()) }, 'Copy the list'))),
    h('div', { class: 'stats' },
      stat(short(sum(of('in'))), 'to invoice'), stat(short(sum(left('in'))), `still to send, ${left('in').length} of ${of('in').length}`, left('in').length ? 'warn' : 'good'),
      pays && stat(short(sum(of('out'))), 'to pay'), pays && stat(short(sum(left('out'))), `still to pay, ${left('out').length} of ${of('out').length}`, left('out').length ? 'warn' : 'good')),
    blank.length > 0 && h('p', { class: 'note' }, `Waiting for hours, so not in the totals: ${blank.map((l) => `${l.who}${l.side === 'in' ? ` (${l.what})` : ''}`).join(', ')}.`),
    list.unset.length > 0 && h('p', { class: 'note' }, `Working this month, with no pay set: ${list.unset.join(', ')}.`),
    block('in', 'To invoice', 'Nothing to invoice for this month.'), pays && block('out', 'To pay', 'Nothing to pay for this month.'),
    can('pay_terms') && section('What each person earns', add('pay_terms', 'Add pay', { basis: 'fixed', pay_month: 'same month', start_date: `${month}-01` }),
      h('p', { class: 'muted' }, 'Only owners see this table. When pay changes, put an end date on the old one and add the new one: the months before stay right.'),
      table('pay_terms', [...rows('pay_terms')].sort((a, b) => label('people', get('people', a.person_id)).localeCompare(label('people', get('people', b.person_id))) || b.start_date.localeCompare(a.start_date)), [['Person', (t) => get('people', t.person_id)?.name], ['Amount', (t) => `${money(t.amount_cents)} ${t.basis === 'fixed' ? 'a month' : 'an hour'}`, 'num'], ['For', (t) => (t.engagement_id ? label('engagements', get('engagements', t.engagement_id)) : 'All their work')], ['From', (t) => day(t.start_date)], ['Until', (t) => day(t.end_date)], ['Paid', (t) => `${t.pay_day ? `day ${t.pay_day}` : 'last day'}${t.pay_month === 'month after' ? ', month after' : ''}`]], 'Nobody yet. Add what each person earns, fixed or by the hour.')),
  ];
}

export default {
  pages: () => [{ id: 'month-end', name: 'Month end', show: () => staff() || S.user.role === 'assistant', draw: monthPage }],
  todos() {
    if (!owner()) return [];
    const last = shiftMonth(thisMonth, -1);
    const open = monthList(last, S.data).lines.filter((l) => !l.done);
    const n = (side) => open.filter((l) => l.side === side).length;
    return open.length ? [{ date: `${thisMonth}-05`, text: `Close ${monthName(last)}`, why: [n('in') && `${n('in')} to invoice`, n('out') && `${n('out')} to pay`].filter(Boolean).join(', '), go: () => { month = last; location.hash = '#month-end'; } }] : [];
  },
  coverage: () => owner() && has('pay_terms') && [{ have: rows('pay_terms').length > 0, need: 'What each person earns', get: 'The list of what to pay each month, already worked out', go: 'month-end' }],
};
