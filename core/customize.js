// "Customize": the page itself turns editable. Each person drags their pages and blocks where they are, hides what they do not use and adds it back.
// Pages are kept by subject: one moves among the pages of its own subject. What is saved is still one list of pages, as before there were subjects.
import { $, S, Sortable, api, attempt, bySubject, draw, groupOf, h, pagesHere, refresh, tiles, toast } from './kernel.js';
import { arrange, reorder } from './arrange.js';

let before = null; // how it was when Customize opened; null when nobody is editing
let open = null; // the blocks of the page on screen: { page, list }
export const editing = () => before !== null;
export const closeBlocks = () => { open = null; };

// Shown at once and saved behind, one save after the other.
let last = Promise.resolve();
export function saveView(view) {
  S.prefs = view;
  last = last.then(() => api('PUT', '/api/prefs', view)).catch(async (e) => { await refresh().catch(() => {}); toast(`Not saved. ${e.message}`); });
  return last;
}
const choice = (page) => (page ? S.prefs.blocks[page] : S.prefs.tabs) ?? { order: [], hide: [] };
const put = (page, v) => { const done = saveView(page ? { ...S.prefs, blocks: { ...S.prefs.blocks, [page]: v } } : { ...S.prefs, tabs: v }); if (before) $('#who').replaceChildren(...editActions()); return done; };
const hide = (page, id) => put(page, { ...choice(page), hide: [...choice(page).hide, id] });
const unhide = (page, id) => put(page, { ...choice(page), hide: choice(page).hide.filter((x) => x !== id) });
const ids = (el) => [...el.children].map((x) => x.dataset.id).filter(Boolean);
// With no page in the address the first tab opens: name the open one, so that moving tabs never changes the page.
const pin = () => { if (!location.hash) location.hash = $('#nav [aria-current]').hash; };
export const keepTabs = () => { pin(); return put(null, { ...choice(), order: reorder(pagesHere(), choice(), ids($('#nav'))) }); };

const begin = () => { pin(); before = S.prefs; draw(); };
const end = () => { before = null; draw(); };
export const customizeButton = () => h('button', { class: 'small', onclick: () => { begin(); requestAnimationFrame(() => $('#who .primary')?.focus()); } }, 'Customize');

/* ---------- tabs ---------- */
export function editTab(p, current, only) {
  const remove = () => { hide(null, p.id); if (current) location.hash = bySubject(arrange(pagesHere(), choice())).find((x) => !choice().hide.includes(x.id)).id; draw(); };
  const keys = (e) => {
    const step = { ArrowLeft: -1, ArrowUp: -1, ArrowRight: 1, ArrowDown: 1 }[e.key];
    const other = step && (step < 0 ? tab.previousElementSibling : tab.nextElementSibling);
    if (!other || other.dataset.g !== tab.dataset.g) return; // only among the pages of its own subject
    e.preventDefault();
    if (step < 0) other.before(tab); else other.after(tab);
    e.target.focus();
    keepTabs();
  };
  const tab = h('span', { class: 'edit-tab', 'data-id': p.id, 'data-g': groupOf(p) }, h('a', { href: `#${p.id}`, draggable: 'false', title: 'Drag, or use the arrow keys', 'aria-current': current ? 'page' : null, onkeydown: keys }, p.name),
    !only && h('button', { type: 'button', 'aria-label': `Hide the page ${p.name}`, title: 'Hide', onclick: remove }, '×'));
  return tab;
}

/* ---------- blocks ---------- */
export function editBlocks(page, list) {
  open = { page, list };
  const box = h('div', { class: 'edit-blocks' });
  const keep = () => put(page, { ...choice(page), order: reorder(list, choice(page), ids(box)) });
  const row = (b) => {
    const step = (text, what, move) => h('button', { type: 'button', 'aria-label': `Move ${b.name} ${what}`, title: `Move ${what}`, onclick: (e) => { if (move()) { e.currentTarget.focus(); el.scrollIntoView({ block: 'nearest' }); keep(); } } }, text);
    const el = h('div', { class: 'edit-block', 'data-id': b.id },
      h('div', { class: 'edit-bar' }, h('span', { class: 'grip', 'aria-hidden': 'true' }, '⠿'), h('b', {}, b.name),
        step('↑', 'up', () => { const o = el.previousElementSibling; o?.before(el); return o; }), step('↓', 'down', () => { const o = el.nextElementSibling; o?.after(el); return o; }),
        h('button', { type: 'button', 'aria-label': `Hide ${b.name}`, title: 'Hide', onclick: () => { hide(page, b.id); draw(); } }, '×')),
      h('div', { class: 'edit-view', inert: true }, b.tiles ? tiles([b]) : b.view));
    return el;
  };
  box.append(...arrange(list, choice(page)).filter((b) => !choice(page).hide.includes(b.id)).map(row));
  Sortable.create(box, { handle: '.edit-bar', filter: 'button', preventOnFilter: false, animation: 150, forceFallback: true, scrollSensitivity: 90, scrollSpeed: 14, onEnd: keep });
  return box;
}

/* ---------- Undo, Original layout and Done: in the corner where Customize was pressed ---------- */
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const all = (view) => { saveView(view); draw(); };
const ORIGINAL = { tabs: { order: [], hide: [] }, blocks: {} };
export const editActions = () => [
  h('button', { type: 'button', class: 'small', disabled: same(S.prefs, before), onclick: () => all(before) }, 'Undo changes'),
  h('button', { type: 'button', class: 'small', disabled: same(S.prefs, ORIGINAL), onclick: () => all(ORIGINAL) }, 'Original layout'),
  h('button', { type: 'button', class: 'small primary', onclick: attempt(async () => { const changed = !same(S.prefs, before); end(); if (changed) { await last; toast('Your layout is saved'); } }) }, 'Done')];

/* ---------- the bar under the tabs ---------- */
export function editPanel() {
  const back = (what, page, list) => {
    const gone = list.filter((x) => choice(page).hide.includes(x.id));
    return gone.length > 0 && h('div', { class: 'add-back' }, h('span', {}, what), gone.map((x) => h('button', { type: 'button', class: 'small', 'aria-label': `Add ${x.name}`, onclick: () => { unhide(page, x.id); draw(); } }, `+ ${x.name}`)));
  };
  return h('div', { class: 'edit-panel', role: 'region', 'aria-label': 'Customize' },
    h('p', {}, h('b', {}, 'Make it yours. '), `Drag ${open ? 'pages and blocks' : 'the pages'} to move them, × to hide. A page stays in its subject. It saves as you go, and only you see it.`),
    back('Add a page', null, bySubject(pagesHere())), open && back('Add a block', open.page, open.list));
}
