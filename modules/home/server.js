// The owner's home: the goals of the business, next to its money, clients and people. Every number on it comes from another module's records.
import { needed, pick } from '../../core/server/fields.js';
import { MEASURES, TYPED } from './rules.js';

const OWNER = ['owner'];
const names = Object.fromEntries(MEASURES.map((m) => [m.id, m.name]));
const ids = Object.keys(names);
const list = { options: ids, names };

export default {
  name: 'home',
  title: 'Home and goals',
  adds: 'The whole business on one page: each goal against its own line, the cash of the next eight weeks, and what needs a look.',
  entities: {
    goals: { one: 'Goal', small: true, read: OWNER, write: OWNER, fields: [
      ['title', 'text', 'The goal, in a few words', needed], ['why', 'long', 'Why it matters, in one sentence'],
      ['measure', 'pick', 'How it is measured', { required: true, options: [...ids, TYPED], names: { ...names, [TYPED]: 'A number I type myself' } }],
      ['unit_name', 'text', 'What you count (only if you type it)'],
      ['start_value', 'num', 'Where it started (100000 for money, 45 for 45%)', { required: true, min: -1e12 }], ['start_date', 'date', 'Started on', needed],
      ['target_value', 'num', 'Where it should get', { required: true, min: -1e12 }], ['due_date', 'date', 'Due by', needed],
      ['person_id', 'ref', 'Who leads it', { ref: 'people' }],
      ['moves_1', 'pick', 'What moves it', list], ['moves_2', 'pick', 'What else moves it', list], ['moves_3', 'pick', 'And what else', list],
      ['status', 'pick', 'Status', pick('active', 'reached', 'stopped')]] },
    goal_values: { one: 'Number', small: true, read: OWNER, write: OWNER, fields: [['goal_id', 'ref', 'Goal', { ref: 'goals', required: true, cascade: true }], ['date', 'date', 'On', needed], ['value', 'num', 'How much', { required: true, min: -1e12 }]] },
    goal_steps: { one: 'Next step', small: true, read: OWNER, write: OWNER, fields: [['goal_id', 'ref', 'Goal', { ref: 'goals', required: true, cascade: true }], ['pending_id', 'ref', 'Task', { ref: 'pendings', required: true, cascade: true }]] },
  },
  async before(ctx, entity, row, before) {
    if (!row) return;
    if (entity === 'goals') {
      if (row.due_date <= row.start_date) throw new ctx.Refused(400, 'The date to get there comes after the start');
      if (row.target_value === row.start_value) throw new ctx.Refused(400, 'The goal has to be different from where it started');
      if (row.measure === TYPED && !row.unit_name) throw new ctx.Refused(400, 'Say what you count');
      if ([row.moves_1, row.moves_2, row.moves_3].includes(row.measure) && row.measure !== TYPED) throw new ctx.Refused(400, 'What moves it has to be another number');
    }
    // Saying a number twice for the same day, or the same task twice, is a mistake and not a second one.
    const twin = { goal_values: 'date', goal_steps: 'pending_id' }[entity];
    if (twin && (await ctx.read(entity)).some((r) => r.goal_id === row.goal_id && r[twin] === row[twin] && r.id !== before?.id)) throw new ctx.Refused(409, entity === 'goal_values' ? 'There is a number for that day. Change that one' : 'That task is already a step of this goal');
  },
};
