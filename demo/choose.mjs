// The "Choose your modules" page of the project's site: tick what a business needs, and it writes hub.config.js.
// Each module says itself what it does (`title`, `adds`) and which others it needs (`needs`), so a new module shows up here with no change.
import { readdirSync, existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

export const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);

export async function load(folder, file) {
  const out = [];
  for (const name of readdirSync(folder).sort()) {
    const f = join(folder, name, file);
    if (!existsSync(f)) continue;
    const d = (await import(pathToFileURL(f))).default;
    out.push({ name: d.name ?? name, title: d.title ?? name, adds: d.adds ?? d.gives ?? '', needs: d.needs ?? [] });
  }
  return out;
}

// `head`: the lines a public site puts in the head of the page (see site/head.mjs). Without them the page has only its title.
export async function buildChoose(out, { picked = [], head = '<title>Business Hub: choose your modules</title>\n<link rel="icon" href="../brand/favicon.svg">' } = {}) {
  const modules = await load('modules', 'server.js');
  const connectors = await load('connectors', 'connector.js');
  const row = (kind, m) => `<label class="pick"><input type="checkbox" name="${kind}" value="${esc(m.name)}"${picked.includes(m.name) ? ' checked' : ''}${m.needs.length ? ` data-needs="${esc(m.needs.join(' '))}"` : ''}>
  <span><b>${esc(m.title)}</b> <code>${esc(m.name)}</code><br>${esc(m.adds)}${m.needs.length ? `<br><small>Needs: ${m.needs.map(esc).join(', ')}</small>` : ''}</span></label>`;
  const html = `<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
${head}
<style>
@font-face { font-family: Display; src: url(../landing/display.woff2) format('woff2'); font-weight: 400 800; font-display: swap; }
@font-face { font-family: Text; src: url(../landing/text.woff2) format('woff2'); font-weight: 400 700; font-display: swap; }
/* palette:start */
:root { color-scheme: light dark; --band: #e7e4dd; --on-band: #222327; --band-side: #d3e36c; --paper: #f6f3eb; --ink: #222327; --soft: #626162; --line: #d8d6d0; --tile: #eae8e0; --tile-side: #ccc9c4; --cell: #e1ded7; --card: #fffdf5; --on-card: #222327; --card-side: #b6b5b2; --lead: #33343a; --on-lead: #f3efe6; --lead-deep: #27282d; --lead-side: #14151a; --accent: #d3e36c; --on-accent: #222327; --accent-side: #9eac2f; --core: #d3e36c; --pick: #3550c6; --on-pick: #ffffff; --on-pick-soft: #dbe0f5; --pick-side: #19259a; --night: #2b2c30; --on-night: #f3efe6; --on-night-soft: #cbc8c2; --on-night-quiet: #aba9a4; --night-2: #3b3d41; --night-3: #4a4b4f; --night-side: #232327; --foot: #242529; --code: #2b2c30; --on-code: #f3efe6; --slab-1: #d3d1cc; --slab-2: #bdbcb7; --slab-3: #a7a6a3; --shade: 20 20 24; --ring: #d3e36c; --ring-in: #242529; --focus: #33343a; }
@media (prefers-color-scheme: dark) { :root { --band: #2f3033; --on-band: #ebe8e1; --band-side: #c8d86a; --paper: #252629; --ink: #ebe8e1; --soft: #b0aeaa; --line: #3e3f43; --tile: #333437; --tile-side: #191a1d; --cell: #3c3d40; --card: #4a4c53; --on-card: #ebe8e1; --card-side: #212126; --lead: #33343a; --on-lead: #f3efe6; --lead-deep: #27282d; --lead-side: #14151a; --accent: #c8d86a; --on-accent: #222327; --accent-side: #93a12f; --core: #c8d86a; --pick: #3b54b8; --on-pick: #ffffff; --on-pick-soft: #dce0f2; --pick-side: #1d2c8d; --night: #1f2022; --on-night: #ebe8e1; --on-night-soft: #c2c0bb; --on-night-quiet: #a2a09c; --night-2: #2f3032; --night-3: #3d3e40; --night-side: #17181a; --foot: #1a1b1d; --code: #1a1b1d; --on-code: #ebe8e1; --slab-1: #595a5e; --slab-2: #494a4d; --slab-3: #393a3d; --shade: 9 10 11; --ring: #c8d86a; --ring-in: #18191b; --focus: #787980; } }
/* palette:end */
:root { --edge: max(20px, calc(50vw - 520px)); }
* { box-sizing: border-box; min-width: 0; }
body { font: 17px/1.5 Text, system-ui, sans-serif; margin: 0; color: var(--ink); background: var(--paper); }
header { background: var(--lead); color: var(--on-lead); padding: 18px var(--edge) 44px; } header img { display: block; height: 30px; width: auto; }
header nav { display: flex; flex-wrap: wrap; gap: 12px 24px; justify-content: space-between; align-items: center; margin-bottom: 48px; } header p { max-width: 44em; margin: 14px 0 24px; }
main { padding: 8px var(--edge) 72px; }
h1, h2 { font-family: Display, system-ui, sans-serif; font-weight: 600; letter-spacing: -.02em; line-height: 1.1; text-wrap: balance; } h1 { font-size: clamp(34px, 5vw, 56px); margin: 0; } h2 { font-size: 28px; margin: 44px 0 14px; }
.muted, small { color: var(--soft); } a { color: inherit; }
.picks { display: grid; grid-template-columns: repeat(auto-fill, minmax(min(100%, 320px), 1fr)); gap: 14px; }
.pick { display: flex; gap: 12px; padding: 16px; border-radius: 8px; background: var(--tile); box-shadow: 0 5px 0 var(--tile-side); cursor: pointer; transition: translate .15s, box-shadow .15s, background-color .15s; }
.pick:hover { translate: 0 -2px; box-shadow: 0 7px 0 var(--tile-side); }
.pick input { width: 20px; height: 20px; margin: 3px 0 0; flex: none; accent-color: var(--ink); }
.pick:has(input:checked) { background: var(--pick); color: var(--on-pick); translate: 0 3px; box-shadow: 0 2px 0 var(--pick-side); } .pick:has(input:checked) :is(small, code) { color: var(--on-pick-soft); } .pick:has(input:checked) input { accent-color: var(--accent); }
code { font-size: 13px; color: var(--soft); }
pre { background: var(--code); color: var(--on-code); border-radius: 8px; padding: 20px; overflow-x: auto; font-size: 14px; margin: 0 0 16px; }
.row { display: flex; gap: 8px 12px; flex-wrap: wrap; align-items: center; }
button, input[type=text] { font: inherit; padding: 10px 18px; border-radius: 6px; border: 0; background: var(--card); color: var(--on-card); min-height: 44px; }
button { cursor: pointer; font-weight: 600; background: var(--accent); color: var(--on-accent); box-shadow: 0 5px 0 var(--accent-side); } button:active { translate: 0 4px; box-shadow: 0 1px 0 var(--accent-side); } #note { min-height: 1.5em; }
:focus-visible, .pick:has(:focus-visible) { outline: 3px solid var(--focus); outline-offset: 3px; } header :focus-visible { outline-color: var(--ring); }
ol li { margin: 4px 0; } @media (prefers-reduced-motion: reduce) { * { transition: none !important; } }
</style></head><body>
<header><nav><a href="../"><img src="../brand/logo-dark.svg" alt="Business Hub"></a><a href="../demo/">See the demo</a></nav>
<h1>Choose your modules</h1>
<p>Every hub has Today, People, Access and Setup. Tick what else your business needs. A module that needs another one ticks it too. This page writes the settings file; nothing is sent anywhere.</p>
<div class="row"><label for="title">Name of your hub</label> <input type="text" id="title" value="Business Hub"></div></header><main>
<h2>Modules</h2>
<div class="picks">${modules.map((m) => row('module', m)).join('\n')}</div>
<h2>Connectors</h2>
<p class="muted">Where the money comes from. Pick none to type it by hand.</p>
<div class="picks">${connectors.map((m) => row('connector', m)).join('\n')}</div>
<h2>Your hub.config.js</h2>
<pre id="out"></pre>
<div class="row"><button type="button" id="copy">Copy</button> <span id="note" class="muted" aria-live="polite"></span></div>
<h2>Then</h2>
<ol>
<li>Make a private repo for your business and put this file in it as <code>hub.config.js</code>.</li>
<li>From this library: <code>node copy-to.mjs &lt;your repo&gt;</code>.</li>
<li>Follow the README: the database, the login and the first deploy.</li>
</ol></main>
<script>
const boxes = [...document.querySelectorAll('input[type=checkbox]')];
// Picks made on the first page of the site come in the address: #financials,crm
const came = location.hash.slice(1).split(',').filter((n) => boxes.some((b) => b.name === 'module' && b.value === n));
if (came.length) for (const b of boxes) if (b.name === 'module') b.checked = came.includes(b.value);
const by = (name) => boxes.find((b) => b.name === 'module' && b.value === name);
const needsOf = (b) => (b.dataset.needs ? b.dataset.needs.split(' ') : []);
function write() {
  const list = (kind) => boxes.filter((b) => b.name === kind && b.checked).map((b) => "'" + b.value + "'");
  const title = document.getElementById('title').value.replace(/['\\\\]/g, '') || 'Business Hub';
  document.getElementById('out').textContent = "export default {\\n  title: '" + title + "',\\n  modules: [" + list('module').join(', ') + "],\\n  connectors: [" + list('connector').join(', ') + "],\\n  settings: { currency: 'USD' },\\n};\\n";
}
for (const b of boxes) b.addEventListener('change', () => {
  const note = document.getElementById('note'); note.textContent = '';
  if (b.checked) for (const n of needsOf(b)) { const d = by(n); if (d && !d.checked) { d.checked = true; note.textContent = 'Also ticked ' + n + ': ' + b.value + ' needs it.'; } }
  else for (const o of boxes) if (o.checked && needsOf(o).includes(b.value)) { o.checked = false; note.textContent = 'Also unticked ' + o.value + ': it needs ' + b.value + '.'; }
  write();
});
document.getElementById('title').addEventListener('input', write);
document.getElementById('copy').addEventListener('click', async () => { await navigator.clipboard.writeText(document.getElementById('out').textContent); document.getElementById('note').textContent = 'Copied.'; });
write();
</script>
</body></html>
`;
  mkdirSync(out, { recursive: true });
  writeFileSync(join(out, 'index.html'), html);
}
