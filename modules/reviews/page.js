// Account reviews: the plan, both surveys, the path each review takes and its actions.
import { addDays, daysBetween } from '../../core/dates.js';
import { S, add, api, attempt, can, copy, day, gauges, get, h, has, label, openForm, rows, section, soon, stat, tag, today, when } from '../../core/kernel.js';
import { path } from './rules.js';

const isConsultant = () => S.user.role === 'member';
const unhappy = (t) => (t.seat_score && t.seat_score <= 6) || t.workload === 'no es sostenible';
const PATHS = { fix: ['Fix', 'bad', 'Only the problem and the plan. Nothing to sell on this call.'], steady: ['Steady', 'warn', 'Improvements first. Offer something only if it solves what they raised.'], grow: ['Grow', 'good', 'Ask for a testimonial or referral, and offer the next step.'] };
function reviewCard(r) {
  const client = rows('client_surveys').filter((s) => s.review_id === r.id);
  const team = rows('team_surveys').filter((s) => s.review_id === r.id);
  const acts = rows('actions').filter((a) => a.review_id === r.id);
  const [name, tone, hint] = PATHS[path(client.map((s) => s.overall))];
  const low = team.filter(unhappy);
  return h('article', { class: 'panel' },
    h('div', { class: 'head' }, h('h3', {}, `${get('clients', r.client_id)?.name}: ${r.kind} `, tag(r.status, r.status === 'done' ? 'good' : '')), h('div', { class: 'buttons' }, h('button', { class: 'primary', onclick: attempt(async () => copy((await api('GET', `/api/review/${r.id}`)).text)) }, 'Copy review packet'), can('reviews') && h('button', { onclick: () => openForm('reviews', r) }, 'Edit'))),
    h('p', {}, `${day(r.due_date)}${r.status === 'done' ? '' : `, ${when(r.due_date)}`}${r.outcome ? `. Outcome: ${r.outcome}` : ''}`),
    h('div', { class: 'tracks' },
      h('div', {}, h('h4', {}, 'Client side'), client.length ? [h('p', {}, tag(`${name} path`, tone), ` ${hint}`), client.map((s) => h('div', { class: 'answers' }, h('button', { class: 'small', onclick: () => openForm('client_surveys', s) }, s.respondent), gauges([['Overall', s.overall], ['The person', s.person_score], ['The company', s.company_score]])))] : h('p', { class: 'muted' }, 'No answers yet. Without a score, treat it as Steady at best.'), add('client_surveys', 'Add client answers', { review_id: r.id, date: today })),
      h('div', {}, h('h4', {}, 'Internal side'), has('team_surveys') ? [team.length ? team.map((t) => h('div', { class: 'answers' }, h('button', { class: 'small', onclick: () => openForm('team_surveys', t) }, get('people', t.person_id)?.name), ` load: ${t.workload ?? '?'}`, gauges([['The seat', t.seat_score], ['Us', t.company_score]]))) : h('p', { class: 'muted' }, 'No answers yet.'), low.length > 0 && h('p', { class: 'note' }, 'Talk to them this week, before the client call.'), add('team_surveys', 'Add team answers', { review_id: r.id, date: today })] : h('p', { class: 'muted' }, 'Only owners read the team answers.'))),
    h('h4', {}, 'Action plan'), acts.length ? h('ul', {}, acts.map((a) => h('li', {}, h('button', { class: 'small', onclick: () => openForm('actions', a) }, a.title), ` ${[a.owner, day(a.due_date), a.status].filter(Boolean).join(', ')}`))) : h('p', { class: 'muted' }, 'No actions yet.'), add('actions', 'Add action', { client_id: r.client_id, review_id: r.id, status: 'open' }),
    r.summary && h('p', { class: 'pre' }, r.summary));
}
const open = () => rows('reviews').filter((x) => x.status !== 'done').sort((a, b) => a.due_date.localeCompare(b.due_date));
function reviewsPage() {
  const done = rows('reviews').filter((x) => x.status === 'done').sort((a, b) => b.due_date.localeCompare(a.due_date));
  return [section('Coming up', add('reviews', 'Add review', { kind: 'quarterly', status: 'planned' }), open().map(reviewCard), !open().length && h('p', { class: 'muted' }, 'None planned.')),
    done.length ? h('details', { class: 'fold' }, h('summary', {}, `Done (${done.length})`), done.map(reviewCard)) : null];
}

export default {
  labels: { reviews: (x) => `${get('clients', x.client_id)?.name ?? '?'} ${x.kind}, ${day(x.due_date)}` },
  formNote: (entity) => entity === 'team_surveys' && ['Tus respuestas solo las leen los dueños de la empresa. No se comparten con el cliente.'],
  pages: () => [{ id: 'reviews', name: 'Reviews', show: () => !isConsultant(), draw: reviewsPage }],
  stats: () => { const [next] = open(); return !isConsultant() && [stat(next ? day(next.due_date) : 'None', next ? `next review: ${get('clients', next.client_id)?.name}` : 'reviews planned', next ? soon(next.due_date) : '')]; },
  actionButton: () => add('actions', 'Add action'),
  timeline: (c, from, to) => [{ name: 'Reviews', marks: rows('reviews').filter((x) => x.client_id === c.id && x.due_date >= from && x.due_date <= to).map((x) => ({ date: x.due_date, done: x.status === 'done', text: `${x.kind}, ${day(x.due_date)}` })) }],
  mine() {
    const soonOnes = open().filter((x) => daysBetween(today, x.due_date) <= 14);
    return [section('Encuesta antes de la revisión', null, soonOnes.length ? soonOnes.map((x) => { const done = rows('team_surveys').find((t) => t.review_id === x.id); return h('p', {}, `${label('reviews', x)} `, h('button', { class: done ? '' : 'primary', onclick: () => openForm('team_surveys', done ?? { review_id: x.id, person_id: S.user.person_id, date: today }, 'Encuesta del equipo') }, done ? 'Editar' : 'Responder')); }) : h('p', { class: 'muted' }, 'No hay revisiones en las próximas dos semanas.'))];
  },
  signals(c) {
    const reviews = rows('reviews').filter((x) => x.client_id === c.id);
    const newest = (e) => rows(e).filter((x) => reviews.some((y) => y.id === x.review_id)).sort((a, b) => (b.date ?? '').localeCompare(a.date ?? ''));
    const said = newest('client_surveys');
    const scores = said.filter((x) => x.review_id === said[0]?.review_id).map((x) => x.overall).filter(Boolean);
    const next = open().find((x) => x.client_id === c.id);
    const out = [['Client mood', scores.length ? `${Math.min(...scores)} out of 10` : 'No score yet', scores.length ? PATHS[path(scores)][1] : '', 'reviews'],
      ['Next review', next ? `${day(next.due_date)}, ${when(next.due_date)}` : 'None planned', !next ? 'warn' : next.due_date < today ? 'bad' : daysBetween(today, next.due_date) <= 7 ? 'warn' : 'good', 'reviews']];
    if (has('team_surveys')) { const [last] = newest('team_surveys'); out.push(['Our person', last ? `${last.seat_score ?? '?'} out of 10, load ${{ 'muy baja': 'very low', bien: 'fine', alta: 'high', 'no es sostenible': 'not sustainable' }[last.workload] ?? '?'}` : 'Not asked yet', !last ? '' : unhappy(last) ? 'bad' : last.workload === 'alta' ? 'warn' : 'good', 'reviews']); }
    return out;
  },
  todos() {
    if (isConsultant()) return [];
    const go = () => { location.hash = '#reviews'; };
    const out = rows('actions').filter((x) => x.status === 'open').map((a) => ({ date: a.due_date ?? today, text: a.title, why: [get('clients', a.client_id)?.name, a.owner].filter(Boolean).join(', '), go: () => openForm('actions', a) }));
    for (const x of open().filter((y) => daysBetween(today, y.due_date) <= 21)) {
      const name = get('clients', x.client_id)?.name;
      if (x.status === 'planned' && daysBetween(today, x.due_date) > 0) out.push({ date: addDays(x.due_date, -10), text: `Send the ${name} surveys`, why: `${x.kind} review on ${day(x.due_date)}. Team first, client three days later`, go });
      out.push({ date: x.due_date, text: `${name}: ${x.kind} review`, why: x.kind === '30-day' ? 'Check the baseline and adjust' : x.kind === '60-day' ? 'Does the scope still match the fee?' : 'Happy, still fits, what is next?', go });
    }
    return out;
  },
};
