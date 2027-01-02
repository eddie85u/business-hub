// The invoice a client in the USA receives, in English: one sheet that reads at a glance and prints to Letter.
// paper(b, h) gives <article class="bill">; h is the kernel's element builder, passed in. Styles: the end of core/base.css.
const date = (d) => new Date(`${d}T12:00:00Z`).toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric', timeZone: 'UTC' });
const count = (n) => Number(n).toLocaleString('en-US', { maximumFractionDigits: 2 });

export function paper(b, h) {
  const money = (c) => (c / 100).toLocaleString('en-US', { style: 'currency', currency: b.currency }).replace(/^-/, '\u2212');
  const paid = b.state === 'paid';
  const late = b.state === 'overdue';
  const balance = b.total_cents - b.paid_cents;
  const detailed = b.lines.some((l) => Number(l.qty) !== 1);
  const label = (text) => h('div', { class: 'bill-label' }, text);
  const fact = (name, value, cls) => value && h('div', { class: `bill-fact${cls ? ` ${cls}` : ''}` }, h('span', {}, name), h('b', {}, value));
  const sum = (name, value, cls) => h('div', { class: `bill-sum${cls ? ` ${cls}` : ''}` }, h('span', {}, name), h('span', {}, value));

  const head = h('div', { class: 'bill-head' },
    h('div', { class: 'bill-from' },
      h('div', { class: 'bill-brand' }, h('img', { src: 'theme/mark.svg', alt: '', width: 30, height: 30 }), h('span', {}, b.from.name)),
      h('div', { class: 'bill-small' },
        b.from.address && h('div', { class: 'bill-pre' }, b.from.address),
        b.from.tax_id && h('div', {}, /^[A-Z]/i.test(b.from.tax_id) ? b.from.tax_id : `Tax ID ${b.from.tax_id}`),
        b.from.email && h('div', {}, b.from.email),
        b.from.phone && h('div', {}, b.from.phone))),
    h('div', { class: 'bill-title' }, h('div', { class: 'bill-word' }, 'Invoice'), h('div', { class: 'bill-no' }, b.number)));

  const glance = h('div', { class: 'bill-glance' },
    h('div', { class: 'bill-to' }, label('Bill to'),
      h('div', { class: 'bill-who' }, b.to.name),
      b.to.address && h('div', { class: 'bill-pre' }, b.to.address),
      b.to.tax_id && h('div', {}, `Tax ID ${b.to.tax_id}`),
      b.to.email && h('div', {}, b.to.email)),
    h('div', { class: 'bill-facts' },
      fact('Service period', b.period),
      fact('Issue date', date(b.issued)),
      fact('Due date', b.due && date(b.due), late && 'is-late')),
    h('div', { class: `bill-due${paid ? ' is-paid' : late ? ' is-late' : ''}` },
      label(`${paid ? 'Total' : b.paid_cents ? 'Balance due' : 'Amount due'} (${b.currency})`),
      h('div', { class: 'bill-amount' }, money(paid ? b.total_cents : balance)),
      paid ? h('div', { class: 'bill-state' }, h('span', { class: 'bill-tag' }, 'Paid'), 'No balance due')
        : h('div', { class: 'bill-state' }, late && h('span', { class: 'bill-tag' }, 'Past due'), b.due && `Due ${date(b.due)}`)));

  const lines = h('table', { class: `bill-lines${detailed ? ' is-detailed' : ''}` },
    h('thead', {}, h('tr', {},
      h('th', { scope: 'col' }, 'Description'),
      detailed && h('th', { scope: 'col', class: 'num bill-wide' }, 'Qty'),
      detailed && h('th', { scope: 'col', class: 'num bill-wide' }, 'Unit price'),
      h('th', { scope: 'col', class: 'num' }, 'Amount'))),
    h('tbody', {}, b.lines.map((l) => h('tr', {},
      h('td', { class: 'bill-what' }, l.what, detailed && h('span', { class: 'bill-calc' }, `${count(l.qty)} × ${money(l.unit_cents)}`)),
      detailed && h('td', { class: 'num bill-wide' }, count(l.qty)),
      detailed && h('td', { class: 'num bill-wide' }, money(l.unit_cents)),
      h('td', { class: 'num' }, money(l.amount_cents))))));

  const totals = h('div', { class: 'bill-totals' },
    b.tax_cents !== 0 && sum('Subtotal', money(b.subtotal_cents)),
    b.tax_cents !== 0 && sum('Tax', money(b.tax_cents)),
    sum(`Total (${b.currency})`, money(b.total_cents), 'is-total'),
    b.paid_cents !== 0 && sum('Paid', money(-b.paid_cents)),
    b.paid_cents !== 0 && sum('Balance due', money(balance), 'is-balance'));

  const pay = !paid && b.pay && h('div', { class: 'bill-pay' },
    h('div', { class: 'bill-pay-head' },
      h('div', { class: 'bill-pay-title' }, 'Pay by ACH'),
      h('div', { class: 'bill-ref' }, h('span', {}, 'Payment reference'), h('b', {}, b.number))),
    h('div', { class: 'bill-pay-grid' },
      fact('Account name', b.pay.name),
      fact('Routing number', b.pay.routing, 'is-key'),
      fact('Account number', b.pay.account, 'is-key'),
      fact('Bank', b.pay.bank),
      fact('Bank address', b.pay.bank_address),
      fact('Account type', b.pay.type)),
    h('div', { class: 'bill-pay-note' }, `Put the invoice number, ${b.number}, in the payment reference so the payment is matched to this invoice.`));

  return h('article', { class: 'bill', 'aria-label': `Invoice ${b.number}` },
    head, glance, lines, totals, pay,
    h('div', { class: 'bill-foot' }, h('div', { class: 'bill-foot-row' }, b.note && h('div', { class: 'bill-note' }, b.note), h('div', { class: 'bill-sign' }, `${b.from.name} · Invoice ${b.number}`))));
}
