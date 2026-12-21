import { NOTES, ORDER, pipeline, tell } from '../../core/server/board.js';
import { needed, pick } from '../../core/server/fields.js';
import { same } from '../../core/names.js';

const ALL = ['owner', 'lead'];
const OUTCOMES = ['open', 'hired', 'not now'];

// Hired: they become one of our people, once, and the other modules get to know.
async function hired(ctx, id) {
  const c = await ctx.db.prepare('SELECT * FROM candidates WHERE id = ?').bind(id).first();
  let { person_id } = c;
  if (!person_id) {
    const people = (await ctx.db.prepare('SELECT id, name, email FROM people').all()).results;
    const known = people.find((p) => (c.email && p.email ? p.email.toLowerCase() === c.email.toLowerCase() : same(p.name) === same(c.name)));
    const row = { name: c.name, email: c.email, country: c.country, status: 'active' };
    person_id = known?.id ?? (await ctx.insert('people', row)).id;
    if (!known) await ctx.audit('add', 'people', person_id, null, row);
    await ctx.db.prepare('UPDATE candidates SET person_id = ? WHERE id = ?').bind(person_id, id).run();
  }
  await tell(ctx, 'hired', { candidate_id: id, person_id });
}
const candidates = pipeline({ items: 'candidates', stages: 'hiring_stages', notes: 'candidate_notes', link: 'candidate_id', outcomes: OUTCOMES, what: 'candidates', reached: hired });

export default {
  name: 'hiring',
  title: 'Hiring',
  adds: 'A board of candidates with your own stages. When one is hired, they join your people and their documents are prepared.',
  entities: {
    candidates: { one: 'Candidate', read: ALL, write: ALL, fields: [
      ['name', 'text', 'Full name', needed], ['role', 'text', 'Role', needed], ['stage_id', 'ref', 'Stage', { ref: 'hiring_stages', required: true }],
      ['email', 'email', 'Email'], ['country', 'text', 'Country'], ['client_id', 'ref', 'For which client (if you know)', { ref: 'clients' }],
      ['source', 'text', 'Where they came from'], ['owner', 'text', 'Who runs it on our side'], ['cv', 'text', 'Link to the CV or profile'],
      ['english', 'text', 'English'], ['test_result', 'text', 'Skills test'],
      ['asks_cents', 'money', 'What they ask, a month', { ownerOnly: true }], ['pay_cents', 'money', 'What we offer, a month', { ownerOnly: true }], ['expected_start', 'date', 'Start date'],
      ['next_step', 'text', 'Next step'], ['next_date', 'date', 'Next step date'], ['notes', 'long', 'About them'], ['lost_reason', 'text', 'If not now, why'],
      ['person_id', 'ref', 'Person', { ref: 'people', auto: true }], ...ORDER] },
    // Changed as one list through /api/hiring-stages.
    hiring_stages: { one: 'Stage', small: true, read: ALL, write: [], fields: [
      ['name', 'text', 'Stage', needed], ['outcome', 'pick', 'Counts as', pick(...OUTCOMES)], ['stale_days', 'int', 'Flag after (days)', { required: true, max: 365 }], ['position', 'int', 'Order', { auto: true }]] },
    candidate_notes: { one: 'Note', read: ALL, write: ALL, fields: [['candidate_id', 'ref', 'Candidate', { ref: 'candidates', required: true, cascade: true }], ...NOTES] },
  },
  before: candidates.before,
  after: candidates.after,
  async facts(ctx, doc) {
    const c = doc.candidate_id && await ctx.db.prepare('SELECT * FROM candidates WHERE id = ?').bind(doc.candidate_id).first();
    if (!c) return {};
    const client = c.client_id && await ctx.db.prepare('SELECT name FROM clients WHERE id = ?').bind(c.client_id).first();
    return { person_id: c.person_id, for: c.name, 'candidate.name': c.name, 'candidate.email': c.email, 'candidate.country': c.country, 'candidate.role': c.role, 'candidate.client': client?.name, 'candidate.start': c.expected_start, 'candidate.pay': c.pay_cents && ctx.money(c.pay_cents, doc.currency) };
  },
  routes: { 'POST move-candidate': candidates.move, 'POST hiring-stages': candidates.saveStages },
};
