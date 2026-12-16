import { needed, pick } from '../../core/server/fields.js';
import { hoursWaiting } from '../../core/server/records.js';
import { monthList } from './rules.js';

const DOERS = ['owner', 'assistant'];
const TABLES = ['clients', 'people', 'engagements', 'assignments', 'pay_terms', 'plan_items', 'month_extras', 'month_marks'];

// The list is worked out here with everything the hub knows, and only the result leaves: an assistant never gets the contracts,
// the forecast or the margins. A lead gets what to invoice, not what people earn.
async function list(ctx, month) {
  if (!['owner', 'lead', 'assistant'].includes(ctx.user.role)) throw new ctx.Refused(403, 'Not allowed');
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(month ?? '')) throw new ctx.Refused(400, 'Pick a month');
  const d = {};
  const read = async (t, where = '', ...args) => { if (ctx.reg.entities[t]) d[t] = (await ctx.db.prepare(`SELECT * FROM ${t}${where}`).bind(...args).all()).results; };
  for (const t of TABLES) await read(t);
  await read('worklogs', ' WHERE substr(date, 1, 7) = ?1', month);
  await read('invoices', ' WHERE period = ?1', month);
  await read('costs', ' WHERE month = ?1', month);
  d.waiting = await hoursWaiting(ctx, month);
  const all = monthList(month, d);
  if (ctx.user.role !== 'lead') return all;
  return { ...all, lines: all.lines.filter((l) => l.side === 'in'), gone: all.gone.filter((g) => g.side === 'in'), unset: [] };
}
const toMonth = (id) => `${String(id).slice(0, 4)}-${String(id).slice(4)}`;

export default {
  name: 'month-end',
  title: 'Month end',
  adds: 'The list of each month: what to invoice and what to pay, worked out from the contracts, the dates and the hours, with ticks and notes.',
  needs: ['services'],
  entities: {
    month_extras: { one: 'Line', read: DOERS, write: DOERS, fields: [
      ['month', 'month', 'Month', needed], ['side', 'pick', 'It is something to (in: invoice, out: pay)', pick('out', 'in')], ['who', 'text', 'Who', needed], ['what', 'text', 'What for'],
      ['amount_cents', 'money', 'Amount', needed], ['due_date', 'date', 'By']] },
    month_marks: { one: 'Tick', read: ['owner'], write: [], fields: [
      ['month', 'month', 'Month', needed], ['line', 'text', 'Line', needed], ['label', 'text', 'What', needed], ['side', 'pick', 'Side', pick('in', 'out')], ['done', 'int', 'Done', { max: 1 }], ['amount_cents', 'money', 'Amount'], ['note', 'long', 'Note'], ['by_name', 'text', 'By'], ['at', 'text', 'When']] },
  },
  async after(ctx, entity, row, before, id) {
    // The month of a line can change; its tick and note go with it.
    if (entity === 'month_extras' && before && row.month !== before.month) await ctx.db.prepare('UPDATE month_marks SET month = ?1 WHERE line = ?2').bind(row.month, `extra:${id}`).run();
  },
  routes: {
    'GET month-end': (ctx, _body, id) => list(ctx, id && toMonth(id)), // /api/month-end/202612
    // { month, line, done, note }: ticks a line or leaves a note on it.
    'POST month-end': async (ctx, body) => {
      const { month, line, done, note } = body ?? {};
      const l = (await list(ctx, month)).lines.find((x) => x.key === line);
      if (!l) throw new ctx.Refused(404, 'That line is no longer in the list');
      if (typeof done !== 'boolean' || (note !== null && (typeof note !== 'string' || note.length > 2000))) throw new ctx.Refused(400, 'Bad request');
      if (done && l.amount === null) throw new ctx.Refused(400, 'It has no hours yet, so there is no amount to close');
      const text = note?.trim() || null;
      const [before] = (await ctx.db.prepare('SELECT done, amount_cents, note FROM month_marks WHERE month = ?1 AND line = ?2').bind(month, line).all()).results;
      // A new note does not re-sign an old tick, unless the amount is being accepted again.
      const keeps = before?.done === 1 && done && body.accept !== true;
      const { at, author } = ctx.stamp();
      await ctx.db.prepare(`INSERT INTO month_marks (month, line, label, side, done, amount_cents, note, by_name, at) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9)
        ON CONFLICT (month, line) DO UPDATE SET label = ?3, done = ?5, note = ?7${keeps ? '' : ', amount_cents = ?6, by_name = ?8, at = ?9'}`)
        .bind(month, line, `${l.who}${l.what ? `, ${l.what}` : ''}`, l.side, done ? 1 : 0, done ? l.amount : null, text, author, at).run();
      await ctx.audit(done ? 'done' : 'open', 'month_marks', null, before ?? null, { month, line, amount: l.amount, note: text });
      return { ok: true };
    },
  },
};
