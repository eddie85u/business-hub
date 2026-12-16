/* Brings outside documents in, one page at a time, so a sync never outgrows a free Cloudflare plan.
   A connector only reads and translates (connectors/README.md). Modules decide where each kind is stored (their `receive`). */
import { same } from '../names.js';

export const SYSTEM = { name: 'Sync', email: 'sync', role: 'owner', person_id: null };

// One query for a whole page of rows. Same source and external id: the row is updated, so a sync can run twice.
// keep: columns people edit here; a later sync leaves them alone.
export async function upsert(db, table, source, rows, keep = []) {
  if (!rows.length) return;
  const names = Object.keys(rows[0]);
  const sets = names.filter((n) => n !== 'external_id' && !keep.includes(n)).map((n) => `${n} = excluded.${n}`);
  await db.prepare(`INSERT INTO ${table} (${names.join(', ')}, source) SELECT ${names.map((n) => `json_extract(value, '$.${n}')`).join(', ')}, ?2 FROM json_each(?1) WHERE true
    ON CONFLICT (source, external_id) DO ${sets.length ? `UPDATE SET ${sets.join(', ')}` : 'NOTHING'}`).bind(JSON.stringify(rows), source).run();
}

// Finds the client each document belongs to: by outside id, then by name, else it adds the client.
export async function matchClients(db, source, wanted) {
  const key = (c) => String(c.external_id ?? same(c.name));
  const list = [...new Map(wanted.filter((c) => c?.name).map((c) => [key(c), c.name]))];
  if (!list.length) return () => null;
  const load = async () => (await db.prepare('SELECT id, name, legal_name, billing_name, source, external_id FROM clients').all()).results;
  const find = (have, [ext, name]) => have.find((c) => c.source === source && c.external_id === ext) ?? have.find((c) => [c.billing_name, c.name, c.legal_name].some((x) => x && same(x) === same(name)));
  let have = await load();
  const missing = list.filter((x) => !find(have, x));
  if (missing.length) {
    await upsert(db, 'clients', source, missing.map(([external_id, name]) => ({ external_id, name, status: 'active' })), ['name', 'status']);
    have = await load();
  }
  const ids = new Map(list.map((x) => [x[0], find(have, x).id]));
  return (c) => (c?.name ? ids.get(key(c)) : null);
}

// Hands items to the modules that store them. What they cannot place is held with its reason and tried again later.
export async function receive(ctx, source, items) {
  let saved = 0;
  for (const [kind, list] of Object.entries(items)) {
    const m = list.length && ctx.reg.modules.find((x) => x.receive?.[kind]);
    if (!m) continue;
    const held = await m.receive[kind](ctx, source, list); // [{ reason, item }]
    saved += list.length - held.length;
    await ctx.db.prepare('DELETE FROM held WHERE source = ?1 AND kind = ?2 AND external_id IN (SELECT value FROM json_each(?3))').bind(source, kind, JSON.stringify(list.map((x) => x.external_id))).run();
    if (held.length) await ctx.db.prepare("INSERT OR REPLACE INTO held (source, kind, external_id, reason, item) SELECT ?1, ?2, json_extract(value, '$.item.external_id'), json_extract(value, '$.reason'), json_extract(value, '$.item') FROM json_each(?3)").bind(source, kind, JSON.stringify(held)).run();
  }
  return saved;
}
export async function retryHeld(ctx) {
  // Payments last: they point at the invoices and costs before them.
  const { results } = await ctx.db.prepare("SELECT source, kind, item FROM held ORDER BY kind = 'payments', kind LIMIT 500").all();
  const groups = new Map();
  for (const r of results) { const k = JSON.stringify([r.source, r.kind]); groups.set(k, [...(groups.get(k) ?? []), JSON.parse(r.item)]); }
  for (const [k, list] of groups) { const [source, kind] = JSON.parse(k); await receive(ctx, source, { [kind]: list }); }
}

// Reads the next page of one connector. Returns { more, message }.
export async function step(ctx, connector) {
  const { db, env, today } = ctx;
  const { name, steps } = connector;
  const settings = await ctx.settings();
  const now = new Date().toISOString();
  const row = await db.prepare('SELECT state FROM connections WHERE name = ?').bind(name).first();
  let state = row?.state ? JSON.parse(row.state) : null;
  if (!state) {
    state = { at: 0, start: 0, since: settings[`${name}_from`] || `${Number(today.slice(0, 4)) - 1}-${today.slice(5, 7)}-01` };
    await db.prepare('INSERT INTO connections (name, started_at, saved) VALUES (?1, ?2, 0) ON CONFLICT (name) DO UPDATE SET started_at = ?2, saved = 0').bind(name, now).run();
  }
  try {
    const { items, next } = await connector.page({ step: steps[state.at], start: state.start, since: state.since, today, env, settings, fetch: env.FETCH ?? ((...a) => fetch(...a)) });
    const saved = await receive(ctx, name, items);
    if (next === null) Object.assign(state, { at: state.at + 1, start: 0 }); else state.start = next;
    const more = state.at < steps.length;
    const message = more ? `Reading ${steps[state.at]}` : 'Up to date';
    await db.prepare('UPDATE connections SET state = ?, message = ?, saved = saved + ?, finished_at = COALESCE(?, finished_at) WHERE name = ?').bind(more ? JSON.stringify(state) : null, message, saved, more ? null : now, name).run();
    if (!more) await ctx.audit('sync', name, null, null, { finished: now });
    return { more, message };
  } catch (e) {
    // Only our own wording is stored: an outside error could carry private data or a key.
    const message = e.friendly ?? 'It could not be read. We try again on the next sync';
    await db.prepare('UPDATE connections SET message = ?, state = ? WHERE name = ?').bind(message, JSON.stringify(state), name).run();
    console.error('sync', name, steps[state.at], e.friendly ?? e?.name);
    return { more: false, message };
  }
}
export const ready = (connector, env) => connector.secrets.every((s) => env[s]);
