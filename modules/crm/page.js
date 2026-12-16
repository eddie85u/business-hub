// Clients, the deals board and the trail. The dragging is SortableJS (MIT).
import { addDays, daysBetween } from '../../core/dates.js';
import { S, Sortable, add, api, ask, can, closeDialog, count, draw, get, h, has, label, money, openForm, owner, refresh, rows, short, show, slot, soon, stat, table, tag, toast, today, when, day } from '../../core/kernel.js';
import { forecastLines } from './rules.js';

const isConsultant = () => S.user.role === 'member';

/* ---------- clients ---------- */
export const signalRow = (c) => { const list = slot('signals', c); return list.length > 0 && h('div', { class: 'signals' }, list.map(([name, text, tone, go]) => h('a', { class: `signal ${tone}`, href: `#${go}` }, h('span', {}, name), h('b', {}, text)))); };
function clientCard(c) {
  return h('article', { class: 'panel' }, h('div', { class: 'head' }, h('h3', {}, c.name, ' ', tag(c.status, c.status === 'active' ? 'good' : '')), can('clients') && h('button', { class: 'small', onclick: () => openForm('clients', c) }, 'Edit')),
    h('p', { class: 'muted' }, [c.legal_name, c.systems].filter(Boolean).join(' · ')), c.contacts && h('p', { class: 'pre' }, c.contacts), c.status === 'active' && signalRow(c),
    slot('clientCard', c), c.notes && h('details', {}, h('summary', {}, 'Notes'), h('p', { class: 'pre' }, c.notes)), clientTrail(c));
}
const clientsPage = () => [
  h('div', { class: 'head' }, h('h2', {}, 'Clients'), h('div', { class: 'buttons' }, add('clients', 'Add client', { status: 'active' }), slot('clientButtons'))),
  rows('clients').length ? rows('clients').map(clientCard) : h('p', { class: 'muted' }, 'No clients yet.'),
];
function health() {
  const list = rows('clients').filter((c) => c.status === 'active' && slot('signals', c).length);
  return list.length ? list.map((c) => h('div', { class: 'health' }, h('a', { href: '#clients' }, h('b', {}, c.name)), signalRow(c))) : h('p', { class: 'muted' }, 'Add a client to see it here.');
}

/* ---------- deals: board, panel, stages ---------- */
// Order inside a column, editable stages and a notes trail follow how Atomic CRM (MIT) works; the dragging is SortableJS (MIT).
const stages = () => [...rows('stages')].sort((a, b) => a.position - b.position);
const stageOf = (d) => get('stages', d.stage_id) ?? { name: '?', outcome: 'open', win_pct: 0, stale_days: 0 };
const outcome = (d) => stageOf(d).outcome;
const openDeals = () => rows('deals').filter((d) => outcome(d) === 'open');
const daysIn = (d) => (d.stage_since ? Math.max(0, daysBetween(d.stage_since, today)) : null);
const dealTitle = (d) => [get('clients', d.client_id)?.name, d.contact].filter(Boolean).join(', ');
// Why a deal needs a push: a late step, no next step, or too long in its stage.
function needs(d) {
  if (d.next_date && d.next_date < today) return `${d.next_step ?? 'Next step'}, ${when(d.next_date)}`;
  if (!d.next_step) return 'No next step';
  const s = stageOf(d);
  return s.stale_days && daysIn(d) > s.stale_days ? `${daysIn(d)} days in ${s.name}` : null;
}
// Monthly and one-time deals are never added together.
const worth = (list) => {
  const of = (once) => list.filter((d) => (d.billing === 'once') === once).reduce((t, d) => t + (d.amount_cents ?? 0), 0);
  return [(of(false) || !of(true)) && `${short(of(false))} a month`, of(true) && `${short(of(true))} once`].filter(Boolean).join(' + ');
};
const newDeal = (stage_id) => openForm('deals', { kind: 'new', billing: 'monthly', stage_id, owner: S.user.name }, null, dealPanel);

function dealsPage() {
  const open = openDeals();
  const won = rows('deals').filter((d) => outcome(d) === 'won');
  const weighted = open.map((d) => ({ ...d, amount_cents: Math.round(((d.amount_cents ?? 0) * stageOf(d).win_pct) / 100) }));
  const stuck = open.filter(needs).length;
  return [h('div', { class: 'head' }, h('h2', {}, 'Deals'), can('deals') && h('div', { class: 'buttons' }, h('button', { onclick: stageEditor }, 'Edit stages'), h('button', { class: 'primary', onclick: () => newDeal(stages()[0].id) }, 'Add deal'))),
    h('div', { class: 'stats' }, stat(worth(open), `in ${count(open.length, 'open deal')}`), stat(worth(weighted), 'weighted by the chance to win'),
      stat(String(won.length), `won, ${worth(won)}`, won.length ? 'good' : ''), stat(String(stuck), stuck === 1 ? 'needs a push' : 'need a push', stuck ? 'warn' : 'good')),
    h('p', { class: 'muted' }, 'Drag a card to move it. Click it for the full story and to add a note.'), board()];
}

async function move(d, stage_id, before_id = null) {
  const to = get('stages', stage_id);
  const changed = d.stage_id !== stage_id;
  let reason;
  if (to.outcome === 'lost' && changed) {
    reason = await ask(`Why did we lose ${d.title}?`, 'For example: price, timing, chose another firm');
    if (reason === null) { await draw(); return; }
  }
  try {
    await api('POST', '/api/move-deal', { id: d.id, stage_id, before_id, reason });
    if (changed) toast(`${d.title}: moved to ${to.name}`);
  } catch (e) { toast(e.message); }
  await refresh();
  if (to.outcome === 'won' && changed) dealPanel(d.id);
}
let dropped = 0; // a drop also fires a click; this tells them apart
let boardLeft = 0;
function dealCard(d, s) {
  const push = s.outcome === 'open' ? needs(d) : null;
  const open = () => { if (Date.now() - dropped > 300) dealPanel(d.id); };
  return h('div', { class: 'card', 'data-id': d.id, role: 'button', tabindex: 0, onclick: open, onkeydown: (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); open(); } } },
    h('b', {}, d.title), dealTitle(d) && h('span', { class: 'muted' }, dealTitle(d)),
    h('span', { class: 'card-row' }, h('span', { class: 'fee' }, d.amount_cents ? `${short(d.amount_cents)}${d.billing === 'once' ? ' once' : ''}` : 'No amount yet'), tag(d.kind)),
    s.outcome === 'open' && h('small', { class: push ? (d.next_date && d.next_date < today ? 'bad' : 'warn') : '' }, push ?? [d.next_step, d.next_date && when(d.next_date)].filter(Boolean).join(', ')),
    s.outcome === 'lost' && d.lost_reason && h('small', {}, d.lost_reason));
}
function board() {
  const lane = (s) => {
    const list = rows('deals').filter((d) => d.stage_id === s.id).sort((a, b) => a.position - b.position || a.id - b.id);
    const cards = h('div', { class: 'cards', 'data-stage': s.id }, list.map((d) => dealCard(d, s)));
    if (can('deals')) {
      Sortable.create(cards, { group: 'deals', draggable: '.card', animation: 150, forceFallback: true, fallbackOnBody: true, fallbackTolerance: 4, delay: 180, delayOnTouchOnly: true, ghostClass: 'ghost', scrollSensitivity: 80, bubbleScroll: true,
        onEnd: (e) => {
          dropped = Date.now();
          if (e.from === e.to && e.oldIndex === e.newIndex) return;
          const below = e.item.nextElementSibling;
          move(get('deals', Number(e.item.dataset.id)), Number(e.to.dataset.stage), below ? Number(below.dataset.id) : null);
        } });
    }
    return h('div', { class: `lane ${s.outcome}` }, h('div', { class: 'lane-head' }, h('h3', {}, s.name, ' ', h('span', { class: 'count' }, String(list.length))), can('deals') && s.outcome === 'open' && h('button', { class: 'small', 'aria-label': `Add a deal in ${s.name}`, onclick: () => newDeal(s.id) }, '+')),
      h('p', { class: 'muted' }, worth(list)), cards);
  };
  const el = h('div', { class: 'board', onscroll: (e) => { boardLeft = e.target.scrollLeft; } }, stages().map(lane));
  requestAnimationFrame(() => { el.scrollLeft = boardLeft; });
  return el;
}

const KINDS = { note: 'Note', call: 'Call', email: 'Email', meeting: 'Meeting', moved: 'Moved' };
const stampText = (at) => new Date(at).toLocaleString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
// Write a note and read the trail, newest first. Works for a deal or a client.
function trail(key, id, list, redraw) {
  const text = h('textarea', { rows: 2, id: `trail-${key}-${id}`, required: true, placeholder: 'What happened? What did they say?' });
  const kind = h('select', { 'aria-label': 'Kind of note' }, ['note', 'call', 'email', 'meeting'].map((x) => h('option', { value: x }, KINDS[x])));
  const save = h('button', { type: 'submit', class: 'primary' }, 'Add note');
  const send = async (e) => {
    e.preventDefault();
    save.disabled = true;
    try { await api('POST', '/api/rows/notes', { [key]: id, kind: kind.value, body: text.value }); await refresh(); redraw(); } catch (x) { toast(x.message); } finally { save.disabled = false; }
  };
  return [can('notes') && h('form', { class: 'trail-form', onsubmit: send }, h('label', { for: text.id }, 'Add to the trail'), text, h('div', { class: 'buttons' }, kind, save)),
    list.length ? h('ol', { class: 'trail' }, [...list].sort((a, b) => b.at.localeCompare(a.at) || b.id - a.id).map((x) => h('li', { class: `is-${x.kind}` }, h('small', {}, h('b', {}, KINDS[x.kind]), ` ${stampText(x.at)}, ${x.author}${key === 'client_id' && x.deal_id ? `, ${get('deals', x.deal_id)?.title}` : ''}`), h('p', { class: 'pre' }, x.body)))) : h('p', { class: 'muted' }, 'Nothing written yet.')];
}

function dealPanel(id) {
  const d = get('deals', id);
  if (!d) { closeDialog(); return; }
  const again = () => dealPanel(id);
  const s = stageOf(d);
  const client = get('clients', d.client_id);
  const push = s.outcome === 'open' ? needs(d) : null;
  const fact = (t, v) => v && h('div', {}, h('dt', {}, t), h('dd', {}, v));
  const makeClient = () => openForm('clients', { name: d.title, contacts: d.contact, status: 'active' }, 'New client from this deal', async (cid) => { await api('PUT', `/api/rows/deals/${id}`, { ...d, client_id: cid }); await refresh(); again(); });
  show(h('div', {},
    h('div', { class: 'head' }, h('h2', {}, d.title), h('div', { class: 'buttons' }, can('deals') && h('button', { onclick: () => openForm('deals', d, null, dealPanel) }, 'Edit'), h('button', { onclick: closeDialog }, 'Close'))),
    h('div', { class: 'stepper', role: 'group', 'aria-label': 'Stage' }, stages().map((x) => h('button', { class: `${x.outcome} ${s.outcome === 'open' && x.outcome === 'open' && x.position < s.position ? 'past' : ''}`, 'aria-pressed': String(x.id === d.stage_id), disabled: !can('deals'), onclick: async () => { if (x.id !== d.stage_id) { await move(d, x.id); again(); } } }, x.name))),
    push && h('p', { class: 'note' }, push),
    s.outcome === 'won' && h('div', { class: 'note good buttons' }, h('b', {}, 'Won. Now set them up:'), client ? slot('afterWon', d, client) : [h('button', { onclick: makeClient }, 'Create the client'), slot('wonHint')]),
    h('div', { class: 'deal' },
      h('div', {}, h('dl', {}, fact(d.billing === 'once' ? 'One-time amount' : 'Monthly amount', d.amount_cents && money(d.amount_cents)), fact('Expected cost', owner() && (d.cost_cents ? money(d.cost_cents) : 'Not entered: the forecast shows no cost for it')), fact('Kind', d.kind), fact('Client', client && h('a', { href: '#clients', onclick: closeDialog }, client.name)), fact('Who we talk to', d.contact), fact('Who runs it', d.owner), fact('Came from', d.source), fact('Expected start', day(d.expected_start)), fact('In this stage', daysIn(d) !== null && `${daysIn(d)} day${daysIn(d) === 1 ? '' : 's'}`), fact('Why we lost it', d.lost_reason)),
        s.outcome === 'open' && [h('h4', {}, 'Next step'), h('p', {}, d.next_step ?? 'None yet', d.next_date && [' ', tag(when(d.next_date), soon(d.next_date))]), can('deals') && h('button', { class: 'small', onclick: () => nextStep(d, again) }, d.next_step ? 'Done, set the next one' : 'Set a next step')],
        d.notes && [h('h4', {}, 'About this deal'), h('p', { class: 'pre' }, d.notes)]),
      h('div', {}, trail('deal_id', id, rows('notes').filter((x) => x.deal_id === id), again)))), true);
}

// Finishing a step writes it in the trail, so the history keeps itself.
function nextStep(d, again) {
  const step = h('input', { id: 'ns', required: true, placeholder: 'For example: send the proposal' });
  const date = h('input', { id: 'nd', type: 'date', required: true, value: addDays(today, 3) });
  const error = h('p', { class: 'error', role: 'alert' });
  const send = async (e) => {
    e.preventDefault();
    try {
      await api('PUT', `/api/rows/deals/${d.id}`, { ...d, next_step: step.value, next_date: date.value });
      if (d.next_step) await api('POST', '/api/rows/notes', { deal_id: d.id, kind: 'note', body: `Done: ${d.next_step}` });
      await refresh();
      again();
    } catch (x) { error.textContent = x.message; }
  };
  show(h('form', { onsubmit: send }, h('h2', {}, d.title), d.next_step && h('p', { class: 'muted' }, `"${d.next_step}" goes into the trail as done.`),
    h('div', { class: 'fields' }, h('div', { class: 'field wide' }, h('label', { for: 'ns' }, 'What happens next'), step), h('div', { class: 'field' }, h('label', { for: 'nd' }, 'By when'), date)), error,
    h('div', { class: 'buttons' }, h('button', { type: 'submit', class: 'primary' }, 'Save'), h('button', { type: 'button', onclick: again }, 'Back'))));
}

function stageEditor() {
  const error = h('p', { class: 'error', role: 'alert' });
  const list = h('div', {});
  const box = (name, text, control) => h('label', { class: `s-${name}` }, h('span', {}, text), control);
  const input = (name, text, v, extra) => box(name, text, h('input', { name, type: 'number', min: 0, value: v, required: true, ...extra }));
  const row = (s) => {
    const el = h('div', { class: 'stage', 'data-id': s.id }, h('span', { class: 'grip', title: 'Drag to reorder', 'aria-hidden': 'true' }, '⠿'),
      input('name', 'Stage', s.name, { type: 'text', min: null, maxlength: 40 }), box('outcome', 'Counts as', h('select', { name: 'outcome' }, ['open', 'won', 'lost'].map((o) => h('option', { value: o, selected: o === s.outcome }, o)))),
      input('win_pct', 'Chance %', s.win_pct, { max: 100 }), input('stale_days', 'Flag after days', s.stale_days, { max: 365 }),
      h('span', { class: 'buttons' }, h('button', { type: 'button', class: 'small', 'aria-label': `Move ${s.name || 'this stage'} up`, onclick: () => el.previousElementSibling?.before(el) }, '↑'), h('button', { type: 'button', class: 'small', 'aria-label': `Remove ${s.name || 'this stage'}`, onclick: () => el.remove() }, 'Remove')));
    return el;
  };
  const value = (el, k) => el.querySelector(`[name=${k}]`).value;
  const send = async (e) => {
    e.preventDefault();
    try {
      await api('POST', '/api/stages', { stages: [...list.children].map((el) => ({ ...(el.dataset.id ? { id: Number(el.dataset.id) } : {}), name: value(el, 'name'), outcome: value(el, 'outcome'), win_pct: Number(value(el, 'win_pct')), stale_days: Number(value(el, 'stale_days')) })) });
      closeDialog();
      await refresh();
      toast('Stages saved');
    } catch (x) { error.textContent = x.message; }
  };
  const addOne = () => {
    const el = row({ name: '', outcome: 'open', win_pct: 50, stale_days: 14 });
    const firstClosed = [...list.children].find((x) => value(x, 'outcome') !== 'open');
    if (firstClosed) firstClosed.before(el); else list.append(el);
    el.querySelector('input').focus();
  };
  list.append(...stages().map(row));
  Sortable.create(list, { handle: '.grip', animation: 150, forceFallback: true });
  show(h('form', { onsubmit: send }, h('h2', {}, 'Edit stages'), h('p', { class: 'muted' }, 'Drag to reorder. The chance to win feeds the weighted total. A deal is flagged when it stays longer than its days; 0 turns that off.'), list,
    h('button', { type: 'button', onclick: addOne }, 'Add a stage'), error, h('div', { class: 'buttons' }, h('button', { type: 'submit', class: 'primary' }, 'Save stages'), h('button', { type: 'button', onclick: closeDialog }, 'Cancel'))), true);
}
function clientTrail(c) {
  const deals = rows('deals').filter((d) => d.client_id === c.id);
  const list = rows('notes').filter((x) => x.client_id === c.id || deals.some((d) => d.id === x.deal_id));
  const el = h('details', { open: clientTrail.open === c.id, ontoggle: () => { if (el.open) clientTrail.open = c.id; else if (clientTrail.open === c.id) clientTrail.open = null; } }, h('summary', {}, `Trail (${list.length})`), trail('client_id', c.id, list, () => {}));
  return [deals.length > 0 && h('div', { class: 'buttons' }, h('span', { class: 'muted' }, 'Deals:'), deals.map((d) => h('button', { class: 'small', onclick: () => dealPanel(d.id) }, `${d.title} (${stageOf(d).name})`))), el];
}

export default {
  pages: () => [
    { id: 'clients', name: 'Clients', show: () => !isConsultant(), draw: clientsPage },
    { id: 'deals', name: 'Deals', show: () => !isConsultant(), draw: dealsPage }],
  stats: () => has('deals') && [stat(worth(openDeals()), 'in open deals')],
  health: () => has('deals') && [health()],
  todos: () => openDeals().filter((x) => x.next_date).map((d) => ({ date: d.next_date, text: d.next_step ?? d.title, why: d.title, go: () => dealPanel(d.id) })),
  forecast: (month) => forecastLines(month, S.data),
  coverage: () => owner() && [
    { have: openDeals().length > 0, need: 'Your open deals', get: 'A forecast that counts what you may win', go: 'deals' },
    { have: !openDeals().some((d) => d.amount_cents && !d.expected_start), need: 'An expected start on every deal with an amount', get: 'Each deal lands in the right month of the forecast', go: 'deals' },
    { have: !openDeals().some((d) => d.amount_cents && !d.cost_cents), need: 'What each deal would cost you', get: 'The margin of a deal before you sign it', go: 'deals' }],
};
