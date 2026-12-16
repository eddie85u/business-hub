// Order inside a column, editable stages and a notes trail follow how Atomic CRM (MIT) works.
import { needed, pick, validate } from '../../core/server/fields.js';
import { forecastLines } from './rules.js';

const ALL = ['owner', 'lead'];
const movedNote = (ctx, id, from, to, reason) => {
  const { at, author, email } = ctx.stamp();
  return ctx.db.prepare("INSERT INTO notes (deal_id, kind, body, at, author, email) VALUES (?, 'moved', ?, ?, ?, ?)").bind(id, `${from ? `${from.name} to ${to.name}` : `Added in ${to.name}`}${reason?.trim() ? `: ${reason.trim()}` : ''}`, at, author, email);
};

// Puts a deal in a stage, above another deal or at the end, and writes the move in its trail.
async function moveDeal(ctx, body) {
  const { db, Refused, read } = ctx;
  const { id, stage_id, before_id = null, reason } = body ?? {};
  if (!ctx.canWrite('deals')) throw new Refused(403, 'Not allowed');
  if (![id, stage_id].every(Number.isSafeInteger) || (reason !== undefined && (typeof reason !== 'string' || reason.length > 500))) throw new Refused(400, 'Bad request');
  const [deal] = await read('deals', id);
  const [to] = await read('stages', stage_id);
  if (!deal || !to) throw new Refused(404, 'Not found');
  const column = (await read('deals')).filter((d) => d.stage_id === stage_id && d.id !== id).sort((a, b) => a.position - b.position || a.id - b.id);
  const at = column.findIndex((d) => d.id === before_id);
  column.splice(at < 0 ? column.length : at, 0, deal);
  const work = column.map((d, i) => db.prepare('UPDATE deals SET position = ? WHERE id = ?').bind(i + 1, d.id));
  if (deal.stage_id !== stage_id) {
    const [from] = await read('stages', deal.stage_id);
    work.push(db.prepare('UPDATE deals SET stage_id = ?, stage_since = ?, lost_reason = ? WHERE id = ?').bind(stage_id, ctx.today, to.outcome === 'lost' ? reason?.trim() || deal.lost_reason : null, id), movedNote(ctx, id, from, to, reason));
  }
  await db.batch(work);
  if (deal.stage_id !== stage_id) await ctx.audit('move', 'deals', id, { stage_id: deal.stage_id }, { stage_id });
  return { id };
}

// The whole list of stages at once: rename, reorder, add, remove.
async function saveStages(ctx, body) {
  const { db, Refused, read } = ctx;
  const list = body?.stages;
  if (!ctx.canWrite('deals')) throw new Refused(403, 'Not allowed');
  if (!Array.isArray(list) || list.length < 3 || list.length > 12) throw new Refused(400, 'Keep between 3 and 12 stages');
  const before = await read('stages');
  const next = list.map((s) => {
    const { row, error } = validate(ctx.reg.entities.stages.fields, s ?? {});
    if (error) throw new Refused(400, error);
    if (s.id !== undefined && !before.some((b) => b.id === s.id)) throw new Refused(400, 'That stage no longer exists. Reload the page');
    return { id: s.id, ...row };
  });
  for (const o of ['open', 'won', 'lost']) if (!next.some((s) => s.outcome === o)) throw new Refused(400, `Keep at least one stage that counts as ${o}`);
  if (new Set(next.map((s) => s.name.toLowerCase())).size !== next.length) throw new Refused(400, 'Two stages have the same name');
  const gone = before.filter((b) => !next.some((s) => s.id === b.id));
  const deals = await read('deals');
  const used = gone.find((g) => deals.some((d) => d.stage_id === g.id));
  if (used) throw new Refused(409, `Move the deals out of ${used.name} before removing it`);
  await db.batch([...gone.map((g) => db.prepare('DELETE FROM stages WHERE id = ?').bind(g.id)),
    ...next.map((s, i) => (s.id === undefined
      ? db.prepare('INSERT INTO stages (name, outcome, win_pct, stale_days, position) VALUES (?, ?, ?, ?, ?)').bind(s.name, s.outcome, s.win_pct, s.stale_days, i + 1)
      : db.prepare('UPDATE stages SET name = ?, outcome = ?, win_pct = ?, stale_days = ?, position = ? WHERE id = ?').bind(s.name, s.outcome, s.win_pct, s.stale_days, i + 1, s.id)))]);
  await ctx.audit('change', 'stages', null, before, next);
  return { ok: true };
}

export default {
  name: 'crm',
  title: 'Clients and deals',
  adds: 'A board of deals with your own stages, a trail of every call and note, and deals weighted into the forecast.',
  entities: {
    deals: { one: 'Deal', read: ALL, write: ALL, fields: [
      ['title', 'text', 'Deal', needed], ['client_id', 'ref', 'Client (if we already work with them)', { ref: 'clients' }],
      ['contact', 'text', 'Who we talk to'], ['owner', 'text', 'Who runs it on our side'],
      ['kind', 'pick', 'Kind', pick('new', 'upsell', 'cross-sell', 'renewal')], ['stage_id', 'ref', 'Stage', { ref: 'stages', required: true }],
      ['amount_cents', 'money', 'Amount'], ['billing', 'pick', 'Billed', pick('monthly', 'once')],
      ['cost_cents', 'money', 'What it would cost us (same period)', { ownerOnly: true }], ['expected_start', 'date', 'Expected start'], ['source', 'text', 'Where it came from'],
      ['next_step', 'text', 'Next step'], ['next_date', 'date', 'Next step date'],
      ['notes', 'long', 'About this deal'], ['lost_reason', 'text', 'If lost, why'],
      ['position', 'int', 'Order', { auto: true }], ['stage_since', 'date', 'In this stage since', { auto: true }]] },
    // Changed as one list through /api/stages, so the board always keeps an open, a won and a lost stage.
    stages: { one: 'Stage', read: ALL, write: [], fields: [
      ['name', 'text', 'Stage', needed], ['outcome', 'pick', 'Counts as', pick('open', 'won', 'lost')],
      ['win_pct', 'int', 'Chance to win %', { required: true, max: 100 }], ['stale_days', 'int', 'Flag after (days)', { required: true, max: 365 }],
      ['position', 'int', 'Order', { auto: true }]] },
    // The server adds 'moved' entries itself and nobody can rewrite one.
    notes: { one: 'Note', read: ALL, write: ALL, fields: [
      ['deal_id', 'ref', 'Deal', { ref: 'deals', cascade: true }], ['client_id', 'ref', 'Client', { ref: 'clients' }],
      ['kind', 'pick', 'Kind', pick('note', 'call', 'email', 'meeting')], ['body', 'long', 'What happened', needed],
      ['at', 'text', 'When', { auto: true }], ['author', 'text', 'Who', { auto: true }], ['email', 'text', 'Login', { auto: true }]] },
  },
  forecast: forecastLines,
  async before(ctx, entity, row, before) {
    const { Refused } = ctx;
    if (entity === 'notes') {
      if (!row) { if (before.kind === 'moved' || before.email !== ctx.user.email) throw new Refused(403, 'You can only delete your own notes'); return; }
      if (before) throw new Refused(403, 'Notes are a record: add a new one instead of changing it');
      if (!row.deal_id === !row.client_id) throw new Refused(400, 'A note belongs to one deal or one client');
      Object.assign(row, ctx.stamp());
    }
    if (entity === 'deals' && row && before?.stage_id !== row.stage_id) Object.assign(row, { stage_since: ctx.today, position: 9999 });
  },
  async after(ctx, entity, row, before, id) {
    if (entity !== 'deals' || before?.stage_id === row.stage_id) return;
    const [from] = before ? await ctx.read('stages', before.stage_id) : [];
    const [to] = await ctx.read('stages', row.stage_id);
    await movedNote(ctx, id, from, to, to.outcome === 'lost' ? row.lost_reason : null).run();
  },
  routes: { 'POST move-deal': moveDeal, 'POST stages': saveStages },
};
