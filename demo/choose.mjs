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

export async function buildChoose(out, { picked = [] } = {}) {
  const modules = await load('modules', 'server.js');
  const connectors = await load('connectors', 'connector.js');
  const row = (kind, m) => `<label class="pick"><input type="checkbox" name="${kind}" value="${esc(m.name)}"${picked.includes(m.name) ? ' checked' : ''}${m.needs.length ? ` data-needs="${esc(m.needs.join(' '))}"` : ''}>
  <span><b>${esc(m.title)}</b> <code>${esc(m.name)}</code><br>${esc(m.adds)}${m.needs.length ? `<br><small>Needs: ${m.needs.map(esc).join(', ')}</small>` : ''}</span></label>`;
  const html = `<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>Business Hub: choose your modules</title>
<style>
:root { color-scheme: light dark; --line: #8884; --soft: #8881; }
body { font: 16px/1.5 system-ui, sans-serif; max-width: 860px; margin: 0 auto; padding: 24px 16px 64px; }
h1 { font-size: 28px; margin: 0 0 4px; } h2 { font-size: 18px; margin: 32px 0 8px; }
.muted, small { opacity: .75; } a { color: inherit; }
.pick { display: flex; gap: 12px; padding: 12px; border: 1px solid var(--line); border-radius: 12px; margin: 8px 0; cursor: pointer; }
.pick input { width: 20px; height: 20px; margin-top: 3px; flex: none; }
.pick:has(input:checked) { background: var(--soft); }
code { font-size: 13px; opacity: .7; }
pre { background: var(--soft); border: 1px solid var(--line); border-radius: 12px; padding: 16px; overflow-x: auto; font-size: 14px; }
.row { display: flex; gap: 8px; flex-wrap: wrap; align-items: center; }
button, input[type=text] { font: inherit; padding: 8px 14px; border-radius: 8px; border: 1px solid var(--line); background: var(--soft); color: inherit; min-height: 40px; }
button { cursor: pointer; } #note { min-height: 1.5em; }
ol li { margin: 4px 0; }
</style></head><body>
<p><a href="../">Business Hub</a> · <a href="../demo/">See the demo</a></p>
<h1>Choose your modules</h1>
<p class="muted">Every hub has Today, People, Access and Setup. Tick what else your business needs. A module that needs another one ticks it too. This page writes the settings file; nothing is sent anywhere.</p>
<div class="row"><label for="title">Name of your hub</label> <input type="text" id="title" value="Business Hub"></div>
<h2>Modules</h2>
${modules.map((m) => row('module', m)).join('\n')}
<h2>Connectors</h2>
<p class="muted">Where the money comes from. Pick none to type it by hand.</p>
${connectors.map((m) => row('connector', m)).join('\n')}
<h2>Your hub.config.js</h2>
<pre id="out"></pre>
<div class="row"><button type="button" id="copy">Copy</button> <span id="note" class="muted" aria-live="polite"></span></div>
<h2>Then</h2>
<ol>
<li>Make a private repo for your business and put this file in it as <code>hub.config.js</code>.</li>
<li>From this library: <code>node copy-to.mjs &lt;your repo&gt;</code>.</li>
<li>Follow the README: the database, the login and the first deploy.</li>
</ol>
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
