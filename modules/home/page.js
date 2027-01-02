// Home, owners only: each goal on one time axis, the cash of the next eight weeks, and the business today.
// Every number comes from rules.js and from records other modules keep; this file only shows it.
import { addDays, daysBetween, monthEnd, monthOf, monthStart, shiftMonth } from '../../core/dates.js';
import { cashWeeks, drawn, lane, tiny } from '../../core/charts.js';
import { S, add, api, attempt, blocks, can, closeDialog, count, day, get, h, has, monthName, openForm, owner, pct, refresh, rows, short, show, slot, soon, tag, thisMonth, toast, today, when } from '../../core/kernel.js';
import { actual, alerts, forecast, kpis, summary } from '../financials/rules.js';
import { MEASURES, STATES, TYPED, empty, goalSeries, measure, series, soFar, standing, weeksAhead } from './rules.js';

/* ---------- what the page works with ---------- */
const D = () => ({ ...S.data, settings: S.settings });
const linesFor = (m) => forecast(m, D(), slot('forecast', m));
const X = () => ({ d: D(), today, linesFor });
// Money on this page is the size of it: $82.4k. The exact amount is one click away, in Financials.
const cash = (v) => new Intl.NumberFormat('en-US', { style: 'currency', currency: S.currency, notation: 'compact', maximumFractionDigits: 1, signDisplay: 'negative' }).format(v).replace('K', 'k');
const cents = (c) => cash(c / 100);
const plain = (v) => String(Math.round(v * 10) / 10);
const FORMAT = { money: cash, pct: (v) => `${plain(v)}%`, num: plain, score: plain };
const unitOf = (g) => measure(g.measure)?.unit ?? 'num';
const write = (g) => FORMAT[unitOf(g)];
const apart = (g, v) => (unitOf(g) === 'pct' ? `${plain(Math.abs(v))} points` : write(g)(Math.abs(v)));
const called = (g) => (g.measure === TYPED ? g.unit_name : measure(g.measure)?.name ?? g.title);
const colour = (g) => measure(g.measure)?.mark ?? 'own';
const floor = () => S.settings.cash_floor_cents ?? 0;
const go = (to) => () => { location.hash = `#${to}`; };
const more = (to, text) => h('a', { class: 'more', href: `#${to}` }, text, h('span', { 'aria-hidden': 'true' }, ' ›'));
const panel = (cls, title, side, ...kids) => h('section', { class: `panel ${cls}` }, h('div', { class: 'head' }, h('h3', {}, title), side), kids);
const key = (cls, text) => h('span', { class: `hm-mark ${cls}` }, text);
// The last month that ended with something in it: the running one still misses costs.
function lastMonth() {
  const all = [...rows('invoices').filter((i) => i.status === 'sent' || i.status === 'paid').map((i) => i.period), ...rows('costs').map((c) => c.month)];
  return all.filter((m) => m && m < thisMonth).sort().at(-1) ?? null;
}

/* ---------- goals ---------- */
const live = () => rows('goals').filter((g) => g.status === 'active');
function placed() {
  const x = X();
  const to = [...live().map((g) => g.due_date), addDays(today, 183)].sort().at(-1);
  return live().map((g) => { const s = goalSeries(g, x, to); return { g, s, at: standing(g, s, today) }; });
}
const tone = ({ state }) => tag(STATES[state][0], state === 'unknown' ? 'none' : STATES[state][1]);
// Behind by more than the time it has run means it went the wrong way: months would say nothing there.
const pace = ({ months, part }) => (months === null ? '' : part < 0 ? 'worse than when it started' : Math.abs(months) < 0.25 ? 'on its line' : `${plain(Math.abs(months))} ${Math.abs(months) === 1 ? 'month' : 'months'} ${months > 0 ? 'ahead' : 'behind'}`);
const asOf = (date) => (date === today ? 'today' : date === monthEnd(monthOf(date)) ? `in ${monthName(monthOf(date))}` : `on ${day(date)}`);
function words({ g, at }) {
  const f = write(g);
  const first = at.now && `${f(at.now.value)} ${asOf(at.now.date)}.`;
  if (at.state === 'unknown' || at.state === 'soon') return [first, at.why].filter(Boolean).join(' ');
  if (at.state === 'reached') return `${first} The goal of ${f(g.target_value)} is reached.`;
  if (at.state === 'missed') return `${first} The date passed ${apart(g, g.target_value - at.now.value)} away from the goal. Set a new date, or close it.`;
  const over = at.lands === null ? null : (at.lands - g.target_value) * Math.sign(g.target_value - g.start_value);
  const end = over === null ? 'There is no forecast for this number yet, and not enough months to see where it points.'
    : `${at.from === 'forecast' ? 'The forecast lands at' : 'If the last six months go on, it lands at'} ${f(at.lands)} on ${day(g.due_date)}, ${f(at.lands) === f(g.target_value) ? 'on the goal' : `${apart(g, over)} ${over > 0 ? 'past the goal' : 'short'}`}.`;
  return `${first} The straight line from ${f(g.start_value)} to ${f(g.target_value)} says ${f(at.should)} by then. ${end}`;
}
// A new goal starts from a number the hub already has, so nobody types it.
function newGoal() {
  const x = X();
  const known = MEASURES.filter((m) => has(m.needs)).map((m) => ({ m, s: series(m.id, x, today) }));
  const pick = (m, now) => () => openForm('goals', { measure: m?.id ?? TYPED, status: 'active', start_date: now?.date ?? today, start_value: now ? Number(m.unit === 'money' ? Math.round(now.value) : plain(now.value)) : null }, m ? `A goal for ${m.name.toLowerCase()}` : 'A goal with a number of yours');
  show(h('div', {}, h('h2', {}, 'What do you want to move?'), h('p', { class: 'muted' }, 'Pick the number. The hub fills in where it is today and keeps it up to date.'),
    h('div', { class: 'hm-choices' }, known.map(({ m, s }) => h('button', { type: 'button', onclick: pick(m, s.past.at(-1)) }, h('b', {}, m.name), h('small', {}, s.past.length ? `${FORMAT[m.unit](s.past.at(-1).value)} ${asOf(s.past.at(-1).date)}` : s.lack))),
      h('button', { type: 'button', onclick: pick(null) }, h('b', {}, 'Something else'), h('small', {}, 'A number the hub cannot know. You type it.'))),
    h('div', { class: 'buttons' }, h('button', { type: 'button', onclick: closeDialog }, 'Cancel'))));
}
const toggle = attempt(async (p, done) => { await api('POST', '/api/task-stage', { id: p.id, status: done ? 'done' : 'open' }); await refresh(); toast(done ? 'Done' : 'Open again'); });
function nextSteps(g) {
  if (!has('pendings')) return null;
  const list = rows('goal_steps').filter((s) => s.goal_id === g.id).map((s) => get('pendings', s.pending_id)).filter(Boolean).sort((a, b) => (a.status === 'done') - (b.status === 'done') || (a.due_date ?? '9').localeCompare(b.due_date ?? '9'));
  const link = attempt(async (id) => { await api('POST', '/api/rows/goal_steps', { goal_id: g.id, pending_id: id }); await refresh(); });
  const step = (p) => {
    const done = p.status === 'done';
    const due = p.due_date && (done || p.due_date >= today ? day(p.due_date) : when(p.due_date));
    return h('li', { class: done ? 'done' : '' }, h('label', {}, h('input', { type: 'checkbox', checked: done, 'aria-label': `Done: ${p.title}`, onchange: (e) => toggle(p, e.target.checked) })),
      h('a', { href: `#tasks/${p.id}` }, h('span', {}, p.title), h('small', { class: !done && p.due_date ? soon(p.due_date) : '' }, [p.who, due].filter(Boolean).join(', '))));
  };
  return h('section', {}, h('h4', {}, 'Next steps'),
    list.length ? h('ul', { class: 'hm-steps' }, list.map(step)) : h('p', { class: 'muted' }, 'No next step yet. Add the first thing to do for this goal.'),
    h('div', { class: 'buttons' }, h('button', { class: 'small', onclick: () => openForm('pendings', { who: S.user.name, status: 'open', important: 'no', shared: 'no', came_from: `Goal: ${g.title}` }, 'Add a next step', link) }, 'Add a next step'),
      rows('pendings').some((p) => p.status !== 'done' && !list.includes(p)) && h('button', { class: 'small', onclick: () => openForm('goal_steps', { goal_id: g.id }, 'Use a task you already have') }, 'Use a task')));
}
function mover(id, x) {
  const m = measure(id);
  const year = series(id, x, today).past.filter((p) => daysBetween(p.date, today) <= 370);
  const [from, now] = [year[0], year.at(-1)];
  if (!now) return h('div', { class: 'hm-mover' }, h('span', {}, m.name), h('small', {}, m.lack));
  const f = FORMAT[m.unit];
  const same = f(from.value) === f(now.value);
  return h('div', { class: 'hm-mover' }, h('div', {}, h('span', {}, m.name), h('strong', {}, f(now.value))), year.length > 1 && tiny(year.map((p) => p.value)),
    h('small', {}, year.length > 1 ? `${same ? 'The same as' : `${now.value > from.value ? 'Up' : 'Down'} from ${f(from.value)}`} ${asOf(from.date)}` : asOf(now.date)));
}
function detail(p) {
  const { g, at } = p;
  const x = X();
  const m = measure(g.measure);
  const moves = [g.moves_1, g.moves_2, g.moves_3].filter((id) => measure(id));
  const lead = g.person_id && get('people', g.person_id)?.name;
  return h('div', { class: 'hm-goal' },
    h('section', {}, h('h4', {}, g.title), h('p', {}, words(p)), (g.why || lead) && h('p', { class: 'muted' }, [g.why, lead && `${lead} leads it.`].filter(Boolean).join(' ')),
      h('div', { class: 'buttons' }, g.measure === TYPED && h('button', { class: 'small', onclick: () => openForm('goal_values', { goal_id: g.id, date: today }, `${g.unit_name}: add a number`) }, 'Add a number'), h('button', { class: 'small', onclick: () => openForm('goals', g) }, 'Edit goal'), m && more(m.go, 'See the detail'))),
    h('section', {}, h('h4', {}, 'What moves it'), moves.length ? moves.map((id) => mover(id, x)) : h('p', { class: 'muted' }, 'Edit the goal and pick up to three numbers that push it.')),
    nextSteps(g));
}

let open = null; // the goal that is open
let range = 'whole';
let redrawGoals = () => {};
function goalsPanel(list) {
  const ended = rows('goals').filter((g) => g.status !== 'active');
  const past = ended.length > 0 && h('details', { class: 'hm-ended' }, h('summary', {}, `${count(ended.length, 'goal')} reached or stopped`), h('ul', {}, ended.map((g) => h('li', {}, h('button', { class: 'small', onclick: () => openForm('goals', g) }, g.title), ' ', tag(g.status, g.status === 'reached' ? 'good' : '')))));
  if (!list.length) return panel('hm-goals', 'Goals', null, h('p', {}, 'Set where you want the business to be, and by when. This page then shows each goal on a line: where it is, where it should be, and where it is heading.'), h('div', { class: 'buttons' }, h('button', { class: 'primary', onclick: newGoal }, 'Add your first goal')), past);
  const box = h('div', { class: 'hm-lanes' });
  redrawGoals = () => {
    const whole = range === 'whole';
    const from = monthStart(monthOf(whole ? [...list.map((p) => p.g.start_date), addDays(today, -60)].sort()[0] : addDays(today, -183)));
    const to = monthEnd(monthOf(whole ? [...list.map((p) => p.g.due_date), addDays(today, 60)].sort().at(-1) : addDays(today, 183)));
    const all = []; // every lane drawn, so one pointer reads the same day on all of them
    box.replaceChildren(...list.map((p, i) => {
      const { g, s, at } = p;
      const f = write(g);
      const isOpen = open === g.id;
      const last = i === list.length - 1;
      const target = `Goal ${f(g.target_value)} by ${day(g.due_date)}`;
      const said = h('span', { class: 'hm-read' }, target);
      const under = g.measure === 'cash' && floor() > 0 ? floor() / 100 : null;
      const least = under !== null && s.ahead.length ? s.ahead.reduce((a, b) => (b.value < a.value ? b : a)) : null;
      const chart = drawn(`${called(g)}: what it was, what is expected and the line to the goal.`, (w) => {
        const l = lane({ cls: colour(g), past: s.past, ahead: s.ahead, start: { date: g.start_date, value: g.start_value }, goal: { date: g.due_date, value: g.target_value }, floor: under, low: least && least.value < under ? { ...least, text: `${f(least.value)}, week of ${day(addDays(least.date, -6))}` } : null, fmt: f },
          { w, h: (w > 640 ? 82 : 74) + (last ? 22 : 0) + (under ? 22 : 0), from, to, today, axis: last, first: i === 0 });
        all[i] = { l, said, target };
        const read = (e) => { const t = l.time(e); for (const a of all) if (a) a.said.textContent = a.l.read(t); };
        for (const on of ['pointermove', 'pointerdown']) l.svg.addEventListener(on, read);
        l.svg.addEventListener('pointerleave', () => { for (const a of all) if (a) { a.l.off(); a.said.textContent = a.target; } });
        return l.svg;
      });
      const turn = (e) => { const keys = e.currentTarget.matches(':focus-visible'); open = isOpen ? null : g.id; redrawGoals(); if (keys) box.querySelector(`#goal-${g.id} .hm-top`)?.focus({ preventScroll: true }); };
      return h('div', { class: `hm-lane${isOpen ? ' open' : ''}`, id: `goal-${g.id}` },
        h('button', { class: 'hm-top', 'aria-expanded': String(isOpen), onclick: turn }, h('span', { class: 'hm-name' }, called(g)), at.now && h('span', { class: 'hm-value' }, f(at.now.value)), tone(at), h('span', { class: 'muted' }, pace(at)), said),
        chart, isOpen && detail(p));
    }));
  };
  redrawGoals();
  const pick = (id, text) => h('button', { 'aria-pressed': String(range === id), onclick: (e) => { range = id; for (const b of e.currentTarget.parentNode.children) b.setAttribute('aria-pressed', String(b === e.currentTarget)); redrawGoals(); } }, text);
  return panel('hm-goals', 'Each goal, from where it started to where it is due', h('div', { class: 'buttons' }, h('div', { class: 'pickrow', role: 'group', 'aria-label': 'How much time to show' }, pick('whole', 'Start to goal'), pick('near', '6 months each way')), h('button', { onclick: newGoal }, 'Add goal')),
    h('p', { class: 'hm-key' }, key('solid', 'Actual'), key('dots', 'Expected'), key('dashes', 'Straight line to the goal'), key('circle', 'Goal'), h('span', {}, 'Open a goal for what moves it and its next steps.')), box, past);
}
function showGoal(id) { open = id; redrawGoals(); document.getElementById(`goal-${id}`)?.scrollIntoView({ block: 'center' }); }

/* ---------- cash, week by week ---------- */
let week; // not chosen yet: the lowest one when it is under the comfortable level, or else this one
let showWeek = () => {};
const NOTE = { late: ['late', 'bad'], draft: ['draft', ''], real: ['moved', 'good'], planned: ['planned', ''] };
const isLow = (w, known) => known && floor() > 0 && w.close < floor();
function weekDetail(w, known) {
  const list = (title, way) => {
    const items = w.items.filter((i) => i.in === way && i.status !== 'likely').sort((a, b) => b.amount - a.amount);
    const line = (i) => h('li', {}, h('span', {}, i.name, i.label && i.label !== i.name && h('small', {}, ` ${i.label}`), ' ', NOTE[i.status] && tag(...NOTE[i.status])), h('b', {}, `${way ? '+' : '−'}${short(i.amount)}`));
    return h('div', {}, h('h4', {}, title), items.length ? h('ul', {}, items.map(line)) : h('p', { class: 'muted' }, 'Nothing expected.'));
  };
  return h('div', { class: 'hm-week' }, h('h4', { class: 'hm-title' }, `Week of ${day(w.start)}`),
    h('p', { class: 'hm-chain' }, known && h('span', {}, w.now && w.start < today ? 'Started Monday at ' : 'Starts at ', h('b', {}, short(w.open))), h('span', {}, '+ ', h('b', {}, short(w.in)), ' in'), h('span', {}, '− ', h('b', {}, short(w.out)), ' out'), known && h('span', {}, '= ends at ', h('b', {}, short(w.close)))),
    isLow(w, known) && h('p', { class: 'note bad' }, `${short(floor() - w.close)} under the ${short(floor())} you are comfortable with.`),
    h('div', { class: 'hm-lists' }, list('Comes in', true), list('Goes out', false)),
    Boolean(w.likely) && h('p', { class: 'muted' }, `Open deals could change it by ${w.likely > 0 ? '+' : '−'}${short(Math.abs(w.likely))}, by their chance. Not counted here.`));
}
function cashPanel({ weeks, known, low, today: inBank, asOf: counted }) {
  const under = known && isLow(low, known);
  if (week === undefined) week = under ? weeks.indexOf(low) : 0;
  const side = h('div', {});
  const most = Math.max(1, ...weeks.flatMap((w) => [w.in, w.out]));
  const bar = (cls, v, sign) => h('span', {}, h('i', { class: cls, style: { width: `${(v / most) * 60}%` } }), `${v ? sign : ''}${cents(v)}`);
  const chart = drawn('Cash of the next eight weeks: money in, money out and what each week ends with.', (w) => {
    const wide = w >= 560;
    side.replaceChildren(wide ? (week >= 0 ? weekDetail(weeks[week], known) : h('p', { class: 'muted' }, 'Open a week to see what comes in and what goes out.')) : '');
    if (wide) return cashWeeks({ weeks: weeks.map((k) => ({ ...k, name: day(k.start) })), floor: floor(), known, fmt: cents, open: week, pick }, w, chart.parentNode?.clientWidth >= 1000 ? 430 : undefined); // taller with the week at its side
    return h('div', { class: 'hm-weeks' }, weeks.map((k, i) => {
      const bad = isLow(k, known);
      return [h('button', { class: week === i ? 'on' : '', 'data-week': i, 'aria-expanded': String(week === i), onclick: () => pick(week === i ? -1 : i) },
        h('span', {}, h('small', {}, 'Week of'), h('b', {}, day(k.start))), h('span', { class: 'hm-bars' }, bar('rev', k.in, '+'), bar('cost', k.out, '−')),
        known && h('span', { class: `hm-end ${bad ? 'bad' : ''}` }, h('small', {}, bad ? `Under ${cents(floor())}` : 'Ends at'), h('b', {}, cents(k.close)))), week === i && weekDetail(k, known)];
    }));
  });
  function pick(i) {
    const at = document.activeElement;
    const from = at?.matches(':focus-visible') ? at.dataset.week : undefined; // a mouse needs no outline
    week = i;
    chart.again();
    if (from !== undefined) chart.querySelector(`[data-week="${from}"]`)?.focus({ preventScroll: true });
  }
  showWeek = (i) => { pick(i); document.getElementById('home-cash')?.scrollIntoView({ block: 'start' }); };
  const say = !known ? h('p', { class: 'note' }, 'Add what each bank account has today to see what every week ends with. Until then, this shows only what comes in and goes out. ', add('balances', 'Add bank balance', { date: today }))
    : h('p', {}, `${short(inBank)} in the bank today, counting from the balance of ${day(counted)}. `, under ? [`The week of ${day(low.start)} ends at `, h('b', { class: 'bad-text' }, short(low.close)), `, ${short(floor() - low.close)} under your comfortable level.`] : `The lowest week is ${day(low.start)}, with ${short(low.close)}.`,
      !floor() && [' ', h('a', { href: '#setup' }, 'Set your comfortable level in Setup'), ' to be warned before you get there.']);
  const box = panel('hm-cash', 'Cash, next 8 weeks', more('financials/cash', 'Cashflow'), say,
    h('p', { class: 'hm-key' }, h('span', { class: 'key rev' }, 'Money in'), h('span', { class: 'key cost' }, 'Money out'), known && key('point', 'What the week ends with'), known && floor() > 0 && key('least', `Comfortable level ${cents(floor())}`), h('span', {}, 'Open a week for its invoices and payments.')), h('div', { class: 'hm-grid' }, chart, side));
  box.id = 'home-cash';
  return box;
}

/* ---------- today ---------- */
// The worst signal of each client, and everything it says at that level.
function health() {
  return rows('clients').filter((c) => c.status === 'active' && slot('signals', c).length).map((c) => {
    const all = slot('signals', c);
    const worst = ['bad', 'warn'].find((t) => all.some((s) => s[2] === t)) ?? 'good';
    return { c, tone: worst, why: worst === 'good' ? '' : all.filter((s) => s[2] === worst).map(([name, text]) => `${name}: ${text}`).join('. ') };
  });
}
const FIRST = 6;
function looks(clients, flow) {
  const m = has('costs') && lastMonth();
  const late = clients.some((c) => c.tone === 'bad' && /late/i.test(c.why)); // the client itself says who pays late
  const money = m ? alerts({ month: m, d: D(), today, linesFor, fmt: short, week: day, share: pct }).filter((a) => a.tone !== 'good' && !(a.id === 'late' && late)) : [];
  const low = flow?.known && isLow(flow.low, true) ? flow.weeks.indexOf(flow.low) : -1;
  const item = (cls, kind, title, why, act) => ({ cls, kind, title, why, act });
  // A reading that stopped: the numbers on this page are older than they look.
  const stale = (S.connectors ?? []).filter((c) => c.ready && c.finished_at && !c.running && Date.now() - Date.parse(c.finished_at) > 36 * 3600000);
  const broke = (S.errors ?? []).filter((e) => Date.now() - Date.parse(e.at) < 86400000);
  const list = [
    ...(broke.length ? [item('warn', 'Errors', `${broke.length} in the last day`, broke[0].message, go('setup'))] : []),
    ...stale.map((c) => item('bad', 'Not reading', `${c.title}: last read ${day(c.finished_at.slice(0, 10))}`, c.message || 'The daily reading stopped. Open Setup to see why', go('setup'))),
    ...money.filter((a) => a.tone === 'bad').map((a) => item('bad', 'Act now', a.text, a.why, a.id === 'low' && low >= 0 ? () => showWeek(low) : go(`financials/${a.go}`))),
    ...clients.filter((c) => c.tone === 'bad').map((c) => item('bad', 'Client at risk', c.c.name, c.why, go(`clients/${c.c.id}`))),
    ...empty(D(), today).map((s) => item('warn', 'No one assigned', `${get('clients', s.client_id)?.name}: ${s.role}`, s.start_date > today ? `The seat starts ${day(s.start_date)}` : 'The seat is open now', go(`clients/${s.client_id}`))),
    ...money.filter((a) => a.tone === 'warn').map((a) => item('warn', 'Check', a.text, a.why, go(`financials/${a.go}`)))];
  const view = (x) => h('li', {}, h('button', { class: x.cls, onclick: x.act }, h('span', {}, x.kind), h('b', {}, x.title), h('small', {}, x.why)));
  return panel('hm-look', 'What needs a look', null, list.length ? h('ul', {}, list.slice(0, FIRST).map(view)) : h('p', { class: 'muted' }, 'Nothing out of the ordinary.'),
    list.length > FIRST && h('details', {}, h('summary', {}, `Show ${list.length - FIRST} more`), h('ul', {}, list.slice(FIRST).map(view))));
}
function monthPanel() {
  const t = soFar(X());
  const most = Math.max(t.inAll, t.outAll, 1);
  const late = kpis(thisMonth, D(), today, linesFor).late;
  const left = daysBetween(today, monthEnd(thisMonth));
  const gap = t.in - t.out;
  const one = (cls, v, all, text) => h('div', { class: 'hm-flow' }, h('strong', {}, cents(v)), h('span', {}, text, all > v ? `, of ${cents(all)} expected` : ''), h('div', { class: `hm-bar ${cls}`, style: { width: `${Math.max(2, (all / most) * 100)}%` } }, h('i', { style: { width: `${all ? (v / all) * 100 : 0}%` } })));
  const name = new Date(`${today}T12:00:00Z`).toLocaleDateString('en-US', { month: 'long', timeZone: 'UTC' });
  return panel('hm-month', `${name} so far`, more('financials/actuals', 'Financials'),
    t.inAll || t.outAll ? [one('rev', t.in, t.inAll, 'in'), one('cost', t.out, t.outAll, 'out'), h('p', {}, h('b', {}, !t.in && !t.out ? 'Nothing has moved yet' : gap === 0 ? 'The same in and out' : `${cents(Math.abs(gap))} more ${gap > 0 ? 'in than out' : 'out than in'}`), left ? ` with ${count(left, 'day')} to go.` : ', on its last day.', late.count > 0 && ` ${cents(late.amount)} from clients is past its due date.`)]
      : h('p', { class: 'muted' }, 'No money in or out yet this month, and nothing expected.'));
}
function clientsPanel(list) {
  const of = (t) => list.filter((c) => c.tone === t);
  const watch = [...of('bad'), ...of('warn')];
  return panel('hm-clients', 'Clients', more('clients', 'Clients'), h('p', { class: 'hm-big' }, count(list.length, 'client')), h('div', { class: 'hm-squares', 'aria-hidden': 'true' }, [...watch, ...of('good')].map((c) => h('i', { class: c.tone, title: c.c.name }))),
    h('p', {}, [['good', 'good'], ['warn', 'to watch'], ['bad', 'at risk']].map(([t, text]) => of(t).length > 0 && `${of(t).length} ${text}`).filter(Boolean).join(', '), '.'),
    watch.length > 0 && h('ul', {}, watch.slice(0, 2).map((c) => h('li', {}, h('a', { href: `#clients/${c.c.id}` }, c.c.name), h('small', {}, c.why)))));
}
// Every client with its signals, the worst first. It took the place of the small Clients card: one block for the clients, not two.
function eachClient(list, lines) {
  const n = (t) => list.filter((c) => c.tone === t).length;
  return panel('hm-health', 'How each client is doing', more('clients', 'Clients'),
    h('p', { class: 'muted' }, `${count(list.length, 'client')}: ${[['good', 'good'], ['warn', 'to watch'], ['bad', 'at risk']].filter(([t]) => n(t) > 0).map(([t, text]) => `${n(t)} ${text}`).join(', ')}.`), lines);
}
function peoplePanel() {
  const on = (r) => r.start_date <= today && (!r.end_date || r.end_date >= today);
  const seats = rows('engagements').filter(on);
  const free = empty(D(), today);
  const people = new Set(rows('assignments').filter(on).map((a) => a.person_id)).size;
  const coming = rows('candidates').filter((c) => get('hiring_stages', c.stage_id)?.outcome === 'open').length;
  const square = (cls) => (s) => h('i', { class: cls, title: `${get('clients', s.client_id)?.name}, ${s.role}` });
  return panel('hm-people', 'People and seats', more('people', 'People'), h('p', { class: 'hm-big' }, `${count(people, 'person', 'people')}, ${count(seats.length, 'seat')}`),
    h('div', { class: 'hm-squares', 'aria-hidden': 'true' }, seats.filter((s) => !free.includes(s)).map(square('taken')), free.map(square('free'))),
    h('p', {}, free.length ? `${count(free.length, 'seat')} with no one assigned.` : 'Every seat has someone.', has('candidates') && ` ${coming ? `${count(coming, 'candidate')} in hiring.` : 'Nobody in hiring.'}`));
}
function dealsPanel() {
  const all = rows('deals').map((d) => ({ d, stage: get('stages', d.stage_id) })).filter((x) => x.stage?.outcome === 'open');
  const list = all.filter((x) => x.d.amount_cents && x.d.billing !== 'once').sort((a, b) => b.d.amount_cents * b.stage.win_pct - a.d.amount_cents * a.stage.win_pct);
  const once = all.filter((x) => x.d.amount_cents && x.d.billing === 'once').length;
  const blank = all.filter((x) => !x.d.amount_cents).length;
  const top = Math.max(1, ...list.map((x) => x.d.amount_cents));
  const row = ({ d, stage }) => h('a', { href: `#deals/${d.id}` }, h('span', {}, d.title), h('span', { class: 'muted' }, `${cents(d.amount_cents)}, ${stage.win_pct}%`), h('div', { class: 'hm-bar rev', style: { width: `${(d.amount_cents / top) * 100}%` } }, h('i', { style: { width: `${stage.win_pct}%` } })));
  return panel('hm-deals', 'Open deals', more('deals', 'Deals'),
    list.length ? [h('p', { class: 'hm-big' }, `${cents(list.reduce((t, x) => t + (x.d.amount_cents * x.stage.win_pct) / 100, 0))} a month by chance to win`), h('div', { class: 'hm-list' }, list.slice(0, 6).map(row)),
      h('p', { class: 'muted' }, ['Outline: the fee if you win it. Filled: the fee by its chance.', list.length > 6 && `${list.length - 6} more in Deals.`, once > 0 && `${count(once, 'one-time deal')} not counted.`, blank > 0 && `${count(blank, 'deal')} with no amount yet.`].filter(Boolean).join(' '))]
      : h('p', { class: 'muted' }, all.length ? 'No open deal has a monthly amount yet.' : 'No open deals.'));
}

/* ---------- the page ---------- */
// The first thing to read: what is ahead, what is behind, and whether the cash holds.
function headline(list, flow) {
  const of = (state) => list.filter((p) => p.at.state === state).sort((a, b) => Math.abs(b.at.months) - Math.abs(a.at.months))[0];
  const [up, down] = [of('ahead'), of('behind')];
  const name = (p) => (measure(p.g.measure) && p.g.measure !== 'ebitda' ? called(p.g).toLowerCase() : called(p.g));
  const link = (p) => h('a', { class: 'hm-link', href: '#home', onclick: (e) => { e.preventDefault(); showGoal(p.g.id); } }, `${pace(p.at)}${p === up ? ' of its line' : ''}`);
  const cap = (t) => t.charAt(0).toUpperCase() + t.slice(1);
  const many = (state, text) => { const n = list.filter((p) => p.at.state === state).length; return n ? `${count(n, 'goal')} ${text}. ` : ''; };
  const goals = up || down ? [cap(name(up ?? down)), ' is ', link(up ?? down), up && down && [` and ${name(down)} is `, link(down)], '. '] : many('missed', 'past the date') || many('pace', 'on pace');
  const money = !flow?.known ? '' : isLow(flow.low, true) ? `Cash dips to ${short(flow.low.close)} in the week of ${day(flow.low.start)}, under the ${short(floor())} you are comfortable with.` : `The next eight weeks all end with ${short(flow.low.close)} or more in the bank.`;
  const m = lastMonth();
  const s = m && summary(actual(m, D()));
  const result = s && s.revenue > 0 && !goals ? `${monthName(m)} closed with ${cents(s.revenue)} of revenue${s.direct > 0 ? ` and ${cents(s.ebitda)} left after costs` : ''}. ` : '';
  const lede = goals || money || result ? [goals || result, money] : 'Your business, on one page.';
  return [h('h2', { class: 'hm-lede' }, lede),
    h('p', { class: 'muted' }, new Date(`${today}T12:00:00Z`).toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric', timeZone: 'UTC' }), '.',
      has('costs') && (s && s.direct > 0 ? ` Margins run to ${monthName(m)}, the last month with costs.` : m ? ` There are no margins yet: add the costs of ${monthName(m)} in Financials.` : ' Add an invoice, or connect your billing system in Setup, to see your money here.'))];
}
function parts(list, flow) {
  const clients = health();
  // What to do comes first, right under the headline: Next up and the owners' list, as they were on Today.
  const [next] = slot('nextUp');
  // What Today had under its lists comes along (slot `todayMore`): the owners have no Today.
  const [t = {}] = slot('todayMore');
  return [
    ['next', 'Next up', next && h('div', { class: 'panel hm-do' }, next)],
    ...slot('today').map(([id, name, view]) => [id, name, h('div', { class: 'panel hm-do' }, view)]),
    ['goals', 'Goals', goalsPanel(list)],
    ['look', 'What needs a look', looks(clients, flow)],
    ['cash', 'Cash, next 8 weeks', flow && cashPanel(flow)],
    ['month', 'This month so far', has('payments') && monthPanel()],
    ['people', 'People and seats', rows('engagements').length > 0 && peoplePanel()],
    ['deals', 'Open deals', has('deals') && dealsPanel()],
    ['short', 'The last month in short', t.month ?? [], true],
    ['numbers', 'Numbers', t.numbers ?? [], true],
    ['missing', 'What to add next', t.missing],
    ['clients', 'How each client is doing', clients.length > 0 && (t.clients?.length ? eachClient(clients, t.clients) : clientsPanel(clients))],
    ['dates', 'Seats and dates', t.dates?.length > 0 && h('div', { class: 'panel hm-do' }, t.dates)],
  ].map(([id, name, view, tiles]) => ({ id, name, view, tiles })).filter((b) => (Array.isArray(b.view) ? b.view.length : b.view));
}
const eight = () => has('balances') && weeksAhead(X());
function homePage() {
  const [list, flow, mine] = [placed(), eight(), S.prefs.blocks.home];
  return h('div', { class: `hm${mine?.order?.length || mine?.hide?.length ? '' : ' hm-set'}` }, headline(list, flow), blocks('home', parts(list, flow)));
}
export default {
  labels: { goals: (g) => g.title },
  pages: () => [{ id: 'home', name: 'Home', first: 2, show: () => owner() && has('goals'), draw: homePage, blocks: () => parts(placed(), eight()) }],
  // For the owners this is the one first page: Today's lists are here, and its old address comes here.
  replaces: () => (owner() && has('goals') ? ['today'] : []),
  moved: () => (owner() && has('goals') ? { today: 'home' } : {}),
  coverage: () => (owner() && can('goals') ? [{ have: live().length > 0, need: 'A goal, with its date', get: 'Where the business stands against what you want', go: 'home' }] : []),
};
