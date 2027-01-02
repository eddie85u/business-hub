// Signing online. An owner sends a final document; each signer gets a private link, reads the paper and signs by typing their name.
// The other side signs first and writes its own blanks; then we sign the very same text. Every step is kept (schema/0210_signing.sql).
// The signing pages live at an address of their own (`sign_address` in hub.config.js), with no login: the link is the key.
import { access, base64, esc, h, login, look, print, send } from '../../core/server/mail.js';
import { paper } from './paper.js';
import { closeText, digest } from './rules.js';
import { dayIn } from '../../core/dates.js';
import { SIGN_CSS, SIGN_JS, donePage, notePage, signPage } from './sign-page.js';

const DAYS = 30;
const EMAIL = /^[^\s@,;<>]+@[^\s@,;<>]+\.[^\s@,;<>]+$/;
const TOKEN = /^[\w-]{43}$/;
const STATIC = { 'theme.css': 'theme/theme.css', 'mark.svg': 'theme/mark.svg', 'base.css': 'core/base.css' };
const KEEP_OPEN = 90;
const now = () => new Date().toISOString();
const later = () => new Date(Date.now() + DAYS * 864e5).toISOString();
const all = async (db, q, ...a) => (await db.prepare(q).bind(...a).all()).results;
const first = (db, q, ...a) => db.prepare(q).bind(...a).first();
const clip = (v, max = 200) => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, max) : '');
const note = (db, request_id, party_id, type, detail) => db.prepare('INSERT INTO sign_events (request_id, party_id, at, type, detail) VALUES (?, ?, ?, ?, ?)').bind(request_id, party_id, now(), type, detail ? JSON.stringify(detail) : null);
const hex = async (bytes) => [...new Uint8Array(await crypto.subtle.digest('SHA-256', bytes))].map((b) => b.toString(16).padStart(2, '0')).join('');
// A link nobody can guess. Only its SHA-256 is kept, so the database alone opens nothing.
const fresh = async () => { const token = base64(crypto.getRandomValues(new Uint8Array(32))).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, ''); return { token, hash: await digest(token) }; };
// Where people sign. SIGN_ADDRESS is for a local run, where it is the hub's own address and only /s/ belongs to signing.
export const address = (env, config) => String(env.SIGN_ADDRESS || config?.sign_address || '').replace(/\/+$/, '');
const usOf = (s) => ({ us: s.portal_name || s.our_legal_name || '', mail: s.portal_email || '' });
const fileName = (r) => `${r.title}${r.number ? ` ${r.number}` : ''} - signed.pdf`.replace(/[^\w .-]/g, '');

const requestOf = (db, document_id) => first(db, 'SELECT * FROM sign_requests WHERE document_id = ? ORDER BY id DESC LIMIT 1', document_id);
const partiesOf = (db, request_id) => all(db, 'SELECT * FROM sign_parties WHERE request_id = ? ORDER BY position', request_id);
// What the paper shows: our side first, as on the printed one.
const signersOf = (parties, me) => [...parties].sort((a, b) => (a.side === 'us' ? 0 : 1) - (b.side === 'us' ? 0 : 1)).map((p) => ({ name: p.party, me: p.id === me, by: p.side === 'us' ? [p.name, p.title].filter(Boolean).join(', ') : '', signed: p.signed_at ? { name: p.signed_name, title: p.signed_title, at: p.signed_at } : null }));
const certOf = (r, parties, keeper) => ({ title: r.title, number: r.number, sha256: r.sha256, sent_at: r.sent_at, sent_by: r.sent_by, done_at: r.done_at, keeper,
  parties: parties.map(({ party, name, email, invited_at, viewed_at, signed_at, signed_name, ip, agent }) => ({ party, name, email, invited_at, viewed_at, signed_at, signed_name, ip, agent })) });

// For the document's page in the hub: where the signing stands. Owners only, since it names people, emails and network addresses.
export async function standing(ctx, doc) {
  let r = await requestOf(ctx.db, doc.id);
  if (!r) return null;
  let parties = await partiesOf(ctx.db, r.id);
  // Everyone signed but the last step never ran (it failed once): whoever opens the page takes it.
  if (undone(r, parties)) { await finish(ctx, r.id).catch((e) => console.error('signing finish', String(e?.message ?? e).slice(0, 200))); r = await requestOf(ctx.db, doc.id); parties = await partiesOf(ctx.db, r.id); }
  const s = usOf(await ctx.settings());
  return { status: r.status, sent_by: r.sent_by, sent_at: r.sent_at, expires_at: r.expires_at, expired: r.status === 'open' && r.expires_at < now(), done_at: r.done_at, file: Boolean(r.pdf_key || ctx.env.BROWSER),
    text: r.final_text, signers: signersOf(parties), cert: r.sha256 ? certOf(r, parties, s.us) : null,
    parties: parties.map(({ position, side, party, name, email, invited_at, viewed_at, signed_at }) => ({ position, side, party, name, email, invited_at, viewed_at, signed_at })) };
}
const undone = (r, parties) => (r.status === 'open' && parties.length > 0 && parties.every((p) => p.signed_at)) || (r.status === 'signed' && !r.copies_at);
export const isOut = async (db, document_id) => (await requestOf(db, document_id))?.status === 'open';
export const wasSent = async (db, document_id) => Boolean(await requestOf(db, document_id));

// One letter from the address that sends our email. false: it did not go, and the page offers the link to copy.
async function post(env, mail) {
  const l = login(env);
  if (!l) return false;
  const http = env.FETCH ?? ((...a) => fetch(...a));
  try { const done = await send(http, await access(env, http), { from: l.from, ...mail }); if (!done.ok) console.error('signing mail', done.status ?? 'no answer'); return done.ok; } catch (e) { console.error('signing mail', e.message); return false; }
}
// A new link for whoever signs next, by email when the hub can send. An older link of theirs stops working.
async function invite(env, db, config, s, request_id) {
  const r = await first(db, "SELECT * FROM sign_requests WHERE id = ? AND status = 'open'", request_id);
  const p = r && await first(db, 'SELECT * FROM sign_parties WHERE request_id = ? AND signed_at IS NULL ORDER BY position LIMIT 1', request_id);
  if (!p) return null;
  const { token, hash } = await fresh();
  const link = `${address(env, config)}/s/${token}`;
  const until = later();
  await db.batch([db.prepare('UPDATE sign_parties SET token_hash = ?, invited_at = ? WHERE id = ?').bind(hash, now(), p.id), db.prepare('UPDATE sign_requests SET expires_at = ? WHERE id = ?').bind(until, r.id)]);
  const { us } = usOf(s);
  const letter = { to: p.email, subject: `Please sign: ${r.title}${r.number ? ` (${r.number})` : ''}`, body: [`Hello ${p.name.split(' ')[0]},`, '', `${us || 'We'} sent you "${r.title}" to sign online. It takes about two minutes.`, '', 'Read it and sign it here:', link, '',
    `This link is only for you, so please do not forward it. It works until ${new Date(until).toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric', timeZone: 'UTC' })}.`, 'Any question, just reply to this email.', '', r.sent_by, us].join('\n') };
  const mailed = await post(env, letter);
  await note(db, r.id, p.id, mailed ? 'link sent' : 'link made', { to: p.email }).run();
  return { link, mailed, to: p.email, name: p.name, subject: letter.subject, body: letter.body };
}

async function docOf(ctx, id) {
  if (ctx.user.role !== 'owner') throw new ctx.Refused(403, 'Owners only');
  const doc = await first(ctx.db, 'SELECT * FROM documents WHERE id = ?', id ?? 0);
  if (!doc) throw new ctx.Refused(404, 'Not found');
  return doc;
}
// What the page hears back. When the email did not go: the link once, and the letter for the person to send from their own Gmail (from: their address).
const told = (out, from) => ({ mailed: out.mailed, to: out.to, name: out.name, link: out.mailed ? null : out.link, ...(out.mailed ? {} : { subject: out.subject, body: out.body, from }) });
async function start(ctx, body, id) {
  const doc = await docOf(ctx, id);
  const config = ctx.reg.config;
  if (!address(ctx.env, config)) throw new ctx.Refused(409, 'This hub has no address for signing yet');
  if (doc.status !== 'final') throw new ctx.Refused(409, 'Make it final first');
  if (!doc.sign_text) throw new ctx.Refused(409, 'It was made final before signing online existed. Take it back to draft and make it final again');
  if (await isOut(ctx.db, id)) throw new ctx.Refused(409, 'It is already out for signature');
  const s = await ctx.settings();
  const them = { name: clip(body?.name, 120), email: clip(body?.email).toLowerCase() };
  const ours = clip(body?.our_email).toLowerCase();
  if (them.name.length < 2) throw new ctx.Refused(400, 'Write the name of who signs for them');
  if (!EMAIL.test(them.email)) throw new ctx.Refused(400, 'Their email is not a valid one');
  if (!EMAIL.test(ours)) throw new ctx.Refused(400, `Write the email of ${s.our_signer || 'who signs for us'}`);
  if (ours === them.email) throw new ctx.Refused(400, 'Two signers cannot share one email: the link is how we know who signed');
  const [us, other] = JSON.parse(doc.signers ?? '[]');
  const { at, author, email } = ctx.stamp();
  const req = await first(ctx.db, 'INSERT INTO sign_requests (document_id, title, number, text, fields, sent_by, sent_email, sent_at, expires_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?) RETURNING id', id, doc.title, doc.number, doc.sign_text, doc.sign_fields ?? '[]', author, email, at, later()).catch((err) => { if (/UNIQUE/i.test(String(err?.message))) throw new ctx.Refused(409, 'It is already out for signature'); throw err; });
  const party = 'INSERT INTO sign_parties (request_id, position, side, party, name, title, email) VALUES (?, ?, ?, ?, ?, ?, ?)';
  await ctx.db.batch([ctx.db.prepare(party).bind(req.id, 1, 'them', other?.name ?? '', them.name, '', them.email), ctx.db.prepare(party).bind(req.id, 2, 'us', us?.name ?? '', s.our_signer, s.our_signer_title ?? '', ours),
    note(ctx.db, req.id, null, 'sent', { by: email })]);
  await ctx.audit('send to sign', 'documents', id, null, { request: req.id, to: them.email, then: ours });
  return told(await invite(ctx.env, ctx.db, config, s, req.id), ctx.user.email);
}
async function again(ctx, _body, id) {
  await docOf(ctx, id);
  const r = await requestOf(ctx.db, id);
  if (r?.status !== 'open') throw new ctx.Refused(409, 'It is not out for signature');
  const out = await invite(ctx.env, ctx.db, ctx.reg.config, await ctx.settings(), r.id);
  if (!out) { await finish(ctx, r.id); throw new ctx.Refused(409, 'Everyone has signed it already'); }
  await ctx.audit('new signing link', 'documents', id, null, { request: r.id, to: out.to });
  return told(out, ctx.user.email);
}
async function withdraw(ctx, _body, id) {
  await docOf(ctx, id);
  const r = await requestOf(ctx.db, id);
  if (r?.status !== 'open') throw new ctx.Refused(409, 'It is not out for signature');
  if (undone(r, await partiesOf(ctx.db, r.id))) { await finish(ctx, r.id); throw new ctx.Refused(409, 'Everyone has signed it already, so it cannot be withdrawn'); }
  await ctx.db.batch([ctx.db.prepare("UPDATE sign_requests SET status = 'withdrawn', done_at = ? WHERE id = ? AND status = 'open'").bind(now(), r.id), note(ctx.db, r.id, null, 'withdrawn', { by: ctx.user.email })]);
  await ctx.audit('withdraw from signing', 'documents', id, null, { request: r.id });
  return { ok: true };
}

// The signed copy as a file: made once by the hub's own printer and kept in the private bucket. Null when this hub cannot print.
async function filed(ctx, request_id) {
  const { db, env } = ctx;
  const r = await first(db, 'SELECT * FROM sign_requests WHERE id = ?', request_id);
  if (r.status !== 'signed') return null;
  const kept = r.pdf_key && await env.FILES?.get(r.pdf_key);
  if (kept) return new Uint8Array(await new Response(kept.body).arrayBuffer());
  if (r.pdf_key || !env.BROWSER) return null; // named but not stored yet: it is being made right now
  const parties = await partiesOf(db, r.id);
  const { css, mark } = await look(env.ASSETS);
  const sheet = paper({ title: r.title, number: r.number, status: 'signed', text: r.final_text, signers: signersOf(parties), cert: certOf(r, parties, usOf(await ctx.settings()).us) }, h, { mark });
  const bytes = await print(env, `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>${esc(r.title)}</title><style>${css}</style></head><body>${sheet.html}</body></html>`, 'The signed copy');
  if (env.FILES) {
    const key = `signing/${r.id}.pdf`;
    // Two people asking at once: the first file is the one that stays, with its fingerprint.
    const first_ = await all(db, 'UPDATE sign_requests SET pdf_key = ?, pdf_sha256 = ? WHERE id = ? AND pdf_key IS NULL RETURNING id', key, await hex(bytes), r.id);
    if (!first_.length) { const kept2 = await env.FILES.get(key); if (kept2) return new Uint8Array(await new Response(kept2.body).arrayBuffer()); return bytes; }
    await env.FILES.put(key, bytes, { httpMetadata: { contentType: 'application/pdf' } });
    // A second copy beside the weekly backups: the database can be restored, a signed file cannot be made again byte for byte.
    await env.BACKUPS?.put(key, bytes, { httpMetadata: { contentType: 'application/pdf' } }).catch((e) => console.error('signing copy', String(e?.message ?? e).slice(0, 200)));
    await note(db, r.id, null, 'file made', { key }).run();
  }
  return bytes;
}
const asFile = (bytes, r) => new Response(bytes, { headers: { 'Content-Type': 'application/pdf', 'Content-Disposition': `inline; filename="${fileName(r)}"` } });
async function file(ctx, _body, id) {
  await docOf(ctx, id);
  const r = await requestOf(ctx.db, id);
  if (r?.status !== 'signed') throw new ctx.Refused(409, 'It is not signed yet');
  const bytes = await filed(ctx, r.id).catch((e) => { if (!e.friendly) throw e; console.error(e.message); throw new ctx.Refused(502, e.friendly); });
  if (!bytes) throw new ctx.Refused(409, 'This hub cannot make the file. Print the page instead');
  return asFile(bytes, r);
}

// The last signature is in: the document is signed for good, the file is made and everyone gets their copy.
async function finish(ctx, request_id) {
  const { db, env } = ctx;
  let r = await first(db, 'SELECT * FROM sign_requests WHERE id = ?', request_id);
  const parties = await partiesOf(db, request_id);
  if (!undone(r, parties)) return;
  if (r.status === 'open') await close(ctx, r, parties);
  // The copies go once: the first to claim them sends them.
  const mine = await all(db, "UPDATE sign_requests SET copies_at = ? WHERE id = ? AND status = 'signed' AND copies_at IS NULL RETURNING id", now(), r.id);
  if (!mine.length) return;
  r = await first(db, 'SELECT * FROM sign_requests WHERE id = ?', request_id);
  const bytes = await filed(ctx, r.id).catch((e) => { console.error('signing file', e.message); return null; });
  const { us } = usOf(await ctx.settings());
  for (const to of new Set([...parties.map((p) => p.email), r.sent_email])) {
    const mailed = await post(env, { to, subject: `Signed by everyone: ${r.title}${r.number ? ` (${r.number})` : ''}`, ...(bytes ? { name: fileName(r), file: bytes } : {}),
      body: ['Hello,', '', `Everyone has signed "${r.title}".`, bytes ? 'The signed copy is attached, with its signature certificate on the last page. Please keep it.' : 'To read or print the signed copy, open the link you signed with.', '', us].join('\n') }).catch(() => false);
    await note(db, r.id, null, mailed ? 'copy sent' : 'copy not sent', { to }).run();
  }
}
async function close(ctx, r, parties) {
  const { db } = ctx;
  const at = parties.map((p) => p.signed_at).sort().at(-1);
  const signers = signersOf(parties).map((x) => ({ name: x.name, by: [x.signed.name, x.signed.title].filter(Boolean).join(', ') }));
  await db.batch([db.prepare("UPDATE sign_requests SET status = 'signed', done_at = ? WHERE id = ? AND status = 'open'").bind(at, r.id),
    db.prepare("UPDATE documents SET status = 'signed', signed_on = ?, body = ?, signers = ? WHERE id = ? AND status = 'final'").bind(dayIn(ctx.reg.config?.timezone, new Date(at)), r.final_text, JSON.stringify(signers), r.document_id),
    note(db, r.id, null, 'completed', { sha256: r.sha256 })]);
  await ctx.audit('signed online', 'documents', r.document_id, null, { request: r.id, sha256: r.sha256 });
}

// The pages a signer opens. Nothing here knows about a login: a link that matches a signer is all there is.
async function door(request, ctx, exec) {
  const { db, env } = ctx;
  const url = new URL(request.url);
  const [, s, a, b, ...more] = url.pathname.split('/');
  const get = request.method === 'GET';
  const html = (body, status = 200) => new Response(body, { status, headers: { 'Content-Type': 'text/html; charset=utf-8' } });
  const asset = async (path) => { const got = await env.ASSETS.fetch(new Request(new URL(`/${path}`, url))); return new Response(got.body, got); };
  if (s === 's' && get && !more.length) {
    if (a === 'sign.css' && !b) return new Response(SIGN_CSS, { headers: { 'Content-Type': 'text/css; charset=utf-8' } });
    if (a === 'sign.js' && !b) return new Response(SIGN_JS, { headers: { 'Content-Type': 'text/javascript; charset=utf-8' } });
    if (STATIC[a] && !b) return asset(STATIC[a]);
    if (a === 'fonts' && /^[\w.-]+\.woff2$/.test(b ?? '')) return asset(`theme/fonts/${b}`);
  }
  // A path that cannot be a link is answered without reading anything.
  if (s !== 's' || more.length || !TOKEN.test(a ?? '')) return html(notePage({ us: '', mail: '' }, 'This link does not work', 'It may be incomplete. Look for our latest email, or ask us for a new link.'), 404);
  const brand = usOf(await ctx.settings());
  const lost = () => html(notePage(brand, 'This link does not work', 'It may be incomplete, or a newer one was sent after it. Look for our latest email, or ask us for a new link.'), 404);
  if (s !== 's' || more.length || !TOKEN.test(a ?? '') || !(get || request.method === 'POST') || (b && !(b === 'pdf' && get))) return lost();
  const p = await first(db, 'SELECT * FROM sign_parties WHERE token_hash = ?', await digest(a));
  if (!p) return lost();
  const r = await first(db, 'SELECT * FROM sign_requests WHERE id = ?', p.request_id);
  const parties = await partiesOf(db, r.id);
  if (r.status === 'withdrawn') return html(notePage(brand, 'This document was withdrawn', `${brand.us || 'The sender'} took it back before everyone signed, so there is nothing to sign here.`), 410);

  // A finished one stays open for KEEP_OPEN days, for the signer to come back for their copy. After that the page closes: it names emails and network addresses.
  if (r.status === 'signed' && r.done_at < new Date(Date.now() - KEEP_OPEN * 864e5).toISOString()) return html(notePage(brand, 'This page has closed', `It stays open for ${KEEP_OPEN} days after everyone signs. Your signed copy was sent to you by email; write to us if you need it again.`), 410);
  if (p.signed_at) {
    const complete = parties.every((x) => x.signed_at);
    if (undone(r, parties)) { const late = finish(ctx, r.id).catch((e) => console.error('signing finish', String(e?.message ?? e).slice(0, 200))); if (exec?.waitUntil) exec.waitUntil(late); else await late; }
    if (b === 'pdf') {
      if (!complete || !(r.pdf_key || env.BROWSER)) return lost();
      const bytes = await filed(ctx, r.id).catch((e) => { console.error('signing file', e.message); return null; });
      return bytes ? asFile(bytes, r) : html(notePage(brand, 'The file is not ready yet', 'Try again in a minute. Your signature is safe: you can also go back and press Print to keep a copy now.'), 503);
    }
    const sheet = paper({ title: r.title, number: r.number, status: 'signed', text: r.final_text, signers: signersOf(parties), cert: complete ? certOf(r, parties, brand.us) : null }, h, { mark: '/s/mark.svg' });
    return html(donePage(brand, { title: r.title, party: p, complete, waiting: parties.find((x) => !x.signed_at), file: complete && Boolean(r.pdf_key || env.BROWSER) ? `/s/${a}/pdf` : null, sheet: sheet.html }));
  }
  if (b) return lost();
  if (r.expires_at < now()) return html(notePage(brand, 'This link has expired', 'Links work for 30 days. Ask us for a new one and it will reach this same email.'), 410);
  if (parties.some((x) => x.position < p.position && !x.signed_at)) return lost();

  // The first signer reads the text with their own blanks open; whoever comes after reads the text as it was signed.
  const fields = r.final_text ? [] : JSON.parse(r.fields);
  const seen = r.sha256 ?? await digest(r.title, r.number, r.text);
  const page = (values, error, status) => html(signPage(brand, { title: r.title, number: r.number, party: p, fields, values, error, seen, action: url.pathname,
    sheet: paper({ title: r.title, number: r.number, status: 'final', text: r.final_text ?? r.text, blanks: r.final_text ? null : Object.fromEntries(fields.map((f) => [f.key, f.label])), signers: signersOf(parties, p.id) }, h, { mark: '/s/mark.svg' }).html }), status);
  if (get) {
    if (!p.viewed_at) await db.batch([db.prepare('UPDATE sign_parties SET viewed_at = ? WHERE id = ? AND viewed_at IS NULL').bind(now(), p.id), note(db, r.id, p.id, 'opened', { ip: request.headers.get('CF-Connecting-IP') })]);
    return page({ name: p.name, title: p.title });
  }

  const origin = request.headers.get('Origin');
  if (origin && origin !== 'null' && origin !== url.origin) return lost();
  let form;
  try { form = await request.formData(); } catch { return lost(); }
  const values = { name: clip(form.get('name'), 120), title: clip(form.get('title'), 120), ...Object.fromEntries(fields.map((f) => [f.key, clip(form.get(`f_${f.key}`), 300)])) };
  const closed = r.final_text ? null : closeText(r.text, fields, values);
  const wrong = form.get('seen') !== seen ? 'This page was open for a while. Please read the document once more and sign again.'
    : closed?.missing.length ? `Please fill in: ${closed.missing.join(', ')}.`
    : values.name.length < 2 ? 'Please type your full name: it is your signature.'
    : form.get('agree') !== 'yes' ? 'Please tick the box to agree to sign electronically.' : null;
  if (wrong) return page(values, wrong, 400);
  const text = r.final_text ?? closed.text;
  const sha = r.sha256 ?? await digest(r.title, r.number, text);
  const consent = `I, ${values.name}, agree to sign "${r.title}"${r.number ? ` (${r.number})` : ''} electronically, and that my electronic signature has the same effect as my handwritten one. Fingerprint of the document: ${sha}`;
  const [ip, agent] = [request.headers.get('CF-Connecting-IP'), clip(request.headers.get('User-Agent'), 300)];
  await db.prepare('UPDATE sign_requests SET final_text = COALESCE(final_text, ?), sha256 = COALESCE(sha256, ?) WHERE id = ?').bind(text, sha, r.id).run();
  const won = await all(db, "UPDATE sign_parties SET signed_at = ?1, signed_name = ?2, signed_title = ?3, ip = ?4, agent = ?5, consent = ?6, party = ?7 WHERE id = ?8 AND signed_at IS NULL AND (SELECT status FROM sign_requests WHERE id = ?9) = 'open' RETURNING id",
    now(), values.name, values.title, ip, agent, consent, closed?.values.party || p.party || (p.side === 'them' ? values.name : ''), p.id, r.id);
  if (won.length) {
    await note(db, r.id, p.id, 'signed', { name: values.name, title: values.title, ip, sha256: sha, wrote: closed?.values }).run();
    const next = async () => { if (parties.some((x) => x.id !== p.id && !x.signed_at)) await invite(env, db, ctx.reg.config, await ctx.settings(), r.id); else await finish(ctx, r.id); };
    const safe = next().catch((e) => console.error('signing next step', String(e?.message ?? e).slice(0, 200)));
    if (exec?.waitUntil) exec.waitUntil(safe); else await safe;
  }
  return new Response(null, { status: 303, headers: { Location: url.pathname } });
}

export default {
  settings: [['our_signer_email', 'text', 'Documents: the email of who signs for you, for signing online', { default: '' }]],
  routes: { 'POST sign-send': start, 'POST sign-again': again, 'POST sign-withdraw': withdraw, 'GET sign-file': file },
  // An address of the hub that has no login (core/server/hub.js, `open`).
  open: {
    here(url, env, config) { const a = address(env, config); if (!a) return false; return url.hostname === new URL(a).hostname && (!env.DEV_LOGIN || url.pathname.startsWith('/s/')); },
    fetch: door,
  },
};
