import { DatabaseSync } from 'node:sqlite';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { SignJWT, exportJWK, generateKeyPair } from 'jose';
import { build } from '../build.mjs';

export const ALL = ['home', 'financials', 'crm', 'services', 'client-invoices', 'month-end', 'time', 'workload', 'reviews', 'documents', 'files', 'portal', 'hiring', 'guides', 'pending', 'ai'];
// Builds a hub with these modules, the way a real one is built, and loads its server and tables.
const made = new Map();
async function built(modules, settings) {
  const key = JSON.stringify([modules, settings]);
  if (!made.has(key)) {
    // Inside the repo, so the server finds jose.
    mkdirSync('dist/test', { recursive: true });
    const dir = mkdtempSync(join('dist/test', 'hub-'));
    process.on('exit', () => rmSync(dir, { recursive: true, force: true })); // each run cleans up what it built
    writeFileSync(join(dir, 'hub.config.js'), `export default ${JSON.stringify({ title: 'Test', modules, connectors: modules.includes('financials') ? ['alegra'] : [], settings })};`);
    await build(join(dir, 'hub.config.js'), dir);
    const tables = readdirSync(join(dir, 'migrations')).sort().map((f) => readFileSync(join(dir, 'migrations', f), 'utf8')).join('\n');
    made.set(key, { worker: (await import(pathToFileURL(join(dir, 'worker.js')))).default, ai: existsSync(join(dir, 'ai.js')) ? (await import(pathToFileURL(join(dir, 'ai.js')))).default : null, tables });
  }
  return made.get(key);
}

// Just enough of D1's interface over Node's own SQLite.
function makeDb(tables) {
  const sql = new DatabaseSync(':memory:');
  sql.exec(tables);
  const count = { queries: 0 };
  const prepare = (q, args = []) => ({
    q,
    bind: (...a) => prepare(q, a),
    all: async () => { count.queries += 1; return { results: sql.prepare(q).all(...args).map((r) => ({ ...r })) }; },
    first: async () => { count.queries += 1; const r = sql.prepare(q).get(...args); return r ? { ...r } : null; },
    run: async () => { count.queries += 1; return sql.prepare(q).run(...args); },
  });
  // Like D1: one call for the whole list, and a reading statement answers with its rows.
  const batch = async (list) => { const out = []; sql.exec('BEGIN'); try { for (const s of list) out.push(/^\s*SELECT/i.test(s.q) ? await s.all() : await s.run()); sql.exec('COMMIT'); } catch (e) { sql.exec('ROLLBACK'); throw e; } count.queries += 1 - list.length; return out; };
  return { prepare, batch, sql, count };
}

// Just enough of R2: what was put, by name.
export function makeBucket() {
  const kept = new Map();
  const bytes = (v) => (typeof v === 'string' ? new TextEncoder().encode(v) : new Uint8Array(v));
  return { kept, put: async (k, v) => { kept.set(k, bytes(v)); }, get: async (k) => (kept.has(k) ? { body: kept.get(k), text: async () => new TextDecoder().decode(kept.get(k)) } : null), head: async (k) => (kept.has(k) ? { key: k } : null),
    list: async ({ prefix = '' } = {}) => ({ objects: [...kept.keys()].filter((k) => k.startsWith(prefix)).map((key) => ({ key })) }), delete: async (k) => { for (const one of [k].flat()) kept.delete(one); } };
}

// Stand-in for Cloudflare Access: the hub fetches its public keys from here, as it does live.
const good = await generateKeyPair('RS256');
const bad = await generateKeyPair('RS256');
const jwk = { ...(await exportJWK(good.publicKey)), kid: 'k1', alg: 'RS256' };
globalThis.fetch = async (url) => {
  if (String(url) === 'https://team.test/cdn-cgi/access/certs') return Response.json({ keys: [jwk] });
  throw new Error(`unexpected request to ${url}`);
};
export const wrongKey = bad.privateKey;
export const token = (email, { aud = 'hub', key = good.privateKey, exp = '5m', iss = 'https://team.test' } = {}) => new SignJWT({ email })
  .setProtectedHeader({ alg: 'RS256', kid: 'k1' }).setIssuer(iss).setAudience(aud).setExpirationTime(exp).sign(key);

const ROWS = {
  core: `INSERT INTO people (id, name, notes) VALUES (1, 'Ana', 'private note'), (2, 'Beto', NULL);
    INSERT INTO users (email, name, role, person_id) VALUES ('owner@x.co','Owner','owner',NULL), ('lead@x.co','Lead','lead',NULL), ('ana@x.co','Ana','member',1), ('beto@x.co','Beto','member',2), ('lost@x.co','Lost','member',NULL), ('sol@x.co','Sol','assistant',NULL);
    INSERT INTO users (email, name, role, active) VALUES ('gone@x.co','Gone','owner',0);
    INSERT INTO clients (id, name, notes) VALUES (1, 'Acme', 'secret note'), (2, 'Birch', NULL);`,
  services: `INSERT INTO engagements (id, client_id, role, fee_cents, start_date) VALUES (1, 1, 'Clerk', 240000, '2026-11-23'), (2, 2, 'Controller', 620000, '2026-12-14');
    INSERT INTO assignments (id, engagement_id, person_id, start_date) VALUES (1, 1, 1, '2026-11-23'), (2, 2, 2, '2026-12-14');
    INSERT INTO pay_terms (id, person_id, amount_cents, start_date) VALUES (1, 1, 87654, '2026-11-23');`,
  reviews: `INSERT INTO reviews (id, client_id, kind, due_date) VALUES (1, 1, '30-day', '2026-12-23'), (2, 2, '30-day', '2027-01-13');
    INSERT INTO team_surveys (review_id, person_id, other) VALUES (2, 2, 'beto private');`,
  crm: "INSERT INTO deals (id, title, stage_id, position, cost_cents) VALUES (1, 'One', 1, 1, 54321), (2, 'Two', 1, 2, NULL), (3, 'Three', 2, 1, NULL);",
  hiring: "INSERT INTO candidates (id, name, role, email, stage_id, position, asks_cents, pay_cents, expected_start) VALUES (1, 'Cleo', 'Clerk', 'cleo@x.co', 5, 1, 45678, 43219, '2027-01-04'), (2, 'Dan', 'Clerk', NULL, 1, 1, NULL, NULL, NULL);",
  guides: "INSERT INTO guides (title, body) VALUES ('Process', 'guide private');",
  financials: "INSERT INTO costs (month, label, person_id, kind, amount_cents) VALUES ('2026-12', 'Ana pay', 1, 'direct cost', 98765);",
};
export async function hub({ modules = ALL, settings = {}, env: more = {}, rows = true } = {}) {
  const { worker, ai, tables } = await built(modules, settings);
  const db = makeDb(tables);
  if (rows) for (const m of ['core', ...modules]) if (ROWS[m]) db.sql.exec(ROWS[m]);
  const env = { DB: db, ACCESS_TEAM_DOMAIN: 'team.test', ACCESS_AUD: 'hub', ASSETS: { fetch: async () => new Response('page') }, FILES: makeBucket(), ...more };
  const call = async (email, method, path, body, { headers = {}, env: extra = {}, host = 'https://hub.test' } = {}) => {
    const h = { ...(email ? { 'Cf-Access-Jwt-Assertion': await token(email) } : {}), ...(method === 'GET' ? {} : { Origin: host, 'Content-Type': 'application/json' }), ...headers };
    const res = await worker.fetch(new Request(`${host}${path}`, { method, headers: h, body: method === 'GET' ? undefined : body instanceof Uint8Array ? body : JSON.stringify(body ?? {}) }), { ...env, ...extra });
    const text = await res.text();
    let data;
    try { data = JSON.parse(text); } catch { data = null; }
    return { status: res.status, text, data, headers: res.headers };
  };
  return { db, env, call, worker, ai, all: (q) => db.sql.prepare(q).all().map((r) => ({ ...r })) };
}
