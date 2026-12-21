// Tasks: what someone has to answer or do, its stage, and what people wrote on it.
// An owner's task stays between owners until it is shared: the list names pay, papers and people.
import { needed, pick } from '../../core/server/fields.js';
import { NAMES, STAGES } from './rules.js';

const ALL = ['owner', 'lead'];
const OWN = ['owner', 'lead', 'member'];
// ?1 is the person of a member: their own tasks, and the ones of the clients where they work now.
const MINE = (seats) => `shared = 'yes' AND (person_id = ?1${seats ? " OR client_id IN (SELECT e.client_id FROM engagements e JOIN assignments a ON a.engagement_id = e.id WHERE a.person_id = ?1 AND (a.end_date IS NULL OR a.end_date >= date('now')))" : ''})`;

const say = (ctx, id, kind, body) => ctx.insert('pending_notes', { pending_id: id, kind, body, ...ctx.stamp() });
const words = { open: 'Opened it again', doing: 'Started it', done: 'Marked it done' };
const moved = (row) => (row.status === 'answered' ? `Answered: ${row.answer}` : words[row.status]);
async function visible(ctx, id) {
  const [task] = Number.isInteger(id) ? await ctx.read('pendings', id) : [];
  if (!task) throw new ctx.Refused(404, 'Not found');
  return task;
}

export default {
  name: 'pending',
  title: 'Tasks',
  adds: "What each person has to answer or do, its stage, and the notes of everybody on it. With the owners' list on the first page.",
  entities: { pendings: { one: 'Task', read: OWN, write: ALL, only: { lead: "shared = 'yes'" }, fields: [
    ['title', 'text', 'In a few words', needed], ['who', 'text', 'Who does it (empty: the person of the team below)'], ['detail', 'long', 'What it is'],
    ['advice', 'long', 'What to do (what we recommend)'], ['why', 'long', 'Why it matters'], ['came_from', 'text', 'Where it came from'],
    ['important', 'pick', 'Important: show it first', { options: ['no', 'yes'] }], ['due_date', 'date', 'By (with a date it is also in Next up)'],
    ['client_id', 'ref', 'About this client', { ref: 'clients' }], ['person_id', 'ref', 'Person of the team who does it', { ref: 'people' }],
    ['shared', 'pick', 'Shared with the team (no: only owners see it)', { options: ['no', 'yes'] }],
    ['status', 'pick', 'Stage', { ...pick(...STAGES), names: NAMES }], ['answer', 'long', 'Answer']] } },
  // Who works where is known only when the seats are there.
  own: (modules) => ({ pendings: { where: MINE(modules.some((m) => m.name === 'services')) } }),
  async before(ctx, entity, row, before) {
    if (entity !== 'pendings') return;
    if (!row) {
      if (ctx.user.role !== 'owner') throw new ctx.Refused(403, 'Only an owner can delete a task');
      await ctx.db.batch(['pending_notes', 'pending_seen'].map((t) => ctx.db.prepare(`DELETE FROM ${t} WHERE pending_id = ?`).bind(before.id)));
      return;
    }
    row.important ??= 'no';
    // Only an owner can keep a task between owners.
    row.shared = ctx.user.role === 'owner' ? row.shared ?? 'no' : 'yes';
    if (!row.who && row.person_id) row.who = (await ctx.db.prepare('SELECT name FROM people WHERE id = ?').bind(row.person_id).first())?.name;
    if (!row.who) throw new ctx.Refused(400, 'Say who does it');
    if (row.status === 'answered' && !row.answer) throw new ctx.Refused(400, 'Write the answer first');
  },
  async after(ctx, entity, row, before, id) {
    if (entity !== 'pendings') return;
    if (!before) await say(ctx, id, 'moved', `Added it for ${row.who}`);
    else if (before.status !== row.status) await say(ctx, id, 'moved', moved(row));
  },
  // The notes a person may read are those of the tasks they may read.
  async gives(ctx) {
    if (!ctx.canRead('pendings')) return {};
    const ids = JSON.stringify((await ctx.read('pendings')).map((p) => p.id));
    const notes = (await ctx.db.prepare('SELECT id, pending_id, kind, body, at, author, email = ?2 AS mine FROM pending_notes WHERE pending_id IN (SELECT value FROM json_each(?1)) ORDER BY id').bind(ids, ctx.user.email).all()).results;
    const seen = (await ctx.db.prepare('SELECT pending_id, note_id FROM pending_seen WHERE email = ?').bind(ctx.user.email).all()).results;
    return { tasks: { notes, seen: Object.fromEntries(seen.map((s) => [s.pending_id, s.note_id])) } };
  },
  routes: {
    'POST task-note': async (ctx, body) => {
      const task = await visible(ctx, body?.id);
      const text = typeof body.body === 'string' ? body.body.trim() : '';
      if (!text || text.length > 4000) throw new ctx.Refused(400, 'Write a note, up to 4000 letters');
      return say(ctx, task.id, 'note', text);
    },
    // Owners and leads move any task they see; a member, the ones that are theirs.
    'POST task-stage': async (ctx, body) => {
      const task = await visible(ctx, body?.id);
      if (!ctx.canWrite('pendings') && task.person_id !== ctx.user.person_id) throw new ctx.Refused(403, 'Only the person who has this task can move it');
      if (!STAGES.includes(body.status)) throw new ctx.Refused(400, 'That stage does not exist');
      const answer = typeof body.answer === 'string' && body.answer.trim() ? body.answer.trim().slice(0, 4000) : task.answer;
      if (body.status === 'answered' && !answer) throw new ctx.Refused(400, 'Write the answer first');
      if (body.status === task.status && answer === task.answer) return { ok: true };
      const next = { status: body.status, answer };
      await ctx.db.prepare('UPDATE pendings SET status = ?1, answer = ?2 WHERE id = ?3').bind(next.status, next.answer ?? null, task.id).run();
      await say(ctx, task.id, 'moved', moved(next));
      await ctx.audit('change', 'pendings', task.id, { status: task.status, answer: task.answer }, next);
      return { ok: true };
    },
    'POST task-seen': async (ctx, body) => {
      const task = await visible(ctx, body?.id);
      await ctx.db.prepare('INSERT INTO pending_seen (email, pending_id, note_id) SELECT ?1, ?2, COALESCE(MAX(id), 0) FROM pending_notes WHERE pending_id = ?2 ON CONFLICT (email, pending_id) DO UPDATE SET note_id = excluded.note_id').bind(ctx.user.email, task.id).run();
      return { ok: true };
    },
  },
};
