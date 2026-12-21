// Tasks: a board by stage, one page for each task with what people wrote on it, and the owners' list on Today.
import { board } from '../../core/board.js';
import { S, add, api, at, attempt, back, can, closeDialog, count, day, draw, get, h, openForm, owner, refresh, rows, section, show, soon, staff, tag, toast, today, when } from '../../core/kernel.js';
import { NAMES, STAGES, fresh, order } from './rules.js';

const FIRST = 5;
let whose; // the name chosen; undefined is "the person looking, if something waits for them"
const store = { get: (k) => { try { return localStorage.getItem(k) ?? ''; } catch { return ''; } }, set: (k, v) => { try { if (v) localStorage.setItem(k, v); else localStorage.removeItem(k); } catch { /* private window */ } } };

const all = () => [...rows('pendings')].sort(order);
const open = () => all().filter((p) => p.status !== 'done');
const news = (p) => fresh(S.tasks?.notes ?? [], S.tasks?.seen ?? {}, p.id);
const unread = () => rows('pendings').filter((p) => news(p) > 0);
const mine = (p) => p.who === S.user.name || (S.user.person_id && p.person_id === S.user.person_id);
const go = (p) => { location.hash = `#tasks/${p.id}`; };
const mayMove = (p) => can('pendings') || mine(p);
const due = (p) => p.due_date && (p.due_date < today && p.status !== 'done' ? when(p.due_date) : `due ${when(p.due_date)}`);
const tags = (p) => [news(p) > 0 && tag(`${news(p)} new`, 'good'), p.important === 'yes' && tag('Important', 'warn')];
const move = attempt(async (p, status, text) => { await api('POST', '/api/task-stage', { id: p.id, status, answer: text }); await refresh(); toast(NAMES[status]); });

/* ---------- the list of people and the board ---------- */
function choose(list) {
  const names = [...new Set(list.map((p) => p.who))].sort((a, b) => (b === S.user.name) - (a === S.user.name));
  const now = whose === '' || names.includes(whose) ? whose : names.includes(S.user.name) ? S.user.name : '';
  const pill = (name, text, n) => h('button', { 'aria-pressed': String(now === name), onclick: () => { whose = name; draw(); } }, `${text} (${n})`);
  return { picked: list.filter((p) => !now || p.who === now), pills: names.length > 1 && h('div', { class: 'buttons pickrow', role: 'group', 'aria-label': 'Who does it' }, names.map((n) => pill(n, n === S.user.name ? 'You' : n, list.filter((p) => p.who === n).length)), pill('', 'All', list.length)) };
}
const card = (p) => [h('b', {}, p.title), h('span', { class: 'muted' }, [p.who, get('clients', p.client_id)?.name].filter(Boolean).join(' · ')), p.due_date && p.status !== 'done' && h('small', { class: soon(p.due_date) }, due(p)), tags(p).some(Boolean) && h('span', {}, tags(p))];
function boardPage() {
  const { picked, pills } = choose(all());
  const done = picked.filter((p) => p.status === 'done').sort((a, b) => b.id - a.id);
  const shown = [...picked.filter((p) => p.status !== 'done'), ...done.slice(0, 10)];
  const stages = STAGES.filter((s) => s !== 'answered' || owner() || shown.some((p) => p.status === s)).map((s) => ({ id: s, name: NAMES[s], outcome: s === 'done' ? 'done' : 'open' }));
  const drop = (p, status) => (status === 'answered' && !p.answer ? (draw(), answer(p)) : p.status === status ? draw() : mayMove(p) ? move(p, status) : (toast('Only the person who has this task can move it', 'bad'), draw()));
  return [section('Tasks', add('pendings', 'Add a task', { who: S.user.name, status: 'open', important: 'no', shared: owner() ? 'no' : 'yes' }),
    h('p', { class: 'muted' }, owner() ? 'What each person has to answer or do. A task stays between owners until you share it with the team.' : 'What each person has to do, for the clients you work with.'), pills),
  board({ name: 'tasks', items: 'pendings', list: shown, at: (p) => p.status, stages, outcomes: ['open', 'done', 'lost'], what: 'a task', card, open: go, move: drop, drag: can('pendings') || shown.some(mayMove) }),
  done.length > 10 && h('p', { class: 'muted' }, `The last 10 of ${done.length} done.`)];
}

/* ---------- one task ---------- */
// Each task answers the same four things, in the same order.
const told = (p) => [['What it is', p.detail], ['What to do', p.advice], ['Why', p.why], ['Where it came from', p.came_from]].filter(([, v]) => v).map(([t, v]) => h('p', { class: 'pre' }, h('b', {}, `${t}: `), v));
function answer(p) {
  const error = h('p', { class: 'error', role: 'alert' });
  const text = h('textarea', { id: 'pn-answer', rows: 4, required: true, maxlength: 4000 }, p.answer ?? '');
  const send = async (e) => { e.preventDefault(); try { await api('POST', '/api/task-stage', { id: p.id, status: 'answered', answer: text.value }); closeDialog(); await refresh(); toast('Answer saved'); } catch (x) { error.textContent = x.message; } };
  show(h('form', { onsubmit: send }, h('h2', {}, p.title), p.advice && h('p', { class: 'pre' }, h('b', {}, 'What to do: '), p.advice),
    h('div', { class: 'field wide' }, h('label', { for: 'pn-answer' }, 'Your answer'), text), error,
    h('div', { class: 'buttons' }, h('button', { type: 'button', onclick: closeDialog }, 'Cancel'), h('button', { type: 'submit', class: 'primary' }, 'Save'))));
}
function notes(p) {
  const key = `task-note-${p.id}`;
  const text = h('textarea', { id: 'task-note', rows: 3, required: true, maxlength: 4000, oninput: (e) => store.set(key, e.target.value) }, store.get(key));
  const button = h('button', { type: 'submit', class: 'primary' }, 'Add note');
  const send = async (e) => {
    e.preventDefault();
    button.disabled = true;
    try { await api('POST', '/api/task-note', { id: p.id, body: text.value }); store.set(key, ''); await refresh(); toast('Note added'); } catch (x) { toast(x.message, 'bad'); } finally { button.disabled = false; }
  };
  const stamp = (x) => new Date(x).toLocaleString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
  const list = (S.tasks?.notes ?? []).filter((n) => n.pending_id === p.id).reverse();
  return section('Notes', null, h('form', { class: 'trail-form', onsubmit: send }, h('label', { for: 'task-note' }, 'Write a note. The others see it as new when they open the hub'), text, h('div', { class: 'buttons' }, button)),
    list.length ? h('ol', { class: 'trail' }, list.map((n) => h('li', { class: `is-${n.kind}` }, h('small', {}, h('b', {}, n.author), `, ${stamp(n.at)}`), h('p', { class: 'pre' }, n.body)))) : h('p', { class: 'muted' }, 'Nothing written yet.'));
}
function taskPage(id) {
  const p = get('pendings', id);
  if (!p) return [back('tasks', 'Tasks'), h('p', {}, 'This task is not here any more, or it is not shared with you.')];
  // Opening it is reading it: the mark of new goes away for this person only.
  if (news(p)) api('POST', '/api/task-seen', { id }).then(refresh).catch(() => {});
  const client = get('clients', p.client_id)?.name;
  const seen = p.shared === 'yes' ? `Owners, team leads${client ? `, the people who work for ${client}` : ''}${p.person_id ? `${client ? ' and' : ','} ${get('people', p.person_id)?.name ?? p.who}` : ''}` : 'Only owners';
  const facts = [['Who does it', p.who], p.due_date && ['By', `${day(p.due_date)}${p.status === 'done' ? '' : `, ${when(p.due_date)}`}`], client && ['Client', staff() ? h('a', { href: `#clients/${p.client_id}` }, client) : client], staff() && ['Who can see it', seen]].filter(Boolean);
  const b = (text, fn, main) => h('button', { class: main && 'primary', onclick: fn }, text);
  const steps = !mayMove(p) ? [] : p.status === 'done' ? [b('Open again', () => move(p, 'open'))]
    : p.status === 'answered' ? [b('Change the answer', () => answer(p)), b('Done', () => move(p, 'done'), true)]
      : [p.status === 'open' && b('Start it', () => move(p, 'doing')), owner() && p.advice && b('Agree', () => move(p, 'answered', `Agreed: ${p.advice}`)), owner() && b('Answer', () => answer(p)), b('Done', () => move(p, 'done'), true)];
  return [back('tasks', 'Tasks'),
    h('section', { class: 'task' }, h('div', { class: 'head' }, h('h2', {}, p.title), h('div', { class: 'buttons' }, can('pendings') && h('button', { onclick: () => openForm('pendings', p) }, 'Edit'))),
      h('p', {}, tag(NAMES[p.status], p.status === 'done' ? 'good' : ''), p.important === 'yes' && [' ', tag('Important', 'warn')]),
      h('div', { class: 'panel' }, h('dl', { class: 'facts' }, facts.map(([t, v]) => h('div', {}, h('dt', {}, t), h('dd', {}, v)))), told(p), p.answer && h('p', { class: 'note good pre' }, h('b', {}, 'Answer: '), p.answer), steps.length > 0 && h('div', { class: 'buttons' }, steps))),
    notes(p)];
}

/* ---------- on the other pages ---------- */
const line = (p) => h('li', {}, h('a', { class: `pending ${p.due_date ? soon(p.due_date) : ''}`, href: `#tasks/${p.id}` }, h('span', {}, h('b', {}, p.title), h('small', {}, [p.who, p.status !== 'open' && NAMES[p.status], due(p)].filter(Boolean).join(' · '))), tags(p)));
const listOf = (some) => h('ul', { class: 'pendings' }, some.map(line));
function block() {
  const { picked, pills } = choose(open().filter((p) => owner() || mine(p)));
  // What somebody wrote comes first, whoever has the task.
  const fromOthers = unread().sort(order);
  const rest = picked.filter((p) => !fromOthers.includes(p));
  return section(owner() ? "The owners' list" : 'Your tasks', [h('a', { class: 'button', href: '#tasks' }, 'See the board'), add('pendings', 'Add to the list', { who: S.user.name, status: 'open', important: 'no', shared: owner() ? 'no' : 'yes' })],
    fromOthers.length > 0 && [h('h3', {}, `New for you (${fromOthers.length})`), listOf(fromOthers)],
    pills, rest.length ? listOf(rest.slice(0, FIRST)) : !fromOthers.length && h('p', { class: 'muted' }, 'Nothing waiting.'),
    rest.length > FIRST && h('details', { class: 'rest' }, h('summary', {}, `Show ${rest.length - FIRST} more`), listOf(rest.slice(FIRST))));
}

export default {
  labels: { pendings: (p) => p.title },
  pages: () => [{ id: 'tasks', name: unread().length ? `Tasks (${unread().length} new)` : 'Tasks', show: () => S.user.role !== 'assistant', draw: () => (at()[1] ? taskPage(Number(at()[1])) : boardPage()) }],
  today: () => [['pending', owner() ? "The owners' list" : 'Your tasks', block()]],
  mine: () => { const list = open().filter(mine); return list.length > 0 && [section('Your tasks', null, listOf(list))]; },
  todos: () => open().filter((p) => p.due_date && (owner() || mine(p))).map((p) => ({ date: p.due_date, text: p.title, why: `Task, ${p.who}`, go: () => go(p) })),
  clientCard: (c) => { const list = open().filter((p) => p.client_id === c.id); return list.length > 0 && h('details', {}, h('summary', {}, count(list.length, 'open task')), listOf(list)); },
};
