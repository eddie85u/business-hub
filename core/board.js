// Columns of cards, the trail of notes and the editor of stages: what deals and candidates share. The dragging is SortableJS (MIT).
import { addDays, daysBetween } from './dates.js';
import { Sortable, api, can, closeDialog, get, h, refresh, rows, show, toast, today, when } from './kernel.js';

const left = {}; // how far each board was scrolled, kept when it is drawn again
let dropped = 0; // a drop also fires a click; this tells them apart
/* items: the record. outcomes: [open, reached, closed]. card(item, stage): what is on it. under(list): a line below the title.
   move(item, stage_id, before_id), open(item), add(stage_id). For records without a table of stages: list, in order, and at(item) with its stage; drag: may they move. */
export function board({ name, items, stages, outcomes, what, card, open, add, move, under, list: some, at = (d) => d.stage_id, drag = can(items) }) {
  const tone = (s) => ['open', 'won', 'lost'][outcomes.indexOf(s.outcome)];
  const draw = (d, s) => {
    const go = () => { if (Date.now() - dropped > 300) open(d); };
    return h('div', { class: 'card', 'data-id': d.id, role: 'button', tabindex: 0, onclick: go, onkeydown: (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); go(); } } }, card(d, s));
  };
  const lane = (s) => {
    const list = some ? some.filter((d) => at(d) === s.id) : rows(items).filter((d) => d.stage_id === s.id).sort((a, b) => a.position - b.position || a.id - b.id);
    const cards = h('div', { class: 'cards', 'data-stage': s.id }, list.map((d) => draw(d, s)));
    if (drag) {
      Sortable.create(cards, { group: name, draggable: '.card', animation: 150, forceFallback: true, fallbackOnBody: true, fallbackTolerance: 4, delay: 180, delayOnTouchOnly: true, ghostClass: 'ghost', scrollSensitivity: 80, bubbleScroll: true,
        onEnd: (e) => {
          dropped = Date.now();
          if (e.from === e.to && e.oldIndex === e.newIndex) return;
          const below = e.item.nextElementSibling;
          move(get(items, Number(e.item.dataset.id)), stages.find((x) => String(x.id) === e.to.dataset.stage).id, below ? Number(below.dataset.id) : null);
        } });
    }
    return h('div', { class: `lane ${tone(s)}` }, h('div', { class: 'lane-head' }, h('h3', {}, s.name, ' ', h('span', { class: 'count' }, String(list.length))), can(items) && add && tone(s) === 'open' && h('button', { class: 'small', 'aria-label': `Add ${what} in ${s.name}`, onclick: () => add(s.id) }, '+')),
      under && h('p', { class: 'muted' }, under(list)), cards);
  };
  const el = h('div', { class: 'board', onscroll: (e) => { left[name] = e.target.scrollLeft; } }, stages.map(lane));
  requestAnimationFrame(() => { el.scrollLeft = left[name] ?? 0; });
  return el;
}
// The stages as buttons, on top of one item.
export const stepper = ({ items, stages, outcomes, item, go }) => {
  const now = stages.find((s) => s.id === item.stage_id);
  return h('div', { class: 'stepper', role: 'group', 'aria-label': 'Stage' }, stages.map((x) => h('button', { class: `${['open', 'won', 'lost'][outcomes.indexOf(x.outcome)]} ${now?.outcome === outcomes[0] && x.outcome === outcomes[0] && x.position < now.position ? 'past' : ''}`, 'aria-pressed': String(x.id === item.stage_id), disabled: !can(items), onclick: () => x.id !== item.stage_id && go(x.id) }, x.name)));
};
export const daysIn = (d) => (d.stage_since ? Math.max(0, daysBetween(d.stage_since, today)) : null);
// Why a card needs a push: a late step, no next step, or too long in its stage.
export function needs(d, s) {
  if (d.next_date && d.next_date < today) return `${d.next_step ?? 'Next step'}, ${when(d.next_date)}`;
  if (!d.next_step) return 'No next step';
  return s.stale_days && daysIn(d) > s.stale_days ? `${daysIn(d)} days in ${s.name}` : null;
}

const KINDS = { note: 'Note', call: 'Call', email: 'Email', meeting: 'Meeting', moved: 'Moved' };
const stampText = (at) => new Date(at).toLocaleString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
// Write a note and read the trail, newest first. key: the field of the note that points at this item.
export function trail(notes, key, id, list, redraw, from = () => '') {
  const text = h('textarea', { rows: 2, id: `trail-${key}-${id}`, required: true, placeholder: 'What happened? What did they say?' });
  const kind = h('select', { 'aria-label': 'Kind of note' }, ['note', 'call', 'email', 'meeting'].map((x) => h('option', { value: x }, KINDS[x])));
  const save = h('button', { type: 'submit', class: 'primary' }, 'Add note');
  const send = async (e) => {
    e.preventDefault();
    save.disabled = true;
    try { await api('POST', `/api/rows/${notes}`, { [key]: id, kind: kind.value, body: text.value }); await refresh(); redraw(); } catch (x) { toast(x.message, 'bad'); } finally { save.disabled = false; }
  };
  return [can(notes) && h('form', { class: 'trail-form', onsubmit: send }, h('label', { for: text.id }, 'Add to the trail'), text, h('div', { class: 'buttons' }, kind, save)),
    list.length ? h('ol', { class: 'trail' }, [...list].sort((a, b) => b.at.localeCompare(a.at) || b.id - a.id).map((x) => h('li', { class: `is-${x.kind}` }, h('small', {}, h('b', {}, KINDS[x.kind]), ` ${stampText(x.at)}, ${x.author}${from(x)}`), h('p', { class: 'pre' }, x.body)))) : h('p', { class: 'muted' }, 'Nothing written yet.')];
}

// Finishing a step writes it in the trail, so the history keeps itself.
export function nextStep({ items, notes, link, name }, d, again) {
  const step = h('input', { id: 'ns', required: true, placeholder: 'For example: send the proposal' });
  const date = h('input', { id: 'nd', type: 'date', required: true, value: addDays(today, 3) });
  const error = h('p', { class: 'error', role: 'alert' });
  const send = async (e) => {
    e.preventDefault();
    try {
      await api('PUT', `/api/rows/${items}/${d.id}`, { ...d, next_step: step.value, next_date: date.value });
      if (d.next_step) await api('POST', `/api/rows/${notes}`, { [link]: d.id, kind: 'note', body: `Done: ${d.next_step}` });
      await refresh();
      again();
    } catch (x) { error.textContent = x.message; }
  };
  show(h('form', { onsubmit: send }, h('h2', {}, name), d.next_step && h('p', { class: 'muted' }, `"${d.next_step}" goes into the trail as done.`),
    h('div', { class: 'fields' }, h('div', { class: 'field wide' }, h('label', { for: 'ns' }, 'What happens next'), step), h('div', { class: 'field' }, h('label', { for: 'nd' }, 'By when'), date)), error,
    h('div', { class: 'buttons' }, h('button', { type: 'submit', class: 'primary' }, 'Save'), h('button', { type: 'button', onclick: again }, 'Back'))));
}

// columns: the numbers each stage has, [key, label, most]. hint: what they do.
export function stageEditor({ url, stages, outcomes, columns, hint, fresh }) {
  const error = h('p', { class: 'error', role: 'alert' });
  const list = h('div', {});
  const box = (name, text, control) => h('label', { class: `s-${name}` }, h('span', {}, text), control);
  const input = (name, text, v, extra) => box(name, text, h('input', { name, type: 'number', min: 0, value: v, required: true, ...extra }));
  const row = (s) => {
    const el = h('div', { class: 'stage', 'data-id': s.id }, h('span', { class: 'grip', title: 'Drag to reorder', 'aria-hidden': 'true' }, '⠿'),
      input('name', 'Stage', s.name, { type: 'text', min: null, maxlength: 40 }), box('outcome', 'Counts as', h('select', { name: 'outcome' }, outcomes.map((o) => h('option', { value: o, selected: o === s.outcome }, o)))),
      columns.map(([key, text, max]) => input(key, text, s[key], { max })),
      h('span', { class: 'buttons' }, h('button', { type: 'button', class: 'small', 'aria-label': `Move ${s.name || 'this stage'} up`, onclick: () => el.previousElementSibling?.before(el) }, '↑'), h('button', { type: 'button', class: 'small', 'aria-label': `Remove ${s.name || 'this stage'}`, onclick: () => el.remove() }, 'Remove')));
    return el;
  };
  const value = (el, k) => el.querySelector(`[name=${k}]`).value;
  const send = async (e) => {
    e.preventDefault();
    try {
      await api('POST', url, { stages: [...list.children].map((el) => ({ ...(el.dataset.id ? { id: Number(el.dataset.id) } : {}), name: value(el, 'name'), outcome: value(el, 'outcome'), ...Object.fromEntries(columns.map(([key]) => [key, Number(value(el, key))])) })) });
      closeDialog();
      await refresh();
      toast('Stages saved');
    } catch (x) { error.textContent = x.message; }
  };
  const addOne = () => {
    const el = row({ name: '', outcome: outcomes[0], ...fresh });
    const firstClosed = [...list.children].find((x) => value(x, 'outcome') !== outcomes[0]);
    if (firstClosed) firstClosed.before(el); else list.append(el);
    el.querySelector('input').focus();
  };
  list.append(...stages.map(row));
  Sortable.create(list, { handle: '.grip', animation: 150, forceFallback: true });
  show(h('form', { onsubmit: send }, h('h2', {}, 'Edit stages'), h('p', { class: 'muted' }, hint), list,
    h('button', { type: 'button', onclick: addOne }, 'Add a stage'), error, h('div', { class: 'buttons' }, h('button', { type: 'submit', class: 'primary' }, 'Save stages'), h('button', { type: 'button', onclick: closeDialog }, 'Cancel'))), true);
}
