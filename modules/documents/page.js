// Documents: what is still to finish, what waits for a signature, what is signed. One page per document: the blanks on one side, the paper on the other.
import { markdown } from '../../core/md.js';
import { S, api, at, attempt, back, closeDialog, copy, day, get, h, has, owner, refresh, rows, section, show, tag, toast, today } from '../../core/kernel.js';

const STATUS = { draft: ['draft', 'warn'], final: ['ready to sign', ''], signed: ['signed', 'good'], cancelled: ['cancelled', ''] };
const FROM = { deal: 'from the deal', client: 'from the client', candidate: 'from the candidate', person: 'from the person', us: 'from Setup', same: 'from their other documents', signed: 'from the signed one', today: 'today', auto: 'made for you' };
const badge = (d) => tag(...STATUS[d.status]);
const who = (d) => get('clients', d.client_id)?.name ?? get('deals', d.deal_id)?.title ?? get('people', d.person_id)?.name ?? get('candidates', d.candidate_id)?.name ?? '';
const go = (id) => { closeDialog(); location.hash = `#documents/${id}`; };

function listPage() {
  const all = [...rows('documents')].reverse();
  const list = (some, empty) => (some.length ? h('div', { class: 'scroll' }, h('table', { class: 'rows' }, h('thead', {}, h('tr', {}, ['Document', 'For', 'Number', 'Status', 'Date', ''].map((t) => h('th', {}, t)))), h('tbody', {}, some.map((d) => h('tr', {}, h('td', {}, d.title), h('td', { 'data-th': 'For' }, who(d)), h('td', { 'data-th': 'Number' }, d.number ?? ''), h('td', {}, badge(d)), h('td', { 'data-th': 'Date' }, day(d.signed_on ?? d.final_on ?? d.made_on)), h('td', { class: 'end' }, h('button', { class: 'small', 'aria-label': `Open ${d.title}, ${who(d)}`, onclick: () => go(d.id) }, 'Open'))))))) : h('p', { class: 'muted' }, empty));
  const of = (status) => all.filter((d) => d.status === status);
  return [h('p', { class: 'muted' }, 'A draft appears here by itself when a deal is won or someone is hired. You check it, print it and send it: nothing leaves the hub alone.'),
    section('To finish', null, list(of('draft'), 'Nothing to finish. To start one by hand, open its deal, client or candidate.')),
    section('Waiting for a signature', null, list(of('final'), 'None.')), section('Signed', null, list(of('signed'), 'None yet.')),
    of('cancelled').length > 0 && h('details', { class: 'fold' }, h('summary', {}, `Cancelled (${of('cancelled').length})`), list(of('cancelled')))];
}

function paper(d) {
  const line = (t) => [h('div', { class: 'sign-line' }), h('small', {}, t)];
  return h('article', { class: 'paper' }, h('div', { class: 'paper-top' }, h('img', { src: 'theme/mark.svg', alt: '' }), h('span', {}, d.signers[0]?.name), h('span', {}, d.number), ['draft', 'cancelled'].includes(d.status) && h('b', {}, d.status.toUpperCase())),
    h('h2', {}, d.title), markdown(h, d.text, copy),
    h('div', { class: 'signs' }, d.signers.map((s) => h('div', {}, h('b', {}, s.name || 'The other party'), line('Signature'), s.by ? h('p', {}, s.by) : line('Name and title'), line('Date')))));
}
function askSigned(d, save) {
  const on = h('input', { id: 'sg-on', type: 'date', required: true, max: today, value: today });
  const link = h('input', { id: 'sg-link', type: 'url', placeholder: 'https://' });
  show(h('form', { onsubmit: (e) => { e.preventDefault(); closeDialog(); save({ status: 'signed', signed_on: on.value, link: link.value })(); } }, h('h2', {}, `${d.title}: signed by both`), h('p', { class: 'muted' }, 'After this it stays as it is.'),
    h('div', { class: 'fields' }, h('div', { class: 'field' }, h('label', { for: 'sg-on' }, 'Day of the last signature'), on), h('div', { class: 'field' }, h('label', { for: 'sg-link' }, 'Link to the signed copy (if you have one)'), link)),
    h('div', { class: 'buttons' }, h('button', { type: 'submit', class: 'primary' }, 'Save'), h('button', { type: 'button', onclick: closeDialog }, 'Cancel'))));
}
async function onePage(id) {
  let d = await api('GET', `/api/document/${id}`);
  const save = (body) => attempt(async () => { await api('POST', `/api/document/${id}`, body); await refresh(); });
  const sheet = h('div', {});
  const state = h('div', {});
  const notes = {};
  const print = (text, main) => h('button', { class: main ? 'primary' : '', onclick: () => window.print() }, text);
  const to = (status, text, more = {}) => h('button', { ...more, onclick: save({ status }) }, text);
  const steps = () => ({
    draft: [to('final', 'Make it final', { class: 'primary', disabled: d.missing.length > 0 }), print('Print the draft'), to('cancelled', 'Cancel it')],
    final: [print('Print or save as PDF', true), h('button', { onclick: () => askSigned(d, save) }, 'It is signed'), to('draft', 'Back to draft'), to('cancelled', 'Cancel it')],
    signed: [print('Print or save as PDF'), d.link && h('a', { href: d.link, target: '_blank', rel: 'noopener' }, 'Open the signed copy')],
    cancelled: [to('draft', 'Use it again')],
  })[d.status];
  const paint = () => {
    sheet.replaceChildren(paper(d));
    state.replaceChildren(h('div', {}, d.status === 'draft' && h('p', { class: `note ${d.missing.length ? '' : 'good'}` }, d.missing.length ? `Still missing: ${d.missing.join(', ')}.` : 'Nothing is missing. Read it once, then make it final.'), h('div', { class: 'buttons' }, steps())));
    for (const f of d.fields) if (notes[f.key]) notes[f.key].textContent = f.source === 'typed' ? 'written here' : f.source ? FROM[f.source] ?? '' : f.theirs ? 'empty: they write it when they sign' : f.optional ? 'left out when empty' : 'missing';
  };
  const field = (f) => {
    const p = { id: `doc-${f.key}`, onchange: attempt(async () => { d = await api('POST', `/api/document/${id}`, { values: { [f.key]: el.value } }); if (!el.value) el.value = d.fields.find((x) => x.key === f.key).value; paint(); }) };
    const el = f.long ? h('textarea', { ...p, rows: 4 }, f.value) : h('input', { ...p, type: f.date ? 'date' : 'text', value: f.value });
    notes[f.key] = h('small', {});
    return h('div', { class: 'field' }, h('label', { for: p.id }, f.label), el, notes[f.key]);
  };
  const form = d.status === 'draft' && h('div', { class: 'doc-form' }, h('p', { class: 'muted' }, 'Filled in from the hub. What you write here wins, only in this document, and saves by itself. Empty it to go back.'), d.fields.map(field));
  paint();
  return [back('documents', 'All documents'), h('div', { class: 'head no-print' }, h('h2', {}, `${d.title}${d.for ? `: ${d.for}` : ''} `, badge(d))),
    d.note && d.status !== 'signed' && h('p', { class: 'note no-print' }, d.note),
    h('div', { class: 'doc' }, h('div', { class: 'no-print' }, state, form), sheet)];
}

// The documents of a deal, client, candidate or person, and a button for each one they don't have yet.
function papers(links) {
  if (!has('documents')) return [];
  const ids = Object.entries(links).filter(([, v]) => v);
  const mine = rows('documents').filter((d) => d.status !== 'cancelled' && ids.some(([k, v]) => d[k] === v));
  const kind = links.deal_id || links.client_id ? 'client' : 'person';
  const lacking = S.templates.filter((t) => t.for.includes(kind) && !mine.some((d) => d.template === t.name && (t.once || !links.deal_id || d.deal_id === links.deal_id)));
  const make = (t) => attempt(async () => { const { id } = await api('POST', '/api/document', { template: t.name, ...Object.fromEntries(ids) }); await refresh(); toast(`${t.title}: draft ready`); go(id); });
  return (mine.length > 0 || lacking.length > 0) && [h('div', { class: 'buttons papers' }, h('span', { class: 'muted' }, 'Documents:'), mine.map((d) => h('button', { class: 'small', onclick: () => go(d.id) }, `${d.title} `, badge(d))), lacking.map((t) => h('button', { class: 'small', onclick: make(t) }, `Prepare: ${t.title}`)))];
}

export default {
  labels: { documents: (d) => `${d.title}, ${who(d)}` },
  pages: () => [{ id: 'documents', name: 'Documents', group: 'Clients', show: () => owner(), draw: () => (Number(at()[1]) ? onePage(Number(at()[1])) : listPage()) }],
  papers,
  todos: () => rows('documents').filter((d) => ['draft', 'final'].includes(d.status)).map((d) => ({ date: d.final_on ?? d.made_on, text: `${d.status === 'draft' ? 'Finish' : 'Get signed'}: ${d.title}, ${who(d)}`, why: d.status === 'draft' ? 'Prepared for you. Check it and make it final' : 'Waiting for the signatures', go: () => go(d.id) })),
  coverage: () => owner() && [{ have: Boolean(S.settings.our_legal_name && S.settings.our_signer), need: 'Your company name and who signs', get: 'NDAs and agreements ready to sign when you win a deal', go: 'setup' }],
};
