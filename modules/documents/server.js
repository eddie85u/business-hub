// NDAs, agreements and offers, written from templates with what the hub already knows. A person checks each one and makes it final;
// then it is printed and signed outside, or sent to be signed online (signing.js), when the hub has an address for that.
import { needed, pick } from '../../core/server/fields.js';
import { code, fill, theirs } from './rules.js';
import signing, { address, isOut, standing, wasSent } from './signing.js';

const LINKS = ['client_id', 'deal_id', 'candidate_id', 'person_id'];
const ownersOnly = (ctx) => { if (ctx.user.role !== 'owner') throw new ctx.Refused(403, 'Owners only'); };
const first = (ctx, q, ...a) => ctx.db.prepare(q).bind(...a).first();
const all = async (ctx, q, ...a) => (await ctx.db.prepare(q).bind(...a).all()).results;

// What the records say about who this document is for. Each module adds what it knows (hook `facts`).
async function factsFor(ctx, doc) {
  const f = { ...Object.fromEntries(LINKS.map((k) => [k, doc[k]])), today: ctx.today, number: doc.number };
  const s = await ctx.settings();
  for (const m of ctx.reg.modules) for (const [k, v] of Object.entries(await m.facts?.(ctx, { ...doc, currency: s.currency ?? 'USD' }) ?? {})) if (v || !f[k]) f[k] = v;
  Object.assign(f, { 'us.legal_name': s.our_legal_name, 'us.signer': s.our_signer, 'us.signer_title': s.our_signer_title });
  for (const [kind, table] of [['client', 'clients'], ['person', 'people']]) {
    const row = f[`${kind}_id`] && await first(ctx, `SELECT * FROM ${table} WHERE id = ?`, f[`${kind}_id`]);
    if (row) { f.for = row.name; for (const [k, v] of Object.entries(row)) if (typeof v === 'string') f[`${kind}.${k}`] = v; }
  }
  return f;
}
// The other documents of the same client, deal, candidate or person.
const family = (ctx, f, id = 0) => all(ctx, `SELECT * FROM documents WHERE id <> ?5 AND status <> 'cancelled' AND (client_id = ?1 OR deal_id = ?2 OR candidate_id = ?3 OR person_id = ?4) ORDER BY id`, f.client_id ?? null, f.deal_id ?? null, f.candidate_id ?? null, f.person_id ?? null, id);
const templateOf = (ctx, name) => ctx.reg.documents.find((t) => t.name === name);

async function open(ctx, id) {
  const doc = await first(ctx, 'SELECT * FROM documents WHERE id = ?', id);
  if (!doc) throw new ctx.Refused(404, 'Not found');
  const { typed: raw, signers, ...row } = doc;
  const template = templateOf(ctx, doc.template);
  const facts = await factsFor(ctx, doc);
  const out = { ...row, for: facts.for ?? null, note: template?.note ?? null };
  if (doc.status !== 'draft') {
    // Sent to be signed online: the page shows where it stands and, once someone signed, the text and names as signed.
    const sign = await standing(ctx, doc);
    const live = sign && sign.status !== 'withdrawn' && sign.text;
    return { doc, out: { ...out, text: (live && sign.text) || doc.body || '', signers: live ? sign.signers : JSON.parse(signers ?? '[]'), fields: [], missing: [], signing: sign } };
  }
  if (!template) throw new ctx.Refused(409, 'Its template is no longer in this hub');
  const others = await family(ctx, facts, id);
  for (const o of others) if (o.status === 'signed') facts[`signed.${o.template}`] = o.signed_on;
  const done = fill(template, facts, JSON.parse(raw), Object.assign({}, ...others.map((o) => JSON.parse(o.typed))));
  const missing = [...done.missing, ...['us.legal_name', 'us.signer'].filter((k) => !facts[k]).map(() => 'Who signs for us (in Setup)').slice(0, 1)];
  const person = !facts.client_id && !facts.deal_id;
  const open = fill(template, facts, JSON.parse(raw), Object.assign({}, ...others.map((o) => JSON.parse(o.typed))), true);
  const them = done.fields.find((x) => x.key === 'party')?.value || facts['client.legal_name'] || facts.for || '';
  return { doc, sign: { text: open.text, fields: theirs(open, open.text) }, out: { ...out, number: done.fields.find((x) => x.key === 'number')?.value ?? null, text: done.text, fields: done.fields, missing, signers: [{ name: facts['us.legal_name'] ?? '', by: [facts['us.signer'], facts['us.signer_title']].filter(Boolean).join(', ') }, { name: them, by: person ? them : '' }] } };
}

async function make(ctx, template, links) {
  const facts = await factsFor(ctx, links);
  const row = { ...Object.fromEntries(LINKS.map((k) => [k, links[k] ?? facts[k] ?? null])), template: template.name, title: template.title, made_on: ctx.today };
  if (template.number) {
    const taken = new Set((await all(ctx, 'SELECT number FROM documents WHERE number IS NOT NULL')).map((x) => x.number));
    do { row.number = code(facts.for ?? template.title, crypto.getRandomValues(new Uint32Array(1))[0]); } while (taken.has(row.number));
  }
  const { id } = await ctx.insert('documents', row);
  await ctx.audit('add', 'documents', id, null, row);
  return id;
}
// Everything a template asks for at this moment, once. Runs for whoever moved the card, even if they can't open the result.
async function prepare(ctx, when, links) {
  const due = ctx.reg.documents.filter((t) => t.when.includes(when));
  if (!due.length) return;
  const have = await family(ctx, await factsFor(ctx, links));
  for (const t of due) {
    const same = have.filter((d) => d.template === t.name && (t.once || (links.deal_id ? d.deal_id === links.deal_id : d.candidate_id === links.candidate_id)));
    if (!same.length) await make(ctx, t, links);
  }
}

async function add(ctx, body) {
  ownersOnly(ctx);
  const template = templateOf(ctx, body?.template);
  const links = Object.fromEntries(LINKS.filter((k) => Number.isSafeInteger(body?.[k])).map((k) => [k, body[k]]));
  if (!template || !Object.keys(links).length) throw new ctx.Refused(400, 'Choose a template and who it is for');
  for (const k of Object.keys(links)) {
    const [, , , o] = ctx.reg.entities.documents.fields.find((f) => f[0] === k) ?? [];
    if (!o || !(await ctx.read(o.ref, links[k])).length) throw new ctx.Refused(400, 'That record no longer exists');
  }
  return { id: await make(ctx, template, links) };
}

const NEXT = { draft: ['final', 'cancelled'], final: ['draft', 'signed', 'cancelled'], signed: [], cancelled: ['draft'] };
async function change(ctx, body, id) {
  ownersOnly(ctx);
  const { doc, out, sign } = await open(ctx, id ?? 0);
  const { values, status, signed_on, link } = body ?? {};
  const set = {};
  if (values !== undefined) {
    if (doc.status !== 'draft') throw new ctx.Refused(409, 'Only a draft can change. Take it back to draft first');
    const typed = JSON.parse(doc.typed);
    for (const [k, v] of Object.entries(values ?? {})) {
      if (!out.fields.some((f) => f.key === k) || typeof v !== 'string' || v.length > 5000) throw new ctx.Refused(400, 'That value is not valid');
      if (v.trim()) typed[k] = v.trim(); else delete typed[k];
    }
    set.typed = JSON.stringify(typed);
  }
  if (status !== undefined) {
    if (values !== undefined || !NEXT[doc.status].includes(status)) throw new ctx.Refused(409, `It is ${doc.status}: that step is not possible`);
    if (doc.status === 'final' && await isOut(ctx.db, id)) throw new ctx.Refused(409, 'It is out for signature. Withdraw it first');
    if (status === 'final' && out.missing.length) throw new ctx.Refused(409, `Still missing: ${out.missing.join(', ')}`);
    if (status === 'signed' && !(/^\d{4}-\d{2}-\d{2}$/.test(signed_on ?? '') && !Number.isNaN(Date.parse(signed_on)) && signed_on <= ctx.today)) throw new ctx.Refused(400, 'Write the day it was signed');
    if (link && !/^https:\/\/\S{1,500}$/.test(link)) throw new ctx.Refused(400, 'The link starts with https://');
    Object.assign(set, { status },
      status === 'final' && { body: out.text, signers: JSON.stringify(out.signers), number: out.number, final_on: ctx.today, sign_text: sign.text, sign_fields: JSON.stringify(sign.fields) },
      status === 'draft' && { body: null, signers: null, final_on: null, sign_text: null, sign_fields: null },
      status === 'signed' && { signed_on, link: link || null });
  }
  if (!Object.keys(set).length) throw new ctx.Refused(400, 'Nothing to change');
  await ctx.db.prepare(`UPDATE documents SET ${Object.keys(set).map((k) => `${k} = ?`).join(', ')} WHERE id = ?`).bind(...Object.values(set), id).run();
  await ctx.audit('change', 'documents', id, { status: doc.status, typed: doc.typed }, set);
  return (await open(ctx, id)).out;
}

export default {
  name: 'documents',
  title: 'Documents',
  adds: 'NDAs, agreements and offers that write themselves from your own templates when a deal is won or someone is hired. Sent to sign online: each side signs by a private link, and the signed PDF carries its own trail.',
  entities: {
    // Owners only: agreements hold fees, and what each person earns. Changed through /api/document, which keeps the steps in order.
    documents: { one: 'Document', read: ['owner'], write: ['owner'], fields: [
      ['title', 'text', 'Document', needed], ['number', 'text', 'Number'], ['template', 'text', 'Template', { auto: true }],
      ['client_id', 'ref', 'Client', { ref: 'clients' }], ['deal_id', 'ref', 'Deal', { ref: 'deals' }], ['candidate_id', 'ref', 'Candidate', { ref: 'candidates' }], ['person_id', 'ref', 'Person', { ref: 'people' }],
      ['status', 'pick', 'Status', pick('draft', 'final', 'signed', 'cancelled')], ['made_on', 'date', 'Made', { auto: true }], ['final_on', 'date', 'Final', { auto: true }], ['signed_on', 'date', 'Signed', { auto: true }], ['link', 'text', 'Signed copy', { auto: true }]] },
  },
  settings: [
    ['our_legal_name', 'text', 'Documents: your company, as it signs', { default: '' }],
    ['our_signer', 'text', 'Documents: who signs for you', { default: '' }],
    ['our_signer_title', 'text', 'Documents: their title', { default: '' }],
    ...signing.settings,
  ],
  async before(ctx, entity, row, before) {
    if (entity !== 'documents') return;
    if (row) throw new ctx.Refused(409, 'Open the document to change it');
    if (!['draft', 'cancelled'].includes(before.status)) throw new ctx.Refused(409, 'A final or signed document stays. Cancel it instead');
    if (await wasSent(ctx.db, before.id)) throw new ctx.Refused(409, 'It was sent for signature once, so its trail stays. Leave it cancelled');
  },
  won: (ctx, deal_id) => prepare(ctx, 'won', { deal_id }),
  hired: (ctx, links) => prepare(ctx, 'hired', links),
  open: signing.open,
  gives: (ctx) => (ctx.user.role === 'owner' ? { signing: Boolean(address(ctx.env, ctx.reg.config)), templates: ctx.reg.documents.map(({ name, title, for: whom, when, once }) => ({ name, title, for: whom, when, once: Boolean(once) })) } : {}),
  routes: {
    'GET document': async (ctx, _b, id) => { ownersOnly(ctx); return (await open(ctx, id ?? 0)).out; },
    'POST document': (ctx, body, id) => (id ? change(ctx, body, id) : add(ctx, body)),
    ...signing.routes,
  },
};
