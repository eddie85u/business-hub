// A list of things that move through stages (deals, candidates): stages anyone can edit, an order inside each column,
// and a trail the server keeps. Order, editable stages and trail follow how Atomic CRM (MIT) works.
import { needed, pick, validate } from './fields.js';

export const NOTES = [['kind', 'pick', 'Kind', pick('note', 'call', 'email', 'meeting')], ['body', 'long', 'What happened', needed],
  ['at', 'text', 'When', { auto: true }], ['author', 'text', 'Who', { auto: true }], ['email', 'text', 'Login', { auto: true }]];
export const ORDER = [['position', 'int', 'Order', { auto: true }], ['stage_since', 'date', 'In this stage since', { auto: true }]];

/* items, stages, notes: the names of the three records. link: the field of a note that points at its item.
   outcomes: what a stage counts as, always [open, reached, closed]. what: the word for the items in messages.
   reached(ctx, id): called once each time an item gets to a stage that counts as reached. */
export function pipeline({ items, stages, notes, link, outcomes, what, reached }) {
  const [, good, closed] = outcomes;
  const movedNote = (ctx, id, from, to, reason) => {
    const { at, author, email } = ctx.stamp();
    return ctx.db.prepare(`INSERT INTO ${notes} (${link}, kind, body, at, author, email) VALUES (?, 'moved', ?, ?, ?, ?)`).bind(id, `${from ? `${from.name} to ${to.name}` : `Added in ${to.name}`}${reason?.trim() ? `: ${reason.trim()}` : ''}`, at, author, email);
  };

  // Puts an item in a stage, above another one or at the end, and writes the move in its trail.
  async function move(ctx, body) {
    const { db, Refused, read } = ctx;
    const { id, stage_id, before_id = null, reason } = body ?? {};
    if (!ctx.canWrite(items)) throw new Refused(403, 'Not allowed');
    if (![id, stage_id].every(Number.isSafeInteger) || (reason !== undefined && (typeof reason !== 'string' || reason.length > 500))) throw new Refused(400, 'Bad request');
    const [item] = await read(items, id);
    const [to] = await read(stages, stage_id);
    if (!item || !to) throw new Refused(404, 'Not found');
    const column = (await read(items)).filter((d) => d.stage_id === stage_id && d.id !== id).sort((a, b) => a.position - b.position || a.id - b.id);
    const at = column.findIndex((d) => d.id === before_id);
    column.splice(at < 0 ? column.length : at, 0, item);
    const work = column.map((d, i) => db.prepare(`UPDATE ${items} SET position = ? WHERE id = ?`).bind(i + 1, d.id));
    const changed = item.stage_id !== stage_id;
    if (changed) {
      const [from] = await read(stages, item.stage_id);
      work.push(db.prepare(`UPDATE ${items} SET stage_id = ?, stage_since = ?, lost_reason = ? WHERE id = ?`).bind(stage_id, ctx.today, to.outcome === closed ? reason?.trim() || item.lost_reason : null, id), movedNote(ctx, id, from, to, reason));
    }
    await db.batch(work);
    if (changed) await ctx.audit('move', items, id, { stage_id: item.stage_id }, { stage_id });
    if (changed && to.outcome === good) await reached(ctx, id);
    return { id };
  }

  // The whole list of stages at once: rename, reorder, add, remove.
  async function saveStages(ctx, body) {
    const { db, Refused, read } = ctx;
    const list = body?.stages;
    if (!ctx.canWrite(items)) throw new Refused(403, 'Not allowed');
    if (!Array.isArray(list) || list.length < 3 || list.length > 12) throw new Refused(400, 'Keep between 3 and 12 stages');
    const before = await read(stages);
    const next = list.map((s) => {
      const { row, error } = validate(ctx.reg.entities[stages].fields, s ?? {});
      if (error) throw new Refused(400, error);
      if (s.id !== undefined && !before.some((b) => b.id === s.id)) throw new Refused(400, 'That stage no longer exists. Reload the page');
      return { id: s.id, ...row };
    });
    for (const o of outcomes) if (!next.some((s) => s.outcome === o)) throw new Refused(400, `Keep at least one stage that counts as ${o}`);
    if (new Set(next.map((s) => s.name.toLowerCase())).size !== next.length) throw new Refused(400, 'Two stages have the same name');
    const gone = before.filter((b) => !next.some((s) => s.id === b.id));
    const all = await read(items);
    const used = gone.find((g) => all.some((d) => d.stage_id === g.id));
    if (used) throw new Refused(409, `Move the ${what} out of ${used.name} before removing it`);
    await db.batch([...gone.map((g) => db.prepare(`DELETE FROM ${stages} WHERE id = ?`).bind(g.id)), ...next.map(({ id, ...row }, i) => {
      const names = [...Object.keys(row), 'position'];
      const values = [...Object.values(row), i + 1];
      return id === undefined ? db.prepare(`INSERT INTO ${stages} (${names.join(', ')}) VALUES (${names.map(() => '?').join(', ')})`).bind(...values) : db.prepare(`UPDATE ${stages} SET ${names.map((n) => `${n} = ?`).join(', ')} WHERE id = ?`).bind(...values, id);
    })]);
    await ctx.audit('change', stages, null, before, next);
    return { ok: true };
  }

  return {
    move, saveStages,
    async before(ctx, entity, row, before) {
      const { Refused } = ctx;
      if (entity === notes) {
        if (!row) { if (before.kind === 'moved' || before.email !== ctx.user.email) throw new Refused(403, 'You can only delete your own notes'); return; }
        if (before) throw new Refused(403, 'Notes are a record: add a new one instead of changing it');
        Object.assign(row, ctx.stamp());
      }
      if (entity === items && row && before?.stage_id !== row.stage_id) Object.assign(row, { stage_since: ctx.today, position: 9999 });
    },
    async after(ctx, entity, row, before, id) {
      if (entity !== items || before?.stage_id === row.stage_id) return;
      const [from] = before ? await ctx.read(stages, before.stage_id) : [];
      const [to] = await ctx.read(stages, row.stage_id);
      await movedNote(ctx, id, from, to, to.outcome === closed ? row.lost_reason : null).run();
      if (to.outcome === good) await reached(ctx, id);
    },
  };
}
// Tells every module that something happened: a deal was won, a person was hired.
export const tell = async (ctx, hook, ...args) => { for (const m of ctx.reg.modules) await m[hook]?.(ctx, ...args); };
