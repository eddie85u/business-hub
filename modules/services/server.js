import { needed, pick } from '../../core/server/fields.js';
import { hoursWaiting } from '../../core/server/records.js';
import { upsert } from '../../core/server/sync.js';
import { payer, same } from '../../core/names.js';
import { addDays, monthEnd } from '../../core/dates.js';
import { HOURLY, PAY_DAYS, forecastLines, issueDate, seatBill } from './rules.js';

const ALL = ['owner', 'lead'];
const OWN = ['owner', 'lead', 'member'];
const MY_SEATS = 'SELECT engagement_id FROM assignments WHERE person_id = ?1';
const MY_CLIENTS = `SELECT client_id FROM engagements WHERE id IN (${MY_SEATS})`;

export default {
  name: 'services',
  title: 'Seats and people',
  adds: 'Who works for which client, at what fee and pay, the days and hours they worked, and invoice drafts each month.',
  entities: {
    engagements: { one: 'Seat', read: OWN, write: ALL, fields: [
      ['client_id', 'ref', 'Client', { ref: 'clients', required: true }], ['role', 'text', 'Role', needed],
      ['agreement_no', 'text', 'Agreement'], ['entity', 'text', 'Covered entity'],
      ['billing', 'pick', 'Billed', { ...pick('fixed', HOURLY), hideOwn: true }],
      ['fee_cents', 'money', 'Monthly fee (by the hour: what you expect)', { required: true, hideOwn: true }], ['rate_cents', 'money', 'Rate for an hour', { hideOwn: true }], ['hours_week', 'num', 'Hours a week'],
      ['start_date', 'date', 'Start', needed], ['end_date', 'date', 'Ended'],
      ['term_months', 'int', 'Term (months)', { required: true, min: 1 }], ['notice_days', 'int', 'Notice (days)', needed],
      ['scope', 'long', 'Scope'], ['scope_triggers', 'long', 'What reopens the fee', { hideOwn: true }]] },
    assignments: { one: 'Assignment', read: OWN, write: ALL, fields: [
      ['engagement_id', 'ref', 'Seat', { ref: 'engagements', required: true }],
      ['person_id', 'ref', 'Person', { ref: 'people', required: true }],
      ['start_date', 'date', 'From', needed], ['end_date', 'date', 'To'], ['hours_week', 'num', 'Hours a week here (empty: the hours of the seat)'], ['notes', 'long', 'Notes', { hideOwn: true }]] },
    worklogs: { one: 'Day worked', read: OWN, write: OWN, fields: [
      ['assignment_id', 'ref', 'Who and where', { ref: 'assignments', required: true }], ['date', 'date', 'Date', needed],
      ['days', 'num', 'Days (1 or 0.5)', { required: true, min: 0.1, max: 1 }], ['hours', 'num', 'Hours (for work paid or billed by the hour)', { min: 0.01, max: 24 }], ['note', 'text', 'Note'], ['source', 'text', 'Came from', { auto: true }]] },
    pay_terms: { one: 'Pay', read: ['owner'], write: ['owner'], fields: [
      ['person_id', 'ref', 'Person', { ref: 'people', required: true }], ['basis', 'pick', 'Paid', pick('fixed', HOURLY)],
      ['amount_cents', 'money', 'Amount (a month, or an hour)', needed], ['hours_month', 'num', 'By the hour: hours you expect a month'],
      ['engagement_id', 'ref', 'Only for this seat (empty: all their work)', { ref: 'engagements' }],
      ['start_date', 'date', 'From', needed], ['end_date', 'date', 'Until'],
      ['pay_day', 'int', 'Day it is paid (empty: the last one)', { min: 1, max: 31 }], ['pay_month', 'pick', 'Paid in the', pick('same month', 'month after')], ['notes', 'long', 'Notes']] },
  },
  // What belongs to a member: ?1 is their person. check: may they write this row?
  own: {
    people: { where: 'id = ?1' },
    clients: { where: `id IN (${MY_CLIENTS})` },
    engagements: { where: `id IN (${MY_SEATS})` },
    assignments: { where: 'person_id = ?1' },
    worklogs: { where: 'assignment_id IN (SELECT id FROM assignments WHERE person_id = ?1)', check: async (ctx, row) => (await ctx.read('assignments', row.assignment_id)).length === 1 },
  },
  async before(ctx, entity, row, before) {
    if (entity === 'engagements' && row?.billing === HOURLY && !row.rate_cents) throw new ctx.Refused(400, 'A seat billed by the hour needs its rate');
    if (entity !== 'pay_terms' || !row) return;
    if (row.end_date && row.end_date < row.start_date) throw new ctx.Refused(400, 'It ends before it starts');
    // Two at once for the same work would pay the person twice. "All their work" covers every seat.
    const { results } = await ctx.db.prepare("SELECT id FROM pay_terms WHERE person_id = ?1 AND id <> ?2 AND (engagement_id IS NULL OR ?3 IS NULL OR engagement_id = ?3) AND start_date <= ?4 AND COALESCE(end_date, '9999') >= ?5")
      .bind(row.person_id, before?.id ?? 0, row.engagement_id, row.end_date ?? '9999', row.start_date).all();
    if (results.length) throw new ctx.Refused(409, 'They already have pay for those dates. End the other one first');
  },
  forecast: forecastLines,
  receive: {
    // One item per person, client and day, from a time tracker, a file, or the time module, which knows the person and the seat by id. What someone typed here is never replaced.
    async hours(ctx, source, list) {
      const all = async (q, ...a) => (await ctx.db.prepare(q).bind(...a).all()).results;
      const people = await all('SELECT id, name, billing_name, email FROM people');
      const seats = await all('SELECT a.id, a.person_id, a.engagement_id, a.start_date, a.end_date, c.name, c.legal_name, c.billing_name FROM assignments a JOIN engagements e ON e.id = a.engagement_id JOIN clients c ON c.id = e.client_id');
      const gone = list.filter((x) => x.void || x.hours === 0).map((x) => x.external_id);
      if (gone.length) await ctx.db.prepare('DELETE FROM worklogs WHERE source = ?1 AND external_id IN (SELECT value FROM json_each(?2))').bind(source, JSON.stringify(gone)).run();
      const held = [];
      const rows = [];
      const named = (r, name) => [r.billing_name, r.name, r.legal_name].some((n) => n && same(n) === same(name));
      const days = JSON.stringify([...new Set(list.map((x) => x.date))]);
      const taken = new Map((await all('SELECT assignment_id, date, source, external_id FROM worklogs WHERE date IN (SELECT value FROM json_each(?1))', days)).map((w) => [`${w.assignment_id}|${w.date}`, w]));
      for (const x of list.filter((y) => !gone.includes(y.external_id))) {
        const hold = (reason) => held.push({ item: x, reason });
        if (!/^\d{4}-\d{2}-\d{2}$/.test(x.date ?? '') || !(x.hours > 0 && x.hours <= 24)) { hold('The date or the hours cannot be read'); continue; }
        const who = people.filter((p) => (x.person?.id ? p.id === x.person.id : (x.person?.email && p.email?.toLowerCase() === x.person.email.toLowerCase()) || (x.person?.name && named(p, x.person.name))));
        if (who.length !== 1) { hold(`We do not know who this is: ${x.person?.name ?? x.person?.email ?? 'no name'}`); continue; }
        const fits = seats.filter((s) => s.person_id === who[0].id && s.start_date <= x.date && (!s.end_date || s.end_date >= x.date) && (!x.engagement_id || s.engagement_id === x.engagement_id) && (!x.client?.name || named(s, x.client.name)));
        if (fits.length !== 1) { hold(`${who[0].name} has ${fits.length ? 'several seats' : 'no seat'}${x.client?.name ? ` at ${x.client.name}` : ''} on that day`); continue; }
        const key = `${fits[0].id}|${x.date}`;
        const had = taken.get(key);
        if (had && (had.source !== source || had.external_id !== x.external_id)) { hold(`${who[0].name} already has hours on that day`); continue; }
        taken.set(key, { source, external_id: x.external_id });
        rows.push({ external_id: x.external_id, assignment_id: fits[0].id, date: x.date, hours: Math.round(x.hours * 100) / 100, days: Math.max(0.1, Math.min(1, Math.round((x.hours / 8) * 100) / 100)), note: x.note ?? null });
      }
      await upsert(ctx.db, 'worklogs', source, rows);
      return held;
    },
  },
  routes: {
    // One draft per seat and month. Safe to press twice: months already invoiced are skipped.
    'POST draft-invoices': async (ctx, body) => {
      const month = body?.month;
      if (!ctx.canWrite('invoices')) throw new ctx.Refused(403, 'Not allowed');
      if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(month ?? '')) throw new ctx.Refused(400, 'Pick a month');
      const invoices = (await ctx.read('invoices')).filter((i) => i.period === month && i.status !== 'void');
      let made = 0;
      const d = { assignments: await ctx.read('assignments'), worklogs: await ctx.read('worklogs') };
      const waiting = await hoursWaiting(ctx, month);
      const clients = await ctx.read('clients');
      for (const s of await ctx.read('engagements')) {
        // Hours can still grow until the month is over and every week of it is approved.
        if (s.billing === HOURLY && (monthEnd(month) >= ctx.today || waiting.some((w) => w.engagement_id === s.id))) continue;
        const amount = seatBill(s, month, d)?.amount;
        const pays = payer(clients, s.client_id);
        // An invoice with no seat may already cover the whole client: leave it to a person.
        if (!amount || invoices.some((i) => i.engagement_id === s.id || (i.client_id === pays && !i.engagement_id))) continue;
        const issue = issueDate(s, month);
        const row = { client_id: pays, engagement_id: s.id, period: month, amount_cents: amount, issue_date: issue, due_date: addDays(issue, PAY_DAYS), status: 'draft' };
        const { id } = await ctx.insert('invoices', row);
        await ctx.audit('add', 'invoices', id, null, row);
        made += 1;
      }
      return { made };
    },
  },
};
