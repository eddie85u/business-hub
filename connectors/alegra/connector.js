/* Alegra (billing and accounting for Latin America). Read only: this connector never writes to Alegra.
   API facts, checked on developer.alegra.com 2026-12-16: auth with a JWT or email:token, 30 documents a page at most,
   150 requests a minute, ids are text (new ones can be UUID). The API can also write, this file must not.
   Credit notes are read with the invoices: what one took off an invoice is taken off its amount here, and an invoice
   one cancelled whole comes in as void. A note paid back in cash with no invoice on it is not read. Their MCP server (https://mcp.alegra.com)
   is for people asking an AI, with OAuth: it is no use to this sync. */
import { split } from '../../core/dates.js';

const BASE = 'https://api.alegra.com/api/v1';
const PAGE = 30;
// Credit notes are few. The newest 300 are read with each page of invoices; older ones no longer count.
const NOTE_PAGES = 10;
// Two kinds of key: the new JWT (its own permissions and end date) goes alone, the older token goes with the user's email.
// The JWT header is not in their docs. It worked in the first real sync (2026-12-17).
const jwt = (token) => /^eyJ[\w-]+\.[\w-]+\.[\w-]*$/.test(token.trim());
const sign = (env) => (jwt(env.ALEGRA_TOKEN) ? `Bearer ${env.ALEGRA_TOKEN.trim()}` : `Basic ${btoa(`${env.ALEGRA_EMAIL}:${env.ALEGRA_TOKEN}`)}`);
const problem = (text) => Object.assign(new Error(text), { friendly: text });
const num = (v) => Number(v ?? 0);
const STATUS = { draft: 'draft', open: 'sent', closed: 'paid', void: 'void' };

// Closed with nothing paid: a credit note cancelled it. Alegra gives it the same word as a paid one.
const cancelled = (i) => i.status === 'closed' && num(i.total) > 0 && i.totalPaid !== undefined && num(i.totalPaid) === 0 && !num(i.totalAdvances) && !i.payments?.length;

// What credit notes took off each invoice, by the invoice's id. A note taken back (void) or not issued yet (draft) takes nothing.
export function credits(notes) {
  const out = new Map();
  for (const n of notes) if (!['void', 'draft'].includes(n.status)) for (const i of n.invoices ?? []) out.set(String(i.id), (out.get(String(i.id)) ?? 0) + num(i.amount));
  return out;
}

// Alegra leaves the currency out when it is the company's own.
const money = (doc, local) => (doc.currency?.code && doc.currency.code !== local ? { currency: doc.currency.code, local: { currency: local, per: num(doc.currency.exchangeRate) } } : { currency: local });
const paymentsOf = (doc, field, id, direction, extra) => (doc.payments ?? []).map((p) => ({ external_id: `payment:${p.id}:${field}:${id}`, direction, date: p.date, amount: num(p.amount), [field]: id, label: p.number ? `Payment ${p.number}` : 'Payment', void: p.status === 'void', ...extra }));
// What the client's copy of an invoice needs besides the total (modules/client-invoices). Only read when Alegra sends the lines.
const text = (...parts) => parts.map((p) => String(p ?? '').trim()).filter((p, i, a) => p && a.indexOf(p) === i).join(', ');
const detail = (i) => (i.items?.length ? {
  lines: i.items.map((l) => ({ what: text(l.name, l.description), price: num(l.price), qty: num(l.quantity ?? 1), discount: num(l.discount), tax: [l.tax ?? []].flat().reduce((s, t) => s + num(t.percentage), 0) })),
  paid: num(i.totalPaid),
  client: { name: i.client?.name ?? '', tax_id: String(i.client?.identification ?? ''), email: i.client?.email ?? '', address: text(i.client?.address?.address, i.client?.address?.city, i.client?.address?.department, i.client?.address?.zipCode, i.client?.address?.country) },
} : undefined);
// A document with several categories becomes one cost for each, sharing its total (taxes included) in proportion.
function parts(total, categories) {
  const list = (categories ?? []).filter((c) => num(c.total ?? c.price) > 0);
  if (list.length < 2) return [{ key: '', category: list[0]?.name, share: 1, amount: total }];
  const cents = split(Math.round(total * 100), list.map((c) => num(c.total ?? num(c.price) * num(c.quantity ?? 1))));
  return list.map((c, i) => ({ key: `:${c.id}`, category: c.name, share: cents[i] / (total * 100), amount: cents[i] / 100 }));
}

export const translate = {
  invoices(list, { local, credited = new Map() }) {
    const out = { invoices: [], payments: [] };
    for (const i of list) {
      const cash = money(i, local);
      const total = num(i.total);
      const off = Math.min(credited.get(String(i.id)) ?? 0, total);
      const t = i.numberTemplate ?? {};
      out.invoices.push({ external_id: `invoice:${i.id}`, number: t.fullNumber ?? (`${t.prefix ?? ''}${t.number ?? ''}` || null), client: { external_id: `contact:${i.client?.id}`, name: i.client?.name }, date: i.date, due_date: i.dueDate, status: cancelled(i) || (off > 0 && off >= total) ? 'void' : STATUS[i.status] ?? 'sent', amount: Math.round((total - off) * 100) / 100, ...(off > 0 ? { credited: off } : {}), ...cash, detail: detail(i) });
      out.payments.push(...paymentsOf(i, 'invoice', `invoice:${i.id}`, 'in', cash));
    }
    return out;
  },
  bills(list, { local }) {
    const out = { costs: [], payments: [] };
    for (const b of list) {
      const cash = money(b, local);
      for (const part of parts(num(b.total), b.purchases?.categories)) {
        const id = `bill:${b.id}${part.key}`;
        out.costs.push({ external_id: id, vendor: b.provider?.name, label: b.provider?.name, category: part.category, date: b.date, due_date: b.dueDate, status: b.status === 'closed' ? 'paid' : 'open', void: b.status === 'void', amount: part.amount, ...cash });
        out.payments.push(...paymentsOf(b, 'cost', id, 'out', cash).map((p) => ({ ...p, amount: Math.round(p.amount * part.share * 100) / 100, void: p.void || b.status === 'void' })));
      }
    }
    return out;
  },
  // Money that moved without an invoice or a bill: rent paid from the bank, fees, taxes, interest.
  // Payments of invoices and bills already came with them.
  payments(list, { local }) {
    const out = { costs: [], payments: [] };
    for (const p of list) {
      if (p.invoices?.length || p.bills?.length) continue;
      const cash = money(p, local);
      const account = (p.bankAccount ?? p.account)?.name;
      const total = p.amount === undefined ? (p.categories ?? []).reduce((s, c) => s + num(c.total ?? num(c.price) * num(c.quantity ?? 1)), 0) : num(p.amount);
      const gone = p.status === 'void';
      const label = p.client?.name ?? p.observations ?? 'Payment';
      if (p.type === 'in') { out.payments.push({ external_id: `payment:${p.id}`, direction: 'in', date: p.date, amount: total, label, account, void: gone, ...cash }); continue; }
      for (const part of parts(total, p.categories)) {
        const id = `payment:${p.id}${part.key}`;
        out.costs.push({ external_id: id, vendor: p.client?.name, label: p.client?.name ?? part.category, category: part.category, date: p.date, due_date: p.date, status: 'paid', void: gone, amount: part.amount, ...cash });
        out.payments.push({ external_id: id, direction: 'out', date: p.date, amount: part.amount, cost: id, label, account, void: gone, ...cash });
      }
    }
    return out;
  },
  accounts(list, { local, today }) {
    // Credit cards are debt, not cash.
    const known = list.filter((a) => ['bank', 'cash'].includes(a.type) && a.status !== 'inactive' && a.balance !== undefined && a.balance !== null);
    return { balances: known.map((a) => ({ external_id: `account:${a.id}:${today}`, account: a.name, date: today, amount: num(a.balance), currency: a.currency?.code ?? local })) };
  },
};

const PATHS = {
  invoices: (q) => `/invoices?${q}`,
  bills: (q) => `/bills?${q}&type=all`,
  payments: (q) => `/payments?${q}`,
  accounts: (q) => `/bank-accounts?${q.replace('&order_field=date', '')}&includeBalance=true`,
};

export default {
  name: 'alegra',
  title: 'Alegra',
  gives: 'Invoices, what clients paid, supplier bills, other expenses and bank balances.',
  howto: 'In Alegra open mi.alegra.com/integrations/api and press "Crear token". Give it only the "Ver" permissions of invoices, credit notes, supplier bills, transactions and banks, and an end date. It goes in as a Cloudflare secret, never in this page. Do not press "Renovar token": it breaks the systems already connected.',
  secrets: ['ALEGRA_EMAIL', 'ALEGRA_TOKEN'],
  settings: [
    ['alegra_currency', 'text', "Alegra: the company's own currency", { required: true, default: 'COP' }],
    ['alegra_from', 'date', 'Alegra: read documents since (empty: one year)', { default: '' }]],
  steps: ['invoices', 'bills', 'payments', 'accounts'],
  // One page. next: where the following page starts, or null when this step is done.
  async page({ step, start, since, today, env, settings, fetch }) {
    const query = (from) => `start=${from}&limit=${PAGE}&order_field=date&order_direction=DESC`;
    const get = async (path, notes) => {
      const res = await fetch(`${BASE}${path}`, { headers: { Accept: 'application/json', Authorization: sign(env) } });
      if (res.status === 403 && notes) throw problem('The Alegra key cannot read credit notes. It needs the "Ver" box of credit notes');
      if (res.status === 401 || res.status === 403) throw problem('Alegra refused the key. It may have ended, or the email or the token is wrong');
      if (res.status === 429) throw problem('Alegra asked us to slow down. We carry on in a few minutes');
      if (!res.ok) throw problem(`Alegra answered with an error (${res.status})`);
      const got = await res.json();
      if (!Array.isArray(got)) throw problem('Alegra answered in a way we do not know');
      return got;
    };
    const notes = [];
    for (let at = 0; step === 'invoices' && at < NOTE_PAGES * PAGE; at += PAGE) {
      const got = await get(`/credit-notes?${query(at)}`, true);
      notes.push(...got);
      if (got.length < PAGE) break;
    }
    const list = await get(PATHS[step](query(start)));
    const recent = step === 'accounts' ? list : list.filter((x) => x.date >= since);
    const more = list.length === PAGE && recent.length === list.length;
    return { items: translate[step](recent, { local: settings.alegra_currency, today, credited: credits(notes) }), next: more ? start + PAGE : null };
  },
};
