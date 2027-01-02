// The demo: the hub's real server and an SQLite database, both inside the visitor's browser.
// Invented data only. Nothing is sent anywhere; changes stay in this browser.
import worker from 'demo:worker';
import tables from 'demo:tables';
import options from 'demo:options';
import { alegra, seed } from './company.js';

const KEY = `hub-demo-${options.version}`;
const store = { get: (k) => { try { return localStorage.getItem(k); } catch { return null; } }, set: (k, v) => { try { if (v === null) localStorage.removeItem(k); else localStorage.setItem(k, v); } catch { /* private window: lasts until the tab closes */ } } };
const now = new Date();
const today = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
const SQL = await window.initSqlJs();
let sql;
let isNew = false;
const fresh = () => { sql = new SQL.Database(); sql.exec(tables); sql.exec(seed({ today, modules: options.modules })); sql.exec(options.extra ?? ''); isNew = true; };
try { const saved = store.get(KEY); if (saved) { sql = new SQL.Database(Uint8Array.from(atob(saved), (c) => c.charCodeAt(0))); sql.exec('SELECT 1 FROM users'); } else fresh(); } catch { fresh(); }
const keep = () => { let s = ''; for (const b of sql.export()) s += String.fromCharCode(b); store.set(KEY, btoa(s)); };

const all = (text, args) => { const st = sql.prepare(text); try { st.bind(args); const out = []; while (st.step()) out.push(st.getAsObject()); return out; } finally { st.free(); } };
const prepare = (text, args = []) => ({ bind: (...a) => prepare(text, a), all: async () => ({ results: all(text, args) }), first: async () => all(text, args)[0] ?? null, run: async () => all(text, args) });
const batch = async (list) => { sql.exec('BEGIN'); try { for (const s of list) await s.run(); sql.exec('COMMIT'); } catch (e) { sql.exec('ROLLBACK'); throw e; } };

let as = store.get(`${KEY}-as`) ?? 'owner@demo.test';
// The demo keeps no real files: what you add lives until you reload, and every other one opens this same sample page.
const sample = () => {
  const text = 'BT /F1 22 Tf 60 720 Td (Sample document) Tj 0 -34 Td /F1 13 Tf (This demo has no real papers. In the hub, the signed PDF opens here.) Tj ET';
  const parts = ['<< /Type /Catalog /Pages 2 0 R >>', '<< /Type /Pages /Kids [3 0 R] /Count 1 >>', '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>', `<< /Length ${text.length} >>\nstream\n${text}\nendstream`, '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>'];
  let out = '%PDF-1.4\n';
  const at = parts.map((p, i) => { const start = out.length; out += `${i + 1} 0 obj\n${p}\nendobj\n`; return start; });
  const table = out.length;
  return new TextEncoder().encode(`${out}xref\n0 6\n0000000000 65535 f \n${at.map((n) => `${String(n).padStart(10, '0')} 00000 n \n`).join('')}trailer << /Size 6 /Root 1 0 R >>\nstartxref\n${table}\n%%EOF`);
};
const papers = new Map();
const FILES = { put: async (k, bytes) => { papers.set(k, bytes); }, get: async (k) => ({ body: papers.get(k) ?? sample() }), delete: async (k) => { papers.delete(k); } };
const env = { FILES, DB: { prepare, batch }, FETCH: alegra({ today, modules: options.modules }), ALEGRA_EMAIL: 'demo', ALEGRA_TOKEN: 'demo', SIGN_ADDRESS: 'http://localhost' };
const call = async (user, path, { method = 'GET', body, headers: more } = {}) => {
  const origin = 'http://localhost';
  const headers = new Headers({ 'Content-Type': 'application/json', Origin: origin, Cookie: `dev_user=${user}`, ...more });
  return worker.fetch({ url: origin + path, method, headers, json: async () => JSON.parse(body), formData: async () => { const f = new FormData(); new URLSearchParams(body).forEach((v, k) => f.append(k, v)); return f; }, arrayBuffer: () => new Response(body).arrayBuffer() }, { ...env, DEV_LOGIN: user });
};
const web = window.fetch.bind(window);
window.fetch = async (path, init) => { const res = await call(as, path, init); if ((init?.method ?? 'GET') !== 'GET') keep(); return res; };
// A link to a file has no address to open here: take it from the server in this page.
document.addEventListener('click', async (e) => {
  const a = e.target.closest?.('a[href^="/api/file/"]');
  if (!a) return;
  e.preventDefault();
  const res = await call(as, a.getAttribute('href'));
  if (res.ok) window.open(URL.createObjectURL(new Blob([await res.arrayBuffer()], { type: 'application/pdf' })), '_blank');
});
// A signing link has no address to open here either, and no email leaves a demo: the button that would open the email shows the signer's page instead, over this one.
const signer = async (path, init) => {
  let res = await call(as, path, init);
  if (init) keep();
  if (res.status === 303) res = await call(as, path = res.headers.get('Location'));
  let page = await res.text();
  for (const [tag, file] of page.matchAll(/<link rel="stylesheet" href="(\/s\/[\w.]+)">/g)) page = page.replace(tag, () => `<style>${css[file]}</style>`);
  page = page.replaceAll('"/s/mark.svg"', '"theme/mark.svg"').replace(/<script src="\/s\/sign\.js" defer><\/script>/, () => `<script>addEventListener('DOMContentLoaded', () => { ${css.js} });</script>`);
  let box = document.querySelector('#demo-signer');
  if (!box) {
    box = document.body.appendChild(Object.assign(document.createElement('div'), { id: 'demo-signer', innerHTML: '<p>Demo: this is what the signer sees when they open their link. No email was sent. <button type="button">Back to the hub</button></p><iframe title="The signer\'s page"></iframe>' }));
    box.style.cssText = 'position:fixed;inset:0;z-index:1000;background:#fff;display:flex;flex-direction:column';
    box.firstChild.style.cssText = 'margin:0;max-width:none;padding:8px 16px;background:#1f3d33;color:#fff;font:14px system-ui';
    box.querySelector('button').style.cssText = 'margin-left:12px;color:#1f3d33;background:#fff';
    box.lastChild.style.cssText = 'flex:1;border:0;width:100%';
    box.querySelector('button').onclick = () => { box.remove(); location.reload(); };
  }
  const frame = box.lastChild;
  frame.onload = () => {
    const doc = frame.contentDocument;
    doc.addEventListener('submit', (e) => { e.preventDefault(); signer(path, { method: 'POST', body: new URLSearchParams(new FormData(e.target)).toString(), headers: { 'Content-Type': 'application/x-www-form-urlencoded' } }); });
    doc.addEventListener('click', (e) => { const a = e.target.closest?.('a[href^="/s/"]'); if (a) { e.preventDefault(); signer(a.getAttribute('href')); } });
  };
  frame.srcdoc = page;
};
const css = {};
document.addEventListener('click', async (e) => {
  const a = e.target.closest?.('a[href^="https://mail.google.com/"]');
  const path = a && new URL(a.href).searchParams.get('body')?.match(/http:\/\/localhost(\/s\/[\w-]+)/)?.[1];
  if (!path) return;
  e.preventDefault();
  css['/s/theme.css'] ??= (await (await web('theme/theme.css')).text()).replaceAll('url(fonts/', 'url(theme/fonts/');
  css['/s/base.css'] ??= await (await web('core/base.css')).text();
  css['/s/sign.css'] ??= await (await call(as, '/s/sign.css')).text();
  css.js ??= await (await call(as, '/s/sign.js')).text();
  document.querySelector('dialog[open]')?.close();
  signer(path);
});
// The first visit reads the invented billing system with the real connector, as the live hub does every day.
if (isNew && options.modules.includes('financials')) {
  for (let more = true; more;) ({ more } = await (await call('owner@demo.test', '/api/sync', { method: 'POST', body: '{"name":"alegra"}' })).json());
  keep();
}

const who = document.querySelector('#as');
who.value = as;
who.addEventListener('change', () => { store.set(`${KEY}-as`, who.value); location.hash = ''; location.reload(); });
document.querySelector('#again').addEventListener('click', () => { store.set(KEY, null); location.reload(); });
if (as === 'stranger') {
  document.querySelector('#nav').remove();
  document.querySelector('#main').innerHTML = '<div class="panel door"><h2>Sign in</h2><p>Enter your email and we send you a code.</p><label for="e">Email</label><input id="e" disabled placeholder="name@company.com"><p class="muted">This is all the public sees. Cloudflare shows its own version of this screen before any part of the hub loads. An email that is not on the list never gets a code, and no name, page or number is sent.</p></div>';
} else await import('./app.js');
