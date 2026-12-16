import { needed } from '../../core/server/fields.js';
import { addDays } from '../../core/dates.js';
import { PAY_DAYS, feeForMonth, forecastLines, issueDate } from './rules.js';

const ALL = ['owner', 'lead'];
const OWN = ['owner', 'lead', 'member'];
const MY_SEATS = 'SELECT engagement_id FROM assignments WHERE person_id = ?1';
const MY_CLIENTS = `SELECT client_id FROM engagements WHERE id IN (${MY_SEATS})`;

export default {
  name: 'services',
  title: 'Seats and people',
  adds: 'Who works for which client, at what fee, the days they worked, and invoice drafts each month.',
  entities: {
    engagements: { one: 'Seat', read: OWN, write: ALL, fields: [
      ['client_id', 'ref', 'Client', { ref: 'clients', required: true }], ['role', 'text', 'Role', needed],
      ['agreement_no', 'text', 'Agreement'], ['entity', 'text', 'Covered entity'],
      ['fee_cents', 'money', 'Monthly fee', { required: true, hideOwn: true }], ['hours_week', 'num', 'Hours a week'],
      ['start_date', 'date', 'Start', needed], ['end_date', 'date', 'Ended'],
      ['term_months', 'int', 'Term (months)', { required: true, min: 1 }], ['notice_days', 'int', 'Notice (days)', needed],
      ['scope', 'long', 'Scope'], ['scope_triggers', 'long', 'What reopens the fee', { hideOwn: true }]] },
    assignments: { one: 'Assignment', read: OWN, write: ALL, fields: [
      ['engagement_id', 'ref', 'Seat', { ref: 'engagements', required: true }],
      ['person_id', 'ref', 'Person', { ref: 'people', required: true }],
      ['start_date', 'date', 'From', needed], ['end_date', 'date', 'To'], ['notes', 'long', 'Notes', { hideOwn: true }]] },
    worklogs: { one: 'Day worked', read: OWN, write: OWN, fields: [
      ['assignment_id', 'ref', 'Who and where', { ref: 'assignments', required: true }], ['date', 'date', 'Date', needed],
      ['days', 'num', 'Days (1 or 0.5)', { required: true, min: 0.1, max: 1 }], ['note', 'text', 'Note']] },
  },
  // What belongs to a member: ?1 is their person. check: may they write this row?
  own: {
    people: { where: 'id = ?1' },
    clients: { where: `id IN (${MY_CLIENTS})` },
    engagements: { where: `id IN (${MY_SEATS})` },
    assignments: { where: 'person_id = ?1' },
    worklogs: { where: 'assignment_id IN (SELECT id FROM assignments WHERE person_id = ?1)', check: async (ctx, row) => (await ctx.read('assignments', row.assignment_id)).length === 1 },
  },
  forecast: forecastLines,
  routes: {
    // One draft per seat and month. Safe to press twice: months already invoiced are skipped.
    'POST draft-invoices': async (ctx, body) => {
      const month = body?.month;
      if (!ctx.canWrite('invoices')) throw new ctx.Refused(403, 'Not allowed');
      if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(month ?? '')) throw new ctx.Refused(400, 'Pick a month');
      const invoices = (await ctx.read('invoices')).filter((i) => i.period === month && i.status !== 'void');
      let made = 0;
      for (const s of await ctx.read('engagements')) {
        const amount = feeForMonth(s, month);
        // An invoice with no seat may already cover the whole client: leave it to a person.
        if (!amount || invoices.some((i) => i.engagement_id === s.id || (i.client_id === s.client_id && !i.engagement_id))) continue;
        const issue = issueDate(s, month);
        const row = { client_id: s.client_id, engagement_id: s.id, period: month, amount_cents: amount, issue_date: issue, due_date: addDays(issue, PAY_DAYS), status: 'draft' };
        const { id } = await ctx.insert('invoices', row);
        await ctx.audit('add', 'invoices', id, null, row);
        made += 1;
      }
      return { made };
    },
  },
};
