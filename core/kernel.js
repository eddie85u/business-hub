// What every page shares: the data, elements, forms, tables, dialogs and dates.
// Modules import from here and never from each other's pages. What they offer each other goes through slots.
import { daysBetween, monthOf } from './dates.js';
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
  const res = await fetch(url, { method, headers: body ? { 'Content-Type': 'application/json' } : {}, body: body ? JSON.stringify(body) : undefined });
  const data = await res.json().catch(() => ({ error: 'Your login may have ended. Reload the page' }));
  if (!res.ok) throw new Error(data.error ?? 'Something went wrong');
  return data;
}
export function toast(text) { const t = $('#toast'); t.textContent = text; t.classList.add('on'); clearTimeout(toast.t); toast.t = setTimeout(() => t.classList.remove('on'), 3500); }
export async function refresh() { S = await api('GET', '/api/all'); await draw(); }
export const attempt = (fn) => async () => { try { await fn(); } catch (e) { toast(e.message); } };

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
      const opts = type === 'ref' ? rows(o.ref).map((r) => [r.id, label(o.ref, r)]) : type === 'score' ? Array.from({ length: 10 }, (_, i) => [i + 1, String(i + 1)]) : o.options.map((x) => [x, x]);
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
  return h('div', { class: 'scroll' }, h('table', {}, h('thead', {}, h('tr', {}, cols.map(([t, , c]) => h('th', { class: c }, t)), can(entity) && h('th', {}, h('span', { class: 'sr' }, 'Edit')))),
    h('tbody', {}, list.map((r) => h('tr', {}, cols.map(([, f, c]) => h('td', { class: c }, f(r) ?? '')), can(entity) && h('td', { class: 'end' }, h('button', { class: 'small', 'aria-label': `Edit ${label(entity, r)}`, onclick: () => openForm(entity, r) }, 'Edit')))))));
}
export const tag = (text, tone = '') => h('span', { class: `tag ${tone}` }, text);
export const stat = (n, t, tone = '') => h('div', { class: `stat ${tone}` }, h('strong', {}, n), h('span', {}, t));
export const section = (title, actions, ...kids) => h('section', {}, h('div', { class: 'head' }, h('h2', {}, title), h('div', { class: 'buttons' }, actions)), kids);
// Red when late, amber within three days.
export const soon = (d) => (d < today ? 'bad' : daysBetween(today, d) <= 3 ? 'warn' : '');
export const count = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

/* ---------- dialogs ---------- */
export function show(content, wide) {
  const dialog = $('#dialog');
  dialog.className = wide ? 'wide-dialog' : '';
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
export function openText(text) { show(h('form', { method: 'dialog' }, h('h2', {}, 'Copy this'), h('textarea', { rows: 16, readonly: true }, text), h('div', { class: 'buttons' }, h('button', {}, 'Close')))); $('#dialog textarea').select(); }
// A value from 1 to 10 as ten marks. Same limits everywhere: up to 6 red, 7 or 8 amber, 9 or 10 green.
export const gauges = (list) => h('div', { class: 'gauges' }, list.map(([name, v]) => h('div', {}, h('span', {}, name), h('span', { class: `ten ${!v ? '' : v <= 6 ? 'bad' : v <= 8 ? 'warn' : 'good'}`, 'aria-hidden': 'true' }, Array.from({ length: 10 }, (_, i) => h('i', { class: i < (v ?? 0) && 'on' }))), h('b', {}, v ? String(v) : '?'))));

/* ---------- pages ---------- */
let title = '';
export const at = () => location.hash.slice(1).split('/'); // #page/part
export async function draw() {
  const pages = slot('pages').filter((p) => p.show());
  const page = pages.find((p) => p.id === at()[0]) ?? pages[0];
  $('#nav').replaceChildren(...pages.map((p) => h('a', { href: `#${p.id}`, 'aria-current': p === page ? 'page' : null }, p.name)));
  $('#who').textContent = `${S.user.name}, ${S.user.role}${S.local ? ' (test)' : ''}`;
  document.title = page ? `${page.name} · ${title}` : title;
  if (!page) { $('#main').replaceChildren(h('p', {}, 'There is nothing here for you yet. Ask an owner of this hub.')); return; }
  try { $('#main').replaceChildren(...[await page.draw()].flat(Infinity).filter(Boolean)); } catch (e) { console.error(e); $('#main').replaceChildren(h('p', { class: 'error' }, e.message)); }
}
export function start(list, name) {
  use(list);
  title = name;
  window.addEventListener('hashchange', () => { window.scrollTo(0, 0); draw(); });
  refresh().catch((e) => $('#main').replaceChildren(h('p', { class: 'error' }, e.message)));
}
