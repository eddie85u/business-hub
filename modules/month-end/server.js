import { needed, pick, validate } from '../../core/server/fields.js';
import { hoursWaiting } from '../../core/server/records.js';
import { attach, routes } from './invoices.js';
import { monthList } from './rules.js';

const DOERS = ['owner', 'assistant'];
const TABLES = ['clients', 'people', 'engagements', 'assignments', 'pay_terms', 'plan_items', 'month_extras', 'month_marks', 'payees'];

// Everything a month is worked out from.
async function gather(ctx, month) {
  const d = {};
  const read = async (t, where = '', ...args) => { if (ctx.reg.entities[t]) d[t] = (await ctx.db.prepare(`SELECT * FROM ${t}${where}`).bind(...args).all()).results; };
  for (const t of TABLES) await read(t);
  await read('worklogs', ' WHERE substr(date, 1, 7) = ?1', month);
  await read('invoices', ' WHERE period = ?1', month);
  await read('costs', ' WHERE month = ?1', month);
  d.person_invoices = (await ctx.db.prepare('SELECT * FROM person_invoices').all()).results;
  d.waiting = await hoursWaiting(ctx, month);
  return d;
}
// The list is worked out here with everything the hub knows, and only the result leaves: an assistant never gets the contracts,
// the forecast or the margins. A lead gets what to invoice, not what people earn.
async function list(ctx, month) {
  if (!['owner', 'lead', 'assistant'].includes(ctx.user.role)) throw new ctx.Refused(403, 'Not allowed');
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(month ?? '')) throw new ctx.Refused(400, 'Pick a month');
  const d = await gather(ctx, month);
  const all = attach(monthList(month, d), d);
  if (ctx.user.role !== 'lead') return { ...all, local: (await ctx.settings()).local_currency || null, accounts: [...new Set(d.month_marks.map((x) => x.paid_from).filter(Boolean))].sort() };
  return { ...all, lines: all.lines.filter((l) => l.side === 'in'), gone: all.gone.filter((g) => g.side === 'in'), unset: [] };
}
const PAID = [['paid_on', 'date', 'Paid on'], ['local_cents', 'money', 'The amount in local currency'], ['paid_from', 'text', 'Paid from']];
const toMonth = (id) => `${String(id).slice(0, 4)}-${String(id).slice(4)}`;

export default {
  name: 'month-end',
  title: 'Month end',
  adds: 'The list of each month: what to invoice and what to pay, worked out from the contracts, the dates and the hours, with ticks and notes.',
  needs: ['services'],
  settings: [['local_currency', 'text', 'Month end: the local currency you also pay in (three letters, or empty)', { default: '' }],
    ['our_tax_id', 'text', 'Month end: your company tax number, for the invoices your people send you', { default: '' }], ['our_address', 'text', 'Month end: your company address, for the same invoices', { default: '' }],
    ['official_invoice_countries', 'text', 'Month end: countries where a person must make an official invoice somewhere else first (with commas)', { default: '' }]],
  entities: {
    month_extras: { one: 'Line', read: DOERS, write: DOERS, fields: [
      ['month', 'month', 'Month', needed], ['side', 'pick', 'It is something to (in: invoice, out: pay)', pick('out', 'in')], ['who', 'text', 'Who', needed], ['what', 'text', 'What for'],
      ['amount_cents', 'money', 'Amount', needed], ['due_date', 'date', 'By']] },
    payees: { one: 'Legal name', read: ['owner'], write: ['owner'], fields: [
      ['who', 'text', 'Name in the list', needed], ['legal_name', 'text', 'Legal name', needed], ['document', 'text', 'Tax document, type and number'], ['address', 'text', 'Address'], ['country', 'text', 'Country'], ['person_id', 'ref', 'Person in the team', { ref: 'people' }]] },
    month_marks: { one: 'Tick', read: ['owner'], write: [], fields: [
      ['month', 'month', 'Month', needed], ['line', 'text', 'Line', needed], ['label', 'text', 'What', needed], ['side', 'pick', 'Side', pick('in', 'out')], ['done', 'int', 'Done', { max: 1 }], ['amount_cents', 'money', 'Amount'], ['note', 'long', 'Note'], ['by_name', 'text', 'By'], ['at', 'text', 'When'], ...PAID] },
  },
  async after(ctx, entity, row, before, id) {
    // The month of a line can change; its tick and note go with it.
    if (entity === 'month_extras' && before && row.month !== before.month) await ctx.db.prepare('UPDATE month_marks SET month = ?1 WHERE line = ?2').bind(row.month, `extra:${id}`).run();
  },
  routes: {
    ...routes(gather),
    'GET month-end': (ctx, _body, id) => list(ctx, id && toMonth(id)), // /api/month-end/202612
    // { month, line, done, note }: ticks a line or leaves a note on it. With paid_on, local_cents or paid_from: how it was really paid.
    'POST month-end': async (ctx, body) => {
      const { month, line, done, note } = body ?? {};
      const l = (await list(ctx, month)).lines.find((x) => x.key === line);
      if (!l) throw new ctx.Refused(404, 'That line is no longer in the list');
      if (typeof done !== 'boolean' || (note !== null && (typeof note !== 'string' || note.length > 2000))) throw new ctx.Refused(400, 'Bad request');
      if (done && l.amount === null) throw new ctx.Refused(400, 'It has no hours yet, so there is no amount to close');
      const text = note?.trim() || null;
      const [before] = (await ctx.db.prepare('SELECT done, amount_cents, note, paid_on, local_cents, paid_from FROM month_marks WHERE month = ?1 AND line = ?2').bind(month, line).all()).results;
      // What is not sent stays as it was. A line opened again has no payment day.
      const { row: paid, error } = validate(PAID, Object.fromEntries(PAID.map(([k]) => [k, k in body ? body[k] : before?.[k]])));
      if (error) throw new ctx.Refused(400, error);
      if (paid.paid_from?.length > 100) throw new ctx.Refused(400, 'Paid from is too long');
      if (l.side === 'in' && PAID.some(([k]) => paid[k] !== null)) throw new ctx.Refused(400, 'Only a payment has those');
      if (paid.paid_on > ctx.stamp().at.slice(0, 10)) throw new ctx.Refused(400, 'Paid on cannot be a day to come');
      if (!done) paid.paid_on = null;
      // A new note does not re-sign an old tick, unless the amount is being accepted again.
      const keeps = before?.done === 1 && done && body.accept !== true;
      const { at, author } = ctx.stamp();
      await ctx.db.prepare(`INSERT INTO month_marks (month, line, label, side, done, amount_cents, note, by_name, at, paid_on, local_cents, paid_from) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12)
        ON CONFLICT (month, line) DO UPDATE SET label = ?3, done = ?5, note = ?7, paid_on = ?10, local_cents = ?11, paid_from = ?12${keeps ? '' : ', amount_cents = ?6, by_name = ?8, at = ?9'}`)
        .bind(month, line, `${l.who}${l.what ? `, ${l.what}` : ''}`, l.side, done ? 1 : 0, done ? l.amount : null, text, author, at, paid.paid_on, paid.local_cents, paid.paid_from).run();
      await ctx.audit(done ? 'done' : 'open', 'month_marks', null, before ?? null, { month, line, amount: l.amount, note: text, ...paid });
      return { ok: true };
    },
  },
};
