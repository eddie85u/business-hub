// Signed papers of each client, as PDFs in a private bucket (R2, binding FILES). There is no public address:
// the only way to a file is GET /api/file/<id>, which checks the login, writes who opened it and then reads the bucket.
import { needed, pick, validate } from '../../core/server/fields.js';
import { KINDS, MAX, canShow, isPdf } from './rules.js';

const ownersOnly = (ctx) => { if (ctx.user.role !== 'owner') throw new ctx.Refused(403, 'Owners only'); };
const bucket = (ctx) => { if (!ctx.env.FILES) throw new ctx.Refused(503, 'File storage is not turned on yet'); return ctx.env.FILES; };
const find = (ctx, id) => ctx.db.prepare('SELECT * FROM files WHERE id = ?').bind(id ?? 0).first();
const hex = (buffer) => [...new Uint8Array(buffer)].map((b) => b.toString(16).padStart(2, '0')).join('');

// The PDF is the body; what it is comes in a header (core/server/hub.js, `takes`).
async function add(ctx, { bytes, about }) {
  ownersOnly(ctx);
  const store = bucket(ctx);
  const { row, error } = validate(FIELDS.filter(([k]) => !['state', 'shown'].includes(k)), about);
  if (error) throw new ctx.Refused(400, error);
  if (!isPdf(bytes)) throw new ctx.Refused(400, 'That file is not a PDF');
  if (row.signed_on > ctx.today) throw new ctx.Refused(400, 'The day it was signed is still to come');
  if (!(await ctx.read('clients', row.client_id)).length) throw new ctx.Refused(400, 'That client no longer exists');
  const old = about.replaces === undefined ? null : await find(ctx, about.replaces);
  if (about.replaces !== undefined && (old?.client_id !== row.client_id || old.state !== 'in use')) throw new ctx.Refused(409, 'The one it replaces is no longer in use');
  const sha256 = hex(await crypto.subtle.digest('SHA-256', bytes));
  const same = await ctx.db.prepare('SELECT title FROM files WHERE client_id = ?1 AND sha256 = ?2').bind(row.client_id, sha256).first();
  if (same) throw new ctx.Refused(409, `That same file is already here: ${same.title}`);
  Object.assign(row, { file_key: `files/${crypto.randomUUID()}.pdf`, size: bytes.byteLength, sha256, added_on: ctx.today, added_by: ctx.user.name });
  await store.put(row.file_key, bytes, { httpMetadata: { contentType: 'application/pdf' } });
  let id;
  // All or nothing: if any step fails, or someone else replaced the same one meanwhile, the new one leaves no trace.
  try {
    ({ id } = await ctx.insert('files', row));
    if (old && !(await ctx.db.prepare("UPDATE files SET state = 'old', shown = 'no' WHERE id = ? AND state = 'in use' RETURNING id").bind(old.id).first())) throw new ctx.Refused(409, 'The one it replaces is no longer in use');
  } catch (e) {
    if (id) await ctx.db.prepare('DELETE FROM files WHERE id = ?').bind(id).run().catch(() => {});
    await store.delete(row.file_key).catch(() => {});
    throw e;
  }
  if (old) {
    await ctx.audit('change', 'files', old.id, { state: old.state, shown: old.shown }, { state: 'old', shown: 'no', replaced_by: id });
  }
  await ctx.audit('add', 'files', id, null, row);
  return { id };
}

async function open(ctx, _body, id) {
  ownersOnly(ctx);
  const f = await find(ctx, id);
  if (!f) throw new ctx.Refused(404, 'Not found');
  return serve(ctx, f);
}
// Whoever calls this has already checked that this person may read this file.
async function serve(ctx, f) {
  const file = await bucket(ctx).get(f.file_key);
  if (!file) throw new ctx.Refused(404, 'The file is missing from the storage');
  await ctx.audit('open', 'files', f.id, null, null);
  const name = f.title.normalize('NFD').replace(/[^\w .-]+/g, '').trim().slice(0, 80) || 'file';
  // sandbox: even a file with something hidden inside can run nothing in the hub's name. Chrome still shows the PDF (checked 2026-12-16).
  return new Response(file.body, { headers: { 'Content-Security-Policy': "default-src 'none'; frame-ancestors 'none'; sandbox", 'Content-Type': 'application/pdf', 'Content-Length': String(f.size), 'Content-Disposition': `inline; filename="${name}.pdf"` } });
}

const FIELDS = [
  ['client_id', 'ref', 'Client', { ref: 'clients', required: true }], ['kind', 'pick', 'What it is', pick(...KINDS)],
  ['title', 'text', 'Name', needed], ['signed_on', 'date', 'Signed on (the last signature)'],
  ['state', 'pick', 'State', pick('in use', 'old')], ['shown', 'pick', 'Show it to the client (in the client dashboard)', pick('no', 'yes')],
  ['size', 'int', 'Size', { auto: true }], ['added_on', 'date', 'Added', { auto: true }], ['added_by', 'text', 'Added by', { auto: true }]];

export default {
  name: 'files',
  title: 'Signed files',
  adds: 'The signed agreements and NDAs of each client, kept privately in the hub, with a record of who opened them.',
  entities: { files: { one: 'File', read: ['owner'], write: ['owner'], fields: FIELDS } },
  async before(ctx, entity, row, before) {
    if (entity !== 'files') return;
    if (!before) throw new ctx.Refused(409, 'Add it with its PDF, on the page of its client');
    if (row) {
      if (row.shown === 'yes' && !canShow(row)) throw new ctx.Refused(400, row.kind === 'tax form' ? 'A tax form is never shown to a client' : 'An old paper is not shown to a client');
      // What one client could see is never open to another by changing the name on it.
      if (row.client_id !== before.client_id && row.shown === 'yes') throw new ctx.Refused(400, 'It moves to another client: set "Show it to the client" to no, save, and check it there first');
      return;
    }
    // Two steps on purpose: what is in use is put away first, and only then can it be deleted.
    if (before.state !== 'old') throw new ctx.Refused(409, 'Set it to old first. Deleting also deletes the PDF');
    const store = bucket(ctx);
    await store.delete((await find(ctx, before.id)).file_key);
  },
  gives: (ctx) => (ctx.user.role === 'owner' ? { storage: Boolean(ctx.env.FILES) } : {}),
  takes: { 'POST file': { type: 'application/pdf', max: MAX, roles: ['owner'] } },
  routes: { 'POST file': add, 'GET file': open },
  serve,
};
