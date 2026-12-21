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
:root { color-scheme: light dark; --band: #e7e4dd; --on-band: #1e2026; --band-side: #d9ec6e; --paper: #f6f3eb; --ink: #1e2026; --soft: #5f5f61; --line: #d8d5cf; --tile: #eae7e0; --tile-side: #cbc9c4; --cell: #e0ded7; --card: #fffdf5; --on-card: #1e2026; --card-side: #b2bae3; --lead: #2843c4; --on-lead: #ffffff; --lead-deep: #1e32b3; --lead-side: #110f98; --accent: #d9ec6e; --on-accent: #1e2026; --accent-side: #a3b42f; --core: #d9ec6e; --pick: #2843c4; --on-pick: #ffffff; --on-pick-soft: #d8ddf4; --pick-side: #110f98; --night: #24262d; --on-night: #f6f3eb; --on-night-soft: #cccac5; --on-night-quiet: #aaa9a7; --night-2: #34363e; --night-3: #42454c; --night-side: #1c1e24; --foot: #1d1f26; --code: #24262d; --on-code: #f6f3eb; --slab-1: #d2d1cc; --slab-2: #bcbbb7; --slab-3: #a5a5a2; --shade: 13 15 21; --ring: #d9ec6e; --ring-in: #1d1f26; --focus: #2843c4; }
@media (prefers-color-scheme: dark) { :root { --band: #292b30; --on-band: #ece8df; --band-side: #d0e264; --paper: #1f2126; --ink: #ece8df; --soft: #afaca8; --line: #383a3f; --tile: #2c2e34; --tile-side: #14151a; --cell: #35373d; --card: #303237; --on-card: #ece8df; --card-side: #192c89; --lead: #2843c4; --on-lead: #ffffff; --lead-deep: #1e32b3; --lead-side: #110f98; --accent: #d0e264; --on-accent: #1e2026; --accent-side: #9bab21; --core: #d0e264; --pick: #2843c4; --on-pick: #ffffff; --on-pick-soft: #d8ddf4; --pick-side: #110f98; --night: #18191d; --on-night: #ece8df; --on-night-soft: #c2bfb8; --on-night-quiet: #a09d99; --night-2: #27282d; --night-3: #35363b; --night-side: #101115; --foot: #141418; --code: #141418; --on-code: #ece8df; --slab-1: #52555a; --slab-2: #42444a; --slab-3: #33353a; --shade: 4 5 7; --ring: #d0e264; --ring-in: #111216; --focus: #6994ff; } }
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
