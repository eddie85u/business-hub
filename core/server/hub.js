// The whole server: login, reading, writing, module routes and the sync. One hub = createHub(config).
import { createRemoteJWKSet, jwtVerify } from 'jose';
import base from './base.js';
import { Refused, context, registry } from './records.js';
import { validate } from './fields.js';
import { SYSTEM, ready, receive, step } from './sync.js';

const SECURITY = {
  'Content-Security-Policy': "default-src 'self'; img-src 'self' data:; frame-ancestors 'none'; base-uri 'none'; form-action 'self'",
  'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'no-referrer', 'X-Frame-Options': 'DENY',
  'Strict-Transport-Security': 'max-age=31536000', 'X-Robots-Tag': 'noindex', 'Cache-Control': 'private, no-store',
};
const json = (body, status = 200) => Response.json(body, { status, headers: SECURITY });

const keys = new Map();
// Who is calling? Cloudflare Access signs every request; we check the signature ourselves as well.
async function signedInEmail(request, env) {
  const { hostname } = new URL(request.url);
  // Local testing only: needs the .dev.vars flag AND a local address.
  if (env.DEV_LOGIN && ['localhost', '127.0.0.1'].includes(hostname)) {
    return decodeURIComponent(/(?:^|; )dev_user=([^;]+)/.exec(request.headers.get('Cookie') ?? '')?.[1] ?? env.DEV_LOGIN);
  }
  if (!env.ACCESS_TEAM_DOMAIN || !env.ACCESS_AUD) throw new Refused(503, 'Login is not set up yet');
  const token = request.headers.get('Cf-Access-Jwt-Assertion');
  if (!token) throw new Refused(401, 'Please sign in');
  const issuer = `https://${env.ACCESS_TEAM_DOMAIN}`;
  if (!keys.has(issuer)) keys.set(issuer, createRemoteJWKSet(new URL(`${issuer}/cdn-cgi/access/certs`)));
  try {
    const { payload } = await jwtVerify(token, keys.get(issuer), { issuer, audience: env.ACCESS_AUD, algorithms: ['RS256'] });
    if (typeof payload.email !== 'string') throw new Error('no email');
    return payload.email;
  } catch { throw new Refused(401, 'Please sign in again'); }
}
async function currentUser(request, env) {
  const email = await signedInEmail(request, env);
  const user = await env.DB.prepare('SELECT id, email, name, role, person_id FROM users WHERE email = ? AND active = 1').bind(email).first();
  if (!user) throw new Refused(403, 'This email has no access. Ask an owner to add it');
  return user;
}

/* modules, connectors: the ones this business turned on. others: the ones it left out, as { title, adds }, to suggest them.
   settings: this business's own starting values. documents: its templates, already read (modules/documents/rules.js). */
export function createHub({ modules, connectors = [], others = [], settings = {}, documents = [] }) {
  for (const m of modules) for (const n of m.needs ?? []) if (!modules.some((x) => x.name === n)) throw new Error(`The ${m.name} module needs the ${n} module`);
  const reg = registry([base, ...modules]);
  reg.documents = documents;
  // Setting: [key, type, label, { default, ... }].
  reg.settings = [...modules, ...connectors].flatMap((m) => m.settings ?? []).map(([key, type, label, o]) => [key, type, label, { ...o, default: settings[key] ?? o.default }]);
  const ownersOnly = (ctx) => { if (ctx.user.role !== 'owner') throw new Refused(403, 'Owners only'); };

  async function everything(ctx) {
    const { user, env, db } = ctx;
    const meta = {};
    const data = {};
    for (const [name, def] of Object.entries(reg.entities)) {
      if (!ctx.canRead(name)) continue;
      meta[name] = { one: def.one, write: ctx.canWrite(name), fields: ctx.fieldsOf(name).filter((f) => !f[3]?.auto) };
      data[name] = await ctx.read(name);
    }
    const out = { currency: (await ctx.settings()).currency ?? 'USD', user: { name: user.name, role: user.role, person_id: user.person_id }, meta, data, local: Boolean(env.DEV_LOGIN) };
    for (const m of modules) Object.assign(out, m.gives?.(ctx));
    if (user.role === 'owner') {
      const runs = (await db.prepare('SELECT * FROM connections').all()).results;
      const held = (await db.prepare('SELECT source, kind, external_id, reason FROM held LIMIT 200').all()).results;
      const links = connectors.map((c) => {
        const r = runs.find((x) => x.name === c.name);
        return { name: c.name, title: c.title, gives: c.gives, howto: c.howto, secrets: c.secrets, ready: ready(c, env), running: Boolean(r?.state), finished_at: r?.finished_at ?? null, message: r?.message ?? null, saved: r?.saved ?? 0 };
      });
      Object.assign(out, { settings: await ctx.settings(), settingFields: reg.settings, others, held, connectors: links });
    }
    return out;
  }
  async function saveSettings(ctx, body) {
    ownersOnly(ctx);
    const before = await ctx.settings();
    const { row, error } = validate(reg.settings, { ...before, ...body });
    if (error) throw new Refused(400, error);
    await ctx.db.batch(Object.entries(row).map(([k, v]) => ctx.db.prepare('INSERT INTO settings (key, value) VALUES (?1, ?2) ON CONFLICT (key) DO UPDATE SET value = ?2').bind(k, String(v ?? ''))));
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
  const routes = { 'GET all': everything, 'PUT settings': saveSettings, 'POST sync': syncNow, 'POST import': importRows, ...Object.assign({}, ...modules.map((m) => m.routes)) };

  async function api(request, env, url) {
    const ctx = context(reg, env, await currentUser(request, env));
    const { method } = request;
    let body = null;
    if (method !== 'GET') {
      // Blocks other websites from using someone's login.
      if (request.headers.get('Origin') !== url.origin) throw new Refused(403, 'Wrong origin');
      if (!request.headers.get('Content-Type')?.startsWith('application/json')) throw new Refused(415, 'JSON only');
      try { body = await request.json(); } catch { throw new Refused(400, 'Bad request'); }
    }
    const [head, second, third, ...more] = url.pathname.split('/').slice(2);
    const isId = (v) => /^[1-9]\d{0,14}$/.test(v);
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

  return {
    async fetch(request, env) {
      const url = new URL(request.url);
      const isApi = url.pathname.startsWith('/api/');
      try {
        if (isApi) return json(await api(request, env, url));
        await currentUser(request, env);
        const file = await env.ASSETS.fetch(request);
        const res = new Response(file.body, file);
        for (const [k, v] of Object.entries(SECURITY)) res.headers.set(k, v);
        return res;
      } catch (e) {
        if (e instanceof Refused) return isApi ? json({ error: e.message }, e.status) : new Response(e.message, { status: e.status, headers: SECURITY });
        if (/UNIQUE/i.test(String(e))) return json({ error: 'That is already recorded' }, 409);
        console.error('hub error', url.pathname, String(e?.message ?? e).slice(0, 200));
        return json({ error: 'Something went wrong on our side' }, 500);
      }
    },
    // Every ten minutes: carry on a sync that is half way, or start one when the last finished over 20 hours ago.
    async scheduled(_event, env) {
      const ctx = context(reg, env, SYSTEM);
      for (const c of connectors.filter((x) => ready(x, env))) {
        const r = await env.DB.prepare('SELECT state, finished_at FROM connections WHERE name = ?').bind(c.name).first();
        if (!r?.state && r?.finished_at && Date.now() - Date.parse(r.finished_at) < 20 * 3600000) continue;
        for (let i = 0; i < 3; i += 1) if (!(await step(ctx, c)).more) break;
      }
    },
  };
}
