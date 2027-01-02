// A document as a sheet of paper: the same on the hub's page, on the page a signer opens and in the signed file.
import { markdown } from '../../core/md.js';
import { longDay, utc } from './rules.js';

// Who did what and when, printed after the signatures: what someone needs to check a signature later.
function certificate(c, h) {
  const row = (k, v, cls) => h('tr', {}, h('td', {}, k), h('td', { class: cls }, v));
  const list = (...rows) => h('table', { class: 'prose' }, h('tbody', {}, rows));
  return h('section', { class: 'cert' }, h('h3', {}, 'Signature certificate'),
    list(row('Document', [c.title, c.number].filter(Boolean).join(', ')), row('Fingerprint (SHA-256)', c.sha256, 'mono'), row('Sent', `${utc(c.sent_at)}, by ${c.sent_by}`), c.done_at && row('Completed', utc(c.done_at))),
    c.parties.map((p) => h('div', { class: 'cert-party' }, h('b', {}, `${p.signed_name || p.name}${p.party && p.party !== (p.signed_name || p.name) ? `, for ${p.party}` : ''}`),
      list(row('Email', p.email), row('Link sent', utc(p.invited_at)), row('Opened', utc(p.viewed_at)), row('Signed', utc(p.signed_at)), row('Network address', p.ip || 'not recorded'), row('Device', p.agent || 'not recorded')))),
    h('p', { class: 'muted' }, `Each signer opened a private link sent to the email above, read this document and signed it by typing their name, after agreeing to sign electronically. The fingerprint is worked out from the text of the document: any change to it gives a different one.${c.keeper ? ` Record kept by ${c.keeper}.` : ''}`));
}

/* d: { title, number, status, text, signers: [{ name, by, me, signed: { name, title, at } }], blanks: { key: label }, cert }.
   blanks: only on the page a signer fills, where each {{key}} of the text becomes a place the page writes in. cert: see certificate().
   h builds the page (core/kernel.js) or text (core/server/mail.js). mark: where the logo is. */
export function paper(d, h, { mark = 'theme/mark.svg', copy } = {}) {
  const line = (t) => [h('div', { class: 'sign-line' }), h('small', {}, t)];
  const blank = (tag, props, ...kids) => { const k = tag === 'code' && /^\{\{(\w+)\}\}$/.exec(kids[0])?.[1]; return k && d.blanks[k] ? h('span', { class: 'blank', 'data-blank': k, 'data-label': d.blanks[k] }, d.blanks[k]) : h(tag, props, ...kids); };
  const signer = (s) => h('div', {}, h('b', {}, s.name || 'The other party'), s.signed
    ? [h('div', { class: 'sign-line signed' }, h('span', { class: 'signature' }, s.signed.name)), h('small', {}, 'Signed electronically'), h('p', {}, [s.signed.name, s.signed.title].filter(Boolean).join(', ')), h('p', {}, longDay(s.signed.at))]
    // me: the signer reading this page. Their block shows what they type as they type it (sign-page.js), still as a signature to come.
    : s.me ? [h('div', { class: 'sign-line signed' }, h('span', { class: 'signature', 'data-signature': 'paper' })), h('small', {}, 'Signature'), h('p', { 'data-signer': '' }, s.by), line('Date')]
      : [line('Signature'), s.by ? h('p', {}, s.by) : line('Name and title'), line('Date')]);
  return h('article', { class: 'paper' }, h('div', { class: 'paper-top' }, h('img', { src: mark, alt: '' }), h('span', {}, d.signers[0]?.name), h('span', {}, d.number), ['draft', 'cancelled'].includes(d.status) && h('b', {}, d.status.toUpperCase())),
    h('h2', {}, d.title), d.blanks ? markdown(blank, d.text.replace(/\{\{\w+\}\}/g, '`$&`'), copy) : markdown(h, d.text, copy),
    h('div', { class: 'signs' }, d.signers.map(signer)), d.cert && certificate(d.cert, h));
}
