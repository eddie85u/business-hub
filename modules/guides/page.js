// Processes and prompts, written in simple Markdown.
import { markdown } from '../../core/md.js';
import { add, copy, draw, get, h, openForm, owner, rows } from '../../core/kernel.js';

let chosen;
function guidesPage() {
  const list = rows('guides');
  const g = get('guides', chosen) ?? list[0];
  return [h('div', { class: 'head' }, h('h2', {}, 'Guides'), h('div', { class: 'buttons' }, add('guides', 'Add guide'), g && h('button', { onclick: () => openForm('guides', g) }, 'Edit this one'))),
    list.length > 0 && h('div', { class: 'buttons pickrow' }, list.map((x) => h('button', { 'aria-pressed': String(x === g), onclick: () => { chosen = x.id; draw(); } }, x.title))),
    g ? h('article', { class: 'panel guide' }, h('h2', {}, g.title), markdown(h, g.body, copy)) : h('p', { class: 'muted' }, 'No guides yet.')];
}
export default { pages: () => [{ id: 'guides', name: 'Guides', group: 'This hub', show: owner, draw: guidesPage }] };
