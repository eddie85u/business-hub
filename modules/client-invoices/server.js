// The invoice a client reads, in English and with our look. The legal one is made in the billing system; this is its commercial copy.
// Same number, dates and amounts, always taken from there: here a person only writes words. Owners only, since it carries the bank account.
import { payer } from '../../core/names.js';
import { access, fileName, login, pdf, send } from './mail.js';
import { einOf, email, fixed, linesOf, monthWords, reuse, routingOk, seatsIn } from './rules.js';

const TO = [['name', 'Name', 200], ['address', 'Address', 400], ['tax_id', 'Tax ID', 60], ['email', 'Billing email', 200]];
const all = async (ctx, q, ...a) => (await ctx.db.prepare(q).bind(...a).all()).results;
const first = (ctx, q, ...a) => ctx.db.prepare(q).bind(...a).first();
const seatsOf = async (ctx, client_id) => { if (!ctx.reg.entities.engagements) return []; const clients = await ctx.read('clients'); return (await ctx.read('engagements')).filter((s) => payer(clients, s.client_id) === client_id); };

async function look(ctx, id) {
  if (ctx.user.role !== 'owner') throw new ctx.Refused(403, 'Owners only');
  const one = await first(ctx, 'SELECT * FROM invoices WHERE id = ?', Number.isSafeInteger(Number(id)) ? Number(id) : 0);
  if (!one) throw new ctx.Refused(404, 'Not found');
  if (!one.number) throw new ctx.Refused(409, 'Make the legal invoice first. Its number and amounts go on this one');
  if (!['sent', 'paid'].includes(one.status)) throw new ctx.Refused(409, `This invoice is ${one.status} in the billing system, so there is nothing to send yet`);
  // Typed by hand, one invoice can be several rows: one for each seat.
  const rows = one.source ? [one] : await all(ctx, "SELECT * FROM invoices WHERE number = ?1 AND client_id = ?2 AND source IS NULL AND status IN ('sent', 'paid') ORDER BY id", one.number, one.client_id);
  const s = await ctx.settings();
  const client = await first(ctx, 'SELECT * FROM clients WHERE id = ?', one.client_id);
  const kept = await first(ctx, 'SELECT * FROM client_billing WHERE client_id = ?', one.client_id);
  const mine = await first(ctx, 'SELECT * FROM invoice_words WHERE client_id = ?1 AND number = ?2', one.client_id, one.number);
  const detail = JSON.parse((await first(ctx, 'SELECT body FROM invoice_details WHERE invoice_id = ?', one.id))?.body ?? 'null');
  if (one.source && !detail) throw new ctx.Refused(409, 'Its lines have not been read yet. Press Sync now in Setup and come back');
  const seats = await seatsOf(ctx, one.client_id);
  const words = JSON.parse(mine?.words ?? '{}');
  // missing: it cannot be approved like this. check: something to look at first.
  const missing = [];
  const check = [];
  let doc;
  if (detail) {
    doc = linesOf(detail);
    if (!doc.ok) throw new ctx.Refused(409, 'Its lines do not add up to its total, so we do not show it. It may have a withholding or a discount: look at it in the billing system');
    const before = (await all(ctx, 'SELECT w.words, i.period FROM invoice_words w JOIN invoices i ON i.client_id = w.client_id AND i.number = w.number WHERE w.client_id = ?1 AND w.number <> ?2 AND i.period <= ?3 ORDER BY i.issue_date DESC LIMIT 12', one.client_id, one.number, one.period)).map((r) => ({ period: r.period, words: JSON.parse(r.words) }));
    const open = seatsIn(seats, one.period);
    for (const l of doc.lines) {
      const old = before.map((r) => r.words[l.key] && reuse(r.words[l.key], r.period, one.period)).find(Boolean);
      l.what = words[l.key] ?? old ?? (doc.lines.length === 1 && open.length === 1 ? open[0].role : l.original);
    }
    if (detail.credited) check.push(`A credit note took ${detail.credited} ${detail.currency} off this invoice in the billing system. This copy shows the invoice whole: send the credit note with it`);
    if (!mine) missing.push('Read the words of each line and save them once');
    if (new Set(doc.lines.map((l) => l.what)).size < doc.lines.length) check.push('Two lines say the same. Add the project or the person, so the client can tell them apart');
  } else {
    const lines = rows.map((r) => ({ key: `row:${r.id}`, original: '', qty: 1, unit_cents: r.amount_cents, amount_cents: r.amount_cents, what: words[`row:${r.id}`] ?? `${seats.find((x) => x.id === r.engagement_id)?.role ?? 'Accounting services'}${r.period === one.period ? '' : `, ${monthWords(r.period)}`}` }));
    const total = lines.reduce((t, l) => t + l.amount_cents, 0);
    doc = { lines, subtotal_cents: total, tax_cents: 0, total_cents: total };
    check.push('It was typed by hand in the hub: compare its total with the legal invoice');
  }
  const currency = detail?.currency ?? s.currency ?? 'USD';
  const to = Object.fromEntries(TO.map(([k]) => [k, kept?.[k] || detail?.client?.[k] || (k === 'name' ? client.legal_name || client.name : '')]));
  if (currency === 'USD') to.tax_id = einOf(to.tax_id);
  if (!to.address) missing.push(`The address of ${client.name}`);
  const paid = rows.every((r) => r.status === 'paid');
  const got = paid ? doc.total_cents : detail ? Math.round((detail.paid ?? 0) * 100) : (await first(ctx, "SELECT COALESCE(SUM(amount_cents), 0) AS n FROM payments WHERE direction = 'in' AND invoice_id IN (SELECT value FROM json_each(?))", JSON.stringify(rows.map((r) => r.id)))).n;
  const due = rows.map((r) => r.due_date).filter(Boolean).sort()[0] ?? null;
  // A wrong account number is worse than none, so a routing number that cannot exist is never printed.
  const ach = Boolean(s.ach_name && s.ach_bank && s.ach_account && routingOk(s.ach_routing));
  if (!paid && currency !== 'USD') check.push('ACH only moves US dollars, so this one shows no bank details');
  else if (!paid && !ach) missing.push(s.ach_routing && !routingOk(s.ach_routing) ? 'The ACH routing number in Setup is not a real one: check its nine digits' : 'Our ACH details, in Setup, Settings: the name on the account exactly as the bank has it, bank, routing and account number');
  const us = s.our_legal_name || s.portal_name || '';
  const bill = {
    number: one.number, period: monthWords(one.period), issued: rows[0].issue_date ?? `${one.period}-01`, due, state: paid ? 'paid' : due && due < ctx.today ? 'overdue' : 'open', currency,
    from: { name: us, tax_id: s.our_tax_id || '', address: s.our_address || '', email: s.portal_email || '', phone: s.our_phone || '' }, to,
    lines: doc.lines.map(({ original, ...l }) => l), subtotal_cents: doc.subtotal_cents, tax_cents: doc.tax_cents, total_cents: doc.total_cents, paid_cents: Math.min(got, doc.total_cents),
    pay: !paid && ach && currency === 'USD' ? { name: s.ach_name, bank: s.ach_bank, bank_address: s.ach_bank_address || '', routing: s.ach_routing.replace(/\D/g, ''), account: s.ach_account, type: s.ach_type || '' } : null,
    note: `Commercial copy in English of electronic invoice ${one.number}, issued${s.invoice_issued_in ? ` in ${s.invoice_issued_in}` : ''} by ${us}.`,
  };
  // Paid after it was approved: its bank block is gone, and that is no reason to approve it again.
  const same = mine?.approved && (fixed(bill) === mine.approved || (paid && fixed(bill) === JSON.stringify({ ...JSON.parse(mine.approved), pay: null })));
  return {
    client_id: one.client_id, missing, check, bill, paper: fixed(bill), changed: Boolean(mine?.approved && !same),
    approved: same ? { by: mine.approved_by, at: mine.approved_at } : null, sent: same && mine.sent_at ? { by: mine.sent_by, at: mine.sent_at } : null,
    email: email(bill, ctx.user.name, (c) => `${(c / 100).toLocaleString('en-US', { style: 'currency', currency })} ${currency}`), originals: doc.lines.map(({ key, original }) => ({ key, original })),
    // What this hub can do by itself: make the file, and send it from this address.
    pdf: Boolean(ctx.env.BROWSER), from: (ctx.env.BROWSER && login(ctx.env)?.from) || null,
  };
}
async function save(ctx, body) {
  const x = await look(ctx, body?.id);
  const clean = (v, label, max) => { const t = typeof v === 'string' ? v.trim() : ''; if (t.length > max) throw new ctx.Refused(400, `${label} is too long`); return t; };
  const to = TO.map(([k, label, max]) => clean(body.to?.[k], label, max));
  if (!to[0]) throw new ctx.Refused(400, 'Name is needed');
  const words = {};
  for (const { key } of x.originals) { words[key] = clean(body.words?.[key], 'A line', 300); if (!words[key]) throw new ctx.Refused(400, 'Every line needs its words'); }
  const { at, author } = ctx.stamp();
  await ctx.db.batch([
    ctx.db.prepare('INSERT INTO client_billing (client_id, name, address, tax_id, email) VALUES (?1, ?2, ?3, ?4, ?5) ON CONFLICT (client_id) DO UPDATE SET name = ?2, address = ?3, tax_id = ?4, email = ?5').bind(x.client_id, ...to),
    ctx.db.prepare('INSERT INTO invoice_words (client_id, number, words, by_name, at) VALUES (?1, ?2, ?3, ?4, ?5) ON CONFLICT (client_id, number) DO UPDATE SET words = ?3, by_name = ?4, at = ?5').bind(x.client_id, x.bill.number, JSON.stringify(words), author, at)]);
  await ctx.audit('change', 'invoice_words', null, null, { client_id: x.client_id, number: x.bill.number, words });
  return look(ctx, body.id);
}

// An owner read it and says it can go. paper: what they had in front of them, so nobody approves something else.
async function approve(ctx, body) {
  const x = await look(ctx, body?.id);
  if (x.missing.length) throw new ctx.Refused(409, `Still missing: ${x.missing[0]}`);
  if (body.paper !== x.paper) throw new ctx.Refused(409, 'It changed while you were reading it. Open it again');
  const { at, author } = ctx.stamp();
  await ctx.db.prepare(`INSERT INTO invoice_words (client_id, number, words, by_name, at, approved, approved_by, approved_at) VALUES (?1, ?2, '{}', ?3, ?4, ?5, ?3, ?4)
    ON CONFLICT (client_id, number) DO UPDATE SET approved = ?5, approved_by = ?3, approved_at = ?4, sent_by = NULL, sent_at = NULL`).bind(x.client_id, x.bill.number, author, at, x.paper).run();
  await ctx.audit('approve', 'invoice_words', null, null, { client_id: x.client_id, number: x.bill.number, total_cents: x.bill.total_cents });
  return look(ctx, body.id);
}
async function sent(ctx, body) {
  const x = await look(ctx, body?.id);
  if (!x.approved) throw new ctx.Refused(409, 'Approve it first');
  const { at, author } = ctx.stamp();
  await ctx.db.prepare('UPDATE invoice_words SET sent_by = ?3, sent_at = ?4 WHERE client_id = ?1 AND number = ?2').bind(x.client_id, x.bill.number, author, at).run();
  await ctx.audit('send', 'invoice_words', null, null, { client_id: x.client_id, number: x.bill.number });
  return look(ctx, body.id);
}

// Our own wording reaches the person; what failed inside goes to the log.
const friendly = (ctx) => (e) => { if (!e.friendly) throw e; console.error(e.message); throw new ctx.Refused(502, e.friendly); };
async function file(ctx, _body, id) {
  const x = await look(ctx, id);
  if (!x.approved) throw new ctx.Refused(409, 'Approve it first');
  if (!x.pdf) throw new ctx.Refused(409, 'This hub cannot make the file yet. Print the page instead');
  return new Response(await pdf(ctx.env, x.bill).catch(friendly(ctx)), { headers: { 'Content-Type': 'application/pdf', 'Content-Disposition': `inline; filename="${fileName(x.bill)}"` } });
}
// Sends the approved invoice, once. It goes to the billing email saved for the client, never to an address that came with the request.
async function mail(ctx, body) {
  const x = await look(ctx, body?.id);
  if (!x.from) throw new ctx.Refused(409, 'The email that sends the invoices is not connected yet');
  if (!x.approved) throw new ctx.Refused(409, 'Approve it first');
  if (body.paper !== x.paper || body.to !== x.bill.to.email) throw new ctx.Refused(409, 'It changed while you were reading it. Open it again');
  if (x.bill.state === 'paid') throw new ctx.Refused(409, 'It is already paid');
  if (x.sent) throw new ctx.Refused(409, `It was already sent by ${x.sent.by}`);
  if (!/^[^\s@,;<>]+@[^\s@,;<>]+\.[^\s@,;<>]+$/.test(x.bill.to.email)) throw new ctx.Refused(400, 'The billing email of this client is not a valid one');
  const [subject, text] = [['subject', 200], ['text', 5000]].map(([k, max]) => { const t = typeof body[k] === 'string' ? body[k].trim() : ''; if (!t || t.length > max) throw new ctx.Refused(400, `Check the ${k} of the email`); return t; });
  const http = ctx.env.FETCH ?? ((...a) => fetch(...a));
  const [document, token] = await Promise.all([pdf(ctx.env, x.bill), access(ctx.env, http)]).catch(friendly(ctx));
  // Taken before it goes out, so two presses, or two people, never send it twice.
  const { at, author } = ctx.stamp();
  const mine = await ctx.db.prepare('UPDATE invoice_words SET sent_by = ?3, sent_at = ?4 WHERE client_id = ?1 AND number = ?2 AND sent_at IS NULL AND approved IS NOT NULL RETURNING number').bind(x.client_id, x.bill.number, author, at).all();
  if (!mine.results.length) throw new ctx.Refused(409, 'Someone just sent it');
  const done = await send(http, token, { from: x.from, to: x.bill.to.email, subject, body: text, name: fileName(x.bill), file: document });
  await ctx.audit(done.ok ? 'send' : 'send failed', 'invoice_words', null, null, { client_id: x.client_id, number: x.bill.number, to: x.bill.to.email, from: x.from, subject });
  if (!done.ok) {
    console.error('gmail send', done.status ?? 'no answer');
    // Nobody knows if it left: it stays as sent, because a second copy is worse than looking once.
    if (!done.sure) throw new ctx.Refused(502, `Gmail did not answer, so we cannot tell if it went out. Look in Sent of ${x.from} before sending it by hand`);
    await ctx.db.prepare('UPDATE invoice_words SET sent_by = NULL, sent_at = NULL WHERE client_id = ?1 AND number = ?2 AND sent_at = ?3').bind(x.client_id, x.bill.number, at).run();
    throw new ctx.Refused(502, 'Gmail refused to send it. Nothing went out');
  }
  return look(ctx, body.id);
}

export default {
  name: 'client-invoices',
  title: 'Invoices for clients',
  adds: 'An English invoice with your look and your ACH details, made from the legal one of your billing system.',
  needs: ['financials'],
  settings: [
    ['our_phone', 'text', 'Invoices for clients: our phone', { default: '' }],
    ['invoice_issued_in', 'text', 'Invoices for clients: the country where the legal invoice is issued', { default: '' }],
    ['ach_name', 'text', 'ACH: name on the account, as the bank has it', { default: '' }], ['ach_bank', 'text', 'ACH: bank', { default: '' }], ['ach_bank_address', 'text', 'ACH: address of the bank', { default: '' }],
    ['ach_routing', 'text', 'ACH: routing number, nine digits', { default: '' }], ['ach_account', 'text', 'ACH: account number', { default: '' }], ['ach_type', 'text', 'ACH: checking or savings', { default: '' }]],
  // After each page of invoices of a sync (financials, `receive`). The first statement also clears what a voided invoice left, since its id can be used again.
  async billed(ctx, source, list) {
    const rows = list.filter((x) => x.detail).map((x) => ({ id: x.external_id, body: JSON.stringify({ ...x.detail, currency: x.currency, total: x.amount + (x.credited ?? 0), credited: x.credited }) }));
    await ctx.db.batch([ctx.db.prepare('DELETE FROM invoice_details WHERE invoice_id NOT IN (SELECT id FROM invoices)'),
      ctx.db.prepare("INSERT OR REPLACE INTO invoice_details (invoice_id, body) SELECT i.id, json_extract(j.value, '$.body') FROM json_each(?1) j JOIN invoices i ON i.source = ?2 AND i.external_id = json_extract(j.value, '$.id')").bind(JSON.stringify(rows), source)]);
  },
  gone: (ctx, entity, id) => (entity === 'invoices' ? [ctx.db.prepare('DELETE FROM invoice_details WHERE invoice_id = ?').bind(id)]
    : entity === 'clients' ? ['client_billing', 'invoice_words'].map((t) => ctx.db.prepare(`DELETE FROM ${t} WHERE client_id = ?`).bind(id)) : []),
  routes: { 'GET client-invoice': (ctx, _body, id) => look(ctx, id), 'POST client-invoice': save, 'POST client-invoice-approve': approve, 'POST client-invoice-sent': sent, 'GET client-invoice-pdf': file, 'POST client-invoice-send': mail },
};
