// Candidates: a board, and one panel with the whole story of each.
import { board, daysIn, needs, nextStep, stageEditor, stepper, trail } from '../../core/board.js';
import { S, api, ask, can, closeDialog, day, draw, get, h, money, openForm, owner, refresh, rows, show, slot, soon, staff, stat, tag, toast, today, when } from '../../core/kernel.js';

const OUTCOMES = ['open', 'hired', 'not now'];
const SHARED = { items: 'candidates', notes: 'candidate_notes', link: 'candidate_id' };
const stages = () => [...rows('hiring_stages')].sort((a, b) => a.position - b.position);
const stageOf = (c) => get('hiring_stages', c.stage_id) ?? { name: '?', outcome: 'open', stale_days: 0 };
const active = () => rows('candidates').filter((c) => stageOf(c).outcome === 'open');
const about = (c) => [c.role, get('clients', c.client_id)?.name].filter(Boolean).join(', ');
const add = (stage_id) => openForm('candidates', { stage_id, owner: S.user.name }, null, panel);
const editStages = () => stageEditor({ url: '/api/hiring-stages', stages: stages(), outcomes: OUTCOMES, columns: [['stale_days', 'Flag after days', 365]], fresh: { stale_days: 7 }, hint: 'Drag to reorder. A candidate is flagged when they wait longer than these days; 0 turns that off.' });

async function move(c, stage_id, before_id = null) {
  const to = get('hiring_stages', stage_id);
  const changed = c.stage_id !== stage_id;
  let reason;
  if (to.outcome === 'not now' && changed) {
    reason = await ask(`Why not ${c.name}, for now?`, 'For example: English, pay, better for another role');
    if (reason === null) { await draw(); return; }
  }
  try {
    await api('POST', '/api/move-candidate', { id: c.id, stage_id, before_id, reason });
    if (changed) toast(`${c.name}: moved to ${to.name}`);
  } catch (e) { toast(e.message, 'bad'); }
  await refresh();
  if (to.outcome === 'hired' && changed) panel(c.id);
}
function card(c, s) {
  const late = s.outcome === 'open' ? needs(c, s) : null;
  return [h('b', {}, c.name), h('span', { class: 'muted' }, [about(c), c.country].filter(Boolean).join(', ')), c.english && h('span', {}, tag(`English ${c.english}`)),
    s.outcome === 'open' && h('small', { class: late ? (c.next_date && c.next_date < today ? 'bad' : 'warn') : '' }, late ?? [c.next_step, c.next_date && when(c.next_date)].filter(Boolean).join(', ')),
    s.outcome === 'not now' && c.lost_reason && h('small', {}, c.lost_reason)];
}
function hiringPage() {
  const list = active();
  const last = stages().filter((s) => s.outcome === 'open').at(-1);
  const stuck = list.filter((c) => needs(c, stageOf(c))).length;
  const hired = rows('candidates').filter((c) => stageOf(c).outcome === 'hired').length;
  return [h('div', { class: 'head' }, h('h2', {}, 'Hiring'), can('candidates') && h('div', { class: 'buttons' }, h('button', { onclick: editStages }, 'Edit stages'), h('button', { class: 'primary', onclick: () => add(stages()[0].id) }, 'Add candidate'))),
    h('div', { class: 'stats' }, stat(String(list.length), list.length === 1 ? 'candidate in progress' : 'candidates in progress'), stat(String(list.filter((c) => c.stage_id === last.id).length), `in ${last.name}`), stat(String(hired), 'hired', hired ? 'good' : ''), stat(String(stuck), stuck === 1 ? 'needs a push' : 'need a push', stuck ? 'warn' : 'good')),
    h('p', { class: 'muted' }, 'Drag a card to move it. Click it for the full story and to add a note.'),
    board({ name: 'candidates', items: 'candidates', stages: stages(), outcomes: OUTCOMES, what: 'a candidate', card, open: (c) => panel(c.id), add, move })];
}
function panel(id) {
  const c = get('candidates', id);
  if (!c) { closeDialog(); return; }
  const again = () => panel(id);
  const s = stageOf(c);
  const late = s.outcome === 'open' ? needs(c, s) : null;
  const fact = (t, v) => v && h('div', {}, h('dt', {}, t), h('dd', {}, v));
  const person = get('people', c.person_id);
  const pay = (v) => owner() && v && money(v);
  show(h('div', {},
    h('div', { class: 'head' }, h('h2', {}, c.name), h('div', { class: 'buttons' }, can('candidates') && h('button', { onclick: () => openForm('candidates', c, null, panel) }, 'Edit'), h('button', { onclick: closeDialog }, 'Close'))),
    stepper({ ...SHARED, stages: stages(), outcomes: OUTCOMES, item: c, go: async (to) => { await move(c, to); again(); } }),
    late && h('p', { class: 'note' }, late),
    s.outcome === 'hired' && person && h('div', { class: 'note good buttons' }, h('b', {}, 'Hired. Now set them up:'), slot('afterHired', c, person), h('span', {}, 'They can log in only after an owner adds their login in Team.')),
    slot('papers', { candidate_id: id, person_id: c.person_id }),
    h('div', { class: 'deal' },
      h('div', {}, h('dl', {}, fact('Role', c.role), fact('For', get('clients', c.client_id)?.name), fact('Email', c.email), fact('Country', c.country), fact('English', c.english), fact('Skills test', c.test_result), fact('They ask, a month', pay(c.asks_cents)), fact('We offer, a month', pay(c.pay_cents)), fact('Start date', day(c.expected_start)), fact('Came from', c.source), fact('Who runs it', c.owner), fact('CV', c.cv && (/^https:\/\//.test(c.cv) ? h('a', { href: c.cv, target: '_blank', rel: 'noopener' }, 'Open it') : c.cv)), fact('In this stage', daysIn(c) !== null && `${daysIn(c)} day${daysIn(c) === 1 ? '' : 's'}`), fact('Why not now', c.lost_reason)),
        s.outcome === 'open' && [h('h4', {}, 'Next step'), h('p', {}, c.next_step ?? 'None yet', c.next_date && [' ', tag(when(c.next_date), soon(c.next_date))]), can('candidates') && h('button', { class: 'small', onclick: () => nextStep({ ...SHARED, name: c.name }, c, again) }, c.next_step ? 'Done, set the next one' : 'Set a next step')],
        c.notes && [h('h4', {}, 'About them'), h('p', { class: 'pre' }, c.notes)]),
      h('div', {}, trail('candidate_notes', 'candidate_id', id, rows('candidate_notes').filter((x) => x.candidate_id === id), again)))), true);
}

export default {
  pages: () => [{ id: 'hiring', name: 'Hiring', group: 'Team', show: () => staff(), draw: hiringPage }],
  todos: () => active().filter((c) => c.next_date).map((c) => ({ date: c.next_date, text: c.next_step ?? c.name, why: `${c.name}, ${about(c)}`, go: () => panel(c.id) })),
};
