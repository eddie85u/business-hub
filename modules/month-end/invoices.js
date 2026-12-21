// The invoice or receipt each person sends for their month: the hub fills it in, they check it and send it.
// A person sees and sends only their own. Owners see all, and can prepare one for somebody. Nobody else.
import { monthList } from './rules.js';

const KEPT = ['legal_name', 'document', 'address', 'country'];
const total = (lines) => lines.reduce((t, l) => t + (l.amount ?? 0), 0);
const same = (a, b) => (a ?? '').trim().toLowerCase() === (b ?? '').trim().toLowerCase();
const nameOf = (month) => new Date(`${month}-15T12:00:00Z`).toLocaleDateString('en-US', { month: 'long', year: 'numeric', timeZone: 'UTC' });

// What a person earns in a month, in lines that name no client: the paper is theirs, and it travels.
export function linesOf(all, d, person) {
  const mine = (l) => {
    if (l.side !== 'out') return false;
    const [kind, id] = l.key.split(':');
    if (kind === 'extra') return same(l.who, person.name);
    return (kind === 'pay' ? d.pay_terms : d.plan_items)?.some((x) => x.id === Number(id) && x.person_id === person.id);
  };
  return all.lines.filter(mine);
}
const words = (l, d, month) => {
  if (l.extra) return l.what || 'Extra';
  const term = l.key.startsWith('pay:') && d.pay_terms.find((t) => t.id === Number(l.key.slice(4)));
  const role = term && d.engagements?.find((e) => e.id === term.engagement_id)?.role;
  return `${role || 'Professional services'}, ${nameOf(month)}${l.how.hours ? `, ${l.how.hours} hours` : ''}`;
};

export const routes = (gather) => {
  // 202612 is my own December; 2026125 is the December of person 5, for an owner.
  async function look(ctx, id) {
    const [, y, m, who] = /^(\d{4})(0[1-9]|1[0-2])(\d*)$/.exec(String(id ?? '')) ?? [];
    if (!y) throw new ctx.Refused(400, 'Pick a month');
    const own = !who || Number(who) === ctx.user.person_id;
    if (!own && ctx.user.role !== 'owner') throw new ctx.Refused(403, 'Only your own invoice');
    if (!['owner', 'member'].includes(ctx.user.role)) throw new ctx.Refused(403, 'Not allowed');
    const person_id = who ? Number(who) : ctx.user.person_id;
    if (!person_id) throw new ctx.Refused(403, 'Your login is not linked to a person yet. Ask an owner');
    const month = `${y}-${m}`;
    if (month > ctx.today.slice(0, 7)) throw new ctx.Refused(400, 'That month has not started');
    const d = await gather(ctx, month);
    const person = d.people.find((p) => p.id === person_id);
    if (!person) throw new ctx.Refused(404, 'Not found');
    const lines = linesOf(monthList(month, d), d, person);
    const payee = d.payees.find((p) => p.person_id === person_id) ?? d.payees.find((p) => !p.person_id && same(p.who, person.name)) ?? null;
    const sent = d.person_invoices.filter((i) => i.person_id === person_id);
    return { month, person, lines, d, payee, invoice: sent.find((i) => i.month === month) ?? null, next: String(Math.max(0, ...sent.map((i) => Number(i.number) || 0)) + 1).padStart(3, '0') };
  }
  // Why it cannot be sent yet, in words, or null.
  const stop = ({ lines }) => {
    if (!lines.length) return 'There is no pay set for this month yet. Ask an owner';
    if (lines.some((l) => l.waiting > 0)) return 'Some hours of this month are not approved yet. The amount is final after that';
    return lines.some((l) => l.amount === null) ? 'There are no hours for this month yet' : null;
  };
  async function shape(ctx, x) {
    const s = await ctx.settings();
    const needs = (s.official_invoice_countries ?? '').split(',').map((c) => c.trim()).filter(Boolean);
    return {
      month: x.month, person: { id: x.person.id, name: x.person.name }, currency: s.currency ?? 'USD', stop: stop(x), needs, next: x.next,
      to: { name: s.our_legal_name || '', tax_id: s.our_tax_id || '', address: s.our_address || '' },
      details: Object.fromEntries(KEPT.map((k) => [k, x.payee?.[k] ?? (k === 'country' ? x.person.country : null) ?? ''])),
      lines: x.lines.map((l) => ({ what: words(l, x.d, x.month), amount: l.amount })), total: total(x.lines), locked: x.lines.some((l) => l.done),
      invoice: x.invoice && { ...x.invoice, body: JSON.parse(x.invoice.body) },
    };
  }
  async function send(ctx, body) {
    const x = await look(ctx, `${String(body?.month ?? '').replace('-', '')}${body?.person_id ?? ''}`);
    const now = await shape(ctx, x);
    if (now.stop) throw new ctx.Refused(409, now.stop);
    if (x.invoice?.state === 'sent' && now.locked) throw new ctx.Refused(409, 'This month is already paid, so its invoice stays as it is');
    const row = {};
    for (const [k, label] of [['legal_name', 'Full legal name'], ['document', 'ID or tax number'], ['address', 'Address'], ['country', 'Country']]) {
      const v = typeof body[k] === 'string' ? body[k].trim() : '';
      if (!v || v.length > 200) throw new ctx.Refused(400, `${label} is needed`);
      row[k] = v;
    }
    const official = typeof body.official === 'string' ? body.official.trim().slice(0, 60) : '';
    if (!official && now.needs.some((c) => same(c, row.country))) throw new ctx.Refused(400, `In ${row.country} you make the official invoice first. Write its number here`);
    const { at, author } = ctx.stamp();
    const paper = { from: row, to: now.to, lines: now.lines, currency: now.currency };
    const number = x.invoice?.number ?? x.next;
    const keep = x.payee
      ? ctx.db.prepare('UPDATE payees SET person_id = ?1, who = ?2, legal_name = ?3, document = ?4, address = ?5, country = ?6 WHERE id = ?7').bind(x.person.id, x.person.name, row.legal_name, row.document, row.address, row.country, x.payee.id)
      : ctx.db.prepare('INSERT INTO payees (person_id, who, legal_name, document, address, country) VALUES (?1, ?2, ?3, ?4, ?5, ?6)').bind(x.person.id, x.person.name, row.legal_name, row.document, row.address, row.country);
    await ctx.db.batch([keep, ctx.db.prepare(`INSERT INTO person_invoices (person_id, month, number, official, date, total_cents, body, state, comment, made_by, made_at) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, 'sent', NULL, ?8, ?9)
      ON CONFLICT (person_id, month) DO UPDATE SET official = ?4, date = ?5, total_cents = ?6, body = ?7, state = 'sent', comment = NULL, made_by = ?8, made_at = ?9`).bind(x.person.id, x.month, number, official || null, ctx.today, now.total, JSON.stringify(paper), author, at)]);
    await ctx.audit(x.invoice ? 'change' : 'add', 'person_invoices', x.invoice?.id ?? null, x.invoice, { person_id: x.person.id, month: x.month, number, official, total_cents: now.total, body: paper });
    return { ok: true };
  }
  async function giveBack(ctx, body) {
    if (ctx.user.role !== 'owner') throw new ctx.Refused(403, 'Owners only');
    const comment = typeof body?.comment === 'string' ? body.comment.trim() : '';
    if (!comment || comment.length > 1000) throw new ctx.Refused(400, 'Say what to change');
    const before = await ctx.db.prepare('SELECT * FROM person_invoices WHERE id = ?').bind(Number.isSafeInteger(body.id) ? body.id : 0).first();
    if (before?.state !== 'sent') throw new ctx.Refused(409, 'That invoice is not waiting for you');
    await ctx.db.prepare("UPDATE person_invoices SET state = 'returned', comment = ?1 WHERE id = ?2").bind(comment, before.id).run();
    await ctx.audit('change', 'person_invoices', before.id, { state: before.state }, { state: 'returned', comment });
    return { ok: true };
  }
  return { 'GET person-invoice': async (ctx, _body, id) => shape(ctx, await look(ctx, id)), 'POST person-invoice': send, 'POST person-invoice-back': giveBack };
};

// For the list of the month: each person's invoice on their own lines, as a state and a number, never the paper.
export function attach(all, d) {
  const out = new Map();
  for (const person of d.people) {
    const lines = linesOf(all, d, person);
    if (!lines.length) continue;
    const i = d.person_invoices.find((x) => x.person_id === person.id && x.month === all.month);
    for (const l of lines) out.set(l.key, { person_id: person.id, invoice: i ? { number: i.official || i.number, state: i.state, off: i.total_cents !== total(lines) ? i.total_cents : null } : null });
  }
  return { ...all, lines: all.lines.map((l) => ({ ...l, ...out.get(l.key) })) };
}
