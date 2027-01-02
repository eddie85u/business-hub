// What every page shares: the data, elements, forms, tables, dialogs and dates.
// Modules import from here and never from each other's pages. What they offer each other goes through slots.
import { shown } from './arrange.js';
import { closeBlocks, customizeButton, editActions, editBlocks, editPanel, editTab, editing, keepTabs } from './customize.js';
import { daysBetween, monthOf } from './dates.js';
import { ROLES } from './names.js';
import { AutoScroll, Sortable } from './vendor/sortable.js';

Sortable.mount(new AutoScroll());
export { Sortable };

/* ---------- modules ---------- */
export let modules = [];
export const use = (list) => { modules = list; };
// Everything the turned-on modules give for a slot, in order. Slots are listed in modules/README.md.
export const slot = (name, ...args) => modules.flatMap((m) => m[name]?.(...args) ?? []).filter(Boolean);
// Is this kind of record here, and may this person see it?
export const has = (entity) => Boolean(S.meta[entity]);

/* ---------- small helpers ---------- */
export const $ = (s) => document.querySelector(s);
// Builds elements; text is always set as text, so stored data can never become markup.
export function h(tag, props = {}, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props ?? {})) {
    if (v === null || v === undefined || v === false) continue;
    if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (k === 'style') Object.assign(el.style, v);
    else el.setAttribute(k, v === true ? '' : v);
  }
  el.append(...kids.flat(Infinity).filter((x) => x !== null && x !== undefined && x !== false));
  return el;
}
export const money = (c) => (c === null || c === undefined ? '' : (c / 100).toLocaleString('en-US', { style: 'currency', currency: S.currency }));
// Without cents, for places where the size matters and not the last cent.
export const short = (c) => (c === null || c === undefined ? '' : (c / 100).toLocaleString('en-US', { style: 'currency', currency: S.currency, maximumFractionDigits: 0 }));
export const kilo = (c) => { const v = c / 100; const a = Math.abs(v); return `${v < 0 ? '-' : ''}${a >= 1e6 ? `${Math.round(a / 1e5) / 10}M` : a >= 1000 ? `${Math.round(a / 100) / 10}k` : Math.round(a)}`; };
export const pct = (x) => (x === null ? 'n/a' : `${Math.round(x * 100)}%`);
export const now = new Date();
export const today = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
export const thisMonth = monthOf(today);
export const day = (d) => (d ? new Date(`${d}T12:00:00Z`).toLocaleDateString('en-US', { month: 'short', day: 'numeric', ...(Math.abs(daysBetween(today, d)) < 200 ? {} : { year: 'numeric' }), timeZone: 'UTC' }) : '');
export const monthName = (m) => new Date(`${m}-15T12:00:00Z`).toLocaleDateString('en-US', { month: 'short', year: 'numeric', timeZone: 'UTC' });
export const when = (d) => { const n = daysBetween(today, d); return n === 0 ? 'today' : n === 1 ? 'tomorrow' : n === -1 ? 'yesterday' : n < 0 ? `${-n} days late` : `in ${n} days`; };

export let S; // what /api/all gave: { user, currency, meta, data } and, for owners, settings and connections
export const rows = (e) => S?.data[e] ?? [];
export const get = (e, id) => rows(e).find((r) => r.id === id);
export const can = (e) => S.meta[e]?.write;
export const owner = () => S.user.role === 'owner';
// Owners and leads. Members and assistants only see the pages made for them.
export const staff = () => ['owner', 'lead'].includes(S.user.role);

// What a linked record is called in lists and menus. A module can name its own (slot `labels`).
export function label(entity, r) {
  if (!r) return '';
  return modules.find((m) => m.labels?.[entity])?.labels[entity](r) ?? r.name ?? r.title ?? `#${r.id}`;
}

export async function api(method, url, body) {
  const res = await fetch(url, { method, headers: body ? { 'Content-Type': 'application/json' } : {}, body: body ? JSON.stringify(body) : undefined })
    .catch(() => { throw said('No connection, or your login ended. Reload the page'); });
  sawBuild(res.headers.get('X-Hub-Build'));
  const data = await res.json().catch(() => ({ error: 'Your login may have ended. Reload the page' }));
  if (!res.ok) throw said(data.error ?? 'Something went wrong');
  return data;
}
/* ---------- told without asking: no connection, a newer version, and what broke goes to the owners ---------- */
// An error the server or the network already explained. Only the others are worth a report.
const said = (text) => Object.assign(new Error(text), { known: true });
function strip(id, ...inside) {
  const el = $(`#${id}`) ?? document.body.appendChild(h('div', { id, class: 'strip', role: 'status' }));
  el.replaceChildren(...inside);
  return el;
}
// The first answer says which build this page came with. A later answer from another one means the page is old.
let build;
function sawBuild(now) {
  if (!now) return;
  if (!build) build = now;
  else if (now !== build && !$('#newer')) strip('newer', 'A newer version of this page is out. ', h('button', { class: 'small', onclick: () => window.location.reload() }, 'Reload'));
}
const net = () => { strip('offline', 'No connection. What you change is not saved until it is back.').hidden = navigator.onLine; };
// Five different ones for each time the page is opened, then it stays quiet.
const reported = new Set();
export function report(e) {
  const message = String(e?.message ?? e ?? '').slice(0, 300);
  if (!message || e?.known || reported.has(message) || reported.size >= 5) return;
  reported.add(message);
  fetch('/api/client-error', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ message, place: window.location.hash.slice(0, 120) }) }).catch(() => {});
}
export function toast(text, tone = '') { const t = $('#toast'); t.textContent = text; t.className = `on ${tone}`; clearTimeout(toast.t); toast.t = setTimeout(() => t.classList.remove('on'), tone ? 6000 : 3500); }
export async function refresh() { S = await api('GET', '/api/all'); S.prefs = renamedIn(S.prefs); await draw(); }
export const attempt = (fn) => async (...args) => { try { await fn(...args); } catch (e) { toast(e.message, 'bad'); } };

/* ---------- one form for every kind of record ---------- */
// after(id): what to show once it is saved; by default the page underneath.
export function openForm(entity, row = {}, title, after) {
  const { one, fields } = S.meta[entity];
  const dialog = $('#dialog');
  const error = h('p', { class: 'error', role: 'alert' });
  const inputs = {};
  const field = ([name, type, text, o = {}]) => {
    const v = row[name];
    const p = { name, id: `f-${name}`, required: o.required };
    let el;
    if (type === 'long') el = h('textarea', { ...p, rows: name === 'body' ? 18 : 3 }, v ?? '');
    else if (type === 'pick' || type === 'ref' || type === 'score') {
      const opts = type === 'ref' ? rows(o.ref).map((r) => [r.id, label(o.ref, r)]) : type === 'score' ? Array.from({ length: 10 }, (_, i) => [i + 1, String(i + 1)]) : o.options.map((x) => [x, o.names?.[x] ?? x]);
      el = h('select', p, (!o.required || type === 'ref') && h('option', { value: '' }, o.required ? 'Choose' : 'None'), opts.map(([val, t]) => h('option', { value: val, selected: val === v }, t)));
    } else {
      const kind = { date: 'date', month: 'month', money: 'number', int: 'number', num: 'number', email: 'email' }[type] ?? 'text';
      el = h('input', { ...p, type: kind, step: type === 'money' ? '0.01' : type === 'num' ? 'any' : null, min: kind === 'number' ? (type === 'money' ? (o.min ?? 0) / 100 : o.min ?? 0) : null, value: type === 'money' && v !== null && v !== undefined ? (v / 100).toFixed(2) : v });
    }
    inputs[name] = [el, type];
    return h('div', { class: type === 'long' ? 'field wide' : 'field' }, h('label', { for: p.id }, text, o.required && h('span', { class: 'req' }, ' needed')), el);
  };
  const read = () => Object.fromEntries(Object.entries(inputs).map(([name, [el, type]]) => {
    if (el.value === '') return [name, null];
    if (type === 'money') return [name, Math.round(Number(el.value) * 100)];
    return [name, ['int', 'num', 'ref', 'score'].includes(type) ? Number(el.value) : el.value];
  }));
  const form = h('form', { onsubmit: async (e) => {
    e.preventDefault();
    const send = form.querySelector('[type=submit]');
    send.disabled = true;
    try {
      const { id } = await api(row.id ? 'PUT' : 'POST', `/api/rows/${entity}${row.id ? `/${row.id}` : ''}`, read());
      dialog.close();
      await refresh();
      toast('Saved');
      await after?.(id);
    } catch (x) { error.textContent = x.message; } finally { send.disabled = false; }
  } },
  h('h2', {}, title ?? (row.id ? `Edit ${one.toLowerCase()}` : `Add ${one.toLowerCase()}`)),
  slot('formNote', entity).map((t) => h('p', { class: 'muted' }, t)),
  h('div', { class: 'fields' }, fields.map(field)), error,
  h('div', { class: 'buttons' }, h('button', { type: 'submit', class: 'primary' }, 'Save'), h('button', { type: 'button', onclick: () => { dialog.close(); if (row.id) after?.(row.id); } }, 'Cancel'),
    row.id && h('button', { type: 'button', class: 'danger', onclick: async (e) => {
      // Two presses instead of a browser pop-up, which some viewers block.
      if (!e.target.dataset.sure) { e.target.dataset.sure = 1; e.target.textContent = "Delete for good? It can't be undone"; return; }
      try { await api('DELETE', `/api/rows/${entity}/${row.id}`, {}); dialog.close(); await refresh(); toast('Deleted'); } catch (x) { error.textContent = x.message; }
    } }, 'Delete')));
  show(form);
}
export const add = (entity, text, preset) => can(entity) && h('button', { onclick: () => openForm(entity, preset) }, text);

export function table(entity, list, cols, empty) {
  if (!list.length) return h('p', { class: 'muted' }, empty);
  return h('div', { class: 'scroll' }, h('table', { class: 'rows' }, h('thead', {}, h('tr', {}, cols.map(([t, , c]) => h('th', { class: c }, t)), can(entity) && h('th', {}, h('span', { class: 'sr' }, 'Edit')))),
    h('tbody', {}, list.map((r) => h('tr', {}, cols.map(([t, f, c]) => h('td', { class: c, 'data-th': t }, f(r) ?? '')), can(entity) && h('td', { class: 'end' }, h('button', { class: 'small', 'aria-label': `Edit ${label(entity, r)}`, onclick: () => openForm(entity, r) }, 'Edit')))))));
}
export const tag = (text, tone = '') => h('span', { class: `tag ${tone}` }, text);
export const stat = (n, t, tone = '') => h('div', { class: `stat ${tone}` }, h('strong', {}, n), h('span', {}, t));
export const section = (title, actions, ...kids) => h('section', {}, h('div', { class: 'head' }, h('h2', {}, title), h('div', { class: 'buttons' }, actions)), kids);
// Red when late, amber within three days.
export const soon = (d) => (d < today ? 'bad' : daysBetween(today, d) <= 3 ? 'warn' : '');
export const count = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

// The way back from a page inside a page: always above the title, at the left.
export const back = (to, text) => h('a', { class: 'back no-print', href: `#${to}` }, h('span', { 'aria-hidden': 'true' }, '‹ '), text);

/* ---------- dialogs ---------- */
// Where buttons go, in every dialog: the main one last, at the right end; Cancel before it; Delete alone at the left.
function foot(content) {
  const row = content.lastElementChild;
  if (!row?.classList.contains('buttons')) return;
  row.classList.add('foot');
  const main = row.querySelector(':scope > .primary');
  if (main) row.append(main);
  const risky = row.querySelector(':scope > .danger');
  if (risky) row.prepend(risky);
}
export function show(content, wide) {
  const dialog = $('#dialog');
  dialog.className = wide ? 'wide-dialog' : '';
  foot(content);
  dialog.replaceChildren(content);
  if (!dialog.open) dialog.showModal();
  dialog.scrollTop = 0;
}
export const closeDialog = () => $('#dialog').close();

// A one-line question. Gives null when closed without answering.
export const ask = (question, hint) => new Promise((done) => {
  let answer = null;
  const input = h('input', { id: 'ask', placeholder: hint, maxlength: 400 });
  show(h('form', { onsubmit: (e) => { e.preventDefault(); answer = input.value; closeDialog(); } }, h('h2', {}, question), h('p', {}, h('label', { for: 'ask' }, 'Reason (you can leave it empty)'), input),
    h('div', { class: 'buttons' }, h('button', { type: 'submit', class: 'primary' }, 'Save'), h('button', { type: 'button', onclick: closeDialog }, 'Cancel'))));
  $('#dialog').addEventListener('close', () => done(answer), { once: true });
});
export async function copy(text) { try { await navigator.clipboard.writeText(text); toast('Copied'); } catch { openText(text); } }
export function openText(text) { show(h('form', { method: 'dialog' }, h('h2', {}, 'Copy this'), h('textarea', { rows: 16, readonly: true }, text), h('div', { class: 'buttons' }, h('button', { class: 'primary' }, 'Close')))); $('#dialog textarea').select(); }
// A value from 1 to 10 as ten marks. Same limits everywhere: up to 6 red, 7 or 8 amber, 9 or 10 green.
export const gauges = (list) => h('div', { class: 'gauges' }, list.map(([name, v]) => h('div', {}, h('span', {}, name), h('span', { class: `ten ${!v ? '' : v <= 6 ? 'bad' : v <= 8 ? 'warn' : 'good'}`, 'aria-hidden': 'true' }, Array.from({ length: 10 }, (_, i) => h('i', { class: i < (v ?? 0) && 'on' }))), h('b', {}, v ? String(v) : '?'))));

/* ---------- pages ---------- */
let title = '';
export const at = () => location.hash.slice(1).split('/'); // #page/part
// Someone outside the business gets the pages made for them and no other.
export const pagesHere = () => (S.guest ? slot('guestPages') : slot('pages')).filter((p) => p.show()).sort((a, b) => Number(b.first ?? 0) - Number(a.first ?? 0));
// Pages go by subject (`group` of each page; one with no group is in the first, which has no title). Inside a subject, each person's own order.
export const GROUPS = ['', 'Money', 'Clients', 'Team', 'This hub'];
export const groupOf = (p) => (GROUPS.includes(p?.group) ? p.group : '');
export const bySubject = (list) => GROUPS.flatMap((g) => list.filter((p) => groupOf(p) === g));
// A page that changed its name or moved inside another keeps its old address: slot `renamed` { old: 'new' } and slot `moved` { old: 'page/part' }.
// A renamed page also keeps the place and the hiding each person gave it.
const merged = (name) => Object.assign({}, ...slot(name));
function renamedIn(prefs) {
  const to = merged('renamed');
  const ids = (list) => [...new Set(list.map((id) => to[id] ?? id))];
  return { ...prefs, tabs: { order: ids(prefs.tabs.order), hide: ids(prefs.tabs.hide) } };
}
function oldAddress(all) {
  const [id, ...rest] = at();
  const to = { ...merged('moved'), ...merged('renamed') }[id];
  return id && to && !all.some((p) => p.id === id) && all.some((p) => p.id === to.split('/')[0]) ? [to, ...rest].join('/') : null;
}
// From this width, someone with five pages or more has them all at the left side. Fewer pages, or a narrower screen: the row on top.
const SIDE_FROM = 5;
const wide = matchMedia('(min-width: 1320px)');
export const atSide = () => document.body.classList.contains('side') && wide.matches;
// The blocks of a page ({ id, name, view }) in the order this person chose. Empty ones do not count.
// A block of number tiles (`tiles: true`, its view a list of `stat` tiles and, after them, anything else) shares one grid with the
// tile blocks right beside it: eight tiles read as one band, and each block is still moved or hidden on its own in Customize.
export function tiles(list) {
  const all = list.flatMap((b) => [b.view].flat(Infinity).filter(Boolean));
  const stats = all.filter((x) => x.classList?.contains('stat'));
  const n = stats.length;
  const grid = h('div', { class: 'stats' }, stats);
  grid.style.setProperty('--cols', n > 6 ? Math.ceil(n / 2) : n);
  grid.style.setProperty('--wide', n > 10 ? Math.ceil(n / 2) : n);
  return [grid, all.filter((x) => !stats.includes(x))];
}
export function blocks(page, list) {
  if (editing()) return editBlocks(page, list);
  const groups = [];
  for (const b of shown(list, S.prefs.blocks[page])) { const last = groups.at(-1); if (b.tiles && last?.[0].tiles) last.push(b); else groups.push([b]); }
  return h('div', { class: `blocks b-${page}` }, groups.map((g) => (g[0].tiles ? h('div', { class: 'block tiles', 'data-b': g.map((b) => b.id).join(' ') }, tiles(g)) : h('div', { class: 'block', 'data-b': g[0].id }, g[0].view))));
}
// What has the keyboard, so a redraw can give it back: the same kind of control, with the same words, at the same place among its like.
function focusKey(root) {
  const el = document.activeElement;
  if (!el || !root.contains(el)) return null;
  const key = (x) => `${x.tagName}|${x.getAttribute('aria-label') ?? x.id ?? ''}|${x.tagName === 'INPUT' || x.tagName === 'SELECT' || x.tagName === 'TEXTAREA' ? x.name : x.textContent.slice(0, 40)}`;
  const like = [...root.querySelectorAll(el.tagName)].filter((x) => key(x) === key(el));
  return { key, text: key(el), n: like.indexOf(el), tag: el.tagName };
}
function refocus(root, k) {
  if (!k || root.contains(document.activeElement)) return;
  const like = [...root.querySelectorAll(k.tag)].filter((x) => k.key(x) === k.text);
  (like[k.n] ?? like.at(-1))?.focus({ preventScroll: true });
}
let drawn = null; // the page on screen, to tell a new page from the same one drawn again
let turn = 0;
export async function draw() {
  const all = pagesHere();
  const moved = oldAddress(all);
  if (moved) { location.replace(`#${moved}`); return; } // the address changes, and that draws the page
  const mine = bySubject(shown(all, S.prefs.tabs));
  const page = all.find((p) => p.id === at()[0]) ?? mine[0] ?? all[0];
  const edit = editing();
  const main = $('#main');
  const here = location.hash;
  const fresh = drawn !== null && drawn !== here;
  const inNav = $('#nav').contains(document.activeElement);
  const inWho = [...$('#who').children].indexOf(document.activeElement);
  const held = focusKey(main);
  // A link can still open a hidden page: its tab is there while it is open.
  const pages = !edit && all.length && !mine.includes(page) ? bySubject([...mine, page]) : mine;
  // Someone outside reads our name as they know it and their own. With one page there is no row of tabs to show.
  const guest = Boolean(S.guest);
  if (guest) $('.top h1').textContent = S.us?.name || 'Your account';
  $('.top').classList.remove('wait');
  $('.navrow').hidden = guest && pages.length < 2;
  document.body.classList.toggle('editing', edit);
  document.body.classList.toggle('side', !guest && all.length >= SIDE_FROM);
  tabs?.option('disabled', !edit && !matchMedia('(pointer: fine)').matches);
  // The name of a subject stands before its first page: a title at the side, a thin line in the row.
  const head = (p, i) => groupOf(p) !== groupOf(pages[i - 1]) && groupOf(p) && h('span', { class: 'nav-group', role: 'heading', 'aria-level': '2' }, groupOf(p));
  $('#nav').replaceChildren(...pages.flatMap((p, i) => [head(p, i), edit ? editTab(p, p === page, pages.length === 1) : h('a', { href: `#${p.id}`, 'data-id': p.id, 'data-g': groupOf(p), draggable: 'false', 'aria-current': p === page ? 'page' : null }, p.name)]).filter(Boolean));
  // Done takes the place of Customize: the control that ends a mode sits where the one that started it was.
  $('#who').replaceChildren(...(edit ? editActions() : [...slot('header'), h('span', { class: 'me' }, S.user.name, !guest && h('span', { class: 'role' }, `, ${ROLES[S.user.role]}${S.local ? ' (test)' : ''}`)), all.length > 1 && !guest ? customizeButton() : '']));
  if (inNav) $('#nav [aria-current]')?.focus({ preventScroll: true });
  if (inWho >= 0) ($('#who').children[inWho] ?? $('#who').lastElementChild)?.focus({ preventScroll: true });
  closeBlocks();
  document.title = [page?.name, guest ? S.us?.name : title].filter(Boolean).join(' · ');
  showCurrent(pages);
  if (!page) { main.replaceChildren(h('p', {}, 'There is nothing here for you yet. Ask an owner of this hub.')); return; }
  // A page that has to ask the server first dims what is there, instead of leaving it looking ready.
  const mine2 = (turn += 1);
  const wait = setTimeout(() => main.classList.add('busy'), 180);
  let view;
  try { view = [await page.draw()].flat(Infinity).filter(Boolean); } catch (e) { console.error(e); report(e); view = [h('p', { class: 'error', role: 'alert' }, e.message), h('p', {}, h('button', { onclick: () => refresh().catch((x) => toast(x.message, 'bad')) }, 'Try again'))]; }
  // An address this login cannot open says so, instead of showing another page without a word.
  if (at()[0] && page.id !== at()[0]) view.unshift(h('p', { class: 'note', role: 'status' }, `That page does not exist or is not open for your login. This is ${page.name}.`));
  clearTimeout(wait);
  if (mine2 !== turn) return; // a newer draw is on its way
  main.classList.remove('busy');
  main.replaceChildren(...view);
  if (fresh) { main.classList.remove('enter'); void main.offsetWidth; main.classList.add('enter'); }
  drawn = here;
  $('.edit-panel')?.remove();
  if (edit) placePanel(editPanel());
  refocus(main, held);
  // The open tab inside a page is in sight too.
  const inner = main.querySelector('.tabs [aria-current]');
  if (inner) { const box = inner.parentElement; box.scrollLeft += inner.getBoundingClientRect().left - box.getBoundingClientRect().left - 40; }
}
/* ---------- the pages: a row on top, or a list at the side ---------- */
// Customize's bar: under the row of pages, or above the page when the pages are at the side.
const placePanel = (panel) => (atSide() ? $('#main').before(panel) : $('.navrow').after(panel));
// The open tab is always in sight, the edges fade where there is more, and a Menu button lists every page when they do not all fit.
function showCurrent(pages) {
  const nav = $('#nav');
  const now = nav.querySelector('[aria-current]');
  const box = nav.parentElement;
  if (now && atSide() && box.scrollHeight > box.clientHeight) { const a = now.getBoundingClientRect(); const n = box.getBoundingClientRect(); if (a.top < n.top || a.bottom > n.bottom) box.scrollTop += a.top - n.top - (n.height - a.height) / 2; }
  if (now && !editing() && nav.scrollWidth > nav.clientWidth) { const a = now.getBoundingClientRect(); const n = nav.getBoundingClientRect(); if (a.left < n.left + 24 || a.right > n.right - 24) nav.scrollLeft += a.left - n.left - (n.width - a.width) / 2; }
  edges();
  $('#menu').onclick = () => show(h('div', { class: 'menu' }, h('div', { class: 'head' }, h('h2', {}, 'All pages'), h('button', { onclick: closeDialog }, 'Close')),
    h('nav', { class: 'menu-list', 'aria-label': 'All pages' }, GROUPS.map((g) => [g, pages.filter((p) => groupOf(p) === g)]).filter(([, list]) => list.length).map(([g, list]) => h('section', {}, g && h('h3', {}, g),
      h('div', {}, list.map((p) => h('a', { href: `#${p.id}`, 'aria-current': p.id === now?.dataset.id ? 'page' : null, onclick: closeDialog }, p.name))))))));
}
function edges() {
  const nav = $('#nav');
  const over = !editing() && nav.scrollWidth > nav.clientWidth + 1;
  const row = nav.parentElement;
  row.classList.toggle('over', over);
  row.classList.toggle('more-left', over && nav.scrollLeft > 4);
  row.classList.toggle('more-right', over && nav.scrollLeft < nav.scrollWidth - nav.clientWidth - 4);
}
// With a mouse the tabs can always be dragged. On a phone that would fight with scrolling them: there, only in Customize.
let tabs;
function dragTabs() {
  let dropped = 0; // a drop also fires a click on the tab
  $('#nav').addEventListener('click', (e) => { if (Date.now() - dropped < 300) e.preventDefault(); });
  // A page moves among the pages of its own subject, never into another.
  tabs = Sortable.create($('#nav'), { animation: 150, draggable: '[data-id]', filter: 'button', preventOnFilter: false, forceFallback: true, fallbackTolerance: 6, direction: () => (atSide() ? 'vertical' : 'horizontal'),
    onMove: (e) => Boolean(e.related.dataset.id) && e.related.dataset.g === e.dragged.dataset.g, onEnd: (e) => { dropped = Date.now(); if (e.oldIndex !== e.newIndex) keepTabs(); } });
}
export function start(list, name) {
  use(list);
  title = name;
  const nav = $('#nav');
  const row = h('div', { class: 'navrow' });
  nav.before(row);
  row.append(nav, h('button', { id: 'menu', class: 'small', 'aria-haspopup': 'dialog' }, 'Menu'));
  nav.addEventListener('scroll', edges, { passive: true });
  new ResizeObserver(edges).observe(nav);
  wide.addEventListener('change', () => { const panel = $('.edit-panel'); if (panel) placePanel(panel); edges(); });
  // The name on top waits for the first answer: someone outside never reads the hub's own name there.
  $('.top').classList.add('wait');
  $('#main').setAttribute('tabindex', '-1');
  document.body.prepend(h('a', { class: 'skip', href: '#main', onclick: (e) => { e.preventDefault(); $('#main').focus(); } }, 'Skip to the page'));
  dragTabs();
  window.addEventListener('online', net);
  window.addEventListener('offline', net);
  if (!navigator.onLine) net();
  window.addEventListener('error', (e) => report(e.error ?? e.message));
  window.addEventListener('unhandledrejection', (e) => report(e.reason));
  window.addEventListener('hashchange', () => { window.scrollTo(0, 0); draw(); });
  refresh().catch((e) => $('#main').replaceChildren(h('p', { class: 'error' }, e.message)));
}
