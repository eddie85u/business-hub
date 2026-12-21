// What to invoice and what to pay for a month. The server works the list out; this page shows it, ticks it and keeps the notes.
import { monthEnd, shiftMonth } from '../../core/dates.js';
import { S, add, api, at, attempt, back, can, closeDialog, copy, day, draw, get, h, has, label, money, monthName, openForm, owner, refresh, rows, section, short, show, soon, staff, stat, table, tag, thisMonth, toast, today } from '../../core/kernel.js';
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
  if (l.person_id && l.invoice) out.push(tag(l.invoice.state === 'sent' ? `invoice ${l.invoice.number}` : 'invoice sent back', l.invoice.state === 'sent' ? 'good' : 'warn'));
  if (l.invoice?.off) out.push(tag(`their invoice says ${money(l.invoice.off)}`, 'warn'));
  if (l.person_id && !l.invoice) out.push(tag('no invoice yet'));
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
// How a line was really paid. A day here also ticks it. The local amount is typed from the bank, never worked out.
function payForm(l) {
  const field = (id, text, props, hint) => { const el = h('input', { id: `me-${id}`, ...props }); return [el, h('div', { class: 'field' }, h('label', { for: el.id }, text), el, hint)]; };
  const rate = h('small', { class: 'muted', 'aria-live': 'polite' });
  const [on, onBox] = field('on', 'Paid on', { type: 'date', max: today, value: l.paid_on ?? '' });
  const [local, localBox] = list.local ? field('local', `Amount in ${list.local}`, { type: 'number', min: 0, step: '0.01', value: l.local_cents === null ? '' : l.local_cents / 100 }, rate) : [null, null];
  const [from, fromBox] = field('from', 'Paid from', { list: 'me-accounts', maxlength: 100, placeholder: 'The account', autocomplete: 'off', value: l.paid_from ?? '' });
  const text = h('textarea', { id: 'me-note', rows: 3, maxlength: 2000 }, l.note ?? '');
  const error = h('p', { class: 'error', role: 'alert' });
  const check = () => { rate.textContent = Number(local.value) && l.amount ? `That is ${perUnit(Math.round(Number(local.value) * 100), l)}` : ''; };
  if (local) { local.addEventListener('input', check); check(); }
  const send = async (e) => {
    e.preventDefault();
    try {
      await mark(l, { done: l.ticked || Boolean(on.value), note: text.value, paid_on: on.value || null, paid_from: from.value || null, ...(local && { local_cents: local.value === '' ? null : Math.round(Number(local.value) * 100) }) });
      closeDialog(); toast('Saved');
    } catch (x) { error.textContent = x.message; }
  };
  show(h('form', { onsubmit: send }, h('h2', {}, `${l.who}, ${monthName(month)}`), h('p', { class: 'muted' }, l.amount === null ? 'No amount yet' : money(l.amount), l.what && `, ${l.what}`),
    h('div', { class: 'fields' }, onBox, localBox, fromBox, h('div', { class: 'field wide' }, h('label', { for: 'me-note' }, 'Note'), text)), h('datalist', { id: 'me-accounts' }, list.accounts.map((a) => h('option', { value: a }))), error,
    h('div', { class: 'buttons' }, h('button', { type: 'submit', class: 'primary' }, 'Save'), h('button', { type: 'button', onclick: closeDialog }, 'Cancel'))));
}
const local = (cents) => `${(cents / 100).toLocaleString('en-US', { maximumFractionDigits: 2 })} ${list.local ?? 'local'}`;
const perUnit = (cents, l) => `${(cents / l.amount).toLocaleString('en-US', { maximumFractionDigits: 2 })} ${list.local} for one ${S.currency ?? 'unit'}`;
const paidText = (l) => [l.paid_on && `Paid ${day(l.paid_on)}`, l.local_cents !== null && local(l.local_cents), l.paid_from && `from ${l.paid_from}`].filter(Boolean).join(', ');
const payee = (who) => rows('payees').find((p) => p.who.toLowerCase() === who.toLowerCase());
const tick = (l) => h('label', { class: 'tick-box' }, h('input', { type: 'checkbox', class: 'tick', checked: l.done, disabled: l.ready || (l.amount === null && !l.ticked), 'aria-label': `${l.who}, ${l.what ?? ''}: done`, onchange: attempt(async () => { try { await mark(l, { done: !l.ticked }); } catch (e) { await draw(); throw e; } }) }));
const line = (l) => h('li', { class: l.done ? 'is-done' : '' }, tick(l),
  h('div', { class: 'me-who' }, h('b', {}, l.who), h('span', {}, l.what), h('small', {}, how(l)), paidText(l) && h('small', { class: 'me-paid' }, paidText(l)), l.note && h('p', { class: 'pre me-note' }, l.note)),
  h('b', { class: 'me-amount' }, l.amount === null ? 'No amount yet' : money(l.amount)),
  h('span', { class: `me-date ${l.done ? '' : soon(l.date)}` }, l.side === 'in' ? 'Send ' : 'Pay ', day(l.date)),
  h('div', { class: 'me-status' }, status(l)),
  h('div', { class: 'buttons' }, l.person_id && owner() && h('button', { class: 'small', onclick: () => { location.hash = `month-end/${month.replace('-', '')}${l.person_id}`; } }, 'Invoice'), l.extra && can('month_extras') && h('button', { class: 'small', onclick: () => openForm('month_extras', get('month_extras', l.extra)) }, 'Edit'), l.side === 'out' ? h('button', { class: 'small', onclick: () => payForm(l) }, paidText(l) || l.note ? 'Edit payment' : 'Add payment') : h('button', { class: 'small', onclick: () => noteForm(l) }, l.note ? 'Edit note' : 'Add note')));

function block(side, title, empty) {
  const lines = list.lines.filter((l) => l.side === side);
  const gone = list.gone.filter((g) => g.side === side);
  const done = lines.filter((l) => l.done).length;
  return section(title, lines.length > 0 && h('span', { class: 'me-count' }, h('span', { class: 'meter', role: 'img', 'aria-label': `${done} of ${lines.length} done` }, h('i', { style: { width: `${(done / lines.length) * 100}%` } })), `${done} of ${lines.length} done`),
    lines.length ? h('ul', { class: 'month-end' }, lines.map(line)) : h('p', { class: 'muted' }, empty),
    gone.map((g) => h('p', { class: 'note' }, `No longer in the contracts for this month: ${g.label}${g.amount ? `, ${money(g.amount)}` : ''}${g.done ? ', already ticked as done' : ''}.${g.note ? ` Note: ${g.note}` : ''}`)));
}
function asText() {
  const part = (side, title) => { const l = list.lines.filter((x) => x.side === side); return l.length ? [`${title}: ${money(sum(l))}`, ...l.map((x) => `[${x.done ? 'x' : ' '}] ${x.who}${x.what ? `, ${x.what}` : ''}: ${x.amount === null ? 'no amount yet' : money(x.amount)}. ${how(x)}. ${x.side === 'in' ? 'Send' : 'Pay'} ${day(x.date)}${paidText(x) ? `. ${paidText(x)}` : ''}${x.note ? `. Note: ${x.note}` : ''}`), ''] : []; };
  return [`Month end, ${monthName(month)}`, '', ...part('in', 'To invoice'), ...part('out', 'To pay')].join('\n');
}
// What was paid, one row each, ready to paste in a sheet for the accountant.
function asRows() {
  const cell = (v) => { const t = String(v ?? '').replace(/\s+/g, ' ').trim(); return /^[=+@-]/.test(t) ? `'${t}` : t; };
  const of = list.lines.filter((l) => l.side === 'out' && l.done);
  return [['Paid on', 'Name', 'Legal name', 'Tax document', 'What for', `Amount, ${S.currency}`, ...(list.local ? [`Amount, ${list.local}`] : []), 'Paid from', 'Note'],
    ...of.map((l) => { const p = payee(l.who); return [l.paid_on, l.who, p?.legal_name, p?.document, l.what, (l.amount ?? 0) / 100, ...(list.local ? [l.local_cents === null ? '' : l.local_cents / 100] : []), l.paid_from, l.note]; })].map((r) => r.map(cell).join('\t')).join('\n');
}
async function monthPage() {
  await load();
  const of = (side) => list.lines.filter((l) => l.side === side);
  const left = (side) => of(side).filter((l) => !l.done);
  const pays = S.user.role !== 'lead';
  const nameless = [...new Set(of('out').filter((l) => l.done && !payee(l.who)?.document).map((l) => l.who))];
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
    can('payees') && section('Legal names for the tax report', [add('payees', 'Add a legal name'), h('button', { onclick: () => copy(asRows()) }, 'Copy payments for a sheet')],
      h('p', { class: 'muted' }, 'Only owners see this table. The name must be the same as in the list above.'),
      nameless.length > 0 && h('p', { class: 'note' }, 'Paid this month, with no legal name or document: ', nameless.map((who) => [h('button', { class: 'small', onclick: () => openForm('payees', payee(who) ?? { who }) }, who), ' '])),
      table('payees', [...rows('payees')].sort((a, b) => a.who.localeCompare(b.who)), [['Name in the list', (p) => p.who], ['Legal name', (p) => p.legal_name], ['Tax document', (p) => p.document]], 'Nobody yet.')),
    can('pay_terms') && section('What each person earns', add('pay_terms', 'Add pay', { basis: 'fixed', pay_month: 'same month', start_date: `${month}-01` }),
      h('p', { class: 'muted' }, 'Only owners see this table. When pay changes, put an end date on the old one and add the new one: the months before stay right.'),
      table('pay_terms', [...rows('pay_terms')].sort((a, b) => label('people', get('people', a.person_id)).localeCompare(label('people', get('people', b.person_id))) || b.start_date.localeCompare(a.start_date)), [['Person', (t) => get('people', t.person_id)?.name], ['Amount', (t) => `${money(t.amount_cents)} ${t.basis === 'fixed' ? 'a month' : 'an hour'}`, 'num'], ['For', (t) => (t.engagement_id ? label('engagements', get('engagements', t.engagement_id)) : 'All their work')], ['From', (t) => day(t.start_date)], ['Until', (t) => day(t.end_date)], ['Paid', (t) => `${t.pay_day ? `day ${t.pay_day}` : 'last day'}${t.pay_month === 'month after' ? ', month after' : ''}`]], 'Nobody yet. Add what each person earns, fixed or by the hour.')),
  ];
}

/* ---------- the invoice of one person ---------- */
const FIELDS = [['legal_name', 'Full legal name, as on your ID'], ['document', 'ID or tax number, with its type'], ['address', 'Address'], ['country', 'Country']];
function sheet(x, i) {
  const { from, to, lines, currency } = i.body;
  const cash = (c) => (c / 100).toLocaleString('en-US', { style: 'currency', currency });
  return h('article', { class: 'paper invoice' }, h('h2', {}, `Invoice ${i.number}`), h('p', {}, `Date: ${new Date(`${i.date}T12:00:00Z`).toLocaleDateString('en-US', { dateStyle: 'long', timeZone: 'UTC' })}`, i.official && h('br'), i.official && `Official invoice: ${i.official}`),
    h('div', { class: 'signs' }, h('div', {}, h('b', {}, 'From'), h('p', {}, from.legal_name, h('br'), from.document, h('br'), from.address, h('br'), from.country)), h('div', {}, h('b', {}, 'To'), h('p', {}, to.name, h('br'), to.tax_id, h('br'), to.address))),
    h('table', {}, h('thead', {}, h('tr', {}, h('th', {}, 'For'), h('th', { class: 'num' }, `Amount, ${currency}`))), h('tbody', {}, lines.map((l) => h('tr', {}, h('td', {}, l.what), h('td', { class: 'num' }, cash(l.amount)))), h('tr', {}, h('td', {}, h('b', {}, 'Total')), h('td', { class: 'num' }, h('b', {}, cash(i.total_cents)))))));
}
// id: 202612 for my own, 2026125 for the December of person 5.
async function invoicePage(id, home) {
  const x = await api('GET', `/api/person-invoice/${id}`);
  const mine = x.person.id === S.user.person_id;
  const i = x.invoice;
  const go = (m) => { location.hash = `${home}/${m.replace('-', '')}${mine && home === 'my-invoice' ? '' : x.person.id}`; };
  const head = [home === 'month-end' && back('month-end', 'Month end'), h('div', { class: 'head no-print' }, h('h2', {}, mine ? 'My invoice' : `Invoice of ${x.person.name}`), h('div', { class: 'buttons' },
    h('button', { 'aria-label': 'Month before', onclick: () => go(shiftMonth(x.month, -1)) }, '‹'), h('b', {}, monthName(x.month)), h('button', { 'aria-label': 'Month after', disabled: x.month >= thisMonth, onclick: () => go(shiftMonth(x.month, 1)) }, '›')))];
  const inputs = {};
  const error = h('p', { class: 'error', role: 'alert' });
  const official = h('input', { id: 'pi-official', maxlength: 60, value: i?.official ?? '' });
  const outside = () => x.needs.some((c) => c.toLowerCase() === inputs.country.value.trim().toLowerCase());
  const hint = h('p', { class: 'note' });
  const text = () => [x.to.name, x.to.tax_id, x.to.address, '', ...x.lines.map((l) => `${l.what}: ${money(l.amount)}`), `Total: ${money(x.total)} ${x.currency}`].join('\n');
  const help = h('div', {}, hint, h('button', { type: 'button', class: 'small', onclick: () => copy(text()) }, 'Copy the data for it'));
  const paint = () => { const on = outside(); help.hidden = !on; if (on) hint.textContent = `In ${inputs.country.value.trim()} the invoice that counts is the official one. Make it there with this data, then write its number here.`; };
  const box = ([k, t]) => { inputs[k] = h('input', { id: `pi-${k}`, required: true, maxlength: 200, value: x.details[k] }); return h('div', { class: 'field' }, h('label', { for: `pi-${k}` }, t), inputs[k]); };
  const send = async (e) => {
    e.preventDefault();
    try { await api('POST', '/api/person-invoice', { month: x.month, person_id: x.person.id, official: official.value, ...Object.fromEntries(FIELDS.map(([k]) => [k, inputs[k].value])) }); toast(mine ? 'Invoice sent' : 'Invoice ready'); await refresh(); } catch (y) { error.textContent = y.message; }
  };
  const form = () => {
    const f = h('form', { class: 'panel invoice-form', onsubmit: send }, h('h3', {}, 'What you are invoicing'), h('ul', {}, x.lines.map((l) => h('li', {}, l.what, ': ', h('b', {}, money(l.amount))))), h('p', {}, 'Total: ', h('b', {}, money(x.total))),
      h('div', { class: 'fields' }, FIELDS.map(box), h('div', { class: 'field wide' }, h('label', { for: 'pi-official' }, 'Number of your official invoice, if your country asks for one'), official)), help, error,
      h('div', { class: 'buttons' }, h('button', { type: 'submit', class: 'primary' }, mine ? 'Send my invoice' : 'Prepare it')));
    inputs.country.addEventListener('input', paint); paint();
    return f;
  };
  if (!i) return [head, x.stop ? h('p', { class: 'note' }, `${x.stop}.`) : [h('p', { class: 'muted' }, 'The hub fills it in. Check it and send it: your details are saved for next month.'), form()]];
  const sendBack = () => {
    const why = h('textarea', { id: 'pi-why', rows: 3, required: true, maxlength: 1000 });
    const err = h('p', { class: 'error', role: 'alert' });
    show(h('form', { onsubmit: async (e) => { e.preventDefault(); try { await api('POST', '/api/person-invoice-back', { id: i.id, comment: why.value }); closeDialog(); toast('Sent back'); await refresh(); } catch (y) { err.textContent = y.message; } } },
      h('h2', {}, 'Send it back'), h('label', { for: 'pi-why' }, 'What to change'), why, err, h('div', { class: 'buttons' }, h('button', { type: 'button', onclick: closeDialog }, 'Cancel'), h('button', { type: 'submit', class: 'primary' }, 'Send it back'))));
  };
  const returned = i.state === 'returned';
  const change = h('details', { class: 'no-print', open: returned }, h('summary', {}, 'Change it'));
  if (!x.stop) change.append(form());
  return [head, h('div', { class: 'no-print' }, returned ? h('p', { class: 'note' }, h('b', {}, 'To change: '), i.comment) : h('p', { class: 'note good' }, `Sent ${day(i.made_at.slice(0, 10))} by ${i.made_by}.`),
    h('div', { class: 'buttons' }, !returned && owner() && !mine && h('button', { onclick: sendBack }, 'Send it back'), h('button', { class: returned ? '' : 'primary', onclick: () => window.print() }, 'Print or save as PDF'))),
    (returned || !x.locked) && change, sheet(x, i)];
}

export default {
  labels: { payees: (p) => p.who },
  pages: () => [{ id: 'my-invoice', name: 'My invoice', group: 'Money', show: () => S.user.role === 'member', draw: () => invoicePage(at()[1] || (today.slice(8) > '20' ? thisMonth : shiftMonth(thisMonth, -1)).replace('-', ''), 'my-invoice') }, { id: 'month-end', name: 'Month end', group: 'Money', show: () => staff() || S.user.role === 'assistant', draw: () => (/^\d{7,}$/.test(at()[1] ?? '') ? invoicePage(at()[1], 'month-end') : monthPage()) }],
  todos() {
    if (!owner()) return [];
    const last = shiftMonth(thisMonth, -1);
    const open = monthList(last, S.data).lines.filter((l) => !l.done);
    const n = (side) => open.filter((l) => l.side === side).length;
    return open.length ? [{ date: `${thisMonth}-05`, text: `Close ${monthName(last)}`, why: [n('in') && `${n('in')} to invoice`, n('out') && `${n('out')} to pay`].filter(Boolean).join(', '), go: () => { month = last; location.hash = '#month-end'; } }] : [];
  },
  coverage: () => owner() && has('pay_terms') && [{ have: rows('pay_terms').length > 0, need: 'What each person earns', get: 'The list of what to pay each month, already worked out', go: 'month-end' }],
};
