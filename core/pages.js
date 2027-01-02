// The pages every hub has: Today, People, Access and Setup. What fills them comes from the modules, through slots.
import { dateOrder, guess, KINDS as FILES, parse, toItems } from '../connectors/csv/csv.js';
import { ROLES } from './names.js';
import { S, add, api, at, attempt, blocks, closeDialog, count, h, has, owner, refresh, rows, section, show, slot, staff, soon, table, tag, toast, today, when } from './kernel.js';


/* ---------- today ---------- */
const FIRST = 6; // how many of Next up show before the rest folds
const missing = () => slot('coverage').filter((c) => !c.have);
// Next up: what has a date, the oldest first. On Today, and on any first page that takes Today's place (slot `nextUp`).
function nextUp() {
  const list = slot('todos').sort((a, b) => a.date.localeCompare(b.date));
  const item = (t) => h('li', {}, h('button', { class: soon(t.date), onclick: t.go }, h('span', { class: 'due' }, when(t.date)), h('span', {}, h('b', {}, t.text), h('small', {}, t.why))));
  const late = list.filter((t) => t.date < today).length;
  return section('Next up', slot('actionButton'), list.length ? [late > 0 && h('p', { class: 'muted' }, `${count(late, 'thing')} late, ${list.length} in all. The oldest first.`), h('ul', { class: 'todo' }, list.slice(0, FIRST).map(item)),
    list.length > FIRST && h('details', { class: 'rest' }, h('summary', {}, `Show ${list.length - FIRST} more`), h('ul', { class: 'todo' }, list.slice(FIRST).map(item)))] : h('p', { class: 'muted' }, 'Nothing waiting.'));
}
// What Today shows after its lists: the month in short, numbers, what to add next, every client and the seats.
// A first page that takes Today's place shows the same (slot `todayMore`), so nobody loses them with the page.
function more() {
  const gaps = missing();
  const all = slot('coverage').length;
  const gap = gaps[0];
  return {
    month: slot('summary'),
    numbers: slot('stats'),
    missing: gap && h('a', { class: 'nudge', href: `#${gap.go}` }, h('span', { class: 'meter', role: 'img', 'aria-label': `${all - gaps.length} of ${all} sources in place` }, h('i', { style: { width: `${((all - gaps.length) / all) * 100}%` } })), h('span', {}, h('b', {}, `Add this and you get: ${gap.get.charAt(0).toLowerCase()}${gap.get.slice(1)}`), h('small', {}, `${gap.need}. ${all - gaps.length} of ${all} sources in place.`))),
    clients: slot('health'),
    dates: slot('overview'),
  };
}
function todayBlocks() {
  const m = more();
  return [
    ['alerts', 'What needs a look', slot('alerts')],
    ['next', 'Next up', nextUp()],
    ...slot('today'),
    ['month', 'The month in short', m.month, true],
    ['numbers', 'Numbers', m.numbers, true],
    ['missing', 'What to add next', m.missing],
    ['clients', 'How each client is doing', m.clients.length > 0 && section('How each client is doing', null, m.clients)],
    ['dates', 'Seats and dates', m.dates],
  ].map(([id, name, view, tiles]) => ({ id, name, view, tiles })).filter((b) => (Array.isArray(b.view) ? b.view.length : b.view));
}
function todayPage() {
  // Hiding the alerts keeps the page calm, but nothing urgent goes by in silence.
  const urgent = S.prefs.blocks.today?.hide.includes('alerts') ? slot('urgent').reduce((t, n) => t + n, 0) : 0;
  return [urgent > 0 && h('p', { class: 'note' }, `${count(urgent, 'thing')} to act on now. `, h('a', { href: '#financials' }, 'See what')), blocks('today', todayBlocks())];
}

/* ---------- people, and who gets in ---------- */
// All of them work for this business. A client is not one of them.
const ACCESS = () => [
  ['owner', 'runs the business', 'Sees and changes everything: money, pay, contracts and who can log in.'],
  ['lead', 'the senior person who looks after the work for the clients', 'Sees all the clients, their fees and the tasks shared with the team. Never costs, pay, financials or team surveys.'],
  ['member', 'does the work for one or more clients', 'Sees only their own work: their clients, their hours, their invoice and the tasks of those clients. No fees.'],
  ['assistant', 'helps with the office', 'Sees only the month end list, with what each client pays and each person earns.'],
  // With the client dashboard on, someone outside reads one page of their own. Without it, nobody outside gets in.
  ...(has('portal_logins') ? [['client', 'a company you work for', 'Reads only its own page: what it pays, who works for it, its invoices and its signed papers. And only once an owner opens it.'],
    ['partner', 'a firm that hires you for several of its own clients, and pays', 'Reads only its own page: the total, and each of its accounts. And only once an owner opens it.']]
    : [['Client', 'the company you work for', 'Has no login here. They are people you serve, not a kind of access.']])];
// A short table keeps its width, so a name is never far from its status; two short ones share the row on a wide screen (`twin`).
const short = (el) => { el.classList.add('short'); return el; };
const peoplePage = () => [
  short(section('People', add('people', 'Add person', { status: 'active' }), table('people', rows('people'), [['Name', (p) => p.name], has('engagements') && ['Seats now', (p) => slot('personSeats', p).join('; ')], ['Status', (p) => tag(p.status)]].filter(Boolean), 'No people yet.'))),
  owner() && h('p', { class: 'muted' }, 'Who can log in is in ', h('a', { href: '#access/team' }, 'Access'), '.')];
// The logins, and beside them what each access means: open at the side on a wide screen, folded above the list on a narrow one.
const loginsView = () => [section('Who can log in', add('users', 'Add login', { role: 'member', active: 1 }), h('div', { class: 'twin' },
  h('div', {}, has('portal_logins') && h('p', { class: 'muted' }, 'These are the logins of the team. The people of a client or a partner are added in the ', h('a', { href: '#access/clients' }, 'Clients tab'), '.'), table('users', rows('users'), [['Name', (u) => u.name], ['Email', (u) => u.email], ['Access', (u) => tag(u.active ? ROLES[u.role] : 'off')]], 'No logins.')),
  h('details', { class: 'means', open: matchMedia('(min-width: 1200px)').matches }, h('summary', {}, 'What each access means'), h('dl', { class: 'panel' }, ACCESS().map(([k, who, what]) => h('div', {}, h('dt', {}, h('b', {}, ROLES[k] ?? k), `, ${who}`), h('dd', {}, what)))))))];
// Access: one page for who gets in. Its tabs come from slot `access` ({ id, name, long, draw }), each one only for who may open it.
const ACCESS_TABS = ['team', 'clients', 'ai'];
const accessTabs = () => slot('access').sort((a, b) => ACCESS_TABS.indexOf(a.id) - ACCESS_TABS.indexOf(b.id));
async function accessPage() {
  const tabs = accessTabs();
  const tab = tabs.find((t) => t.id === at()[1]) ?? tabs[0];
  return [tabs.length > 1 && h('nav', { class: 'tabs', 'aria-label': 'Access' }, tabs.map((t) => h('a', { href: `#access/${t.id}`, 'aria-current': t === tab ? 'page' : null }, t.name))), await tab.draw()];
}

/* ---------- setup: connections, files, what is missing, settings ---------- */
const syncing = new Set();
async function syncAll(c) {
  syncing.add(c.name);
  let r;
  try { do { r = await api('POST', '/api/sync', { name: c.name }); toast(r.message); } while (r.more); } finally { syncing.delete(c.name); await refresh(); }
}
function connector(c) {
  const last = c.finished_at && new Date(c.finished_at).toLocaleString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
  const ok = c.message === 'Up to date';
  return h('article', { class: 'panel' }, h('div', { class: 'head' }, h('h3', {}, c.title, ' ', !c.ready ? tag('not connected') : c.running ? tag('half way', 'warn') : ok ? tag('connected', 'good') : tag('ready', 'warn')), c.ready && h('button', { class: 'primary', disabled: syncing.has(c.name), onclick: attempt(() => syncAll(c)) }, 'Sync now')),
    h('p', {}, c.gives), c.ready ? h('p', { class: 'muted' }, last ? `Last finished ${last}, ${count(c.saved, 'document')} read. ${ok ? 'It runs by itself once a day.' : c.message}` : c.message ?? 'Not read yet.') : [h('p', { class: 'muted' }, c.howto), h('p', { class: 'muted' }, 'Secrets to set: ', c.secrets.map((x) => [h('code', {}, x), ' ']))]);
}
// A file from any system: pick it, check how we read the columns, import.
function importForm() {
  const error = h('p', { class: 'error', role: 'alert' });
  const body = h('div', {});
  const kind = h('select', { id: 'im-kind' }, Object.entries(FILES).filter(([k]) => has(k === 'hours' ? 'worklogs' : k)).map(([k, v]) => h('option', { value: k }, v.title)));
  const file = h('input', { id: 'im-file', type: 'file', accept: '.csv,.tsv,.txt', required: true });
  const go = h('button', { type: 'submit', class: 'primary', disabled: true }, 'Import');
  let read = null;
  const preview = () => {
    const data = parse(read);
    const map = guess(kind.value, data.names);
    const found = map.date >= 0 && dateOrder(data.rows.map((r) => r[map.date] ?? '').filter(Boolean));
    const order = h('select', { id: 'im-order', onchange: check }, (found ? [] : [['', 'Choose']]).concat([['dmy', 'Day first: 31/12/2026'], ['mdy', 'Month first: 12/31/2026']]).map(([v, t]) => h('option', { value: v, selected: v === found }, t)));
    const currency = h('input', { id: 'im-cur', value: S.currency, maxlength: 3, onchange: check });
    const pickers = Object.fromEntries(Object.keys(FILES[kind.value].fields).map((f) => [f, h('select', { id: `im-${f}`, onchange: check }, [['-1', 'Not in the file'], ...data.names.map((n, i) => [String(i), n || `Column ${i + 1}`])].map(([v, t]) => h('option', { value: v, selected: v === String(map[f]) }, t)))]));
    const result = h('p', {});
    const field = (id, text, el) => h('div', { class: 'field' }, h('label', { for: id }, text), el);
    function check() {
      const now = Object.fromEntries(Object.entries(pickers).map(([f, el]) => [f, Number(el.value)]));
      const lacking = FILES[kind.value].needs.filter((f) => now[f] < 0);
      if (lacking.length || !order.value) { result.textContent = lacking.length ? `Choose the column for: ${lacking.join(', ').replaceAll('_', ' ')}.` : 'Choose how the dates are written: we cannot tell from this file.'; go.disabled = true; return; }
      const { items, bad } = toItems(kind.value, data, now, { order: order.value, currency: currency.value.toUpperCase() });
      importForm.items = items;
      const first = items[0];
      result.textContent = `${count(items.length, 'row')} ready${bad.length ? `, ${bad.length} we cannot read (line ${bad.slice(0, 3).map((b) => `${b.line}: ${b.why}`).join('; line ')})` : ''}.${first ? ` First one: ${first.person ? first.person.name ?? first.person.email : first.client?.name ?? first.vendor ?? first.account ?? ''}, ${first.date}, ${first.person ? `${first.hours} hours` : `${first.amount.toLocaleString('en-US')} ${first.currency}`}.` : ''}`;
      go.disabled = !items.length;
    }
    body.replaceChildren(h('div', { class: 'fields' }, Object.entries(pickers).map(([f, el]) => field(`im-${f}`, `${f.replaceAll('_', ' ')}${FILES[kind.value].needs.includes(f) ? ' (needed)' : ''}`, el)), field('im-order', 'Dates are written', order), field('im-cur', 'Currency, when the file does not say', currency)), result);
    check();
  };
  const changed = async () => { error.textContent = ''; try { if (file.files[0]) { read = await file.files[0].text(); preview(); } } catch { error.textContent = 'We could not read that file'; } };
  kind.addEventListener('change', changed);
  file.addEventListener('change', changed);
  const send = async (e) => {
    e.preventDefault();
    go.disabled = true;
    try {
      let saved = 0;
      let held = 0;
      for (let i = 0; i < importForm.items.length; i += 200) { const r = await api('POST', '/api/import', { kind: kind.value, items: importForm.items.slice(i, i + 200) }); saved += r.saved; held += r.held; }
      closeDialog();
      await refresh();
      toast(`${count(saved, 'row')} imported${held ? `, ${held} waiting for something` : ''}`);
    } catch (x) { error.textContent = x.message; go.disabled = false; }
  };
  show(h('form', { onsubmit: send }, h('h2', {}, 'Import a file'), h('p', { class: 'muted' }, 'A CSV from any system. Importing the same file again updates it, it does not count twice.'), h('div', { class: 'fields' }, h('div', { class: 'field' }, h('label', { for: 'im-kind' }, 'What is in it'), kind), h('div', { class: 'field' }, h('label', { for: 'im-file' }, 'File'), file)), body, error,
    h('div', { class: 'buttons' }, go, h('button', { type: 'button', onclick: closeDialog }, 'Cancel'))), true);
}
function settingsForm() {
  // Settings use the same form as records, but are saved as one list.
  const error = h('p', { class: 'error', role: 'alert' });
  const inputs = S.settingFields.map(([key, type, text, o]) => {
    const v = S.settings[key];
    const isNum = ['num', 'int', 'money'].includes(type);
    const made = { key, type, text, isNum, el: h('input', { id: `s-${key}`, type: isNum ? 'number' : type === 'date' ? 'date' : 'text', step: type === 'money' ? '0.01' : 'any', min: isNum ? 0 : null, max: o.max, required: o.required, value: type === 'money' ? (v / 100).toFixed(2) : v }) };
    return { ...made, was: made.el.value };
  });
  const send = async (e) => {
    e.preventDefault();
    try {
      // Only what was changed here is sent, so a page left open for days never puts old values back over newer ones.
      await api('PUT', '/api/settings', Object.fromEntries(inputs.filter(({ el, was }) => el.value !== was).map(({ key, type, isNum, el }) => [key, el.value === '' ? null : type === 'money' ? Math.round(Number(el.value) * 100) : isNum ? Number(el.value) : el.value])));
      closeDialog();
      await refresh();
      toast('Saved');
    } catch (x) { error.textContent = x.message; }
  };
  show(h('form', { onsubmit: send }, h('h2', {}, 'Settings'), h('div', { class: 'fields' }, inputs.map((i) => h('div', { class: 'field' }, h('label', { for: i.el.id }, i.text), i.el))), error, h('div', { class: 'buttons' }, h('button', { type: 'submit', class: 'primary' }, 'Save'), h('button', { type: 'button', onclick: closeDialog }, 'Cancel'))));
}
function setupPage() {
  const list = slot('coverage');
  const item = (c) => h('li', { class: c.have ? 'have' : '' }, h('a', { href: `#${c.go}` }, h('b', {}, c.need), h('small', {}, c.have ? `You have: ${c.get.charAt(0).toLowerCase()}${c.get.slice(1)}` : `You would get: ${c.get.charAt(0).toLowerCase()}${c.get.slice(1)}`)));
  return [
    section('Connect your data', h('button', { onclick: importForm }, 'Import a file'), h('p', { class: 'muted' }, 'We only read from your other systems. Nothing is ever changed there.'), S.connectors.map(connector)),
    S.held.length > 0 && section('Waiting for something', null, h('p', { class: 'muted' }, 'Documents we could not place. They are tried again on each sync and when you add an exchange rate.'), h('ul', {}, [...new Map(S.held.map((x) => [`${x.source}${x.kind}${x.reason}`, x])).values()].map((x) => h('li', {}, `${x.reason}: ${count(S.held.filter((y) => y.source === x.source && y.kind === x.kind && y.reason === x.reason).length, 'document')} from ${x.source} (${x.kind})`)))),
    list.length > 0 && section('What you have, and what you would get', null, h('ul', { class: 'coverage' }, [...list].sort((a, b) => a.have - b.have).map(item))),
    S.others.length > 0 && section('Not turned on', null, h('ul', { class: 'coverage' }, S.others.map((o) => h('li', {}, h('div', {}, h('b', {}, o.title), h('small', {}, o.adds)))))),
    section('Settings', h('button', { onclick: settingsForm }, 'Change settings'), h('dl', { class: 'panel' }, S.settingFields.map(([key, type, text]) => h('div', {}, h('dt', {}, text), h('dd', {}, type === 'money' ? (S.settings[key] / 100).toLocaleString('en-US') : String(S.settings[key] || 'none')))))),
    h('div', { class: 'twin' }, slot('setup')),
    S.errors?.length > 0 && section(`What broke (${S.errors.length})`, null, h('p', { class: 'muted' }, 'The last errors, on the server or on someone\'s page. One that repeats is worth a look.'),
      h('details', {}, h('summary', {}, `Last one: ${S.errors[0].at.slice(0, 16).replace('T', ' ')} UTC`), h('ul', {}, S.errors.map((e) => h('li', {}, h('b', {}, e.message), h('small', { class: 'muted' }, ` ${e.at.slice(0, 16).replace('T', ' ')} UTC, ${e.source === 'page' ? `on the page of ${e.email}` : 'on the server'}${e.place ? `, ${e.place}` : ''}`)))))),
  ];
}

// First and last among the pages, with every module's pages in between.
// Today gives way when a module has a first page of its own for this person (slot `replaces`).
export const first = { pages: () => [{ id: 'today', name: 'Today', first: true, show: () => staff() && !slot('replaces').includes('today'), draw: todayPage, blocks: todayBlocks }], nextUp: () => [nextUp()], todayMore: () => [more()] };
export const last = {
  // With one tab the page has that tab's own name: someone who only connects their assistant reads "AI access".
  pages: () => [{ id: 'people', name: 'People', group: 'Team', show: () => staff(), draw: peoplePage },
    { id: 'access', name: accessTabs().length === 1 ? accessTabs()[0].long : 'Access', group: 'This hub', show: () => accessTabs().length > 0, draw: accessPage },
    { id: 'setup', name: 'Setup', group: 'This hub', show: owner, draw: setupPage }],
  access: () => owner() && [{ id: 'team', name: 'Team', long: 'Team access', draw: loginsView }],
  renamed: () => ({ team: 'people' }),
};
