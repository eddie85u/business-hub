// Reads and writes every record with the same rules: who may, what is valid, what it links to, and a trace of each change.
import { validate } from './fields.js';
import { dayIn } from '../dates.js';

export class Refused extends Error { constructor(status, message) { super(message); this.status = status; } }

// Everything the turned-on modules define, in one place. A link to a record nobody defines is left out.
export function registry(modules) {
  const entities = {};
  const own = {};
  for (const m of modules) {
    for (const [name, def] of Object.entries(m.entities ?? {})) entities[name] = { ...def };
    Object.assign(own, typeof m.own === 'function' ? m.own(modules) : m.own);
  }
  // A module can take a way of writing away from roles that had it (`narrow`), when it brings a better one.
  for (const m of modules) for (const [name, roles] of Object.entries(m.narrow ?? {})) if (entities[name]) entities[name].write = entities[name].write.filter((r) => roles.includes(r));
  for (const def of Object.values(entities)) def.fields = def.fields.filter(([, type, , o]) => type !== 'ref' || entities[o.ref]);
  return { modules, entities, own };
}

// Hours worked in a month that nobody approved yet, from any module that knows: [{ person_id, engagement_id, hours }].
export const hoursWaiting = async (ctx, month) => (await Promise.all(ctx.reg.modules.map((m) => m.hoursWaiting?.(ctx, month) ?? []))).flat();

// The set of things one request can do, as the signed-in user.
export function context(reg, env, user) {
  const { DB: db } = env;
  const { entities, own } = reg;
  const isMember = user.role === 'member';
  const canRead = (e) => Boolean(entities[e]?.read.includes(user.role));
  const canWrite = (e) => Boolean(entities[e]?.write.includes(user.role));
  const visible = (f) => !(f[3]?.hideOwn && isMember) && !(f[3]?.ownerOnly && user.role !== 'owner');
  const fieldsOf = (e) => entities[e].fields.filter(visible);

  // The question for a record: its text and what goes in it. Null when this person gets nothing.
  function question(entity, id) {
    if (!canRead(entity)) return null;
    // A member sees nothing unless a module says which rows are theirs.
    if (isMember && (!user.person_id || !own[entity])) return null;
    const where = [isMember ? own[entity].where : '1 = 1'];
    const args = isMember ? [user.person_id] : [];
    // only: what a role sees of a record it does not see whole, `{ lead: "shared = 'yes'" }`.
    if (entities[entity].only?.[user.role]) where.push(entities[entity].only[user.role]);
    if (id !== undefined) { args.push(id); where.push(`id = ?${args.length}`); }
    return { cols: ['id', ...fieldsOf(entity).map((f) => f[0])], from: `FROM ${entity} WHERE ${where.join(' AND ')} ORDER BY id`, args };
  }
  async function read(entity, id) {
    const q = question(entity, id);
    return q ? (await db.prepare(`SELECT ${q.cols.join(', ')} ${q.from}`).bind(...q.args).all()).results : [];
  }
  // Several short records (`small`) in one question: a request may ask the database 50 times, and the page reads them all at once.
  async function readSmall(names) {
    const asked = names.map((e) => [e, question(e)]);
    const here = asked.filter(([, q]) => q);
    const row = here.length ? await db.prepare(`SELECT ${here.map(([e, q]) => `(SELECT json_group_array(json_object(${q.cols.map((c) => `'${c}', ${c}`).join(', ')})) FROM (SELECT ${q.cols.join(', ')} ${q.from})) AS ${e}`).join(', ')}`).bind(...here[0][1].args).first() : {};
    return Object.fromEntries(asked.map(([e, q]) => [e, q ? JSON.parse(row[e]) : []]));
  }
  const insert = (entity, row) => {
    const names = Object.keys(row);
    return db.prepare(`INSERT INTO ${entity} (${names.join(', ')}) VALUES (${names.map(() => '?').join(', ')}) RETURNING id`).bind(...Object.values(row)).first();
  };
  const audit = (action, entity, id, before, after) => db.prepare('INSERT INTO audit (email, action, entity, row_id, before, after) VALUES (?, ?, ?, ?, ?, ?)')
    .bind(user.email, action, entity, id, before ? JSON.stringify(before) : null, after ? JSON.stringify(after) : null).run();
  // Read once for each request: many parts ask, and every reading counts against the limit of the database.
  let known;
  const settings = () => (known ??= readSettings());
  settings.forget = () => { known = null; };
  const readSettings = async () => {
    const saved = new Map((await db.prepare('SELECT key, value FROM settings').all()).results.map((r) => [r.key, r.value]));
    return Object.fromEntries(reg.settings.map(([key, type, , o]) => { const v = saved.get(key) ?? o.default; return [key, ['num', 'int', 'money'].includes(type) ? Number(v) : v]; }));
  };

  async function save(entity, id, body) {
    if (!canWrite(entity)) throw new Refused(403, 'You can read this but not change it');
    const { row, error } = validate(fieldsOf(entity), body ?? {});
    if (error) throw new Refused(400, error);
    let before = null;
    if (id !== null) {
      [before] = await read(entity, id);
      // Someone else's row looks the same as a missing one.
      if (!before) throw new Refused(404, 'Not found');
    }
    if (isMember && !(user.person_id && await own[entity]?.check?.(ctx, row))) throw new Refused(403, 'That belongs to someone else');
    for (const [name, type, label, o] of entities[entity].fields) {
      if (type === 'ref' && row[name] && !(await db.prepare(`SELECT 1 AS x FROM ${o.ref} WHERE id = ?`).bind(row[name]).first())) throw new Refused(400, `${label}: that one no longer exists`);
    }
    for (const m of reg.modules) await m.before?.(ctx, entity, row, before);
    if (id === null) id = (await insert(entity, row)).id;
    else await db.prepare(`UPDATE ${entity} SET ${Object.keys(row).map((n) => `${n} = ?`).join(', ')} WHERE id = ?`).bind(...Object.values(row), id).run();
    for (const m of reg.modules) await m.after?.(ctx, entity, row, before, id);
    await audit(before ? 'change' : 'add', entity, id, before, row);
    return { id };
  }

  async function remove(entity, id) {
    if (!canWrite(entity)) throw new Refused(403, 'You can read this but not delete it');
    const [before] = await read(entity, id);
    if (!before) throw new Refused(404, 'Not found');
    for (const m of reg.modules) await m.before?.(ctx, entity, null, before);
    const also = [];
    for (const [name, def] of Object.entries(entities)) {
      for (const [field, type, , o] of def.fields) {
        if (type !== 'ref' || o.ref !== entity) continue;
        if (o.cascade) also.push(db.prepare(`DELETE FROM ${name} WHERE ${field} = ?`).bind(id));
        else if (await db.prepare(`SELECT 1 AS x FROM ${name} WHERE ${field} = ?`).bind(id).first()) throw new Refused(409, 'Other records use this. Change its status instead of deleting it');
      }
    }
    // What a module keeps about it outside the records goes with it, and only if nothing above refused.
    for (const m of reg.modules) also.push(...(m.gone?.(ctx, entity, id) ?? []));
    await db.batch([...also, db.prepare(`DELETE FROM ${entity} WHERE id = ?`).bind(id)]);
    await audit('delete', entity, id, before, null);
    return { ok: true };
  }

  const ctx = { db, env, user, reg, Refused, money: (c, currency) => (c / 100).toLocaleString('en-US', { style: 'currency', currency, minimumFractionDigits: c % 100 ? 2 : 0 }), canRead, canWrite, fieldsOf, read, readSmall, insert, audit, settings, save, remove,
    today: dayIn(reg.config?.timezone), stamp: () => ({ at: new Date().toISOString(), author: user.name, email: user.email }) };
  return ctx;
}
