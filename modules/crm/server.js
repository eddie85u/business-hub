import { NOTES, ORDER, pipeline, tell } from '../../core/server/board.js';
import { needed, pick } from '../../core/server/fields.js';
import { forecastLines } from './rules.js';

const ALL = ['owner', 'lead'];
const deals = pipeline({ items: 'deals', stages: 'stages', notes: 'notes', link: 'deal_id', outcomes: ['open', 'won', 'lost'], what: 'deals', reached: (ctx, id) => tell(ctx, 'won', id) });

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
      ...ORDER] },
    // Changed as one list through /api/stages, so the board always keeps an open, a won and a lost stage.
    stages: { one: 'Stage', small: true, read: ALL, write: [], fields: [
      ['name', 'text', 'Stage', needed], ['outcome', 'pick', 'Counts as', pick('open', 'won', 'lost')],
      ['win_pct', 'int', 'Chance to win %', { required: true, max: 100 }], ['stale_days', 'int', 'Flag after (days)', { required: true, max: 365 }],
      ['position', 'int', 'Order', { auto: true }]] },
    // The server adds 'moved' entries itself and nobody can rewrite one.
    notes: { one: 'Note', read: ALL, write: ALL, fields: [
      ['deal_id', 'ref', 'Deal', { ref: 'deals', cascade: true }], ['client_id', 'ref', 'Client', { ref: 'clients' }],
      ...NOTES] },
  },
  forecast: forecastLines,
  async before(ctx, entity, row, before) {
    if (entity === 'notes' && row && !before && !row.deal_id === !row.client_id) throw new ctx.Refused(400, 'A note belongs to one deal or one client');
    await deals.before(ctx, entity, row, before);
  },
  after: deals.after,
  // What a document can take from the deal it is for.
  async facts(ctx, doc) {
    const d = doc.deal_id && await ctx.db.prepare('SELECT * FROM deals WHERE id = ?').bind(doc.deal_id).first();
    return d ? { client_id: d.client_id, for: d.title, 'deal.title': d.title, 'deal.contact': d.contact, 'deal.amount': d.amount_cents && `${ctx.money(d.amount_cents, doc.currency)}${d.billing === 'once' ? ', one time' : ''}`, 'deal.start': d.expected_start } : {};
  },
  routes: { 'POST move-deal': deals.move, 'POST stages': deals.saveStages },
};
