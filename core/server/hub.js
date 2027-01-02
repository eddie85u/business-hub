// The whole server: login, reading, writing, module routes and the sync. One hub = createHub(config).
import { cleanView } from '../arrange.js';
import { dayIn } from '../dates.js';
import base from './base.js';
import { door } from './door.js';
import { WELCOME_CSS, welcome } from './welcome.js';
import { signedInEmail } from './login.js';
import { Refused, context, registry } from './records.js';
import { validate } from './fields.js';
import { SYSTEM, ready, receive, step } from './sync.js';
import { weeklyBackup } from './backup.js';

const SECURITY = {
  'Content-Security-Policy': "default-src 'self'; img-src 'self' data:; frame-ancestors 'none'; base-uri 'none'; form-action 'self'",
  'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'no-referrer', 'X-Frame-Options': 'DENY',
  'Strict-Transport-Security': 'max-age=31536000', 'X-Robots-Tag': 'noindex', 'Cache-Control': 'private, no-store',
};
// A route that gives a file returns a Response. It keeps its own type and gets the same protection as everything else.
const send = (out) => { if (!(out instanceof Response)) return json(out); for (const [k, v] of Object.entries(SECURITY)) if (!out.headers.has(k)) out.headers.set(k, v); return out; };
const json = (body, status = 200) => Response.json(body, { status, headers: SECURITY });
// One line for the owners' list of errors (Setup). It keeps the newest 300 and never fails the request it is written from.
const noteError = (env, source, place, email, message) => env.DB.batch([
  env.DB.prepare('INSERT INTO errors (at, source, place, email, message) VALUES (?1, ?2, ?3, ?4, ?5)').bind(new Date().toISOString(), source, place, email, message),
  env.DB.prepare('DELETE FROM errors WHERE id <= (SELECT max(id) FROM errors) - 300')]).catch(() => {});
// The size is counted while reading: a body sent without Content-Length passes a check of the header.
const MAX_BODY = 2 * 1048576;
async function readCapped(request, max) {
  const reader = request.body?.getReader();
  const parts = [];
  let size = 0;
  for (;reader;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > max) { await reader.cancel(); return null; }
    parts.push(value);
  }
  return new TextDecoder().decode(await new Blob(parts).arrayBuffer());
}
// "name" or "name; .example.com": the cookie the website reads, on the whole domain, for about 13 months.
const siteCookie = ({ site_cookie: c }) => { const [name, domain] = String(c).split(';').map((x) => x.trim()); return `${name}=1; Path=/; Max-Age=34128000; Secure; SameSite=Lax${domain ? `; Domain=${domain}` : ''}`; };

// Someone outside the business (a client) is not in users: a module says who they are and which addresses they have (`guest`).
async function currentUser(request, env, guests, zone) {
  const email = await signedInEmail(request, env);
  const user = await env.DB.prepare('SELECT id, email, name, role, person_id, keeps_time, active FROM users WHERE email = ?').bind(email).first();
  // A login that was switched off stays off: it is never looked for among the guests.
  if (!user) for (const g of guests) { const found = await g.find(env.DB, email, dayIn(zone)); if (found) return { ...found, email, guest: g.routes, files: g.files }; }
  if (!user?.active) {
    let state = user ? 'off' : 'none';
    if (!user) for (const g of guests) state = (await g.why?.(env.DB, email)) ?? state;
    throw Object.assign(new Refused(403, 'This email has no access. Ask an owner to add it'), { state, email });
  }
  return user;
}

/* modules, connectors: the ones this business turned on. others: the ones it left out, as { title, adds }, to suggest them.
   settings: this business's own starting values. documents: its templates, already read (modules/documents/rules.js). */
export function createHub({ modules, connectors = [], others = [], settings = {}, documents = [], build = '' }) {
  for (const m of modules) for (const n of m.needs ?? []) if (!modules.some((x) => x.name === n)) throw new Error(`The ${m.name} module needs the ${n} module`);
  const reg = registry([base, ...modules]);
  reg.documents = documents;
  reg.config = settings; // what hub.config.js says, as written: for what is not a setting someone changes in Setup
  // Setting: [key, type, label, { default, ... }].
  reg.settings = [...modules, ...connectors].flatMap((m) => m.settings ?? []).map(([key, type, label, o]) => [key, type, label, { ...o, default: settings[key] ?? o.default }]);
  const guests = modules.map((m) => m.guest).filter(Boolean);
  // open: an address with no login, for people outside (signing a document). { here(url, env, config), fetch(request, ctx, exec) }.
  // It answers everything at that address itself, so nothing of the hub is ever served there.
  const opens = modules.map((m) => m.open).filter(Boolean);
  const ownersOnly = (ctx) => { if (ctx.user.role !== 'owner') throw new Refused(403, 'Owners only'); };

  async function everything(ctx) {
    const { user, env, db } = ctx;
    const meta = {};
    const data = {};
    for (const [name, def] of Object.entries(reg.entities)) {
      if (!ctx.canRead(name)) continue;
      meta[name] = { one: def.one, write: ctx.canWrite(name), fields: ctx.fieldsOf(name).filter((f) => !f[3]?.auto) };
      data[name] = def.later || def.small ? [] : await ctx.read(name); // later: its own page asks for it
    }
    Object.assign(data, await ctx.readSmall(Object.keys(data).filter((name) => reg.entities[name].small)));
    const settings = await ctx.settings();
    const out = { currency: settings.currency ?? 'USD', user: { name: user.name, role: user.role, person_id: user.person_id, keeps_time: user.keeps_time !== 0 }, meta, data, local: Boolean(env.DEV_LOGIN) };
    const saved = await db.prepare('SELECT view FROM prefs WHERE email = ?').bind(user.email).first();
    out.prefs = saved ? JSON.parse(saved.view) : { tabs: { order: [], hide: [] }, blocks: {} };
    for (const m of modules) Object.assign(out, await m.gives?.(ctx));
    if (user.role === 'owner') {
      const runs = (await db.prepare('SELECT * FROM connections').all()).results;
      const held = (await db.prepare('SELECT source, kind, external_id, reason FROM held LIMIT 200').all()).results;
      const links = connectors.map((c) => {
        const r = runs.find((x) => x.name === c.name);
        return { name: c.name, title: c.title, gives: c.gives, howto: c.howto, secrets: c.secrets, ready: ready(c, env), running: Boolean(r?.state), finished_at: r?.finished_at ?? null, message: r?.message ?? null, saved: r?.saved ?? 0 };
      });
      const errors = (await db.prepare('SELECT at, source, place, email, message FROM errors ORDER BY id DESC LIMIT 40').all()).results;
      Object.assign(out, { settings, settingFields: reg.settings, others, held, connectors: links, errors });
    }
    return out;
  }
  // Each person's own order of tabs and blocks. Everyone may save theirs, and only theirs.
  async function savePrefs(ctx, body) {
    const view = cleanView(body);
    if (!view) throw new Refused(400, 'That order is not valid');
    await ctx.db.prepare('INSERT INTO prefs (email, view) VALUES (?1, ?2) ON CONFLICT (email) DO UPDATE SET view = ?2').bind(ctx.user.email, JSON.stringify(view)).run();
    return { ok: true };
  }
  // A page that broke on someone's screen says so, so the owners hear of it. Twenty an hour for each person, then it stays quiet.
  async function clientError(ctx, body) {
    const text = (v, max) => (typeof v === 'string' ? v.slice(0, max) : '');
    const message = text(body.message, 300);
    if (!message) throw new Refused(400, 'Bad request');
    const { n } = await ctx.db.prepare("SELECT count(*) AS n FROM errors WHERE source = 'page' AND email = ?1 AND at > ?2").bind(ctx.user.email, new Date(Date.now() - 3600000).toISOString()).first();
    if (n < 20) await noteError(ctx.env, 'page', text(body.place, 120), ctx.user.email, message);
    return { ok: true };
  }
  async function saveSettings(ctx, body) {
    ownersOnly(ctx);
    const before = await ctx.settings();
    const { row, error } = validate(reg.settings, { ...before, ...body });
    if (error) throw new Refused(400, error);
    await ctx.db.batch(Object.entries(row).map(([k, v]) => ctx.db.prepare('INSERT INTO settings (key, value) VALUES (?1, ?2) ON CONFLICT (key) DO UPDATE SET value = ?2').bind(k, String(v ?? ''))));
    ctx.settings.forget();
    await ctx.audit('change', 'settings', null, before, row);
    return { ok: true };
  }
  async function syncNow(ctx, body) {
    ownersOnly(ctx);
    const c = connectors.find((x) => x.name === body?.name);
    if (!c) throw new Refused(404, 'Not found');
    if (!ready(c, ctx.env)) throw new Refused(409, `${c.title} has no key yet`);
    return step(ctx, c);
  }
  // Rows from a file, already translated by the page (connectors/csv.js) to the same shape a connector gives.
  async function importRows(ctx, body) {
    ownersOnly(ctx);
    const { kind, items } = body ?? {};
    if (!reg.modules.some((m) => m.receive && Object.hasOwn(m.receive, kind ?? '')) || !Array.isArray(items) || !items.length || items.length > 500) throw new Refused(400, 'Send between 1 and 500 rows');
    if (!items.every((x) => x && typeof x.external_id === 'string' && x.external_id.length < 300 && JSON.stringify(x).length < 4000)) throw new Refused(400, 'Some rows are not valid');
    const saved = await receive(ctx, 'csv', { [kind]: items });
    await ctx.audit('import', kind, null, null, { rows: items.length, saved });
    return { saved, held: items.length - saved };
  }
  const routes = { 'GET all': everything, 'PUT settings': saveSettings, 'PUT prefs': savePrefs, 'POST sync': syncNow, 'POST import': importRows, 'POST client-error': clientError, ...Object.assign({}, ...modules.map((m) => m.routes)) };
  // Routes that receive a file instead of JSON: { 'POST file': { type, max, roles } }. The file is the body; what it is comes as JSON in the header X-About.
  const takes = Object.assign({}, ...modules.map((m) => m.takes));
  async function fileOf(request, { type, max }) {
    if (request.headers.get('Content-Type') !== type) throw new Refused(415, `Only ${type.split('/')[1].toUpperCase()} files`);
    const tooBig = () => new Refused(413, `That file is too big: ${max / 1048576} MB at most`);
    if (Number(request.headers.get('Content-Length')) > max) throw tooBig();
    const bytes = await request.arrayBuffer();
    if (bytes.byteLength > max) throw tooBig();
    let about;
    try { about = JSON.parse(decodeURIComponent(request.headers.get('X-About') ?? '')); } catch { /* refused below */ }
    if (!about || typeof about !== 'object') throw new Refused(400, 'Bad request');
    return { bytes, about };
  }

  async function api(request, env, url) {
    const ctx = context(reg, env, await currentUser(request, env, guests, settings.timezone));
    const { method } = request;
    const [head, second, third, ...more] = url.pathname.split('/').slice(2);
    const isId = (v) => /^[1-9]\d{0,14}$/.test(v);
    // The wall: a guest reads the addresses its module gave, and nothing below this line ever runs for one.
    if (ctx.user.guest) {
      if (method === 'GET' && third === undefined && (second === undefined || isId(second)) && Object.hasOwn(ctx.user.guest, `GET ${head}`)) return ctx.user.guest[`GET ${head}`](ctx, null, second && Number(second));
      throw new Refused(404, 'Not found');
    }
    let body = null;
    if (method !== 'GET') {
      // Blocks other websites from using someone's login.
      if (request.headers.get('Origin') !== url.origin) throw new Refused(403, 'Wrong origin');
      const file = second === undefined && Object.hasOwn(takes, `${method} ${head}`) && takes[`${method} ${head}`];
      // Who may send it is checked before a single byte is read.
      if (file && !file.roles.includes(ctx.user.role)) throw new Refused(403, 'You cannot add files');
      if (file) body = await fileOf(request, file);
      else {
        if (!request.headers.get('Content-Type')?.startsWith('application/json')) throw new Refused(415, 'JSON only');
        const tooMuch = () => new Refused(413, 'That is too much to send at once');
        if (Number(request.headers.get('Content-Length')) > MAX_BODY) throw tooMuch();
        const sent = await readCapped(request, MAX_BODY);
        if (sent === null) throw tooMuch();
        try { body = JSON.parse(sent); } catch { throw new Refused(400, 'Bad request'); }
        // null, a list, a word and a number are JSON too. Only a plain object goes on.
        if (!body || typeof body !== 'object' || Array.isArray(body)) throw new Refused(400, 'Bad request');
      }
    }
    if (head === 'rows') {
      if (Object.hasOwn(reg.entities, second ?? '') && !more.length) {
        if (method === 'POST' && third === undefined) return ctx.save(second, null, body);
        if (method === 'PUT' && isId(third)) return ctx.save(second, Number(third), body);
        if (method === 'DELETE' && isId(third)) return ctx.remove(second, Number(third));
      }
    } else if (third === undefined && (second === undefined || isId(second)) && Object.hasOwn(routes, `${method} ${head}`)) {
      return routes[`${method} ${head}`](ctx, body, second && Number(second));
    }
    throw new Refused(404, 'Not found');
  }

  // Someone with nothing to open here gets a page that says why. Only its look comes with it: the colours, the letters and the mark.
  async function refusedPage(request, env, e) {
    const { pathname } = new URL(request.url);
    if (e.state && request.method === 'GET' && (pathname === '/core/base.css' || /^\/theme\/[\w./-]+$/.test(pathname))) {
      const file = await env.ASSETS.fetch(request);
      const res = new Response(file.body, file);
      for (const [k, v] of Object.entries(SECURITY)) res.headers.set(k, v);
      return res;
    }
    if (!e.state && e.status !== 401) return new Response(e.message, { status: e.status, headers: SECURITY });
    const s = e.state ? await context(reg, env, { role: 'none' }).settings() : {};
    return new Response(door({ state: e.state ?? 'login', email: e.email, name: s.portal_name || s.our_legal_name || '', contact: s.portal_contact, mail: s.portal_email }), { status: e.status, headers: { ...SECURITY, 'Content-Type': 'text/html; charset=utf-8' } });
  }

  // The public page and the few files it loads, before any login. Any other address under /welcome is not there.
  async function welcomePage(request, env, url) {
    const type = (t) => ({ ...SECURITY, 'Content-Type': t });
    if (url.pathname === '/welcome') {
      const s = await context(reg, env, { role: 'none' }).settings();
      return new Response(welcome({ name: s.portal_name || s.our_legal_name || '', mail: s.portal_email }), { headers: type('text/html; charset=utf-8') });
    }
    if (url.pathname === '/welcome/welcome.css') return new Response(WELCOME_CSS, { headers: type('text/css; charset=utf-8') });
    const file = /^\/welcome\/(theme\.css|mark\.svg|fonts\/[\w.-]+\.woff2)$/.exec(url.pathname)?.[1];
    if (!file) return new Response('Not found', { status: 404, headers: SECURITY });
    const got = await env.ASSETS.fetch(new Request(new URL(`/theme/${file}`, url)));
    const res = new Response(got.body, got);
    for (const [k, v] of Object.entries(SECURITY)) res.headers.set(k, v);
    return res;
  }

  return {
    async fetch(request, env, exec) {
      const url = new URL(request.url);
      const isApi = url.pathname.startsWith('/api/');
      // Every answer of the API says which build gave it, so an open page can tell that a newer one is out.
      const stamp = (res) => { if (build) res.headers.set('X-Hub-Build', build); return res; };
      try {
        for (const o of opens) if (o.here(url, env, settings)) return send(await o.fetch(request, context(reg, env, { role: 'none', email: 'outside', name: 'Outside' }), exec));
        if (request.method === 'GET' && (url.pathname === '/welcome' || url.pathname.startsWith('/welcome/'))) return await welcomePage(request, env, url);
        if (isApi) return stamp(send(await api(request, env, url)));
        const user = await currentUser(request, env, guests, settings.timezone);
        let ask = request;
        if (user.guest) {
          if (url.pathname === '/app.js') ask = new Request(new URL('/guest.js', url), request);
          else if (!/^\/(index\.html)?$|^\/(core|theme)\//.test(url.pathname) && !user.files.includes(url.pathname)) throw new Refused(404, 'Not found');
        }
        const file = await env.ASSETS.fetch(ask);
        // The page itself carries the hub's own name. Someone outside never reads it, not even for a second.
        const shell = user.guest && /^\/(index\.html)?$/.test(url.pathname);
        const res = new Response(shell ? (await file.text()).replace(/<title>.*?<\/title>/, '<title>Your account</title>').replace(/<h1>.*?<\/h1>/, '<h1></h1>') : file.body, file);
        if (shell) for (const k of ['Content-Length', 'ETag']) res.headers.delete(k);
        for (const [k, v] of Object.entries(SECURITY)) res.headers.set(k, v);
        // site_cookie: the business's own website may show "sign in" instead of its sales button to someone who signed in here.
        // One word, no ID, no name: set only on the page itself, for anyone who got past the login.
        if (settings.site_cookie && /^\/(index\.html)?$/.test(url.pathname)) res.headers.append('Set-Cookie', siteCookie(settings));
        return res;
      } catch (e) {
        if (e instanceof Refused) return isApi ? stamp(json({ error: e.message }, e.status)) : await refusedPage(request, env, e);
        if (/UNIQUE/i.test(String(e))) return stamp(json({ error: 'That is already recorded' }, 409));
        console.error('hub error', url.pathname, String(e?.message ?? e).slice(0, 200));
        await noteError(env, 'server', `${request.method} ${url.pathname}`.slice(0, 120), null, String(e?.message ?? e).slice(0, 300));
        return stamp(json({ error: 'Something went wrong on our side' }, 500));
      }
    },
    // Every ten minutes: carry on a sync that is half way, or start one when the last finished over 20 hours ago.
    // Once a week the first run makes the backup and stops there, so the two never share one run's limits.
    async scheduled(_event, env) {
      // A copy that fails is logged and the run goes on: the readings below must not stop because of it.
      if (await weeklyBackup(env).catch((e) => { console.error('backup', String(e?.message ?? e).slice(0, 200)); return false; })) return;
      const ctx = context(reg, env, SYSTEM);
      // A module with its own daily reading (files reads Drive): the first that reads takes this run.
      for (const m of modules) if (m.daily && (await m.daily(ctx))) return;
      for (const c of connectors.filter((x) => ready(x, env))) {
        const r = await env.DB.prepare('SELECT state, finished_at FROM connections WHERE name = ?').bind(c.name).first();
        // The first reading is started by an owner, who checks what is already typed by hand.
        if (!r) continue;
        if (!r.state && r.finished_at && Date.now() - Date.parse(r.finished_at) < 20 * 3600000) continue;
        for (let i = 0; i < 3; i += 1) if (!(await step(ctx, c)).more) break;
      }
    },
  };
}
