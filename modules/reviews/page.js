// Account reviews: the plan, both surveys, the path each review takes and its actions.
import { addDays, daysBetween } from '../../core/dates.js';
import { S, add, api, attempt, can, copy, day, gauges, get, h, has, label, openForm, refresh, rows, section, soon, staff, stat, tag, toast, today, when } from '../../core/kernel.js';
import { internalOn, newcomer, path, steps } from './rules.js';

// The answers were first kept in Spanish, and those words stay in the database: people read these.
const LOAD = { 'muy baja': 'very low', bien: 'fine', alta: 'high', 'no es sostenible': 'not sustainable' };
const unhappy = (t) => (t.seat_score && t.seat_score <= 6) || t.workload === 'no es sostenible';
// What the team lets us tell the client. With no clear yes it stays between us.
const sharable = (team) => team.filter((t) => t.for_client && t.share_ok === 'sí').map((t) => t.for_client).join('\n');
const PATHS = { fix: ['Fix', 'bad', 'Only the problem and the plan. Nothing to sell on this call.'], steady: ['Steady', 'warn', 'Improvements first. Offer something only if it solves what they raised.'], grow: ['Grow', 'good', 'Ask for a testimonial or referral, and offer the next step.'] };
// Says which other reviews moved along with one.
const dates = () => new Map(rows('reviews').map((r) => [r.id, r.due_date]));
const tellMoved = (was, id) => { const also = rows('reviews').filter((r) => r.id !== id && was.has(r.id) && was.get(r.id) !== r.due_date); if (also.length) toast(`Saved. Also moved: ${also.map((r) => `${r.kind} to ${day(r.due_date)}`).join(', ')}`); };
const edit = (r, title) => { const was = dates(); openForm('reviews', r, title, () => tellMoved(was, r.id)); };
// Closing asks for the day it really happened: today, unless it was held on its date or just after.
const close = (r) => { const late = daysBetween(r.due_date, today); edit({ ...r, status: 'done', due_date: late >= 0 && late <= 3 ? r.due_date : today }, 'Close the review'); };
function newcomerNote(c) {
  const n = can('reviews') && newcomer(S.data, c.id, today);
  if (!n) return null;
  const go = attempt(async () => { const was = dates(); await api('PUT', `/api/rows/reviews/${n.review.id}`, { ...n.review, due_date: n.due }); await refresh(); toast(`Moved to ${day(n.due)}`); tellMoved(was, n.review.id); });
  return h('div', { class: 'note newcomer' }, h('p', {}, h('b', {}, `${get('people', n.person_id)?.name} ${n.since > today ? 'starts' : 'is new'} at ${c.name} ${n.since > today ? 'on' : 'since'} ${day(n.since)}. `), `Their first 30 days end on ${day(n.due)}.${n.review ? ` The ${n.review.kind} review is on ${day(n.review.due_date)}, too early to judge their work. The later ones move too.` : ' No review is planned around then.'}`),
    n.review ? h('button', { onclick: go }, `Move it to ${day(n.due)}`) : h('button', { onclick: () => openForm('reviews', { client_id: c.id, kind: '30-day', due_date: n.due, status: 'planned' }) }, `Plan one for ${day(n.due)}`));
}
function reviewCard(r) {
  const client = rows('client_surveys').filter((s) => s.review_id === r.id);
  const team = rows('team_surveys').filter((s) => s.review_id === r.id);
  const acts = rows('actions').filter((a) => a.review_id === r.id);
  const [name, tone, hint] = PATHS[path(client.map((s) => s.overall))];
  const low = team.filter(unhappy);
  const plan = steps(r);
  const now = plan.find((s) => s.now);
  const advance = attempt(async () => { await api('PUT', `/api/rows/reviews/${r.id}`, { ...r, status: now.status }); await refresh(); toast(`${now.name} done`); });
  const ready = sharable(team);
  return h('article', { class: 'panel' },
    h('div', { class: 'head' }, h('h3', {}, `${get('clients', r.client_id)?.name}: ${r.kind}`), h('div', { class: 'buttons' }, h('button', { onclick: attempt(async () => copy((await api('GET', `/api/review/${r.id}`)).text)) }, 'Copy review packet'), can('reviews') && h('button', { onclick: () => edit(r) }, 'Edit'))),
    r.outcome && h('p', {}, `Outcome: ${r.outcome}`),
    h('ol', { class: 'review-steps' }, plan.map((s) => h('li', { class: s.done ? 'past' : s.now ? (s.date < today ? 'next late' : 'next') : '', 'aria-current': s.now ? 'step' : null }, h('b', {}, s.name), h('span', {}, s.done ? 'Done' : s.now ? `${day(s.date)}, ${when(s.date)}` : day(s.date))))),
    now && can('reviews') && h('p', {}, h('button', { class: 'primary', onclick: now.status === 'done' ? () => close(r) : advance }, `${now.name}: mark as done`)),
    h('div', { class: 'tracks' },
      h('div', {}, h('h4', {}, 'Internal, first'), has('team_surveys') ? [team.length ? team.map((t) => h('div', { class: 'answers' }, h('button', { class: 'small', onclick: () => openForm('team_surveys', t) }, get('people', t.person_id)?.name), ` load: ${LOAD[t.workload] ?? t.workload ?? '?'}`, gauges([['The seat', t.seat_score], ['Us', t.company_score]]))) : h('p', { class: 'muted' }, 'No answers yet.'), low.length > 0 && h('p', { class: 'note' }, 'Talk to them this week, before the client call.'), add('team_surveys', 'Add team answers', { review_id: r.id, date: today })] : h('p', { class: 'muted' }, 'Only owners read the team answers.')),
      h('div', {}, h('h4', {}, 'Client, after'), client.length ? [h('p', {}, tag(`${name} path`, tone), ` ${hint}`), client.map((s) => h('div', { class: 'answers' }, h('button', { class: 'small', onclick: () => openForm('client_surveys', s) }, s.respondent), gauges([['Overall', s.overall], ['The person', s.person_score], ['The company', s.company_score]])))] : h('p', { class: 'muted' }, 'No answers yet. Without a score, treat it as Steady at best.'), add('client_surveys', 'Add client answers', { review_id: r.id, date: today }))),
    h('h4', {}, 'On the client call'), h('p', {}, 'Listen first. Then tell them what our team needs to work better:'), r.team_asks ? h('p', { class: 'pre' }, r.team_asks) : h('p', { class: 'muted' }, 'Nothing prepared yet.'), can('reviews') && h('button', { class: 'small', onclick: () => openForm('reviews', { ...r, team_asks: r.team_asks || ready }, 'What we tell the client') }, r.team_asks ? 'Change it' : ready ? 'Prepare it from the team answers' : 'Write it'),
    h('h4', {}, 'Action plan'), acts.length ? h('ul', {}, acts.map((a) => h('li', {}, h('button', { class: 'small', onclick: () => openForm('actions', a) }, a.title), ` ${[a.owner, day(a.due_date), a.status].filter(Boolean).join(', ')}`))) : h('p', { class: 'muted' }, 'No actions yet.'), add('actions', 'Add action', { client_id: r.client_id, review_id: r.id, status: 'open' }),
    r.summary && h('p', { class: 'pre' }, r.summary));
}
const open = () => rows('reviews').filter((x) => x.status !== 'done').sort((a, b) => a.due_date.localeCompare(b.due_date));
function reviewsPage() {
  const done = rows('reviews').filter((x) => x.status === 'done').sort((a, b) => b.due_date.localeCompare(a.due_date));
  return [section('Coming up', add('reviews', 'Add review', { kind: 'quarterly', status: 'planned' }), rows('clients').map(newcomerNote).filter(Boolean), open().map(reviewCard), !open().length && h('p', { class: 'muted' }, 'None planned.')),
    done.length ? h('details', { class: 'fold' }, h('summary', {}, `Done (${done.length})`), done.map(reviewCard)) : null];
}

export default {
  labels: { reviews: (x) => `${get('clients', x.client_id)?.name ?? '?'} ${x.kind}, ${day(x.due_date)}` },
  formNote: (entity) => (entity === 'reviews' ? ['If you move the client review, the later ones of that client move the same number of days, so the time between them stays. When you close it, put the day it really happened.'] : entity === 'team_surveys' && ['Only the owners of the company read your answers. We tell the client only what you need from them, and only if you say yes.']),
  pages: () => [{ id: 'reviews', name: 'Reviews', group: 'Clients', show: () => staff(), draw: reviewsPage }],
  stats: () => { const [next] = open(); return staff() && [stat(next ? day(next.due_date) : 'None', next ? `next review: ${get('clients', next.client_id)?.name}` : 'reviews planned', next ? soon(next.due_date) : '')]; },
  actionButton: () => add('actions', 'Add action'),
  timeline: (c, from, to) => [{ name: 'Reviews', marks: rows('reviews').filter((x) => x.client_id === c.id).flatMap((x) => { const ours = steps(x)[1]; return [!ours.done && { date: ours.date, soft: true, text: 'internal' }, { date: x.due_date, done: x.status === 'done', text: `${x.kind}, ${day(x.due_date)}` }]; }).filter((x) => x && x.date >= from && x.date <= to) }],
  mine() {
    const soonOnes = open().filter((x) => daysBetween(today, internalOn(x)) <= 14);
    return [section('Survey before the review', null, soonOnes.length ? soonOnes.map((x) => { const done = rows('team_surveys').find((t) => t.review_id === x.id); return h('p', {}, `${get('clients', x.client_id)?.name} ${x.kind}. Internal meeting: ${day(internalOn(x))}. With the client: ${day(x.due_date)}. `, h('button', { class: done ? '' : 'primary', onclick: () => openForm('team_surveys', done ?? { review_id: x.id, person_id: S.user.person_id, date: today }, 'Team survey') }, done ? 'Edit' : 'Answer')); }) : h('p', { class: 'muted' }, 'No internal review in the next two weeks.'))];
  },
  signals(c) {
    const reviews = rows('reviews').filter((x) => x.client_id === c.id);
    const newest = (e) => rows(e).filter((x) => reviews.some((y) => y.id === x.review_id)).sort((a, b) => (b.date ?? '').localeCompare(a.date ?? ''));
    const said = newest('client_surveys');
    const scores = said.filter((x) => x.review_id === said[0]?.review_id).map((x) => x.overall).filter(Boolean);
    const next = open().find((x) => x.client_id === c.id);
    const out = [['Client mood', scores.length ? `${Math.min(...scores)} out of 10` : 'No score yet', scores.length ? PATHS[path(scores)][1] : '', 'reviews'],
      ['Next review', next ? `${day(next.due_date)}, ${when(next.due_date)}` : 'None planned', !next ? 'warn' : next.due_date < today ? 'bad' : daysBetween(today, next.due_date) <= 7 ? 'warn' : 'good', 'reviews']];
    if (has('team_surveys')) { const [last] = newest('team_surveys'); out.push(['Our person', last ? `${last.seat_score ?? '?'} out of 10, load ${LOAD[last.workload] ?? '?'}` : 'Not asked yet', !last ? '' : unhappy(last) ? 'bad' : last.workload === 'alta' ? 'warn' : 'good', 'reviews']); }
    return out;
  },
  todos() {
    if (!staff()) return [];
    const go = () => { location.hash = '#reviews'; };
    const out = rows('actions').filter((x) => x.status === 'open').map((a) => ({ date: a.due_date ?? today, text: a.title, why: [get('clients', a.client_id)?.name, a.owner].filter(Boolean).join(', '), go: () => openForm('actions', a) }));
    for (const c of rows('clients')) { const n = can('reviews') && newcomer(S.data, c.id, today); if (n && daysBetween(n.since, today) <= 14) out.push({ date: today, text: `${c.name}: new person, check the review date`, why: `${get('people', n.person_id)?.name} since ${day(n.since)}. Their first 30 days end on ${day(n.due)}`, go }); }
    // The step that comes next, and always the client's date once it is near.
    for (const x of open()) {
      const name = get('clients', x.client_id)?.name;
      const step = steps(x).find((s) => s.now);
      const WHY = { 'Team survey': `Before our internal review on ${day(internalOn(x))}`, 'Internal review': `How our person is doing and what they need, before the client on ${day(x.due_date)}`, 'Client survey': `Before the ${x.kind} review on ${day(x.due_date)}` };
      if (WHY[step.name] && daysBetween(today, step.date) <= 14) out.push({ date: step.date, text: step.name === 'Internal review' ? `${name}: internal review` : `Send the ${name} ${step.name.toLowerCase()}`, why: WHY[step.name], go });
      if (daysBetween(today, x.due_date) <= 21) out.push({ date: x.due_date, text: `${name}: ${x.kind} review`, why: `${x.kind === '30-day' ? 'Check the baseline and adjust' : x.kind === '60-day' ? 'Does the scope still match the fee?' : 'Happy, still fits, what is next?'} Listen first, then what our team needs`, go });
    }
    return out;
  },
};
