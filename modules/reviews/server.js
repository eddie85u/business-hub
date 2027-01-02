import { needed, pick } from '../../core/server/fields.js';
import { daysBetween } from '../../core/dates.js';
import { scopeCheck } from '../workload/rules.js';
import { STATUS, firstReviews, moved, nextQuarterly, path } from './rules.js';

const ALL = ['owner', 'lead'];
const OWN = ['owner', 'lead', 'member'];

// The text to paste into the review model. It goes into an AI tool, so it leaves out
// costs, fees, and the client's and our people's names. Typed answers can still mention them.
async function packet(ctx, _body, id) {
  if (!ctx.canRead('client_surveys')) throw new ctx.Refused(403, 'Not allowed');
  const [review] = await ctx.read('reviews', id);
  if (!review) throw new ctx.Refused(404, 'Not found');
  const all = async (e, f) => (await ctx.read(e)).filter(f);
  const seats = await all('engagements', (e) => e.client_id === review.client_id && !e.end_date);
  const loads = await all('workloads', (w) => seats.some((s) => s.id === w.engagement_id));
  const surveys = await all('client_surveys', (s) => s.review_id === id);
  const team = await all('team_surveys', (s) => s.review_id === id);
  const actions = await all('actions', (a) => a.client_id === review.client_id);
  const answers = (entity, row, skip) => ctx.reg.entities[entity].fields.filter(([n]) => !skip.includes(n) && row[n] !== null).map(([n, , label, o]) => `- ${label}: ${o?.names?.[row[n]] ?? row[n]}`);
  const out = [`Review: ${review.kind}, ${review.due_date}`, `Path by score: ${path(surveys.map((s) => s.overall))}`, ''];
  for (const s of seats) {
    const check = scopeCheck(loads.filter((w) => w.engagement_id === s.id));
    out.push(`## Seat: ${s.role}`, `Since ${s.start_date}. ${s.hours_week ?? '?'} hours a week.`, `Scope: ${s.scope ?? 'not known'}`, `What reopens the fee: ${s.scope_triggers ?? 'not known'}`, `Weeks of workload logged: ${check.weeks}${check.ready ? '' : ' (too few to compare: six needed)'}`);
    for (const m of check.metrics) out.push(`- ${m.key}: baseline ${m.base.toFixed(1)}, now ${m.now === null ? 'not known' : m.now.toFixed(1)}${m.change === null ? '' : ` (${m.change >= 0 ? '+' : ''}${Math.round(m.change * 100)}%)`}`);
    out.push('Asked for outside the scope:', ...(check.extras.length ? check.extras.map((x) => `- week of ${x.week}: ${x.text}`) : ['- none logged']), '');
  }
  out.push('## Client survey', ...(surveys.length ? surveys.flatMap((s, i) => [`Client contact ${i + 1}:`, ...answers('client_surveys', s, ['review_id', 'respondent', 'date'])]) : ['Not answered yet']), '');
  if (ctx.canRead('team_surveys')) out.push('## Team survey (internal, never quote to the client)', ...(team.length ? team.flatMap((s) => answers('team_surveys', s, ['review_id', 'person_id', 'date'])) : ['Not answered yet']), '');
  out.push('## What our team needs from the client (agreed to share, after listening first)', review.team_asks || 'Nothing prepared yet', '');
  out.push('## Actions so far', ...(actions.length ? actions.map((a) => `- [${a.status}] ${a.title} (${a.owner ?? 'no owner'}, ${a.due_date ?? 'no date'})`) : ['- none']));
  return { text: out.join('\n') };
}

export default {
  name: 'reviews',
  title: 'Account reviews',
  adds: 'Planned 30-day, 60-day and quarterly reviews, each with an internal meeting before the client one, client and team surveys, and an action plan.',
  entities: {
    reviews: { one: 'Review', read: OWN, write: ALL, fields: [
      ['client_id', 'ref', 'Client', { ref: 'clients', required: true }],
      ['kind', 'pick', 'Kind', pick('30-day', '60-day', 'quarterly')], ['due_date', 'date', 'Client review', needed],
      ['internal_date', 'date', 'Internal review (empty: 10 days before)'], ['status', 'pick', 'Done so far', pick(...STATUS)],
      ['team_asks', 'long', 'What our team needs, to tell the client', { hideOwn: true }],
      ['outcome', 'pick', 'Outcome', { hideOwn: true, options: ['business as usual', 'scope trimmed', 'fee changed', 'fix plan'] }],
      ['summary', 'long', 'Summary', { hideOwn: true }]] },
    client_surveys: { one: 'Client survey', read: ALL, write: ALL, fields: [
      ['review_id', 'ref', 'Review', { ref: 'reviews', required: true }], ['respondent', 'text', 'Who answered', needed],
      ['date', 'date', 'Date'], ['overall', 'score', 'Happy with us overall'], ['person_score', 'score', 'The person in the seat'],
      ['company_score', 'score', 'The company'], ['keep', 'long', 'Working well'], ['change', 'long', 'One thing to change'],
      ['scope_changes', 'long', 'What changed in the work'], ['upcoming', 'long', 'Coming in the next 3 months'],
      ['wish', 'long', "Work they wish wasn't on their plate"]] },
    team_surveys: { one: 'Team survey', read: ['owner', 'member'], write: ['owner', 'member'], fields: [
      ['review_id', 'ref', 'Review', { ref: 'reviews', required: true }], ['person_id', 'ref', 'Person', { ref: 'people', required: true }],
      ['date', 'date', 'Date'], ['seat_score', 'score', 'How do you feel on this account?'],
      // The words kept in the database stay as they were first written; people read the English ones.
      ['workload', 'pick', 'How is your workload?', { options: ['muy baja', 'bien', 'alta', 'no es sostenible'], names: { 'muy baja': 'very low', bien: 'fine', alta: 'high', 'no es sostenible': 'not sustainable' } }],
      ['hours_week', 'num', 'Hours in a normal week'], ['extra_tasks', 'long', 'Tasks outside the first plan'],
      ['time_sinks', 'long', 'What takes more of your time than it should?'],
      ['client_support', 'long', 'Access, instructions and answers from the client'],
      ['for_client', 'long', 'What do you need from the client to work better?'],
      ['share_ok', 'pick', 'May we tell the client?', { options: ['sí', 'no, queda entre nosotros'], names: { sí: 'yes', 'no, queda entre nosotros': 'no, it stays between us' } }], ['training', 'long', 'Support or training that would help'],
      ['opportunities', 'long', 'What else does the client need?'], ['company_score', 'score', 'How do we support you as a company?'],
      ['other', 'long', 'Anything else?']] },
    actions: { one: 'Action', read: ALL, write: ALL, fields: [
      ['title', 'text', 'Action', needed], ['client_id', 'ref', 'Client', { ref: 'clients', required: true }],
      ['review_id', 'ref', 'Review', { ref: 'reviews' }], ['owner', 'text', 'Owner'], ['due_date', 'date', 'Due'],
      ['status', 'pick', 'Status', pick('open', 'done')]] },
  },
  needs: ['services'],
  own: {
    reviews: { where: 'client_id IN (SELECT client_id FROM engagements WHERE id IN (SELECT engagement_id FROM assignments WHERE person_id = ?1))' },
    team_surveys: { where: 'person_id = ?1', check: async (ctx, row) => row.person_id === ctx.user.person_id && (await ctx.read('reviews', row.review_id)).length === 1 },
  },
  before(ctx, entity, row, before) {
    // Our own meeting, when it had a date of its own, moves with the client's, unless it already happened or got a new date too.
    if (entity !== 'reviews' || !row || !before || row.due_date === before.due_date) return;
    if (row.internal_date && row.internal_date === before.internal_date && STATUS.indexOf(before.status) < 2) row.internal_date = moved(before, daysBetween(before.due_date, row.due_date)).internal_date;
  },
  async after(ctx, entity, row, before, id) {
    // The later open reviews of that client keep their distance. Correcting the date of a closed one moves nothing.
    if (entity === 'reviews' && before && before.status !== 'done' && row.client_id === before.client_id && row.due_date !== before.due_date) {
      const later = (await ctx.read('reviews')).filter((r) => r.client_id === row.client_id && r.id !== id && r.status !== 'done' && r.due_date > before.due_date);
      for (const r of later) {
        const to = moved(r, daysBetween(before.due_date, row.due_date));
        await ctx.db.prepare('UPDATE reviews SET due_date = ?, internal_date = ? WHERE id = ?').bind(to.due_date, to.internal_date, r.id).run();
        await ctx.audit('change', 'reviews', r.id, { due_date: r.due_date, internal_date: r.internal_date }, to);
      }
    }
    // A new seat brings its day-30 and day-60 reviews with it.
    if (entity === 'engagements' && !before) for (const r of firstReviews(row.start_date)) await ctx.insert('reviews', { client_id: row.client_id, ...r });
    // Closing a 60-day or quarterly review plans the next quarterly one.
    if (entity === 'reviews' && row.status === 'done' && before?.status !== 'done' && row.kind !== '30-day') {
      const later = await ctx.db.prepare("SELECT 1 AS x FROM reviews WHERE client_id = ? AND status <> 'done' AND id <> ? AND due_date > ?").bind(row.client_id, id, row.due_date).first();
      if (!later) await ctx.insert('reviews', { client_id: row.client_id, kind: 'quarterly', due_date: nextQuarterly(row.due_date) });
    }
  },
  routes: { 'GET review': packet },
};
