// The pages every hub has: Today, Team and Setup. What fills them comes from the modules, through slots.
import { dateOrder, guess, KINDS as FILES, parse, toItems } from '../connectors/csv/csv.js';
import { S, add, api, attempt, closeDialog, count, h, has, owner, refresh, rows, section, show, slot, staff, soon, table, tag, toast, when } from './kernel.js';


/* ---------- today ---------- */
const missing = () => slot('coverage').filter((c) => !c.have);
function todayPage() {
  const list = slot('todos').sort((a, b) => a.date.localeCompare(b.date));
  const gaps = missing();
  const all = slot('coverage').length;
  return [
    slot('summary'),
    h('div', { class: 'stats' }, slot('stats')),
    gaps.length > 0 && h('a', { class: 'nudge', href: `#${gaps[0].go}` }, h('span', { class: 'meter', role: 'img', 'aria-label': `${all - gaps.length} of ${all} sources in place` }, h('i', { style: { width: `${((all - gaps.length) / all) * 100}%` } })), h('span', {}, h('b', {}, `Add this and you get: ${gaps[0].get.charAt(0).toLowerCase()}${gaps[0].get.slice(1)}`), h('small', {}, `${gaps[0].need}. ${all - gaps.length} of ${all} sources in place.`))),
    slot('health').length > 0 && section('How each client is doing', null, slot('health')),
    section('Next up', slot('actionButton'), list.length ? h('ul', { class: 'todo' }, list.slice(0, 12).map((t) => h('li', {}, h('button', { class: soon(t.date), onclick: t.go }, h('span', { class: 'due' }, when(t.date)), h('span', {}, h('b', {}, t.text), h('small', {}, t.why)))))) : h('p', { class: 'muted' }, 'Nothing waiting.')),
    slot('overview'),
  ];
}

/* ---------- team ---------- */
const teamPage = () => [
  section('People', add('people', 'Add person', { status: 'active' }), table('people', rows('people'), [['Name', (p) => p.name], has('engagements') && ['Seats now', (p) => slot('personSeats', p).join('; ')], ['Status', (p) => tag(p.status)]].filter(Boolean), 'No people yet.')),
  owner() && section('Who can log in', add('users', 'Add login', { role: 'member', active: 1 }), h('p', { class: 'muted' }, 'Owners see everything. Leads see client work, but no costs, financials or team surveys. Members see only their own work, with no fees. Assistants see only the month end list, with what each client pays and each person earns.'), table('users', rows('users'), [['Name', (u) => u.name], ['Email', (u) => u.email], ['Access', (u) => tag(u.active ? u.role : 'off')]], 'No logins.')),
];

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
    return { key, type, text, isNum, el: h('input', { id: `s-${key}`, type: isNum ? 'number' : type === 'date' ? 'date' : 'text', step: type === 'money' ? '0.01' : 'any', min: isNum ? 0 : null, max: o.max, required: o.required, value: type === 'money' ? (v / 100).toFixed(2) : v }) };
  });
  const send = async (e) => {
    e.preventDefault();
    try {
      await api('PUT', '/api/settings', Object.fromEntries(inputs.map(({ key, type, isNum, el }) => [key, el.value === '' ? null : type === 'money' ? Math.round(Number(el.value) * 100) : isNum ? Number(el.value) : el.value])));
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
    slot('setup'),
  ];
}

// First and last in the menu, with every module's pages in between.
export const first = { pages: () => [{ id: 'today', name: 'Today', show: () => staff(), draw: todayPage }] };
export const last = { pages: () => [{ id: 'team', name: 'Team', show: () => staff(), draw: teamPage }, { id: 'setup', name: 'Setup', show: owner, draw: setupPage }] };
