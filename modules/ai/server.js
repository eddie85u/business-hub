// The hub's side of AI access: who may connect, which clients it may read, the terms, and the log of reads.
// What an assistant can ask is in mcp.js, a separate server with no way to write (README.md).
import { needed, pick } from '../../core/server/fields.js';
import { TERMS } from './rules.js';

const OWNER = ['owner'];
export default {
  name: 'ai',
  title: 'AI access',
  adds: 'People connect their own AI assistant (Claude, ChatGPT) and ask about clients, invoices and who works where. Read only, and an owner decides who and which clients.',
  settings: [['ai_on', 'pick', 'AI access for the whole hub (yes or no)', { ...pick('no', 'yes'), default: 'no' }], ['ai_address', 'text', 'AI access: the address people connect to', { default: '' }], ['ai_name', 'text', 'AI access: the name assistants show for it', { default: '' }]],
  entities: {
    ai_logins: { one: 'AI access', later: true, read: OWNER, write: OWNER, fields: [['user_id', 'ref', 'Login', { ref: 'users', required: true, cascade: true }], ['allowed', 'pick', 'May connect an AI assistant', pick('no', 'yes')]] },
    ai_clients: { one: 'AI approval', later: true, read: OWNER, write: OWNER, fields: [
      ['client_id', 'ref', 'Client', { ref: 'clients', required: true, cascade: true }], ['allowed', 'pick', 'AI assistants may read our records of this client', pick('no', 'yes')],
      ['approved_on', 'date', 'The client agreed on'], ['proof', 'text', 'Where they agreed (NDA clause, email)']] },
  },
  before(ctx, entity, row) {
    if (entity === 'ai_clients' && row?.allowed === 'yes' && !(row.approved_on && row.proof)) throw new ctx.Refused(400, 'Write the day the client agreed and where, before you turn it on');
  },
  async gives(ctx) {
    // One question to the database: this runs every time anyone opens the hub.
    const me = await ctx.db.prepare(`SELECT l.allowed, t.version, t.at, (SELECT value FROM settings WHERE key = 'ai_on') AS ai_on, (SELECT value FROM settings WHERE key = 'ai_name') AS ai_name, (SELECT value FROM settings WHERE key = 'ai_address') AS ai_address FROM users u LEFT JOIN ai_logins l ON l.user_id = u.id LEFT JOIN ai_terms t ON t.email = u.email WHERE u.id = ?`).bind(ctx.user.id).first();
    const start = (key) => ctx.reg.settings.find(([k]) => k === key)[3].default;
    const allowed = me?.allowed === 'yes';
    return { ai: { on: (me?.ai_on ?? start('ai_on')) === 'yes', allowed, accepted: me?.version === TERMS.version ? me.at : null, address: allowed || ctx.user.role === 'owner' ? me?.ai_address ?? start('ai_address') : '', name: me?.ai_name || start('ai_name') || 'Hub' } };
  },
  routes: {
    // Each person accepts for themselves. The exact words stay in `audit`.
    'POST ai-accept': async (ctx, body) => {
      if (body?.version !== TERMS.version) throw new ctx.Refused(409, 'The terms changed. Reload the page and read them again');
      const row = await ctx.db.prepare("SELECT 1 AS x FROM ai_logins WHERE user_id = ? AND allowed = 'yes'").bind(ctx.user.id).first();
      if (!row) throw new ctx.Refused(403, 'An owner has to turn this on for you first');
      await ctx.db.prepare('INSERT INTO ai_terms (email, version, at) VALUES (?1, ?2, ?3) ON CONFLICT (email) DO UPDATE SET version = ?2, at = ?3').bind(ctx.user.email, TERMS.version, ctx.stamp().at).run();
      await ctx.audit('accept', 'ai_terms', null, null, TERMS);
      return { ok: true };
    },
    // What only the owners' part of the page needs.
    'GET ai-owners': async (ctx) => {
      if (ctx.user.role !== 'owner') throw new ctx.Refused(403, 'Owners only');
      return { logins: await ctx.read('ai_logins'), clients: await ctx.read('ai_clients'), reads: (await ctx.db.prepare('SELECT at, email, app, tool, args, result, items FROM ai_log ORDER BY id DESC LIMIT 100').all()).results };
    },
  },
};
