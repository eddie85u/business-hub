// What a client or a partner reads (one page, fed by `view` and nothing else), the owners' preview of it, and "Client access":
// where each one stands, what is missing before it can open, and the buttons to open and close it.
import { columns } from '../../core/charts.js';
import { $, S, api, at, attempt, back, count, day, draw, get, h, kilo, monthName, openForm, owner, pagesHere, rows, stat, tag, toast, today } from '../../core/kernel.js';

const TONE = { paid: 'good', open: '', 'due soon': 'warn', overdue: 'bad' };
const SAY = { paid: 'paid', open: 'to pay', 'due soon': 'due soon', overdue: 'overdue' }; // "open" is our word, not theirs
const ORDER = ['overdue', 'due soon', 'open', 'paid'];
const HOURLY = 'by the hour';
const LOOSE = 'not tied to one account'; // a line with no account: said plainly, never guessed
const cash = (c, currency, round) => (c === null || c === undefined ? '' : (c / 100).toLocaleString('en-US', { style: 'currency', currency, ...(round && c % 100 === 0 ? { maximumFractionDigits: 0 } : {}) }));
const sum = (list) => list.reduce((t, x) => t + x.amount_cents, 0);
// A list that turns into small cards on a phone. cols: [name, cell(x), class].
const grid = (cols, list) => { const use = cols.filter(Boolean); return h('div', { class: 'scroll' }, h('table', { class: 'rows' }, h('thead', {}, h('tr', {}, use.map(([n, , c]) => h('th', { class: c }, n)))), h('tbody', {}, list.map((x) => h('tr', {}, use.map(([n, cell, c]) => h('td', { class: c, 'data-th': n }, cell(x) ?? ''))))))); };
const none = (text) => h('p', { class: 'muted' }, text);
const part = (title, ...kids) => h('section', { class: 'panel' }, h('h3', {}, title), kids);
const initials = (name) => name.split(/\s+/).slice(0, 2).map((w) => w[0]?.toUpperCase() ?? '').join('');
const nextMonth = (m) => { const [y, n] = m.split('-').map(Number); return n === 12 ? `${y + 1}-01` : `${y}-${String(n + 1).padStart(2, '0')}`; };
// The account a partner chose lives in the address, so it survives a reload and can be sent as a link.
const picked = (from) => { try { return decodeURIComponent(at().slice(from).join('/')); } catch { return ''; } };

/* ---------- their page ---------- */
// One account of a partner: its seats, its people and its lines of each invoice. Nothing is moved to an account it does not name.
function narrow(v, f) {
  const mine = (x) => !f || x.project === f;
  return { seats: v.seats.filter(mine), team: v.team.filter(mine),
    invoices: v.invoices.map((i) => { const lines = i.lines.filter(mine); return { ...i, lines, amount_cents: f ? sum(lines) : i.amount_cents, whole: i.amount_cents, shared: lines.length < i.lines.length }; }).filter((i) => i.lines.length) };
}
// The same person on two seats is one face.
const faces = (team) => [...team.reduce((m, t) => { const p = m.get(t.name) ?? { name: t.name, roles: [], projects: [], since: t.since, line: t.line }; if (!p.roles.includes(t.role)) p.roles.push(t.role); if (t.project && !p.projects.includes(t.project)) p.projects.push(t.project); if (t.since < p.since) p.since = t.since; return m.set(t.name, p); }, new Map()).values()];

// o: { us, who (the reader's name, if known), base (the page's own address), pick (the account in the address) }.
function dashboard(v, currency, { us, who, base, pick }) {
  const f = v.partner && v.projects.some((p) => p.name === pick) ? pick : null;
  const { seats, team, invoices } = narrow(v, f);
  const all = v.partner && !f;
  const $$ = (c, round) => cash(c, currency, round);
  const owed = invoices.filter((i) => i.state !== 'paid').sort((x, y) => ORDER.indexOf(x.state) - ORDER.indexOf(y.state) || (x.due_date ?? '9').localeCompare(y.due_date ?? '9'));
  const late = owed.filter((i) => i.state === 'overdue').length;
  const tone = late ? 'bad' : owed.some((i) => i.state === 'due soon') ? 'warn' : '';
  const next = owed.map((i) => i.due_date).filter(Boolean).sort()[0];
  const people = faces(team);
  const fixed = seats.filter((s) => s.billing !== HOURLY && s.price_cents !== null);
  const hourly = seats.filter((s) => s.billing === HOURLY);
  const month = (i) => i.period ?? i.issue_date?.slice(0, 7) ?? null;
  // Invoice lines with no account never land under one account: they are counted here and shown under All accounts.
  const loose = v.partner ? v.invoices.filter((i) => i.lines.some((l) => !l.project)) : [];
  const line = (i, l) => [l.concept, all && (l.project ?? LOOSE), i.lines.length > 1 && $$(l.amount_cents)].filter(Boolean).join(' · ');
  const what = (i) => [month(i) && monthName(month(i)), i.lines.length === 1 ? line(i, i.lines[0]) : count(i.lines.length, 'line')].filter(Boolean).join(', ');
  const also = (i) => i.shared && `${f}'s part of an invoice of ${$$(i.whole)} that also covers other accounts.`;
  // An account with no line of its own, while the partner has invoices: said as it is.
  const empty = v.invoices.length ? 'No invoice is tied to this account.' : 'No invoices yet.';
  const link = (name) => `#${base}${name ? `/${encodeURIComponent(name)}` : ''}`;

  const glance = h('div', { class: 'stats' },
    stat(owed.length ? $$(sum(owed), true) : $$(0, true), ['To pay', owed.length ? `${count(owed.length, 'invoice')}${late ? `, ${late} overdue` : next ? `, next due ${day(next)}` : ''}` : invoices.length ? 'every invoice is paid' : empty.slice(0, -1).toLowerCase()].join(': '), owed.length ? tone : invoices.length ? 'good' : ''),
    all && stat(String(v.projects.length), `${v.projects.length === 1 ? 'Account' : 'Accounts'}: ${v.projects.filter((p) => p.status === 'active').length} active`),
    seats.length > 0 && stat(fixed.length ? $$(sum(fixed.map((s) => ({ amount_cents: s.price_cents }))), true) : hourly.length === 1 ? $$(hourly[0].price_cents, true) : 'By the hour',
      fixed.length ? `Each month, for ${count(fixed.length, 'role')}${hourly.length ? `, plus ${count(hourly.length, 'role')} by the hour` : ''}` : hourly.length === 1 ? 'An hour, for 1 role' : `For ${count(hourly.length, 'role')}`),
    stat(String(people.length || seats.length), people.length ? `${people.length === 1 ? 'Person' : 'People'} on your team` : `${seats.length === 1 ? 'Role' : 'Roles'} working for you`));

  // Total first, then each account side by side. A card opens the page for that account alone.
  const accounts = all && h('section', {}, h('h3', {}, 'Your accounts'), h('div', { class: 'accounts' }, v.projects.map((p) => {
    const n = narrow(v, p.name);
    const due = n.invoices.filter((i) => i.state !== 'paid');
    const names = faces(n.team).map((x) => x.name);
    const worst = due.some((i) => i.state === 'overdue') ? 'bad' : due.some((i) => i.state === 'due soon') ? 'warn' : '';
    return h('a', { class: `account ${worst}`, href: link(p.name), 'aria-label': `${p.name}: see only this account` }, h('span', { class: 'account-top' }, h('b', {}, p.name), tag(p.status, p.status === 'active' ? 'good' : '')),
      h('strong', {}, due.length ? $$(sum(due), true) : n.invoices.length ? 'Nothing to pay' : v.invoices.length ? 'No invoice tied to it' : 'No invoices yet'), due.length > 0 && h('small', {}, `to pay, in ${count(due.length, 'invoice')}`),
      h('span', {}, [count(p.seats, 'role'), names.length ? names.join(', ') : null, p.since && `since ${day(p.since)}`].filter(Boolean).join(' · ')), h('span', { class: 'more', 'aria-hidden': 'true' }, 'See this account'));
  })), loose.length > 0 && h('p', { class: 'muted' }, `${count(loose.length, 'invoice has', 'invoices have')} lines ${LOOSE}. You will find them in the list below.`));

  const toPay = h('section', { class: `panel to-pay ${owed.length ? tone : invoices.length ? 'good' : ''}` }, h('h3', {}, 'To pay'),
    owed.length ? [h('div', { class: 'to-pay-sum' }, h('strong', {}, $$(sum(owed))), h('span', {}, `in ${count(owed.length, 'invoice')}`)),
      h('ul', {}, owed.map((i) => h('li', {}, h('span', {}, h('b', {}, `Invoice ${i.number}`), h('small', {}, what(i)), also(i) && h('small', {}, also(i))), h('span', {}, h('b', {}, $$(i.amount_cents)), h('small', {}, i.due_date ? `due ${day(i.due_date)}` : 'no due date')), tag(SAY[i.state], TONE[i.state]))))]
      : h('p', {}, invoices.length ? 'Nothing to pay. Every invoice is paid. Thank you.' : v.invoices.length ? empty : 'No invoices yet. When there is one, you will see it here.'));

  const yourTeam = part(f ? `The team of ${f}` : 'Your team', people.length ? h('div', { class: 'people' }, people.map((t) => h('div', { class: 'person' }, h('span', { class: 'face', 'aria-hidden': 'true' }, initials(t.name)), h('div', {}, h('b', {}, t.name), h('span', {}, t.roles.join(', '), all && t.projects.length > 0 && ` · ${t.projects.join(', ')}`), t.line && h('p', {}, t.line), h('small', {}, `With you since ${day(t.since)}`)))))
    : none(seats.length ? 'The names of your team will appear here.' : 'Your team will appear here.'));

  // What they paid over time, from their own invoices only. A month with none is an empty month, not a guess.
  const dated = invoices.filter(month);
  const months = [];
  if (dated.length) { const ms = dated.map(month).sort(); for (let m = ms[0]; m <= ms.at(-1) && months.length < 240; m = nextMonth(m)) months.push(m); }
  const shown = months.slice(-12);
  const chart = shown.length > 1 && part('Invoiced each month', columns({ label: `Invoiced each month, from ${monthName(shown[0])} to ${monthName(shown.at(-1))}`, labels: shown.map((m) => new Date(`${m}-15T12:00:00Z`).toLocaleDateString('en-US', { month: 'short', timeZone: 'UTC', ...(m.endsWith('-01') ? { year: '2-digit' } : {}) })),
    series: [{ name: 'Invoiced', cls: 'rev', values: shown.map((m) => sum(dated.filter((i) => month(i) === m))) }], fmt: (c) => $$(c), axis: kilo }),
  h('p', { class: 'muted' }, `${monthName(shown[0])} to ${monthName(shown.at(-1))}${f ? `, ${f} only` : ''}. Point at a month to read its amount.`));

  const services = part('What we do for you', seats.length ? h('ul', { class: 'seat-list' }, seats.map((s) => h('li', {}, h('span', {}, h('b', {}, s.role), h('small', {}, [all && (s.project ?? 'Your own team'), s.since && `since ${day(s.since)}`, s.hours_week && `${s.hours_week} hours a week`, s.term_months && `${s.term_months} month term`, s.notice_days && `${s.notice_days} days notice`].filter(Boolean).join(' · '))),
    s.price_cents !== null && h('span', {}, h('b', {}, $$(s.price_cents)), h('small', {}, s.billing === HOURLY ? 'an hour' : 'a month'))))) : none('Nothing running now.'));

  const bills = part(f ? `Invoices of ${f}` : 'All invoices', invoices.length ? grid([['Invoice', (i) => i.number],
    ['For', (i) => [h('span', {}, month(i) ? monthName(month(i)) : '', i.lines.length === 1 && [month(i) && line(i, i.lines[0]) && ', ', line(i, i.lines[0])]), i.lines.length > 1 && h('ul', { class: 'lines' }, i.lines.map((l) => h('li', {}, line(i, l) || 'One line'))), also(i) && h('small', {}, also(i))], 'for'],
    ['Issued', (i) => i.issue_date && day(i.issue_date)], ['Due', (i) => i.due_date && day(i.due_date)], ['Amount', (i) => $$(i.amount_cents), 'num'], ['Status', (i) => tag(SAY[i.state], TONE[i.state])]], invoices) : none(empty),
  v.more && h('p', { class: 'muted' }, `These are your latest ${v.invoices.length} invoices. Write to us for the older ones.`),
  f && loose.length > 0 && h('p', { class: 'muted' }, `${count(loose.length, 'invoice has', 'invoices have')} lines ${LOOSE}. `, h('a', { href: link() }, 'See them under All accounts')));

  const papers = part('Signed papers', v.papers.length ? h('ul', { class: 'paper-list' }, v.papers.map((p) => h('li', {}, h('a', { class: 'more', href: `/api/file/${p.id}`, target: '_blank', rel: 'noopener' }, p.title), p.signed_on && h('span', { class: 'muted' }, ` signed ${day(p.signed_on)}`)))) : none('Your signed papers will appear here.'),
    f && v.papers.length > 0 && h('p', { class: 'muted' }, 'Your papers with us cover all your accounts.'));
  const write = (us.contact || us.email) && part('Questions? Write to us', h('p', {}, us.contact && h('b', {}, us.contact), us.contact && us.name && `, ${us.name}`), us.email && h('p', {}, h('a', { class: 'more', href: `mailto:${us.email}` }, us.email)));

  return h('div', { class: 'portal' },
    h('div', { class: 'portal-head' }, h('h2', {}, v.name), h('p', { class: 'muted' }, `${who ? `Hello ${who.split(' ')[0]}. ` : ''}${us.name ? `This is your account with ${us.name}` : 'This is your account with us'}, as of ${day(today)}.`)),
    v.partner && h('nav', { class: 'tabs', 'aria-label': 'Accounts' }, [null, ...v.projects.map((p) => p.name)].map((n) => h('a', { href: link(n), 'aria-current': n === f ? 'true' : null }, n ?? 'All accounts'))),
    glance, accounts, h('div', { class: 'p-row' }, toPay, yourTeam), h('div', { class: 'p-row' }, chart, services), bills, h('div', { class: 'p-row' }, papers, write));
}

/* ---------- owners: the preview ---------- */
const card = (person) => openForm('cards', rows('cards').find((c) => c.person_id === person.id) ?? { person_id: person.id, agreed: 'no' }, `What clients read about ${person.name}`);
// The moment is kept in UTC; the day an owner reads is their own.
const local = (t) => { const d = new Date(t); return Number.isNaN(d.getTime()) ? '' : `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
const stamp = (i) => [i.author ?? 'an owner', day(local(i.at))].filter(Boolean).join(', ');
const confirm = (c, item, done) => attempt(async () => { await api('POST', '/api/portal-check', { client_id: c.id, item, done }); toast(done ? 'Confirmed' : 'Taken back'); await draw(); });
// Where one stands, in a few words and one colour: green open, amber waiting only for an owner to open it, red open with something wrong.
const standing = (c) => (c.open && c.missing.length ? ['bad', `Open, and ${count(c.missing.length, 'thing')} missing`] : c.open ? ['good', 'Open to them'] : c.ended ? ['', 'Ended. Nobody gets in'] : c.missing.length ? ['', `Closed, ${count(c.missing.length, 'thing')} missing`] : ['warn', 'Closed and ready to open']);

async function page() {
  const id = Number(at()[1]);
  const { view, currency, us, access: a, waiting } = await api('GET', `/api/client-view/${id}`);
  const shown = rows('cards').filter((c) => c.agreed === 'yes' && view.team.some((t) => t.name === get('people', c.person_id)?.name));
  const names = (text, people) => people.length > 0 && h('div', { class: 'buttons' }, h('span', {}, text), people.map((x) => h('button', { class: 'small', onclick: () => card(x) }, x.name)));
  const read = a?.items.find((i) => i.id === 'read');
  const [tone, text] = a ? standing(a) : ['', 'A preview'];
  const first = a?.logins[0]?.name ?? null;
  return [back(`access/clients/${id}`, 'Client access'), h('div', { class: 'head' }, h('h2', {}, `As ${view.name} would see it`), tag(a?.open ? 'They can open this now' : 'A preview. Nobody outside can open it yet', a?.open ? 'good' : 'warn')),
    h('aside', { class: 'owner-strip', 'aria-label': 'Only you see this part' }, h('b', {}, 'Only you see this part'),
      a && h('span', {}, tag(text, tone), ' ', h('a', { href: `#access/clients/${id}` }, a.missing.length ? 'See what is missing' : 'Client access')),
      read && (read.done ? h('span', {}, `Read by ${stamp(read)}.`) : h('button', { class: 'small primary', onclick: confirm(a, 'read', true) }, 'I read every line. Confirm')),
      names('Not on the page until they agree to show their name:', waiting.people), names('Change what the client reads about:', shown.map((c) => get('people', c.person_id))),
      waiting.unnumbered > 0 && h('span', {}, `${count(waiting.unnumbered, 'invoice')} left out: no invoice number yet.`),
      waiting.direct > 0 && h('span', {}, `${count(waiting.direct, 'invoice')} left out: billed to a project, not to this partner.`),
      !us.contact && !us.email && h('span', {}, 'Nobody to write to is set, so that part is left out. Add it in ', h('a', { href: '#setup' }, 'Setup, Settings'), '.')),
    // Their own header too, so the name they read for us is checked with the rest.
    h('div', { class: 'frame' }, h('div', { class: 'frame-top', 'aria-hidden': 'true' }, h('b', {}, us.name || 'Your account'), h('span', {}, first ?? 'their name')), dashboard(view, currency, { us, who: first, base: `client-view/${id}`, pick: picked(2) }))];
}

/* ---------- owners: who can get in, and what is missing ---------- */
let asking = 0; // the client an owner is about to open: asked once more, on the page
let landed = ''; // the address we already scrolled for
const FIX = { seats: ['clients', 'Open Clients'], invoices: ['invoices', 'Open Invoices'], papers: ['clients', 'Open Clients'], contact: ['setup', 'Open Setup'] };
function accessCard(c) {
  const [tone, text] = standing(c);
  const rank = (i) => (i.needed ? 0 : 1); // what is missing first, in the order to do it; then what is good to have
  const wrap = (done, n, list) => (done ? h('details', {}, h('summary', {}, `${n} in place`), list) : list);
  const need = c.items.filter((i) => i.needed);
  const person = (row, title) => openForm('portal_logins', row, title);
  const open = (yes) => attempt(async () => { await api('POST', '/api/portal-open', { client_id: c.id, open: yes }); asking = 0; toast(yes ? `Open. ${count(c.logins.length, 'person')} can get in now` : 'Closed. Nobody outside can read it now'); await draw(); });
  const ask = async () => { asking = c.id; await draw(); $(`#access-${c.id} .asking`)?.focus(); };
  const next = c.items.filter((i) => !i.done && i.needed).sort((x, y) => rank(x) - rank(y))[0]?.id; // one main button a card: the next step
  const main = (i) => (i.id === next ? 'small primary' : 'small');
  const act = (i) => {
    if (i.done) return i.by === 'owner' && !c.open && h('button', { class: 'small', 'aria-label': `Take back: ${i.name}`, onclick: confirm(c, i.id, false) }, 'Undo');
    if (i.by === 'owner') return [i.id === 'read' && h('a', { class: 'button small', href: `#client-view/${c.id}` }, 'Read it'), h('button', { class: main(i), 'aria-label': `Confirm: ${i.name}`, onclick: confirm(c, i.id, true) }, 'Confirm')];
    if (i.id === 'people') return h('button', { class: main(i), onclick: () => person({ client_id: c.id }, `Add a person of ${c.name}`) }, 'Add a person');
    if (i.id === 'team') return c.waiting.map((p) => h('button', { class: 'small', 'aria-label': `Team card of ${p.name}`, onclick: () => card(p) }, p.name));
    const [go, say] = FIX[i.id] ?? [];
    // Clients opens on this client's card, not at the top of the list.
    return go && pagesHere().some((p) => p.id === go) && h('a', { class: 'button small', href: `#${go === 'clients' ? `clients/${c.id}` : go}` }, say);
  };
  return h('article', { class: `panel access ${tone}`, id: `access-${c.id}`, tabindex: -1 },
    h('div', { class: 'head' }, h('h3', {}, c.name, ' ', tag(c.role === 'partner' ? 'Partner' : 'Client')), tag(text, tone)),
    c.role === 'partner' && h('p', { class: 'muted' }, `Pays for ${c.projects.join(', ')}.`),
    h('div', { class: 'access-meter' }, h('span', { class: 'meter', role: 'img', 'aria-label': `${need.filter((i) => i.done).length} of ${need.length} needed things in place` }, h('i', { style: { width: `${(need.filter((i) => i.done).length / need.length) * 100}%` } })), h('small', {}, c.open ? `Opened by ${stamp(c.open)}` : `${need.filter((i) => i.done).length} of ${need.length} needed`)),
    asking === c.id && !c.open ? h('div', { class: 'note asking', role: 'group', tabindex: -1, 'aria-label': `Open the page of ${c.name}?` }, h('p', {}, h('b', {}, `Open it for ${c.name}?`), ` ${c.logins.length === 1 ? 'This person gets' : 'These people get'} in with their email, from now on:`),
      h('ul', {}, c.logins.map((l) => h('li', {}, `${l.name} (${l.email})`))), h('div', { class: 'buttons' }, h('button', { class: 'primary', onclick: open(true) }, 'Yes, open it'), h('button', { onclick: async () => { asking = 0; await draw(); } }, 'Not yet')))
      : h('div', { class: 'buttons' }, h('a', { class: 'button', href: `#client-view/${c.id}` }, 'See it as they do'),
        c.open ? h('button', { class: 'danger', onclick: open(false) }, 'Close it') : !c.ended && h('button', { class: c.missing.length ? '' : 'primary', disabled: c.missing.length > 0, onclick: ask }, c.missing.length ? `Open (${c.missing.length} missing)` : 'Open to them')),
    h('h4', {}, 'Who gets in'),
    c.logins.length ? h('ul', { class: 'logins' }, c.logins.map((l) => h('li', {}, h('span', {}, h('b', {}, l.name), h('small', {}, `${l.email} · ${l.last_seen ? `last visit ${day(l.last_seen)}` : 'no visit yet'}`)), h('button', { class: 'small', 'aria-label': `Change ${l.name}`, onclick: () => person({ id: l.id, client_id: c.id, name: l.name, email: l.email }) }, 'Change')))) : none('Nobody yet.'),
    !c.ended && c.logins.length > 0 && h('p', {}, h('button', { class: 'small', disabled: Boolean(c.open), onclick: () => person({ client_id: c.id }, `Add a person of ${c.name}`) }, 'Add a person'), c.open && h('small', {}, ' To add someone or change an email, close it first.')),
    h('h4', {}, c.missing.length ? 'Before it can open' : 'The list'),
    // What is in place folds away: the card shows what is left to do.
    [c.items.filter((i) => !i.done).sort((x, y) => rank(x) - rank(y)), c.items.filter((i) => i.done)].map((list, n) => list.length > 0 && wrap(n, list.length, h('ol', { class: 'checks' }, list.map((i) => h('li', { class: i.done ? 'is-done' : i.needed ? 'is-todo' : 'is-nice' }, h('span', { class: 'dot-box', 'aria-hidden': 'true' }, i.done ? '✓' : ''),
      h('div', {}, h('span', { class: 'sr' }, i.done ? 'Done: ' : i.needed ? 'Missing: ' : 'Good to have: '), h('b', {}, i.name), !i.done && !i.needed && [' ', tag('good to have')], h('small', {}, i.done ? (i.by === 'owner' ? `Confirmed by ${stamp(i)}` : '') : i.how)), h('div', { class: 'buttons' }, act(i))))))));
}
async function accessPage() {
  const { clients } = await api('GET', '/api/portal-access');
  const rank = (c) => (c.open && c.missing.length ? 0 : c.ended ? 4 : c.open ? 3 : c.missing.length ? 2 : 1); // what needs an owner first
  const list = [...clients].sort((a, b) => rank(a) - rank(b) || a.missing.length - b.missing.length || a.name.localeCompare(b.name));
  const n = (test) => clients.filter(test).length;
  const here = location.hash;
  if (at()[2] && landed !== here) { landed = here; setTimeout(() => { const el = $(`#access-${Number(at()[2])}`); el?.scrollIntoView(); el?.focus({ preventScroll: true }); }, 0); }
  return [h('div', { class: 'head' }, h('h2', {}, 'Client access')),
    h('p', { class: 'muted' }, 'Each client and partner reads its own page, and only once you open it here. Closing works at once.'),
    clients.length ? [h('div', { class: 'stats' }, stat(String(n((c) => c.open)), 'Open to them', 'good'), stat(String(n((c) => !c.open && !c.ended && !c.missing.length)), 'Closed and ready to open', n((c) => !c.open && !c.ended && !c.missing.length) ? 'warn' : ''), stat(String(n((c) => !c.open && !c.ended && c.missing.length)), 'Closed, with things missing')),
      h('div', { class: 'access-grid' }, list.map(accessCard))] : none('No clients yet. A lead gets a page once it becomes a client.')];
}

export default {
  labels: { cards: (c) => get('people', c.person_id)?.name ?? '' },
  // The preview is among the pages only while it is open. The ways in are Access, Clients and the button on the client's card.
  access: () => owner() && [{ id: 'clients', name: 'Clients', long: 'Client access', draw: accessPage }],
  moved: () => ({ 'client-access': 'access/clients' }),
  pages: () => [{ id: 'client-view', name: 'See as client', group: 'This hub', show: () => owner() && at()[0] === 'client-view' && Number(at()[1]) > 0, draw: page }],
  // All a client or a partner has: one page, so there is no menu to learn.
  guestPages: () => [{ id: 'home', name: 'Your account', show: () => true, draw: () => dashboard(S.view, S.currency, { us: S.us, who: S.user.name, base: 'home', pick: picked(1) }) }],
  // On the card's head, beside Edit.
  clientActions: (c) => owner() && !c.partner_id && c.status !== 'lead' && [h('a', { class: 'button small', href: `#client-view/${c.id}`, 'aria-label': `See as ${c.name} would` }, rows('clients').some((x) => x.partner_id === c.id) ? 'See as this partner' : 'See as this client')],
};
