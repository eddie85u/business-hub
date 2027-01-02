// The English invoice of one legal invoice: what is missing, the words, and the paper. Opened from Invoices.
import { api, attempt, back, closeDialog, copy, day, h, owner, show, toast } from '../../core/kernel.js';
import { paper } from './paper.js';

const FIELDS = [['name', 'Name on the invoice'], ['address', 'Address'], ['tax_id', 'Tax ID (EIN), if they want it'], ['email', 'Billing email']];
async function invoicePage(id) {
  let x;
  const top = back('invoices', 'All invoices');
  try { x = await api('GET', `/api/client-invoice/${id}`); } catch (e) { return [top, h('h2', {}, 'Invoice for the client'), h('p', { class: 'note' }, `${e.message}.`)]; }
  const sheet = h('div', {});
  const state = h('div', {});
  const buttons = h('div', { class: 'buttons' });
  // The browser names the PDF after the page.
  let changed = false;
  const print = attempt(async () => { const was = document.title; document.title = `${x.bill.from.name} - Invoice ${x.bill.number}`; addEventListener('afterprint', () => { document.title = was; }, { once: true }); window.print(); });
  const list = (title, items) => items.length > 0 && [h('b', {}, title), h('ul', {}, items.map((m) => h('li', {}, m)))];
  const say = (text, tone = '') => h('div', { class: `note ${tone}` }, text);
  // What is written and not saved yet is saved first: they approve what they read, in one press only when nothing moved.
  const approve = attempt(async () => {
    if (changed) { await save(); toast('Saved. Read it again and approve it'); return; }
    x = await api('POST', '/api/client-invoice-approve', { id: Number(id), paper: x.paper }); paint(); toast('Approved');
  });
  const byHand = () => { const m = x.email; return h('details', { class: 'fold', open: !x.sent }, h('summary', {}, 'The email'), h('p', {}, h('b', {}, 'To: '), m.to || 'no billing email yet'), h('p', {}, h('b', {}, 'Subject: '), m.subject), h('p', { style: { whiteSpace: 'pre-line' } }, m.body),
    h('div', { class: 'buttons' }, m.to && h('button', { class: 'small', onclick: () => copy(m.to) }, 'Copy address'), h('button', { class: 'small', onclick: () => copy(m.subject) }, 'Copy subject'), h('button', { class: 'small', onclick: () => copy(m.body) }, 'Copy text'))); };
  // The last look: who gets it, from whom, how much and the words. Only this button sends.
  const askSend = () => {
    const subject = h('input', { id: 'ci-subject', required: true, maxlength: 200, value: x.email.subject });
    const text = h('textarea', { id: 'ci-text', required: true, rows: 12, maxlength: 5000 }, x.email.body);
    const error = h('p', { class: 'error', role: 'alert' });
    const go = h('button', { type: 'submit', class: 'primary' }, 'Send it now');
    const send = async (e) => {
      e.preventDefault(); go.disabled = true; go.textContent = 'Sending'; error.textContent = '';
      try { x = await api('POST', '/api/client-invoice-send', { id: Number(id), paper: x.paper, to: x.bill.to.email, subject: subject.value, text: text.value }); closeDialog(); paint(); toast(`Sent to ${x.bill.to.email}`); } catch (y) { error.textContent = y.message; go.disabled = false; go.textContent = 'Send it now'; }
    };
    show(h('form', { onsubmit: send }, h('h2', {}, `Send invoice ${x.bill.number}`), h('p', {}, h('b', {}, 'To: '), x.bill.to.email, h('br'), h('b', {}, 'From: '), x.from, h('br'), h('b', {}, 'With it: '), `the approved PDF, ${(x.bill.total_cents / 100).toLocaleString('en-US', { style: 'currency', currency: x.bill.currency })}`),
      h('div', { class: 'field' }, h('label', { for: 'ci-subject' }, 'Subject'), subject), h('div', { class: 'field', style: { marginTop: '12px' } }, h('label', { for: 'ci-text' }, 'Text'), text), error,
      h('div', { class: 'buttons' }, h('button', { type: 'button', onclick: closeDialog }, 'Cancel'), go)), true);
  };
  const paint = () => {
    sheet.replaceChildren(paper(x.bill, h));
    const ok = x.approved && !changed;
    buttons.replaceChildren(...(ok ? [x.pdf ? h('a', { class: 'button', href: `/api/client-invoice-pdf/${id}`, target: '_blank', rel: 'noopener' }, 'Open the PDF') : h('button', { onclick: print }, 'Save as PDF'), !x.sent && x.from && x.bill.state !== 'paid' && h('button', { class: 'primary', disabled: !x.bill.to.email, onclick: askSend }, 'Send it'), !x.sent && !x.from && h('button', { class: 'primary', onclick: attempt(async () => { x = await api('POST', '/api/client-invoice-sent', { id: Number(id) }); paint(); toast('Marked as sent'); }) }, 'I sent it')]
      : [h('button', { class: 'primary', disabled: x.missing.length > 0 && !changed, onclick: approve }, 'Approve it')]).filter(Boolean));
    state.replaceChildren(...[x.changed && say('It changed after it was approved. Read it and approve it again.'),
      ok ? say(`Approved by ${x.approved.by}, ${day(x.approved.at.slice(0, 10))}.${x.sent ? ` Sent by ${x.sent.by}, ${day(x.sent.at.slice(0, 10))}.` : ''}`, 'good') : (x.missing.length || x.check.length) ? say([list('Before you approve it', x.missing), list('Look at this', x.check)].flat().filter(Boolean)) : say('Nothing is missing. Read it once and approve it.', 'good'),
      ok && x.from && !x.bill.to.email && say('Write their billing email below to send it from here.'),
      ok && !x.from && byHand()].filter(Boolean));
  };
  const box = (key, label, value, long, hint) => h('div', { class: 'field' }, h('label', { for: `ci-${key}` }, label), long ? h('textarea', { id: `ci-${key}`, name: key, rows: 3 }, value) : h('input', { id: `ci-${key}`, name: key, value }), hint && h('small', {}, hint));
  const form = h('form', { class: 'doc-form', oninput: () => { if (!changed) { changed = true; paint(); } }, onsubmit: (e) => { e.preventDefault(); attempt(save)(); } },
    h('h3', {}, 'Who it is for'), h('p', { class: 'muted' }, 'Kept for their next invoices.'), FIELDS.map(([k, t]) => box(k, t, x.bill.to[k], k === 'address')),
    h('h3', {}, 'What it says'), h('p', { class: 'muted' }, 'Only the words change. Amounts come from the legal invoice.'), x.bill.lines.map((l, i) => box(`line-${i}`, `Line ${i + 1}`, l.what, false, x.originals[i].original && `In the legal invoice: ${x.originals[i].original}`)),
    h('div', { class: 'buttons' }, h('button', { type: 'submit' }, 'Save')));
  async function save() {
    const v = (k) => form.elements[k].value;
    x = await api('POST', '/api/client-invoice', { id: Number(id), to: Object.fromEntries(FIELDS.map(([k]) => [k, v(k)])), words: Object.fromEntries(x.originals.map((o, i) => [o.key, v(`line-${i}`)])) });
    changed = false;
    paint();
    toast('Saved');
  }
  paint();
  return [top, h('div', { class: 'head no-print' }, h('h2', {}, `Invoice ${x.bill.number} for ${x.bill.to.name}`), buttons),
    h('div', { class: 'doc' }, h('div', { class: 'no-print' }, state, form), sheet)];
}

export default {
  invoicePage: (id) => (owner() ? [invoicePage(id)] : []),
  invoiceLink: (i) => owner() && i.number && ['sent', 'paid'].includes(i.status) && [h('a', { class: 'more', href: `#invoices/${i.id}` }, 'For the client')],
};
