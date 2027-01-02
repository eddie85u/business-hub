import { needed, pick } from '../../core/server/fields.js';
import { matchClients, retryHeld, upsert } from '../../core/server/sync.js';
import { same } from '../../core/names.js';
import { monthRange } from '../../core/dates.js';
import { COST_KINDS, KINDS, forecast } from './rules.js';

const OWNER = ['owner'];
const ALL = ['owner', 'lead'];
const synced = [['original_cents', 'money', 'In its own currency', { auto: true }], ['currency', 'text', 'Currency', { auto: true }], ['source', 'text', 'Came from', { auto: true }]];
// Balances can be below zero (an overdraft).
const anyMoney = { required: true, min: -1e14 };

// What an item is worth in the hub's currency, or null when no rate is known for that month.
async function converter(ctx) {
  const { currency } = await ctx.settings();
  const rates = (await ctx.db.prepare('SELECT month, currency, per_unit FROM rates').all()).results;
  return (x) => {
    const cents = Math.round(x.amount * 100);
    if (!x.currency || x.currency === currency) return cents;
    // The document's own rate: units of the local currency for one unit of the document's.
    if (x.local?.currency === currency && x.local.per > 0) return Math.round(cents * x.local.per);
    const r = rates.find((y) => y.month === x.date.slice(0, 7) && y.currency === x.currency);
    return r ? Math.round(cents / r.per_unit) : null;
  };
}
const noRate = (x) => ({ item: x, reason: `No ${x.currency} exchange rate for ${x.date.slice(0, 7)}` });
const okDate = (x) => /^\d{4}-\d{2}-\d{2}$/.test(x.date ?? '') && Number.isFinite(x.amount);
// Splits a page in three: rows to save, rows to delete (voided), rows to hold.
async function sort(ctx, list) {
  const convert = await converter(ctx);
  const out = { rows: [], held: [], gone: list.filter((x) => x.void).map((x) => x.external_id) };
  for (const x of list.filter((y) => !y.void)) {
    if (!okDate(x)) { out.held.push({ item: x, reason: 'The date or the amount cannot be read' }); continue; }
    const cents = convert(x);
    if (cents === null) out.held.push(noRate(x)); else out.rows.push({ x, cents, own: { original_cents: Math.round(x.amount * 100), currency: x.currency ?? null } });
  }
  return out;
}
const drop = (ctx, table, source, ids) => ids.length && ctx.db.prepare(`DELETE FROM ${table} WHERE source = ?1 AND external_id IN (SELECT value FROM json_each(?2))`).bind(source, JSON.stringify(ids)).run();
const idsOf = async (ctx, table, source, wanted) => new Map((await ctx.db.prepare(`SELECT id, external_id, amount_cents FROM ${table} WHERE source = ?1 AND external_id IN (SELECT value FROM json_each(?2))`).bind(source, JSON.stringify([...new Set(wanted)])).all()).results.map((r) => [r.external_id, r]));

export default {
  name: 'financials',
  title: 'Financials',
  adds: 'Forecast, real numbers, the difference between them, cash by week, margins and alerts.',
  settings: [
    ['currency', 'text', 'Currency of the hub (three letters)', { required: true, default: 'USD' }],
    ['revenue_share_pct', 'num', "A partner's share of revenue, %", { required: true, max: 100, default: 0 }],
    ['revenue_share_name', 'text', 'Name of that share', { required: true, default: 'Revenue share' }],
    ['target_gross_pct', 'num', 'Gross margin target, %', { required: true, max: 100, default: 40 }],
    ['flux_pct', 'num', 'Flag a change from one month to the next of at least, %', { required: true, default: 10 }],
    ['flux_amount_cents', 'money', 'and of at least this amount', { required: true, default: 25000 }],
    ['concentration_pct', 'num', 'Flag a client with this share of revenue or more, %', { required: true, max: 100, default: 40 }],
    ['cash_floor_cents', 'money', 'Lowest cash you are comfortable with', { required: true, default: 0 }]],
  entities: {
    invoices: { one: 'Invoice', read: ALL, write: ALL, fields: [
      ['client_id', 'ref', 'Client', { ref: 'clients', required: true }], ['engagement_id', 'ref', 'Seat', { ref: 'engagements' }],
      ['period', 'month', 'Month', needed], ['number', 'text', 'Number'], ['amount_cents', 'money', 'Amount', needed],
      ['issue_date', 'date', 'Issued'], ['due_date', 'date', 'Due'], ['paid_date', 'date', 'Paid'],
      ['status', 'pick', 'Status', pick('draft', 'sent', 'paid', 'void')], ['notes', 'long', 'Notes'], ...synced] },
    costs: { one: 'Cost', read: OWNER, write: OWNER, fields: [
      ['month', 'month', 'Month', needed], ['label', 'text', 'What', needed], ['category', 'text', 'Category (office, software, taxes)'],
      ['kind', 'pick', 'Counts as', pick(...COST_KINDS)], ['amount_cents', 'money', 'Amount', needed],
      ['person_id', 'ref', 'Person', { ref: 'people' }], ['client_id', 'ref', 'Only for this client', { ref: 'clients' }], ['vendor', 'text', 'Paid to'],
      ['status', 'pick', 'Status', pick('to pay', 'paid')], ['due_date', 'date', 'Due'], ['paid_date', 'date', 'Paid'], ['notes', 'long', 'Notes'], ...synced] },
    payments: { one: 'Payment', read: OWNER, write: OWNER, fields: [
      ['direction', 'pick', 'Money', pick('in', 'out')], ['date', 'date', 'Date', needed], ['amount_cents', 'money', 'Amount', needed],
      ['invoice_id', 'ref', 'Invoice it pays', { ref: 'invoices' }], ['cost_id', 'ref', 'Cost it pays', { ref: 'costs' }],
      ['label', 'text', 'What it is'], ['account', 'text', 'Account'], ...synced] },
    plan_items: { one: 'Planned item', read: OWNER, write: OWNER, fields: [
      ['label', 'text', 'What', needed], ['kind', 'pick', 'Counts as', pick(...KINDS.slice(1), 'revenue')], ['category', 'text', 'Category (the same word the real cost uses)'],
      ['person_id', 'ref', 'Person', { ref: 'people' }], ['client_id', 'ref', 'Client', { ref: 'clients' }],
      ['amount_cents', 'money', 'Amount', needed], ['every', 'pick', 'Every', pick('month', 'quarter', 'year', 'once')],
      ['start_month', 'month', 'From', needed], ['end_month', 'month', 'Until (empty: no end)'],
      ['pay_day', 'int', 'Day of the month it is paid', { min: 1, max: 31 }], ['pay_month', 'pick', 'Paid in the', pick('same month', 'month after')], ['notes', 'long', 'Notes']] },
    plans: { one: 'Locked plan', read: OWNER, write: [], fields: [
      ['name', 'text', 'Name', needed], ['start_month', 'month', 'From', needed], ['locked_at', 'text', 'Locked', { auto: true }], ['locked_by', 'text', 'By', { auto: true }], ['body', 'long', 'Lines', { auto: true }]] },
    month_notes: { one: 'Explanation', read: OWNER, write: OWNER, fields: [['month', 'month', 'Month', needed], ['line', 'text', 'Line', needed], ['body', 'long', 'What happened', needed]] },
    balances: { one: 'Bank balance', read: OWNER, write: OWNER, fields: [
      ['account', 'text', 'Account', needed], ['date', 'date', 'At the end of', needed], ['amount_cents', 'money', 'Balance', anyMoney], ...synced] },
    rates: { one: 'Exchange rate', small: true, read: OWNER, write: OWNER, fields: [['month', 'month', 'Month', needed], ['currency', 'text', 'Currency (COP)', needed], ['per_unit', 'num', 'Units for one of the hub currency', { required: true, min: 0.000001 }]] },
    categories: { one: 'Category', small: true, read: OWNER, write: OWNER, fields: [['name', 'text', 'Category in the billing system', needed], ['kind', 'pick', 'Counts as', pick(...COST_KINDS)]] },
  },
  async before({ Refused }, entity, row) {
    if (entity === 'payments' && row && (row.direction === 'in' ? row.cost_id : row.invoice_id)) throw new Refused(400, 'Money in pays an invoice, money out pays a cost');
    if (entity === 'rates' && row) row.currency = row.currency.toUpperCase();
  },
  async after(ctx, entity, row) {
    if (entity === 'rates') await retryHeld(ctx);
    if (entity === 'categories') await ctx.db.prepare('UPDATE costs SET kind = ?1 WHERE category = ?2 COLLATE NOCASE AND source IS NOT NULL AND person_id IS NULL').bind(row.kind, row.name).run();
  },
  routes: {
    // Freezes the next twelve months of forecast.
    'POST lock-plan': async (ctx, body) => {
      if (!ctx.canRead('plans')) throw new ctx.Refused(403, 'Owners only');
      const { name, start } = body ?? {};
      if (typeof name !== 'string' || !name.trim() || name.length > 80 || !/^\d{4}-(0[1-9]|1[0-2])$/.test(start ?? '')) throw new ctx.Refused(400, 'Give the plan a name and a first month');
      const d = { settings: await ctx.settings() };
      for (const e of Object.keys(ctx.reg.entities)) if (!['users', 'plans', 'notes'].includes(e)) d[e] = await ctx.read(e);
      const months = Object.fromEntries(monthRange(start, 12).map((m) => [m, forecast(m, d, ctx.reg.modules.flatMap((x) => x.forecast?.(m, d) ?? [])).map(({ kind, key, name: what, amount, from }) => ({ kind, key, name: what, amount, from }))]));
      const { id } = await ctx.insert('plans', { name: name.trim(), start_month: start, locked_at: new Date().toISOString(), locked_by: ctx.user.name, body: JSON.stringify(months) });
      await ctx.audit('lock', 'plans', id, null, { name, start });
      return { id };
    },
  },
  // Where synced or imported documents go. The shapes are in connectors/README.md.
  receive: {
    async invoices(ctx, source, list) {
      const { rows: all, held, gone } = await sort(ctx, list);
      // The same invoice typed by hand, often in several rows, would count twice. The person decides which one stays.
      const typed = new Set((await ctx.db.prepare('SELECT DISTINCT number FROM invoices WHERE source IS NULL AND number IN (SELECT value FROM json_each(?1))').bind(JSON.stringify(all.map((r) => r.x.number).filter(Boolean))).all()).results.map((r) => r.number));
      const rows = all.filter((r) => !typed.has(r.x.number));
      for (const r of all) if (typed.has(r.x.number)) held.push({ item: r.x, reason: `Invoice ${r.x.number} is already typed by hand. Delete those rows to read it from here` });
      const client = await matchClients(ctx.db, source, rows.map((r) => r.x.client));
      const good = rows.filter((r) => { const ok = Boolean(client(r.x.client)); if (!ok) held.push({ item: r.x, reason: 'It has no client' }); return ok; });
      await upsert(ctx.db, 'invoices', source, good.map(({ x, cents, own }) => ({ external_id: x.external_id, client_id: client(x.client), period: x.date.slice(0, 7), number: x.number ?? null, amount_cents: cents, issue_date: x.date, due_date: x.due_date ?? null, status: x.status, ...own })), ['period']);
      await drop(ctx, 'invoices', source, gone);
      for (const m of ctx.reg.modules) await m.billed?.(ctx, source, good.map((r) => r.x));
      return held;
    },
    async costs(ctx, source, list) {
      const { rows, held, gone } = await sort(ctx, list);
      const people = (await ctx.db.prepare('SELECT id, name, billing_name FROM people').all()).results;
      const kinds = new Map((await ctx.db.prepare('SELECT name, kind FROM categories').all()).results.map((c) => [c.name.toLowerCase(), c.kind]));
      const person = (v) => (v && people.find((p) => same(p.billing_name ?? p.name) === same(v))?.id) || null;
      // A category nobody has sorted yet counts as an expense and shows up in Connections to be checked.
      const fresh = [...new Set(rows.map((r) => r.x.category).filter((c) => c && !kinds.has(c.toLowerCase())))];
      if (fresh.length) await ctx.db.prepare("INSERT OR IGNORE INTO categories (name, kind) SELECT value, 'expense' FROM json_each(?1)").bind(JSON.stringify(fresh)).run();
      await upsert(ctx.db, 'costs', source, rows.map(({ x, cents, own }) => ({ external_id: x.external_id, month: x.date.slice(0, 7), label: x.label || x.vendor || x.category || 'Cost', category: x.category ?? null, vendor: x.vendor ?? null, person_id: person(x.vendor), kind: person(x.vendor) ? 'direct cost' : kinds.get(x.category?.toLowerCase()) ?? 'expense', amount_cents: cents, due_date: x.due_date ?? null, status: x.status === 'paid' ? 'paid' : 'to pay', ...own })), ['month', 'kind', 'person_id']);
      await drop(ctx, 'costs', source, gone);
      return held;
    },
    async payments(ctx, source, list) {
      const { rows, held, gone } = await sort(ctx, list);
      const invoices = await idsOf(ctx, 'invoices', source, rows.map((r) => r.x.invoice).filter(Boolean));
      const costs = await idsOf(ctx, 'costs', source, rows.map((r) => r.x.cost).filter(Boolean));
      const good = [];
      for (const r of rows) {
        const doc = r.x.invoice ? invoices.get(r.x.invoice) : r.x.cost ? costs.get(r.x.cost) : null;
        if ((r.x.invoice || r.x.cost) && !doc) held.push({ item: r.x, reason: 'Its invoice or cost is not here yet' });
        // Usually two currencies mixed up. Better to ask than to show a wrong margin.
        else if (doc && r.cents > doc.amount_cents * 1.15 + 100) held.push({ item: r.x, reason: 'The payment is larger than its document' });
        else good.push({ external_id: r.x.external_id, direction: r.x.direction, date: r.x.date, amount_cents: r.cents, invoice_id: r.x.invoice ? doc.id : null, cost_id: r.x.cost ? doc.id : null, label: r.x.label ?? null, account: r.x.account ?? null, ...r.own });
      }
      await upsert(ctx.db, 'payments', source, good, ['invoice_id', 'cost_id']);
      await drop(ctx, 'payments', source, gone);
      return held;
    },
    async balances(ctx, source, list) {
      const { rows, held } = await sort(ctx, list);
      await upsert(ctx.db, 'balances', source, rows.map(({ x, cents, own }) => ({ external_id: x.external_id, account: x.account, date: x.date, amount_cents: cents, ...own })));
      return held;
    },
  },
};
