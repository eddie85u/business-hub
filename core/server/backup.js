// A copy of the whole database once a week, in its own private bucket (binding BACKUPS). D1 itself goes back only 7 days
// on the free plan; this keeps KEEP weeks. No bucket bound, no backup: a hub that does not want one adds nothing.
// Cheap on purpose: one look a run (does this week's copy exist?), and when it does not, two database calls and a few to the bucket.
export const KEEP = 12;
const PREFIX = 'backups/';

// The ISO week, so every run of the same week finds the same name: backups/2026-W51.json
export function weekKey(now = new Date()) {
  const d = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
  const day = d.getUTCDay() || 7;
  d.setUTCDate(d.getUTCDate() + 4 - day);
  const start = Date.UTC(d.getUTCFullYear(), 0, 1);
  const week = Math.ceil(((d - start) / 86400000 + 1) / 7);
  return `${PREFIX}${d.getUTCFullYear()}-W${String(week).padStart(2, '0')}.json`;
}

// Returns true when it made a copy this run, so the caller leaves the rest of its work for the next run.
export async function weeklyBackup(env, now = new Date()) {
  const store = env.BACKUPS;
  if (!store) return false;
  const key = weekKey(now);
  if (await store.head(key)) return false;
  const { results } = await env.DB.prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' AND name NOT LIKE '_cf_%' AND name <> 'd1_migrations' ORDER BY name").all();
  const names = results.map((r) => r.name);
  const read = names.length ? await env.DB.batch(names.map((n) => env.DB.prepare(`SELECT * FROM "${n.replaceAll('"', '""')}"`))) : [];
  const tables = Object.fromEntries(names.map((n, i) => [n, read[i]?.results ?? []]));
  const body = JSON.stringify({ made_at: now.toISOString(), tables });
  await store.put(key, body, { httpMetadata: { contentType: 'application/json' }, customMetadata: { tables: String(names.length) } });
  // Only the newest KEEP copies stay. The names sort by date.
  const listed = await store.list({ prefix: PREFIX });
  const old = listed.objects.map((o) => o.key).sort().slice(0, -KEEP);
  if (old.length) await store.delete(old);
  console.log('backup', key, names.length, 'tables', body.length, 'bytes');
  return true;
}
