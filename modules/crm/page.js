// Clients, the deals board and the trail.
import { board, daysIn, needs as push, nextStep, stageEditor, stepper, trail } from '../../core/board.js';
import { S, add, api, ask, at, can, closeDialog, count, draw, get, h, has, label, money, openForm, owner, refresh, rows, short, show, slot, soon, staff, stat, table, tag, toast, today, when, day } from '../../core/kernel.js';
import { forecastLines } from './rules.js';


/* ---------- clients ---------- */
export const signalRow = (c) => { const list = slot('signals', c); return list.length > 0 && h('div', { class: 'signals' }, list.map(([name, text, tone, go]) => h('a', { class: `signal ${tone}`, href: `#${go}` }, h('span', {}, name), h('b', {}, text)))); };
// On a phone a client folds: its name, status and signals stay, and the rest opens on a tap. The one a link or a jump lands on opens by itself.
const phone = matchMedia('(max-width: 700px)');
phone.addEventListener('change', () => { if (at()[0] === 'clients') draw(); });
const unfolded = new Set();
function clientCard(c) {
  const served = rows('clients').filter((x) => x.partner_id === c.id);
  const rest = [h('p', { class: 'muted' }, [c.legal_name, c.systems].filter(Boolean).join(' · ')), c.contacts && h('p', { class: 'pre' }, c.contacts), served.length > 0 && h('p', {}, h('b', {}, 'Partner. We serve through them: '), served.map((x) => x.name).join(', ')),
    slot('clientCard', c), slot('papers', { client_id: c.id }), c.notes && h('details', {}, h('summary', {}, 'Notes'), h('p', { class: 'pre' }, c.notes)), clientTrail(c)];
  const inside = [has('engagements') && 'seats', can('files') && 'files', has('documents') && 'documents', 'trail'].filter(Boolean).join(', ');
  const fold = phone.matches && h('details', { class: 'client-more', open: unfolded.has(c.id), ontoggle: (e) => unfolded[e.target.open ? 'add' : 'delete'](c.id) }, h('summary', {}, `${inside.charAt(0).toUpperCase()}${inside.slice(1)}`), rest);
  return h('article', { class: 'panel client', id: `client-${c.id}`, tabindex: -1 }, h('div', { class: 'head' }, h('h3', {}, c.name, ' ', tag(c.status, c.status === 'active' ? 'good' : ''), c.partner_id && [' ', tag(`through ${get('clients', c.partner_id)?.name}`)]), h('div', { class: 'buttons' }, slot('clientActions', c), can('clients') && h('button', { class: 'small', 'aria-label': `Edit ${c.name}`, onclick: () => openForm('clients', c) }, 'Edit'))),
    c.status === 'active' && signalRow(c), fold || rest);
}
// With more than a few clients the page is long: one tap takes you to the card.
const jump = (c) => () => { const el = document.getElementById(`client-${c.id}`); const fold = el.querySelector(':scope > .client-more'); if (fold) fold.open = true; el.scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'start' }); el.focus({ preventScroll: true }); };
const clientsPage = () => { const to = get('clients', Number(at()[1])); if (to) { unfolded.add(to.id); requestAnimationFrame(() => { history.replaceState(null, '', '#clients'); jump(to)(); }); } return clientsList(); };
const clientsList = () => [
  h('div', { class: 'head' }, h('h2', {}, 'Clients'), h('div', { class: 'buttons' }, slot('clientButtons'), add('clients', 'Add client', { status: 'active' }))),
  rows('clients').length > 3 && h('div', { class: 'buttons jump', role: 'group', 'aria-label': 'Go to a client' }, rows('clients').map((c) => h('button', { class: 'small', onclick: jump(c) }, c.name))),
  rows('clients').length ? rows('clients').map(clientCard) : h('p', { class: 'muted' }, 'No clients yet.'),
];
// The worst first: at risk, to watch, then the ones that are fine.
function health() {
  const worst = (c) => { const tones = slot('signals', c).map((x) => x[2]); return tones.includes('bad') ? 0 : tones.includes('warn') ? 1 : 2; };
  const list = rows('clients').filter((c) => c.status === 'active' && slot('signals', c).length).sort((a, b) => worst(a) - worst(b));
  return list.length ? list.map((c) => h('div', { class: 'health' }, h('a', { href: `#clients/${c.id}` }, h('b', {}, c.name)), signalRow(c))) : h('p', { class: 'muted' }, 'No active client yet. ', h('a', { href: '#clients' }, 'Add one in Clients'), '.');
}

/* ---------- deals: board, panel, stages ---------- */
const OUTCOMES = ['open', 'won', 'lost'];
const SHARED = { items: 'deals', notes: 'notes', link: 'deal_id' };
const stages = () => [...rows('stages')].sort((a, b) => a.position - b.position);
const stageOf = (d) => get('stages', d.stage_id) ?? { name: '?', outcome: 'open', win_pct: 0, stale_days: 0 };
const outcome = (d) => stageOf(d).outcome;
const openDeals = () => rows('deals').filter((d) => outcome(d) === 'open');
const dealTitle = (d) => [get('clients', d.client_id)?.name, d.contact].filter(Boolean).join(', ');
const needs = (d) => push(d, stageOf(d));
const editStages = () => stageEditor({ url: '/api/stages', stages: stages(), outcomes: OUTCOMES, columns: [['win_pct', 'Chance %', 100], ['stale_days', 'Flag after days', 365]], fresh: { win_pct: 50, stale_days: 14 }, hint: 'Drag to reorder. The chance to win feeds the weighted total. A deal is flagged when it stays longer than its days; 0 turns that off.' });
// Monthly and one-time deals are never added together.
const worth = (list) => {
  const of = (once) => list.filter((d) => (d.billing === 'once') === once).reduce((t, d) => t + (d.amount_cents ?? 0), 0);
  return [(of(false) || !of(true)) && `${short(of(false))} a month`, of(true) && `${short(of(true))} once`].filter(Boolean).join(' + ');
};
const newDeal = (stage_id) => openForm('deals', { kind: 'new', billing: 'monthly', stage_id, owner: S.user.name }, null, dealPanel);

function dealsPage() {
  // A link to one deal (#deals/7) opens it over the board.
  const to = Number(at()[1]);
  if (to) requestAnimationFrame(() => { history.replaceState(null, '', '#deals'); if (get('deals', to)) dealPanel(to); });
  const open = openDeals();
  const won = rows('deals').filter((d) => outcome(d) === 'won');
  const weighted = open.map((d) => ({ ...d, amount_cents: Math.round(((d.amount_cents ?? 0) * stageOf(d).win_pct) / 100) }));
  const stuck = open.filter(needs).length;
  return [h('div', { class: 'head' }, h('h2', {}, 'Deals'), can('deals') && h('div', { class: 'buttons' }, h('button', { onclick: editStages }, 'Edit stages'), h('button', { class: 'primary', onclick: () => newDeal(stages()[0].id) }, 'Add deal'))),
    h('div', { class: 'stats' }, stat(worth(open), `in ${count(open.length, 'open deal')}`), stat(worth(weighted), 'weighted by the chance to win'),
      stat(String(won.length), `won, ${worth(won)}`, won.length ? 'good' : ''), stat(String(stuck), stuck === 1 ? 'needs a push' : 'need a push', stuck ? 'warn' : 'good')),
    h('p', { class: 'muted' }, 'Drag a card to move it. Click it for the full story and to add a note.'), dealBoard()];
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
  } catch (e) { toast(e.message, 'bad'); }
  await refresh();
  if (to.outcome === 'won' && changed) dealPanel(d.id);
}
function dealCard(d, s) {
  const push = s.outcome === 'open' ? needs(d) : null;
  return [h('b', {}, d.title), dealTitle(d) && h('span', { class: 'muted' }, dealTitle(d)),
    h('span', { class: 'card-row' }, h('span', { class: 'fee' }, d.amount_cents ? `${short(d.amount_cents)}${d.billing === 'once' ? ' once' : ''}` : 'No amount yet'), tag(d.kind)),
    s.outcome === 'open' && h('small', { class: push ? (d.next_date && d.next_date < today ? 'bad' : 'warn') : '' }, push ?? [d.next_step, d.next_date && when(d.next_date)].filter(Boolean).join(', ')),
    s.outcome === 'lost' && d.lost_reason && h('small', {}, d.lost_reason)];
}
const dealBoard = () => board({ name: 'deals', items: 'deals', stages: stages(), outcomes: OUTCOMES, what: 'a deal', card: dealCard, open: (d) => dealPanel(d.id), add: newDeal, move, under: worth });

function dealPanel(id) {
  const d = get('deals', id);
  if (!d) { closeDialog(); return; }
  const again = () => dealPanel(id);
  const s = stageOf(d);
  const client = get('clients', d.client_id);
  const late = s.outcome === 'open' ? needs(d) : null;
  const fact = (t, v) => v && h('div', {}, h('dt', {}, t), h('dd', {}, v));
  const makeClient = () => openForm('clients', { name: d.title, contacts: d.contact, status: 'active' }, 'New client from this deal', async (cid) => { await api('PUT', `/api/rows/deals/${id}`, { ...d, client_id: cid }); await refresh(); again(); });
  show(h('div', {},
    h('div', { class: 'head' }, h('h2', {}, d.title), h('div', { class: 'buttons' }, can('deals') && h('button', { onclick: () => openForm('deals', d, null, dealPanel) }, 'Edit'), h('button', { onclick: closeDialog }, 'Close'))),
    stepper({ ...SHARED, stages: stages(), outcomes: OUTCOMES, item: d, go: async (to) => { await move(d, to); again(); } }),
    late && h('p', { class: 'note' }, late),
    s.outcome === 'won' && h('div', { class: 'note good buttons' }, h('b', {}, 'Won. Now set them up:'), client ? slot('afterWon', d, client) : [h('button', { onclick: makeClient }, 'Create the client'), slot('wonHint')]),
    slot('papers', { deal_id: id, client_id: d.client_id }),
    h('div', { class: 'deal' },
      h('div', {}, h('dl', {}, fact(d.billing === 'once' ? 'One-time amount' : 'Monthly amount', d.amount_cents && money(d.amount_cents)), fact('Expected cost', owner() && (d.cost_cents ? money(d.cost_cents) : 'Not entered: the forecast shows no cost for it')), fact('Kind', d.kind), fact('Client', client && h('a', { href: `#clients/${client.id}`, onclick: closeDialog }, client.name)), fact('Who we talk to', d.contact), fact('Who runs it', d.owner), fact('Came from', d.source), fact('Expected start', day(d.expected_start)), fact('In this stage', daysIn(d) !== null && `${daysIn(d)} day${daysIn(d) === 1 ? '' : 's'}`), fact('Why we lost it', d.lost_reason)),
        s.outcome === 'open' && [h('h4', {}, 'Next step'), h('p', {}, d.next_step ?? 'None yet', d.next_date && [' ', tag(when(d.next_date), soon(d.next_date))]), can('deals') && h('button', { class: 'small', onclick: () => nextStep({ ...SHARED, name: d.title }, d, again) }, d.next_step ? 'Done, set the next one' : 'Set a next step')],
        d.notes && [h('h4', {}, 'About this deal'), h('p', { class: 'pre' }, d.notes)]),
      h('div', {}, trail('notes', 'deal_id', id, rows('notes').filter((x) => x.deal_id === id), again)))), true);
}

function clientTrail(c) {
  const deals = rows('deals').filter((d) => d.client_id === c.id);
  const list = rows('notes').filter((x) => x.client_id === c.id || deals.some((d) => d.id === x.deal_id));
  const el = h('details', { open: clientTrail.open === c.id, ontoggle: () => { if (el.open) clientTrail.open = c.id; else if (clientTrail.open === c.id) clientTrail.open = null; } }, h('summary', {}, `Trail (${list.length})`), trail('notes', 'client_id', c.id, list, () => {}, (x) => (x.deal_id ? `, ${get('deals', x.deal_id)?.title}` : '')));
  return [deals.length > 0 && h('div', { class: 'buttons' }, h('span', { class: 'muted' }, 'Deals:'), deals.map((d) => h('button', { class: 'small', onclick: () => dealPanel(d.id) }, `${d.title} (${stageOf(d).name})`))), el];
}

export default {
  pages: () => [
    { id: 'clients', name: 'Clients', group: 'Clients', show: () => staff(), draw: clientsPage },
    { id: 'deals', name: 'Deals', group: 'Clients', show: () => staff(), draw: dealsPage }],
  stats: () => has('deals') && [stat(worth(openDeals()), 'in open deals')],
  health: () => has('deals') && [health()],
  todos: () => openDeals().filter((x) => x.next_date).map((d) => ({ date: d.next_date, text: d.next_step ?? d.title, why: d.title, go: () => dealPanel(d.id) })),
  forecast: (month) => forecastLines(month, S.data),
  coverage: () => owner() && [
    { have: openDeals().length > 0, need: 'Your open deals', get: 'A forecast that counts what you may win', go: 'deals' },
    { have: !openDeals().some((d) => d.amount_cents && !d.expected_start), need: 'An expected start on every deal with an amount', get: 'Each deal lands in the right month of the forecast', go: 'deals' },
    { have: !openDeals().some((d) => d.amount_cents && !d.cost_cents), need: 'What each deal would cost you', get: 'The margin of a deal before you sign it', go: 'deals' }],
};
