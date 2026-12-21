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
const env = { FILES, DB: { prepare, batch }, FETCH: alegra({ today, modules: options.modules }), ALEGRA_EMAIL: 'demo', ALEGRA_TOKEN: 'demo' };
const call = async (user, path, { method = 'GET', body, headers: more } = {}) => {
  const origin = 'http://localhost';
  const headers = new Headers({ 'Content-Type': 'application/json', Origin: origin, Cookie: `dev_user=${user}`, ...more });
  return worker.fetch({ url: origin + path, method, headers, json: async () => JSON.parse(body), arrayBuffer: () => new Response(body).arrayBuffer() }, { ...env, DEV_LOGIN: user });
};
window.fetch = async (path, init) => { const res = await call(as, path, init); if ((init?.method ?? 'GET') !== 'GET') keep(); return res; };
// A link to a file has no address to open here: take it from the server in this page.
document.addEventListener('click', async (e) => {
  const a = e.target.closest?.('a[href^="/api/file/"]');
  if (!a) return;
  e.preventDefault();
  const res = await call(as, a.getAttribute('href'));
  if (res.ok) window.open(URL.createObjectURL(new Blob([await res.arrayBuffer()], { type: 'application/pdf' })), '_blank');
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
