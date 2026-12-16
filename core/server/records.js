// Reads and writes every record with the same rules: who may, what is valid, what it links to, and a trace of each change.
import { validate } from './fields.js';

export class Refused extends Error { constructor(status, message) { super(message); this.status = status; } }

// Everything the turned-on modules define, in one place. A link to a record nobody defines is left out.
export function registry(modules) {
  const entities = {};
  const own = {};
  for (const m of modules) {
    for (const [name, def] of Object.entries(m.entities ?? {})) entities[name] = { ...def };
    Object.assign(own, m.own);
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

  async function read(entity, id) {
    if (!canRead(entity)) return [];
    // A member sees nothing unless a module says which rows are theirs.
    if (isMember && (!user.person_id || !own[entity])) return [];
    const where = [isMember ? own[entity].where : '1 = 1'];
    const args = isMember ? [user.person_id] : [];
    if (id !== undefined) { args.push(id); where.push(`id = ?${args.length}`); }
    const { results } = await db.prepare(`SELECT ${['id', ...fieldsOf(entity).map((f) => f[0])].join(', ')} FROM ${entity} WHERE ${where.join(' AND ')} ORDER BY id`).bind(...args).all();
    return results;
  }
  const insert = (entity, row) => {
    const names = Object.keys(row);
    return db.prepare(`INSERT INTO ${entity} (${names.join(', ')}) VALUES (${names.map(() => '?').join(', ')}) RETURNING id`).bind(...Object.values(row)).first();
  };
  const audit = (action, entity, id, before, after) => db.prepare('INSERT INTO audit (email, action, entity, row_id, before, after) VALUES (?, ?, ?, ?, ?, ?)')
    .bind(user.email, action, entity, id, before ? JSON.stringify(before) : null, after ? JSON.stringify(after) : null).run();
  const settings = async () => {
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
    await db.batch([...also, db.prepare(`DELETE FROM ${entity} WHERE id = ?`).bind(id)]);
    await audit('delete', entity, id, before, null);
    return { ok: true };
  }

  const ctx = { db, env, user, reg, Refused, money: (c, currency) => (c / 100).toLocaleString('en-US', { style: 'currency', currency, minimumFractionDigits: c % 100 ? 2 : 0 }), canRead, canWrite, fieldsOf, read, insert, audit, settings, save, remove,
    today: new Date().toISOString().slice(0, 10), stamp: () => ({ at: new Date().toISOString(), author: user.name, email: user.email }) };
  return ctx;
}
