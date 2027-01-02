// Signed papers of each client. Two places they can live: Google Drive, when it is linked (drive.js: Drive is then the master
// copy, the hub reads it once a day and never writes to it), or a private bucket (R2, binding FILES) for papers added here.
// Either way the only way to a file is GET /api/file/<id>, which checks the login, writes who opened it and then reads it.
import { needed, pick, validate } from '../../core/server/fields.js';
import { isDrive, driveId, kindOf, linked, openPdf, readDrive } from './drive.js';
import { KINDS, MAX, canShow, isPdf } from './rules.js';

const ownersOnly = (ctx) => { if (ctx.user.role !== 'owner') throw new ctx.Refused(403, 'Owners only'); };
const bucket = (ctx) => { if (!ctx.env.FILES) throw new ctx.Refused(503, 'File storage is not turned on yet'); return ctx.env.FILES; };
const find = (ctx, id) => ctx.db.prepare('SELECT * FROM files WHERE id = ?').bind(id ?? 0).first();
const hex = (buffer) => [...new Uint8Array(buffer)].map((b) => b.toString(16).padStart(2, '0')).join('');

// The PDF is the body; what it is comes in a header (core/server/hub.js, `takes`).
async function add(ctx, { bytes, about }) {
  ownersOnly(ctx);
  if (await driveOn(ctx)) throw new ctx.Refused(409, "Drive is the master copy: put the PDF in the client's folder in Drive, then press Check Drive now");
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
  const file = isDrive(f) ? await openPdf(ctx.env, driveId(f)) : await bucket(ctx).get(f.file_key);
  if (!file) throw new ctx.Refused(404, isDrive(f) ? 'It is no longer in Drive, or the hub cannot open it. Press Check Drive now' : 'The file is missing from the storage');
  await ctx.audit('open', 'files', f.id, null, null);
  const name = f.title.normalize('NFD').replace(/[^\w .-]+/g, '').trim().slice(0, 80) || 'file';
  // sandbox: even a file with something hidden inside can run nothing in the hub's name. Chrome still shows the PDF (checked 2026-12-16).
  return new Response(file.body, { headers: { 'Content-Security-Policy': "default-src 'none'; frame-ancestors 'none'; sandbox", 'Content-Type': 'application/pdf', ...(isDrive(f) ? {} : { 'Content-Length': String(f.size) }), 'Content-Disposition': `inline; filename="${name}.pdf"` } });
}

// Drive: linked (the three secrets) and a folder set in Setup.
async function driveOn(ctx) { return linked(ctx.env) && Boolean((await ctx.settings()).drive_folder); }
const REPORT = 'drive_report';
async function lastReport(db) { const r = await db.prepare('SELECT value FROM settings WHERE key = ?').bind(REPORT).first(); return r ? JSON.parse(r.value) : null; }

// One reading of Drive. New PDFs become rows (owners only, not shown to the client), gone ones become old, the rest stay
// as owners left them. What cannot be a row (a Doc, a folder with no client) goes in the report the page shows.
async function checkDrive(ctx) {
  const at = new Date().toISOString();
  const { drive_folder: folder } = await ctx.settings();
  const clients = (await ctx.db.prepare('SELECT id, name FROM clients').all()).results;
  const had = new Map((await ctx.db.prepare("SELECT id, file_key, client_id, state, shown FROM files WHERE file_key LIKE 'drive:%'").all()).results.map((r) => [r.file_key, r]));
  let found;
  try { found = await readDrive(ctx.env, folder, clients); } catch (e) {
    console.error('drive', String(e?.message ?? e).slice(0, 200));
    const report = { ...(await lastReport(ctx.db)), at, error: e.friendly ?? 'Drive could not be read' };
    await ctx.db.prepare('INSERT OR REPLACE INTO settings (key, value) VALUES (?, ?)').bind(REPORT, JSON.stringify(report)).run();
    return report;
  }
  const db = ctx.db; const who = ctx.user.email; const today = at.slice(0, 10);
  const log = (action, id, before, after) => db.prepare('INSERT INTO audit (email, action, entity, row_id, before, after) VALUES (?, ?, ?, ?, ?, ?)').bind(who, action, 'files', id, before ? JSON.stringify(before) : null, after ? JSON.stringify(after) : null);
  const steps = []; let added = 0; let gone = 0;
  const keys = new Set();
  for (const f of found.files) {
    const key = `drive:${f.id}`; keys.add(key);
    const old = had.get(key);
    const title = f.name.replace(/\.pdf$/i, '').slice(0, 120);
    if (!old) {
      steps.push(db.prepare("INSERT INTO files (client_id, kind, title, signed_on, state, shown, file_key, size, sha256, added_on, added_by) VALUES (?, ?, ?, NULL, 'in use', 'no', ?, ?, ?, ?, 'Drive')")
        .bind(f.client_id, kindOf(f.name), title, key, f.size, `md5:${f.md5}`, today));
      steps.push(log('add', null, null, { file_key: key, title, from: 'Drive' }));
      added += 1;
    } else {
      // Moved to another client's folder: it stops being shown, so one client never opens another's paper. An owner shows it again.
      const moved = old.client_id !== f.client_id;
      steps.push(db.prepare(`UPDATE files SET client_id = ?, size = ?, sha256 = ?${moved ? ", shown = 'no'" : ''} WHERE id = ?`).bind(f.client_id, f.size, `md5:${f.md5}`, old.id));
      if (moved) steps.push(log('change', old.id, { client_id: old.client_id, shown: old.shown }, { client_id: f.client_id, shown: 'no', from: 'Drive: moved to another client' }));
      if (old.state !== 'in use') { steps.push(db.prepare("UPDATE files SET state = 'in use' WHERE id = ?").bind(old.id)); steps.push(log('change', old.id, { state: old.state }, { state: 'in use', from: 'Drive' })); }
    }
  }
  // A reading that left folders out proves nothing about what is gone.
  if (!found.skipped) for (const [key, old] of had) if (!keys.has(key) && old.state === 'in use') {
    steps.push(db.prepare("UPDATE files SET state = 'old', shown = 'no' WHERE id = ?").bind(old.id));
    steps.push(log('change', old.id, { state: old.state, shown: old.shown }, { state: 'old', shown: 'no', from: 'Drive: no longer there' }));
    gone += 1;
  }
  const report = { at, added, gone, notPdf: found.notPdf, strayFolders: found.strayFolders, looseFiles: found.looseFiles, missingFolder: found.missingFolder, skipped: found.skipped };
  steps.push(db.prepare('INSERT OR REPLACE INTO settings (key, value) VALUES (?, ?)').bind(REPORT, JSON.stringify(report)));
  await db.batch(steps);
  return report;
}
// The timed run: once a day, and only when Drive is on. True when it read, so the rest waits for the next run.
async function daily(ctx) {
  if (!(await driveOn(ctx))) return false;
  const last = await lastReport(ctx.db);
  if (last?.at && Date.now() - Date.parse(last.at) < 20 * 3600000) return false;
  await checkDrive(ctx);
  return true;
}
async function checkNow(ctx) {
  ownersOnly(ctx);
  if (!(await driveOn(ctx))) throw new ctx.Refused(409, linked(ctx.env) ? 'Set the Drive folder in Setup first' : 'Drive is not linked yet');
  return checkDrive(ctx);
}

const FIELDS = [
  ['client_id', 'ref', 'Client', { ref: 'clients', required: true }], ['kind', 'pick', 'What it is', pick(...KINDS)],
  ['title', 'text', 'Name', needed], ['signed_on', 'date', 'Signed on (the last signature)'],
  ['state', 'pick', 'State', pick('in use', 'old')], ['shown', 'pick', 'Show it to the client (in the client dashboard)', pick('no', 'yes')],
  ['size', 'int', 'Size', { auto: true }], ['added_on', 'date', 'Added', { auto: true }], ['added_by', 'text', 'Added by', { auto: true }]];
// added_by 'Drive' is how the page tells a paper from Drive: the key itself never leaves the server.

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
    // `before` holds only the fields people see, so the key is read here.
    const { file_key: key } = await find(ctx, before.id);
    if (isDrive({ file_key: key })) throw new ctx.Refused(409, 'It comes from Drive: delete or move it there, and the hub follows');
    if (before.state !== 'old') throw new ctx.Refused(409, 'Set it to old first. Deleting also deletes the PDF');
    await bucket(ctx).delete(key);
  },
  settings: [['drive_folder', 'text', 'Signed files: the Drive folder with one folder per client, named as in the hub (the ID at the end of its address)', { default: '' }]],
  gives: async (ctx) => (ctx.user.role === 'owner' ? { storage: Boolean(ctx.env.FILES), drive: (await driveOn(ctx)) ? { on: true, report: await lastReport(ctx.db) } : { on: false, linked: linked(ctx.env) } } : {}),
  daily,
  takes: { 'POST file': { type: 'application/pdf', max: MAX, roles: ['owner'] } },
  routes: { 'POST file': add, 'GET file': open, 'POST drive-check': checkNow },
  serve,
};
