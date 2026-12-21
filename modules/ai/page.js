// AI access: how to connect, the terms each person accepts, and for owners: who, which clients and what was read.
import { S, api, attempt, copy, count, get, h, openForm, owner, refresh, rows, section, tag, toast } from '../../core/kernel.js';
import { ROLES } from '../../core/names.js';
import { LIMITS, NEVER, TERMS, TOOLS } from './rules.js';

const list = (items) => h('ul', {}, items.map((t) => h('li', {}, t)));
const when = (iso) => new Date(iso).toLocaleString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });

async function accept() { await api('POST', '/api/ai-accept', { version: TERMS.version }); await refresh(); toast('Accepted'); }
function connect() {
  if (!S.ai.on || !S.ai.allowed) return section('Connect your assistant', null, h('p', { class: 'muted' }, !S.ai.on ? 'AI access is off for this hub.' : 'AI access is off for your login.', owner() ? ' Turn it on below.' : ' Ask an owner.'));
  if (!S.ai.accepted) return section('Connect your assistant', null, h('div', { class: 'panel' }, h('h3', {}, 'Before you connect'), list(TERMS.text), h('div', { class: 'buttons' }, h('button', { class: 'primary', onclick: attempt(accept) }, 'I accept'))));
  const step = (title, ...items) => h('div', { class: 'panel' }, h('h3', {}, title), h('ol', {}, items.map((t) => h('li', {}, t))));
  const address = S.ai.address || 'not set yet: an owner writes it in Setup, Settings';
  return section('Connect your assistant', S.ai.address && h('button', { class: 'primary', onclick: () => copy(S.ai.address) }, 'Copy the address'),
    h('p', {}, 'Address: ', h('code', {}, address)),
    h('p', { class: 'muted' }, 'There is no key to create. You sign in with your own email and a code, as you do here, and the assistant sees what you see, less what is listed below.'),
    h('div', { class: 'pair' },
      step('Claude', 'Open Customize, then Connectors, and choose Add custom connector. On a Team or Enterprise plan an admin adds it first, in Organization settings.', ['Name it ', h('b', {}, S.ai.name), ', paste the address and save.'], 'Press Connect and sign in with your hub email and the code you get.', 'In a chat, ask: "What can you see in my hub?"'),
      step('ChatGPT', 'On the web, open Plugins and choose Add custom MCP server. Some plans ask for Developer mode first, in Settings, Security and login. Not every plan has it.', ['Name it ', h('b', {}, S.ai.name), ', paste the address and choose OAuth as the sign-in.'], 'Sign in with your hub email and the code you get.', 'In a chat, pick the hub and ask: "What can you see in my hub?"'),
      step('Claude Code and other tools', ['Run ', h('code', {}, `claude mcp add --transport http hub ${S.ai.address || '<address>'}`)], 'Type /mcp, choose hub and sign in.', 'Any other tool that speaks MCP over HTTP with OAuth works with the same address.')),
    h('p', { class: 'muted' }, 'Menus in those apps change often. If yours looks different, search their help for "custom connector" or "MCP".'));
}
const what = () => section('What you can ask', null,
  h('div', { class: 'scroll' }, h('table', { class: 'rows' }, h('thead', {}, h('tr', {}, ['Tool', 'What it gives', 'Try asking'].map((t) => h('th', {}, t)))),
    h('tbody', {}, TOOLS.filter((t) => t.needs.every((e) => S.meta[e])).map((t) => h('tr', {}, h('td', { 'data-th': 'Tool' }, t.title), h('td', { 'data-th': 'What it gives', class: 'wrap' }, t.does), h('td', { 'data-th': 'Try asking', class: 'wrap' }, t.ask)))))),
  h('p', {}, h('b', {}, 'It only reads. '), 'It cannot add, change, send or delete anything here.'),
  h('p', {}, h('b', {}, 'Never there: '), `${NEVER.join(', ')}. Clients that have not agreed to AI are left out whole.`),
  h('p', {}, h('b', {}, 'Limits: '), `${LIMITS.minute} calls a minute and ${LIMITS.day} a day for each person. One question is usually one to three calls.`),
  h('p', {}, h('b', {}, 'To stop: '), 'remove the connector in your assistant. An owner can also switch you off here, and the next call is refused.'));

const help = () => section('If something does not work', null, h('dl', { class: 'help' }, [
  ['No code arrives', 'Use the same email you open the hub with, and look in spam. A code only goes to emails on the list of this address, and the screen does not tell you when yours is missing. Ask an owner to add it.'],
  ['The assistant says it cannot connect', 'Check that the address is the one above, with /mcp at the end. Press Reconnect, and choose Allow on the screen that names the app. If it still fails, remove the connector and add it again.'],
  ['It connects, and then says a step is missing', 'Do what it says (accept the terms here, or ask an owner to let you in) and ask again. There is no need to connect again.'],
  ['The answers are empty', 'Only clients that agreed in writing can be read. The answer says how many were left out.'],
  ['It asks you to sign in again', 'That is normal, about once a week.'],
  ['An answer looks wrong', 'The hub is the record. Open the client or the invoice here and compare.']].map(([q, a]) => [h('dt', {}, q), h('dd', {}, a)])));

/* ---------- owners ---------- */
let mine = { logins: [], clients: [], reads: [] }; // asked each time the page opens
const loginRow = (u) => mine.logins.find((r) => r.user_id === u.id);
const clientRow = (c) => mine.clients.find((r) => r.client_id === c.id);
async function allow(u, allowed) {
  const r = loginRow(u);
  await api(r ? 'PUT' : 'POST', `/api/rows/ai_logins${r ? `/${r.id}` : ''}`, { user_id: u.id, allowed });
  await refresh();
  toast(allowed === 'yes' ? `${u.name} may connect` : `${u.name} is switched off`);
}
async function whole(ai_on) { await api('PUT', '/api/settings', { ai_on }); await refresh(); toast(ai_on === 'yes' ? 'AI access is on' : 'AI access is off for everyone'); }
const flip = (on, name, fn) => h('button', { class: 'small', 'aria-label': `${on ? 'Switch off' : 'Let in'} ${name}`, onclick: attempt(fn) }, on ? 'Switch off' : 'Let in');
function people() {
  const logins = rows('users').filter((u) => u.active);
  return section('Who may connect', h('button', { class: S.ai.on ? '' : 'primary', onclick: attempt(() => whole(S.ai.on ? 'no' : 'yes')) }, S.ai.on ? 'Turn off for everyone' : 'Turn on AI access'),
    h('p', { class: 'muted' }, 'Each person sees what their login sees, never more. Their email also has to be on the list of this address in Cloudflare Access.'),
    h('div', { class: 'scroll' }, h('table', { class: 'rows' }, h('thead', {}, h('tr', {}, ['Name', 'Access', 'AI'].map((t) => h('th', {}, t)), h('th', {}, h('span', { class: 'sr' }, 'Change')))),
      h('tbody', {}, logins.map((u) => { const on = loginRow(u)?.allowed === 'yes'; return h('tr', {}, h('td', { 'data-th': 'Name' }, u.name), h('td', { 'data-th': 'Access' }, tag(ROLES[u.role] ?? u.role)), h('td', { 'data-th': 'AI' }, tag(on ? 'on' : 'off', on ? 'good' : '')), h('td', { class: 'end' }, flip(on, u.name, () => allow(u, on ? 'no' : 'yes')))); })))));
}
function clients() {
  const all = rows('clients').filter((c) => c.status !== 'ended' || clientRow(c));
  const on = all.filter((c) => clientRow(c)?.allowed === 'yes').length;
  return section('Which clients', null,
    h('p', { class: 'muted' }, `${on} of ${count(all.length, 'client')} can be read. The others are left out whole, also from the totals. Turn one on only when the client agreed in writing that our records of them may be read with AI tools.`),
    h('div', { class: 'scroll' }, h('table', { class: 'rows' }, h('thead', {}, h('tr', {}, ['Client', 'AI', 'Agreed on', 'Where'].map((t) => h('th', {}, t)), h('th', {}, h('span', { class: 'sr' }, 'Change')))),
      h('tbody', {}, all.map((c) => { const r = clientRow(c); const yes = r?.allowed === 'yes'; return h('tr', {}, h('td', { 'data-th': 'Client' }, c.name), h('td', { 'data-th': 'AI' }, tag(yes ? 'on' : 'off', yes ? 'good' : '')), h('td', { 'data-th': 'Agreed on' }, r?.approved_on ?? ''), h('td', { 'data-th': 'Where', class: 'wrap' }, r?.proof ?? ''),
        h('td', { class: 'end' }, h('button', { class: 'small', 'aria-label': `Change ${c.name}`, onclick: () => openForm('ai_clients', r ?? { client_id: c.id, allowed: 'no' }, `AI approval: ${c.name}`) }, 'Change'))); })))));
}
function log(reads) {
  return section('What was read', null, reads.length ? h('details', {}, h('summary', {}, `The last ${count(reads.length, 'read')}`),
    h('div', { class: 'scroll' }, h('table', { class: 'rows' }, h('thead', {}, h('tr', {}, ['When', 'Who', 'Tool', 'Asked for', 'Rows', 'From'].map((t) => h('th', {}, t)))),
      h('tbody', {}, reads.map((r) => h('tr', {}, h('td', { 'data-th': 'When' }, when(r.at)), h('td', { 'data-th': 'Who' }, rows('users').find((u) => u.email.toLowerCase() === r.email.toLowerCase())?.name ?? r.email), h('td', { 'data-th': 'Tool' }, r.tool.replaceAll('_', ' '), r.result === 'ok' ? '' : [' ', tag('failed', 'bad')]),
        h('td', { 'data-th': 'Asked for' }, r.args ? Object.entries(JSON.parse(r.args)).map(([k, v]) => `${k.replaceAll('_', ' ')}: ${k === 'client_id' ? get('clients', v)?.name ?? v : k === 'person_id' ? get('people', v)?.name ?? v : v}`).join(', ') : 'all'), h('td', { 'data-th': 'Rows', class: 'num' }, String(r.items)), h('td', { 'data-th': 'From', class: 'wrap' }, r.app ?? ''))))))) : h('p', { class: 'muted' }, 'Nothing yet. Every read shows here with the name of the person.'));
}
async function page() {
  if (owner()) mine = await api('GET', '/api/ai-owners');
  return [connect(), what(), help(), owner() && [h('p', { class: 'owner-strip' }, h('b', {}, 'Only owners see what follows. '), 'For anyone else the page ends here, and the server refuses these lists.'), people(), clients(), log(mine.reads)]];
}

// A tab of Access. Someone who is not an owner gets it only once an owner let them connect, and for them the page ends before the owners' lists.
export default { access: () => (owner() || (S.ai.on && S.ai.allowed)) && [{ id: 'ai', name: 'AI', long: 'AI access', draw: page }], moved: () => ({ ai: 'access/ai' }) };
