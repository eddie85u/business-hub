import { needed } from '../../core/server/fields.js';

const OWN = ['owner', 'lead', 'member'];
export default {
  name: 'workload',
  title: 'Workload and scope',
  adds: 'The work each seat does every week, and a warning when it grows past what was agreed.',
  needs: ['services'],
  entities: {
    workloads: { one: 'Week of work', read: OWN, write: OWN, fields: [
      ['engagement_id', 'ref', 'Seat', { ref: 'engagements', required: true }], ['week_start', 'date', 'Week starting (Monday)', needed],
      ['hours', 'num', 'Hours'], ['transactions', 'int', 'Transactions coded'], ['bills', 'int', 'Bills entered'],
      ['invoices', 'int', 'Tenant or customer invoices'], ['accounts', 'int', 'Accounts reconciled'],
      ['properties', 'int', 'Properties or entities'], ['extra', 'long', 'Asked for outside the scope']] },
  },
  own: { workloads: { where: 'engagement_id IN (SELECT engagement_id FROM assignments WHERE person_id = ?1)', check: async (ctx, row) => (await ctx.read('engagements', row.engagement_id)).length === 1 } },
};
