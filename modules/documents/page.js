// Documents: what is still to finish, what waits for a signature, what is signed. One page per document: the blanks on one side, the paper on the other.
import { S, api, ask, at, attempt, back, closeDialog, copy, day, get, h, has, owner, refresh, rows, section, show, tag, toast, today } from '../../core/kernel.js';
import { paper } from './paper.js';
import { utc } from './rules.js';

const STATUS = { draft: ['draft', 'warn'], final: ['ready to sign', ''], signed: ['signed', 'good'], cancelled: ['cancelled', ''] };
const FROM = { deal: 'from the deal', client: 'from the client', candidate: 'from the candidate', person: 'from the person', us: 'from Setup', same: 'from their other documents', signed: 'from the signed one', today: 'today', auto: 'made for you' };
const badge = (d) => tag(...STATUS[d.status]);
const who = (d) => get('clients', d.client_id)?.name ?? get('deals', d.deal_id)?.title ?? get('people', d.person_id)?.name ?? get('candidates', d.candidate_id)?.name ?? '';
const go = (id) => { closeDialog(); location.hash = `#documents/${id}`; };

function listPage() {
  const all = [...rows('documents')].reverse();
  const list = (some, empty) => (some.length ? h('div', { class: 'scroll' }, h('table', { class: 'rows' }, h('thead', {}, h('tr', {}, ['Document', 'For', 'Number', 'Status', 'Date', ''].map((t) => h('th', {}, t)))), h('tbody', {}, some.map((d) => h('tr', {}, h('td', {}, d.title), h('td', { 'data-th': 'For' }, who(d)), h('td', { 'data-th': 'Number' }, d.number ?? ''), h('td', {}, badge(d)), h('td', { 'data-th': 'Date' }, day(d.signed_on ?? d.final_on ?? d.made_on)), h('td', { class: 'end' }, h('button', { class: 'small', 'aria-label': `Open ${d.title}, ${who(d)}`, onclick: () => go(d.id) }, 'Open'))))))) : h('p', { class: 'muted' }, empty));
  const of = (status) => all.filter((d) => d.status === status);
  return [h('p', { class: 'muted' }, S.signing ? 'A draft appears here by itself when a deal is won or someone is hired. You check it and make it final. Then you send it to be signed online, or print it: nothing leaves the hub alone.' : 'A draft appears here by itself when a deal is won or someone is hired. You check it, print it and send it: nothing leaves the hub alone.'),
    section('To finish', null, list(of('draft'), 'Nothing to finish. To start one by hand, open its deal, client or candidate.')),
    section('Waiting for a signature', null, list(of('final'), 'None.')), section('Signed', null, list(of('signed'), 'None yet.')),
    of('cancelled').length > 0 && h('details', { class: 'fold' }, h('summary', {}, `Cancelled (${of('cancelled').length})`), list(of('cancelled')))];
}

// Sending it to be signed online: who signs for them, and the email of who signs for us. They sign first.
function askSend(d, id) {
  const person = get('people', d.person_id) ?? get('candidates', d.candidate_id);
  const name = h('input', { id: 'ss-name', required: true, minlength: 2, maxlength: 120, value: person?.name ?? get('deals', d.deal_id)?.contact ?? '' });
  const email = h('input', { id: 'ss-email', type: 'email', required: true, value: person?.email ?? '' });
  const ours = h('input', { id: 'ss-ours', type: 'email', required: true, value: S.settings.our_signer_email ?? '' });
  const us = S.settings.our_signer || 'who signs for us';
  show(h('form', { onsubmit: attempt(async (e) => {
    e.preventDefault();
    const out = await api('POST', `/api/sign-send/${id}`, { name: name.value, email: email.value, our_email: ours.value });
    closeDialog(); await refresh(); told(out);
  }) }, h('h2', {}, `${d.title}: send to sign`), h('p', { class: 'muted' }, `They get a private link by email, read it and sign by typing their name. They sign first and fill in their own details; then ${us} gets a link to sign for us. Everyone receives the signed copy.`),
    h('div', { class: 'fields' }, h('div', { class: 'field' }, h('label', { for: 'ss-name' }, 'Who signs for them'), name), h('div', { class: 'field' }, h('label', { for: 'ss-email' }, 'Their email'), email),
      h('div', { class: 'field' }, h('label', { for: 'ss-ours' }, `Email of ${us}`), ours)),
    h('div', { class: 'buttons' }, h('button', { type: 'submit', class: 'primary' }, 'Send'), h('button', { type: 'button', onclick: closeDialog }, 'Cancel'))));
}
// With no email connected the hub gives the link once, for a person to send: as an email ready in Gmail to read over and send, or to copy.
function told(out) {
  if (out.mailed) return toast(`Sent to ${out.to}`);
  const box = h('input', { readonly: true, value: out.link, 'aria-label': 'The link' });
  const draft = `https://mail.google.com/mail/?${new URLSearchParams({ ...(out.from ? { authuser: out.from } : {}), view: 'cm', fs: '1', to: out.to, su: out.subject, body: out.body })}`;
  return show(h('form', { method: 'dialog' }, h('h2', {}, `Send this link to ${out.name}`), h('p', { class: 'muted' }, `The email to ${out.to} is ready for you to read over and send from your Gmail, or to copy and send from anywhere. The link shows only this once, it is only for them, and whoever opens it can sign.`), box,
    h('div', { class: 'buttons' }, h('a', { class: 'button primary', href: draft, target: '_blank', rel: 'noopener' }, 'Open the email in Gmail'), h('button', { type: 'button', onclick: () => copy(`To: ${out.to}\nSubject: ${out.subject}\n\n${out.body}`) }, 'Copy the email'), h('button', {}, 'Close'))));
}
// Where the signing stands: each signer in order, and what they did last.
function track(g) {
  const step = (p, i) => (p.signed_at ? [tag('signed', 'good'), ` ${utc(p.signed_at)}`] : p.viewed_at ? [tag('opened', 'warn'), ` ${utc(p.viewed_at)}, not signed yet`] : p.invited_at ? [tag('link sent'), ` ${utc(p.invited_at)}, not opened yet`] : [tag('waits', 'none'), ` until ${g.parties[i - 1]?.name} signs`]);
  return h('div', { class: 'sign-track' }, h('p', { class: 'muted' }, `Sent to sign by ${g.sent_by}, ${day(g.sent_at.slice(0, 10))}.${g.status === 'open' ? ` The link works until ${day(g.expires_at.slice(0, 10))}.` : ''}`),
    g.expired && h('p', { class: 'note' }, 'The link ran out. Send a new one.'),
    h('ol', {}, g.parties.map((p, i) => h('li', {}, h('b', {}, p.name), h('span', { class: 'muted' }, `${p.party && p.party !== p.name ? `, ${p.party}` : ''} · ${p.email}`), h('div', {}, step(p, i))))));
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
  const g = d.signing && d.signing.status !== 'withdrawn' ? d.signing : null;
  const out = g?.status === 'open';
  const next = out && g.parties.find((p) => !p.signed_at);
  const steps = () => ({
    draft: [to('final', 'Make it final', { class: 'primary', disabled: d.missing.length > 0 }), print('Print the draft'), to('cancelled', 'Cancel it')],
    final: out ? [h('button', { class: 'primary', onclick: attempt(async () => { told(await api('POST', `/api/sign-again/${id}`, {})); await refresh(); }) }, `New link for ${next?.name ?? 'the signer'}`), print('Print or save as PDF'), h('button', { class: 'danger', onclick: attempt(async () => { if (await ask('Withdraw it from signing?', 'The links stop working. What was signed so far is kept in the trail, and you can send it again.')) { await api('POST', `/api/sign-withdraw/${id}`, {}); await refresh(); } }) }, 'Withdraw')]
      : [S.signing && h('button', { class: 'primary', onclick: () => askSend(d, id) }, 'Send to sign'), print('Print or save as PDF', !S.signing), h('button', { onclick: () => askSigned(d, save) }, S.signing ? 'It was signed on paper' : 'It is signed'), to('draft', 'Back to draft'), to('cancelled', 'Cancel it')],
    signed: [print('Print or save as PDF'), g?.status === 'signed' && g.file && h('a', { class: 'button', href: `/api/sign-file/${id}`, target: '_blank', rel: 'noopener' }, 'Open the signed file'), d.link && h('a', { href: d.link, target: '_blank', rel: 'noopener' }, 'Open the signed copy')],
    cancelled: [to('draft', 'Use it again')],
  })[d.status];
  const paint = () => {
    sheet.replaceChildren(paper({ ...d, cert: g?.cert }, h, { copy }));
    state.replaceChildren(h('div', {}, d.status === 'draft' && h('p', { class: `note ${d.missing.length ? '' : 'good'}` }, d.missing.length ? `Still missing: ${d.missing.join(', ')}.` : 'Nothing is missing. Read it once, then make it final.'), g && track(g), h('div', { class: 'buttons' }, steps())));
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
