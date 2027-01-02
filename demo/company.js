// An invented services firm for demos and tests. Never real clients, people or amounts.
// Every date counts back from today, so a demo never looks old.
import { addDays, dayOf, monday, monthEnd, monthOf, shiftMonth } from '../core/dates.js';

const RATE = 4100; // invented: Colombian pesos for one dollar
const q = (v) => (v === null || v === undefined ? 'NULL' : typeof v === 'number' ? String(v) : `'${String(v).replaceAll("'", "''")}'`);
const ins = (table, cols, rows) => `INSERT INTO ${table} (${cols}) VALUES\n${rows.map((r) => `(${r.map(q).join(', ')})`).join(',\n')};`;

// With the client dashboards on, one firm brings two of the clients. The billing system bills the firm.
const PARTNER = [5, 'Ridge Advisors'];
const BROUGHT = [3, 4];
const PAY = { 'Ana Demo': 1200, 'Leo Demo': 1100, 'Carla Demo': 1650, 'Beto Demo': 3000, 'Iris Demo': 1050 };
// Nora bills and earns by the hour. The same hours feed the hub and the invented billing system.
const [NORA_RATE, NORA_PAY] = [28, 13];
const noraDays = (month, today) => Array.from({ length: 31 }, (_, i) => `${month}-${String(i + 1).padStart(2, '0')}`)
  .filter((x) => dayOf(month, Number(x.slice(8))) === x && x < today && ![0, 6].includes(new Date(`${x}T12:00:00Z`).getUTCDay()))
  .map((x) => [x, [2, 2.5, 3, 2.5][Number(x.slice(8)) % 4]]);
const noraHours = (month, today) => noraDays(month, today).reduce((t, [, n]) => t + n, 0);

/* Six approved weeks, last week waiting in every possible way, this week so far, and two reports of missed time: one waiting, one answered. Each day: [seat or null for internal work, hours, note]. */
function clock({ today, from, team }) {
  const now = monday(today);
  const last = addDays(now, -7);
  const DAYS = {
    1: (w, i) => [[1, 4.5, 'Bills'], [1, [3.5, 4, 3.75, 4.25, 3][i], i === 2 ? 'Vendor calls' : 'Bank coding']],
    2: () => [[3, 3.5, 'Month-end close'], [3, 2.5, 'Cash flow report']],
    3: (w, i) => [[2, 4, 'Reconciliations'], [2, i === 4 ? 3.5 : 4.25, 'Owner statements']],
    4: (w, i) => [[[1, 2, 3, 1, 2][i], 2.5, 'Review of the week'], [null, 2, 'Team and hiring'], [[2, 3, 1, 3, 1][i], 1.5, 'Call with the client']],
    5: (w, i, date) => noraDays(date.slice(0, 7), today).filter(([x]) => x === date).map(([, n]) => [4, n, 'Bank coding']),
    6: (w, i) => (w === last ? [[5, 5, 'Bills'], [5, [5.5, 4.5, 4, 5, 4.75][i], 'Vendor emails']] : [[5, 4, 'Bills'], [5, 4, 'Vendor emails']]),
  };
  const entries = [];
  const weeks = [];
  const days = [];
  for (let w = from; w <= now; w = addDays(w, 7)) {
    for (const [person, plan] of Object.entries(DAYS)) {
      const id = Number(person);
      let total = 0;
      for (let i = 0; i < 5; i += 1) {
        const date = addDays(w, i);
        let at = Date.parse(`${date}T13:00:00Z`) + ((id * 7 + i * 5) % 20) * 60000;
        for (const [seat, hours, note] of date < today ? plan(w, i, date) : []) {
          const seated = team.find((a) => a[1] === seat && a[2] === id);
          if (seat && seated[3] > date) continue;
          const end = at + hours * 3600000;
          entries.push([id, seat, date, new Date(at).toISOString(), new Date(end).toISOString(), note, id === 6 && w === last && i < 3 ? 'typed' : 'timer']);
          at = end + 45 * 60000;
          total += hours;
          if (seat && w < last) days.push([seated[0], date, hours, note, `${id}|${seat}|${date}`]);
        }
      }
      const by = id === 4 ? 'Olivia' : 'Leo';
      if (!total) continue;
      if (w < last) weeks.push([id, w, 'approved', total, null, `${addDays(w, 4)}T22:00:00.000Z`, by, `${addDays(w, 8)}T15:00:00.000Z`, null]);
      // Carla has not sent last week, and Nora's came back with a question.
      else if (w === last && id !== 3) weeks.push([id, w, id === 5 ? 'returned' : 'sent', total, id === 1 ? 'Pat asked for vendor calls again.' : null, `${addDays(w, 4)}T22:00:00.000Z`, id === 5 ? by : null, id === 5 ? `${now}T15:00:00.000Z` : null, id === 5 ? 'Which report was Thursday for? Gia will ask.' : null]);
    }
  }
  const logs = new Map();
  for (const [seat, date, hours, note, key] of days) { const had = logs.get(key); if (had) { had[3] += hours; had[2] = Math.min(1, Math.round(had[3] * 12.5) / 100); had[4] += `; ${note}`; } else logs.set(key, [seat, date, Math.max(0.1, Math.min(1, Math.round(hours * 12.5) / 100)), hours, note, 'timer', key]); }
  const missed = (person, seat, date, from, to, reason, more = ['waiting', null, null, null]) => [person, seat, date, `${date}T${from}:00.000Z`, `${date}T${to}:00.000Z`, reason, `${date}T23:58:00.000Z`, ...more];
  const reports = [missed(1, 1, addDays(today, -1), '22:40', '23:25', 'Pat called after I had stopped the timer.'),
    missed(6, 5, addDays(last, 3), '23:20', '23:50', 'Vendor call after hours.', ['declined', 'Olivia', `${addDays(last, 4)}T15:00:00.000Z`, 'That call is inside your afternoon stretch already.'])];
  return [ins('time_reports', 'person_id, engagement_id, date, start_at, end_at, reason, sent_at, state, by_name, at, comment', reports), ins('time_entries', 'person_id, engagement_id, date, start_at, end_at, note, source', entries), ins('time_weeks', 'person_id, week_start, state, hours, note, sent_at, by_name, at, comment', weeks), ins('worklogs', 'assignment_id, date, days, hours, note, source, external_id', [...logs.values()])];
}

/* ---------- what the hub knows on its own ---------- */
export function seed({ today, modules }) {
  const now = monthOf(today);
  const m = (n) => shiftMonth(now, n);
  const d = (n) => addDays(today, n);
  const on = (name) => modules.includes(name);
  const at = (n, time = '15:00:00') => `${d(n)}T${time}Z`;
  const out = [
    ins('people', 'id, name, country', [[1, 'Ana Demo', 'Colombia'], [2, 'Beto Demo', 'Argentina'], [3, 'Carla Demo', 'Peru'], [4, 'Leo Demo', 'Colombia'], ...(on('services') ? [[5, 'Nora Demo', 'Mexico'], [6, 'Iris Demo', 'Colombia']] : [])]),
    ins('users', 'email, name, role, person_id', [['owner@demo.test', 'Olivia', 'owner', null], ['lead@demo.test', 'Leo', 'lead', 4], ['ana@demo.test', 'Ana', 'member', 1], ['assistant@demo.test', 'Sol', 'assistant', null]]),
    ins('clients', 'id, name, legal_name, status, contacts, systems', [[1, 'Harbor Homes', 'Harbor Homes LLC', 'active', 'Pat Doe, COO', 'QuickBooks'], [2, 'Maple Property Group', 'Maple Property Group LLC', 'active', 'Robin Roe, Controller', 'AppFolio'], [3, 'Birch Dental', 'Birch Dental Inc', 'active', 'Sam Poe, Owner', 'Xero'], ...(on('services') ? [[4, 'Olive Studio', 'Olive Studio LLC', 'active', 'Gia Coe, Founder', 'QuickBooks']] : [])]),
  ];
  if (on('crm')) {
    out.push(ins('deals', 'id, title, client_id, contact, owner, source, kind, stage_id, position, stage_since, amount_cents, billing, cost_cents, expected_start, next_step, next_date, notes, lost_reason', [
      [1, 'Harbor: second clerk', 1, 'Pat Doe', 'Leo', 'Account review', 'upsell', 2, 1, d(-6), 260000, 'monthly', 125000, d(33), 'Offer it on the review call', d(2), 'Bills are up since October and Pat wants vendor calls off the team.', null],
      [2, 'Cedar Foods', null, 'Lee Moe, CFO', 'Olivia', 'LinkedIn', 'new', 3, 1, d(-5), 310000, 'monthly', 170000, d(26), 'Follow up on the proposal', today, null, null],
      [3, 'Juniper Hotels', null, 'Kim Foe', 'Olivia', 'Referral', 'new', 3, 2, d(-22), 590000, 'monthly', null, null, 'Answer their security questions', d(-2), null, null],
      [4, 'Alder Clinics', null, 'Max Loe', 'Leo', 'Website', 'new', 1, 1, d(-2), 260000, 'monthly', null, null, 'First call', d(5), null, null],
      [5, 'Willow Lofts', null, 'Ray Zoe', 'Leo', 'LinkedIn', 'new', 1, 2, d(-26), null, 'monthly', null, null, null, null, null, null],
      [6, 'Aspen Builders', null, 'Jo Voe, Owner', 'Olivia', 'Referral', 'new', 4, 1, d(-3), 420000, 'monthly', null, d(19), 'Signed agreement back', d(2), 'AP and AR clerk plus part of a senior.', null],
      [7, 'Birch Dental', 3, 'Sam Poe', 'Olivia', 'Website', 'new', 5, 1, d(-15), 590000, 'monthly', 300000, d(-9), null, null, null, null],
      [8, 'Spruce Retail', null, 'Al Noe', 'Leo', 'LinkedIn', 'new', 6, 1, d(-28), 260000, 'monthly', null, null, null, null, null, 'Hired in house'],
      [9, 'Cedar Foods: books clean-up', null, 'Lee Moe, CFO', 'Olivia', 'LinkedIn', 'new', 2, 2, d(-5), 180000, 'once', 60000, d(26), 'Send the price with the proposal', d(1), null, null]]));
    const leo = ['Leo', 'lead@demo.test'];
    const olivia = ['Olivia', 'owner@demo.test'];
    out.push(ins('notes', 'deal_id, client_id, kind, body, at, author, email', [
      [1, null, 'moved', 'Added in Lead', at(-12), ...leo], [1, null, 'call', 'Pat said bills keep piling up on Mondays. Open to a second person if the review goes well.', at(-6), ...leo], [1, null, 'moved', 'Lead to Call', at(-6, '15:02:00'), ...leo],
      [2, null, 'call', 'Good first call. They close the books in 20 days and want 8.', at(-8), ...olivia], [2, null, 'moved', 'Call to Proposal', at(-5), ...olivia], [2, null, 'email', 'Sent the proposal for a senior accountant.', at(-5, '15:05:00'), ...olivia],
      [3, null, 'meeting', 'Met Kim and their IT lead. They want to know how logins are handled.', at(-22), ...olivia], [6, null, 'email', 'Agreement sent. Jo will sign this week.', at(-3), ...olivia],
      [null, 2, 'call', 'Robin: the last two owner statements were on time. Much better.', at(-14), ...leo]]));
  }
  if (on('hiring')) {
    out.push(ins('candidates', 'id, name, role, email, country, client_id, source, owner, english, test_result, stage_id, position, stage_since, asks_cents, pay_cents, expected_start, next_step, next_date, notes, lost_reason', [
      [1, 'Mara Demo', 'Accounting Clerk', 'mara@demo.test', 'Colombia', 1, 'LinkedIn', 'Leo', 'C1', '92 of 100', 5, 1, d(-1), 120000, 115000, d(18), 'Hear back on the offer', d(1), 'Three years in property accounting.', null],
      [2, 'Teo Demo', 'Senior Accountant', 'teo@demo.test', 'Argentina', null, 'Referral', 'Olivia', 'B2', '84 of 100', 4, 1, d(-3), 190000, null, null, 'Meets Robin on a call', d(2), null, null],
      [3, 'Luz Demo', 'Accounting Clerk', null, 'Peru', 1, 'LinkedIn', 'Leo', 'B2', null, 3, 1, d(-9), 110000, null, null, 'Send back the test', d(-1), null, null],
      [4, 'Gael Demo', 'Accounting Clerk', null, 'Mexico', null, 'Website', 'Leo', null, null, 1, 1, d(-1), null, null, null, 'First call', d(3), null, null],
      [5, 'Nico Demo', 'Accounting Clerk', null, 'Chile', null, 'Website', 'Leo', null, null, 1, 2, d(-7), null, null, null, null, null, null, null],
      [6, 'Vera Demo', 'Controller', null, 'Colombia', null, 'Referral', 'Olivia', 'C1', null, 7, 1, d(-20), 420000, null, null, null, null, null, 'Asks more than the role pays. Good for a bigger one']]));
    out.push(ins('candidate_notes', 'candidate_id, kind, body, at, author, email', [
      [1, 'call', 'Clear English, knows the same system Harbor uses.', at(-10), 'Leo', 'lead@demo.test'], [1, 'meeting', 'Met Pat. They want her to start next month.', at(-2), 'Leo', 'lead@demo.test'], [1, 'moved', 'Client interview to Offer', at(-1), 'Olivia', 'owner@demo.test']]));
  }
  if (on('documents') && on('crm')) {
    out.push(ins('documents', 'id, template, title, number, client_id, deal_id, status, typed, made_on', [
      [1, 'nda', 'Mutual NDA', null, 3, 7, 'draft', '{}', d(-15)], [2, 'agreement', 'Services agreement', 'BRC-8034', 3, 7, 'draft', JSON.stringify({ duties: 'Close the books each month\nCash flow report each week\nReview the work of the clerk' }), d(-15)]]));
  }
  if (on('files')) {
    const kb = (n) => n * 1024;
    const signed = (id, client, kind, title, date, shown, size, state = 'in use') => [id, client, kind, title, date, state, shown, `files/demo-${id}.pdf`, kb(size), `demo-${id}`, date, 'Olivia'];
    out.push(ins('files', 'id, client_id, kind, title, signed_on, state, shown, file_key, size, sha256, added_on, added_by', [
      signed(1, 1, 'agreement', 'Services agreement', `${m(-6)}-01`, 'yes', 284), signed(2, 1, 'NDA', 'Mutual NDA', `${m(-7)}-20`, 'yes', 121), signed(3, 1, 'tax form', 'W-9 2026', `${m(-6)}-04`, 'no', 98),
      signed(4, 2, 'agreement', 'Services agreement', `${m(-4)}-01`, 'yes', 301), signed(5, 2, 'agreement', 'Services agreement, first version', `${m(-5)}-22`, 'no', 296, 'old')]));
  }
  if (on('portal') && on('services')) {
    out.push(ins('cards', 'person_id, line, agreed', [[1, 'English C1. Three years in property accounting.', 'yes'], [3, 'English C1. Certified in AppFolio.', 'yes'], [5, 'English C1. QuickBooks every day.', 'yes'], [6, null, 'no']]));
    // A partner: the firm that hires us for two of its own clients, and pays.
    out.push(ins('clients', 'id, name, legal_name, status, contacts', [[PARTNER[0], PARTNER[1], 'Ridge Advisors LLC', 'active', 'Dana Moe, CPA']]), `UPDATE clients SET partner_id = ${PARTNER[0]} WHERE id IN (${BROUGHT});`);
    out.push(ins('portal_logins', 'id, client_id, name, email, last_seen', [[1, 1, 'Pat Doe', 'pat@demo.test', d(-1)], [2, PARTNER[0], 'Dana Moe', 'dana@demo.test', d(-3)]]));
    out.push(ins('portal_checks', 'client_id, item, at, author', [1, PARTNER[0]].flatMap((c) => ['billing', 'read', 'agreed', 'list'].map((i) => [c, i, at(-12), 'Olivia'])).concat([[2, 'billing', at(-2), 'Olivia']])));
    out.push(ins('portal_open', 'client_id, at, author', [[1, at(-11), 'Olivia'], [PARTNER[0], at(-11), 'Olivia']]));
    out.push(ins('settings', 'key, value', [['portal_name', 'Example Accounting Co'], ['portal_contact', 'Olivia'], ['portal_email', 'olivia@demo.test']]));
  }
  if (on('services')) {
    const start = { 1: `${m(-6)}-01`, 2: `${m(-4)}-03`, 3: d(-9), 4: `${m(-3)}-01`, 5: `${m(-1)}-12` };
    out.push(ins('engagements', 'id, client_id, role, agreement_no, fee_cents, hours_week, start_date, scope, scope_triggers', [
      [1, 1, 'Accounting Clerk', 'HRB-5521', 260000, 40, start[1], 'Bills, bank coding, tenant invoices', 'New entity, new role, more properties'], [2, 2, 'Senior Accountant', 'MPL-3310', 310000, 40, start[2], 'Reconciliations, owner statements', 'New entity, more properties'], [3, 3, 'Controller', 'BRD-8034', 590000, 30, start[3], 'Month-end close, cash flow report', 'New entity, role or hours'], [5, 4, 'Payables Clerk', 'OLV-2207', 230000, 40, start[5], 'Bills and vendor emails', 'New entity']]));
    out.push(ins('engagements', 'id, client_id, role, agreement_no, billing, fee_cents, rate_cents, hours_week, start_date, scope', [[4, 4, 'Bookkeeper', 'OLV-2206', 'by the hour', 150000, NORA_RATE * 100, 12, start[4], 'Bank coding and monthly reports, as needed']]));
    out.push(ins('pay_terms', 'person_id, basis, amount_cents, hours_month, start_date, pay_day, pay_month', [
      [1, 'fixed', PAY['Ana Demo'] * 100, null, start[1], 28, 'same month'], [4, 'fixed', PAY['Leo Demo'] * 100, null, start[1], 28, 'same month'], [3, 'fixed', PAY['Carla Demo'] * 100, null, `${m(-4)}-01`, 28, 'same month'],
      [2, 'fixed', PAY['Beto Demo'] * 100, null, start[3], 28, 'same month'], [5, 'by the hour', NORA_PAY * 100, 53, start[4], 5, 'month after'], [6, 'fixed', PAY['Iris Demo'] * 100, null, start[5], 28, 'same month']]));
    const team = [[1, 1, 1, start[1], 40], [2, 2, 3, start[2], 40], [3, 3, 2, start[3], 30], [4, 1, 4, start[1], 8], [5, 2, 4, start[2], 7], [6, 3, 4, start[3], 6], [7, 4, 5, start[4], null], [8, 5, 6, start[5], null]];
    out.push(ins('assignments', 'id, engagement_id, person_id, start_date, hours_week', team));
    // One invoice to the partner with a line for each of its accounts, as Alegra's own are read once someone ties them to a seat.
    if (on('portal') && on('financials')) out.push(ins('invoices', 'client_id, engagement_id, period, number, amount_cents, issue_date, due_date, status', [[PARTNER[0], 3, today.slice(0, 7), 'RDG-12', 132000, d(-2), d(5), 'sent'], [PARTNER[0], 5, today.slice(0, 7), 'RDG-12', 230000, d(-2), d(5), 'sent']]));
    // With the timer, the last six weeks come from it and the months before keep the days typed by hand.
    const timer = on('time') ? addDays(monday(today), -42) : today;
    if (on('time')) out.push(...clock({ today, from: timer, team }));
    const logs = [[1, d(-1)], [1, d(-2)], [1, d(-5)], [2, d(-1)], [3, d(-1)]];
    for (let i = -6; i < 0; i += 1) { logs.push([4, `${m(i)}-02`], [4, `${m(i)}-04`]); if (i >= -4) logs.push([5, `${m(i)}-05`], [5, `${m(i)}-09`], [5, `${m(i)}-10`]); }
    out.push(ins('worklogs', 'assignment_id, date, days', logs.filter((x) => !on('time') || x[1] < timer).map((x) => [...x, 1])));
    out.push(ins('worklogs', 'assignment_id, date, days, hours', [-3, -2, -1, 0].flatMap((i) => noraDays(m(i), today).filter(([date]) => date < timer).map(([date, n]) => [7, date, 0.5, n]))));
  }
  if (on('workload')) {
    const extra = { 5: 'Weekly occupancy report', 9: 'Setting up two new properties', 12: 'Vendor calls' };
    const wave = [2, -3, 4, 0, -2, 3, 1, -4, 2, 3, -1, 0, 2];
    const rows = [];
    for (let i = 0; i < 13; i += 1) {
      const week = addDays(monday(today), -7 * (13 - i));
      const g = Math.max(0, i - 4);
      rows.push([1, week, 39 + Math.round(g * 0.65), Math.round(60 + g * 3.1 + wave[i]), Math.round(208 + g * 8 + wave[i] * 3), 8 + (i > 5) + (i > 8), extra[i] ?? null], [2, week, 40 + Math.sign(wave[i]), 34 + wave[i], 150 + wave[i] * 2, 12, null]);
    }
    out.push(ins('workloads', 'engagement_id, week_start, hours, bills, transactions, properties, extra', rows));
  }
  if (on('reviews')) {
    out.push(ins('reviews', 'id, client_id, kind, due_date, status, outcome, team_asks', [
      [1, 1, '30-day', `${m(-5)}-01`, 'done', 'business as usual', null], [2, 1, '60-day', `${m(-4)}-01`, 'done', 'business as usual', null], [3, 1, 'quarterly', d(2), 'client asked', null, 'One person to ask about late vendor bills, and an answer within two days.'],
      [4, 2, '30-day', `${m(-3)}-02`, 'done', 'business as usual', null], [5, 2, '60-day', `${m(-2)}-02`, 'done', 'fix plan', null], [6, 2, 'quarterly', d(19), 'team asked', null, null], [7, 3, '30-day', d(21), 'planned', null, null], [8, 3, '60-day', d(51), 'planned', null, null], ...(on('services') ? [[9, 4, '30-day', d(9), 'internal done', null, null]] : [])]));
    out.push(ins('client_surveys', 'review_id, respondent, date, overall, person_score, company_score, keep, change, scope_changes, wish', [
      [2, 'Pat Doe', dayOf(m(-5), 28), 8, 8, 8, 'Clear emails', 'Earlier weekly report', null, null], [3, 'Pat Doe', d(-2), 9, 10, 9, 'Quick replies', null, 'Two more properties since October', 'Vendor calls'], [5, 'Robin Roe', dayOf(m(-3), 30), 6, 7, 6, 'Good detail', 'Owner statements came late twice', null, null]]));
    out.push(ins('team_surveys', 'review_id, person_id, date, seat_score, workload, hours_week, extra_tasks, company_score, for_client, share_ok', [[3, 1, d(-12), 8, 'alta', 45, 'A new weekly report', 9, 'One person to ask about the late bills', 'sí'], [5, 3, dayOf(m(-3), 28), 6, 'alta', 44, null, 7, null, null], [6, 3, d(-1), 7, 'alta', 43, null, 8, 'Bills that arrive before the 25th', 'sí']]));
    out.push(ins('actions', 'client_id, review_id, title, owner, due_date, status', [[1, 3, 'Agree a list of included reports', 'Leo', d(6), 'open'], [2, 5, 'Owner statements out by day 5', 'Carla', d(-11), 'done'], [2, 5, 'Check in with Robin before the review', 'Leo', d(7), 'open']]));
  }
  if (on('pending')) out.push(ins('pendings', 'title, who, detail, advice, due_date, status, answer, why, came_from, important', [
    ['Sign the Harbor Homes amendment', 'Sam', 'The client signed and sent it back. Our signature line is still empty.', 'Sign the copy they returned, send it, and add it to their signed files.', d(0), 'open', null, 'Without our signature the fee and the notice are not agreed.', 'Found when the signed files were added.', 'no'],
    ['Which bank balance is too low?', 'Olivia', 'With a minimum, the hub warns you before you get there.', 'One month of pay.', null, 'open', null, 'A late client should not stop the pay of the team.', 'Cash page: the line is empty.', 'yes'],
    ['One password manager for the team', 'Olivia', 'Some shared logins still live in a spreadsheet.', 'Pick one this month and move them.', d(5), 'open', null, null, null, 'no'],
    ['Tell Maple about the second person', 'Sam', null, 'A short note before they find out another way.', null, 'open', null, null, null, 'no'],
    ['Governing law in the new agreement', 'Lawyer', 'The draft leaves it in yellow.', null, null, 'open', null, null, null, 'no'],
    ['Notice for a seat that ends early', 'Olivia', null, null, null, 'answered', '60 days, as in the other agreements.', null, null, 'no']]));
  // Tasks shared with the team, and what people wrote on them.
  if (on('pending')) {
    out.push(ins('pendings', 'title, who, detail, advice, due_date, status, client_id, person_id, shared, why', [
      ['Owner statements for Harbor Homes', 'Ana Demo', 'The statements of last month, one for each property.', 'Send them to Pat before the review.', d(3), 'doing', 1, 1, 'yes', 'The client asked for them earlier in the last survey.'],
      ['Clean the list of vendors', 'Leo Demo', 'Maple has the same vendor written in two or three ways.', 'Join them, and write here the ones you are not sure about.', d(9), 'open', 2, 4, 'yes', null],
      ['New calendar for month end', 'Ana Demo', null, 'Read it and say if the dates work for you.', null, 'done', 1, 1, 'yes', null]]));
    const at = (n, hour) => `${d(n)}T${hour}:00.000Z`;
    out.push(ins('pending_notes', 'pending_id, kind, body, at, author, email', [
      [2, 'note', 'The bank charges a fee under 5,000. Maybe that is our number?', at(-1, '15:20'), 'Sam', 'sam@demo.test'],
      [7, 'moved', 'Started it', at(-2, '14:05'), 'Ana', 'ana@demo.test'], [7, 'note', 'Nine of twelve are ready. Pat has to confirm the rent of unit 4.', at(-1, '16:40'), 'Ana', 'ana@demo.test'],
      [7, 'note', 'I wrote to Pat this morning.', at(0, '13:10'), 'Leo', 'lead@demo.test'], [9, 'moved', 'Marked it done', at(-4, '17:30'), 'Ana', 'ana@demo.test']]));
  }
  // Where its owner wants it to be. The hub knows every number but the last one; the next steps are tasks of the list above.
  if (on('home')) {
    const to = monthEnd(m(9));
    out.push(ins('goals', 'id, title, why, measure, unit_name, start_date, start_value, due_date, target_value, moves_1, moves_2, moves_3, status', [
      ...(on('financials') ? [[1, 'Bill 25,000 a month', 'It pays for a second team lead without touching our savings.', 'revenue', null, monthEnd(m(-6)), 2600, to, 25000, 'seats', 'fee-per-seat', 'clients', 'active'],
        [2, 'Keep half of every dollar', 'Under that, one slow client takes the profit of a month.', 'gross-margin', null, monthEnd(m(-6)), 11, to, 50, 'cost-per-seat', 'fee-per-seat', null, 'active'],
        [3, 'Three months of costs in the bank', 'A client that pays late should not be felt by the team.', 'cash', null, d(-60), 9000, to, 45000, 'revenue', 'gross-margin', null, 'active']] : []),
      ...(on('services') ? [[4, 'No client bigger than half', 'If the biggest one leaves, we keep working.', 'top-client', null, monthEnd(m(-5)), 60, to, 50, 'clients', 'revenue', null, 'active']] : []),
      [5, 'Publish 24 articles', 'Half of the calls come from people who read us first.', 'typed', 'Articles published', d(-150), 0, addDays(to, -90), 24, null, null, null, 'active']]));
    out.push(ins('goal_values', 'goal_id, date, value', [[5, d(-120), 2], [5, d(-85), 4], [5, d(-50), 7], [5, d(-8), 10]]));
    if (on('pending')) out.push(ins('goal_steps', 'goal_id, pending_id', [[3, 2], [4, 4], ...(on('financials') ? [[1, 1], [1, 9]] : [])]));
  }
  if (on('guides')) out.push(ins('guides', 'title, body', [['How we run a review', 'One call, twenty minutes.\n\n## Before\n- Send the team survey, then meet our own person ten days ahead\n- Send the client survey after that\n- Read the workload of the seat\n\n## On the call\n1. Listen: what works, what to change\n2. Tell them what our team needs\n3. What comes next']]));
  if (on('financials')) {
    out.push(ins('rates', 'month, currency, per_unit', Array.from({ length: 8 }, (_, i) => [m(i - 6), 'COP', RATE])));
    out.push(ins('categories', 'name, kind', [['Consultants', 'direct cost'], ['Office rent', 'expense'], ['Software', 'expense'], ['Accountant', 'expense'], ['Taxes', 'below EBITDA']]));
    const person = (id, label, usd, from) => [label, 'direct cost', null, id, usd * 100, 'month', from, 28, 'same month'];
    out.push(ins('plan_items', 'label, kind, category, person_id, amount_cents, every, start_month, pay_day, pay_month', [
      // With seats, what each person earns lives in their pay, not in the plan.
      ...(on('services') ? [] : [person(1, 'Ana', PAY['Ana Demo'], m(-6)), person(4, 'Leo, account lead', PAY['Leo Demo'], m(-6)), person(3, 'Carla', PAY['Carla Demo'], m(-4)), person(2, 'Beto', PAY['Beto Demo'], now)]),
      ['Office', 'expense', 'Office rent', null, 45000, 'month', m(-6), 5, 'same month'], ['Claude, Google, QuickBooks', 'expense', 'Software', null, 32000, 'month', m(-6), 12, 'same month'],
      ['Outside accountant', 'expense', 'Accountant', null, 24000, 'month', m(-6), 20, 'same month'], ['Income tax advance', 'below EBITDA', 'Taxes', null, 60000, 'quarter', m(-4), 15, 'same month'],
      ['New laptop for Beto', 'expense', 'Equipment', null, 140000, 'once', m(1), 10, 'same month']]));
    // Without seats, the fees of the clients they already have are typed in the plan.
    if (!on('services')) out.push(ins('plan_items', 'label, kind, client_id, amount_cents, every, start_month, pay_day, pay_month', [['Harbor Homes, monthly fee', 'revenue', 1, 260000, 'month', m(-6), 5, 'month after'], ['Maple Property Group, monthly fee', 'revenue', 2, 310000, 'month', m(-4), 20, 'month after']]));
    // The plan they locked five months ago: no Birch Dental yet, a second client later than it came, and cheaper software.
    const line = (kind, key, name, usd) => ({ kind, key, name, amount: usd * 100, from: 'Plan' });
    const months = Object.fromEntries(Array.from({ length: 12 }, (_, i) => [m(i - 5), [line('revenue', 'client:1', 'Harbor Homes', 2600), ...(i > 0 ? [line('revenue', 'client:2', 'Maple Property Group', 3100), line('direct cost', 'person:3', 'Carla Demo', 1650)] : []), line('direct cost', 'person:1', 'Ana Demo', 1200), line('direct cost', 'person:4', 'Leo Demo', 1100), line('expense', 'what:office rent', 'Office rent', 450), line('expense', 'what:software', 'Software', 180), line('expense', 'what:accountant', 'Accountant', 240)]]));
    out.push(ins('plans', 'name, start_month, locked_at, locked_by, body', [[`Plan ${m(-5).slice(0, 4)}`, m(-5), `${m(-5)}-01T14:00:00Z`, 'Olivia', JSON.stringify(months)]]));
    out.push(ins('settings', 'key, value', [['cash_floor_cents', '800000']]));
    if (on('client-invoices')) out.push(ins('settings', 'key, value', [['ach_name', 'Example Accounting Co'], ['ach_bank', 'Example Bank'], ['ach_routing', '123456780'], ['ach_account', '000000000000'], ['ach_type', 'Checking']]));
  }
  if (on('month-end')) {
    out.push(ins('month_extras', 'id, month, side, who, what, amount_cents, due_date', [[1, m(-1), 'out', 'Leo Demo', 'Bonus for bringing Birch Dental', 15000, dayOf(m(-1), 28)]]));
    out.push(ins('payees', 'who, legal_name, document, person_id, address, country', [['Ana Demo', 'Ana Maria Demo Perez', 'ID 1.000.000.001', 1, '12 Example Street, Medellin', 'Colombia'], ['Leo Demo', 'Leonardo Demo Ruiz', 'ID 1.000.000.004', 4, null, null]]));
    if (on('services')) out.push(ins('person_invoices', 'person_id, month, number, date, total_cents, body, made_by, made_at', [[1, m(-1), '001', dayOf(m(-1), 26), PAY['Ana Demo'] * 100, JSON.stringify({ from: { legal_name: 'Ana Maria Demo Perez', document: 'ID 1.000.000.001', address: '12 Example Street, Medellin', country: 'Colombia' }, to: { name: 'Example Accounting Co', tax_id: 'ID 900.000.000', address: 'An invented address' }, lines: [{ what: 'Professional services', amount: PAY['Ana Demo'] * 100 }], currency: 'USD' }), 'Ana', `${dayOf(m(-1), 26)}T15:00:00Z`]]));
    out.push(ins('month_marks', 'month, line, label, side, done, amount_cents, note, by_name, at, paid_on, local_cents, paid_from', [
      [m(-1), 'extra:1', 'Leo Demo, Bonus for bringing Birch Dental', 'out', 1, 15000, null, 'Sol', `${dayOf(m(-1), 28)}T16:00:00Z`, dayOf(m(-1), 28), 15000 * RATE, 'Main bank account']]));
    out.push(ins('month_marks', 'month, line, label, side, done, amount_cents, note, by_name, at', [
      [m(-1), 'seat:4', 'Olive Studio, Bookkeeper', 'in', 0, null, 'Gia wants the list of hours with the invoice.', 'Sol', at(-2)]]));
  }
  return `${out.join('\n')}\n`;
}

/* ---------- what its billing system answers ----------
   Same shapes as Alegra's public docs: a Colombian company that invoices in dollars and pays most people in pesos. */
export function alegra({ today, modules = [] }) {
  const now = monthOf(today);
  const usd = { code: 'USD', symbol: '$', exchangeRate: RATE };
  const [invoices, bills, payments] = [[], [], []];
  let n = 100;
  const invoice = (who, date, due, total, paidOn) => {
    if (modules.includes('portal') && modules.includes('services') && BROUGHT.includes(Number(who[0]))) who = PARTNER;
    n += 1;
    const paid = paidOn && paidOn <= today;
    invoices.push({ id: String(n), date, dueDate: due, status: paid ? 'closed' : 'open', client: { id: String(who[0]), name: who[1], email: 'billing@example.com', address: { address: '12 Example Street', city: 'Austin, TX' } }, numberTemplate: { id: '1', prefix: 'D-', number: n }, currency: usd, total, items: [{ id: '1', name: 'Servicios de contabilidad', price: total, quantity: 1 }], totalPaid: paid ? total : 0, balance: paid ? 0 : total, payments: paid ? [{ id: `9${n}`, number: String(n), date: paidOn, amount: String(total), paymentMethod: 'transfer', status: 'open' }] : [] });
  };
  const bill = (name, date, usdAmount, inPesos = true) => {
    if (date > today) return;
    n += 1;
    const total = inPesos ? usdAmount * RATE : usdAmount;
    const due = addDays(date, 3);
    const paid = due <= today;
    bills.push({ id: String(n), date, dueDate: due, status: paid ? 'closed' : 'open', provider: { id: `p${name}`, name }, total, ...(inPesos ? {} : { currency: usd }), payments: paid ? [{ id: `8${n}`, number: String(n), date: due, amount: total, status: 'open' }] : [], purchases: { categories: [{ id: '51', name: 'Consultants', total }] } });
  };
  const spend = (category, label, date, usdAmount, currency) => {
    if (date > today) return;
    n += 1;
    const total = currency ? usdAmount : usdAmount * RATE;
    payments.push({ id: `7${n}`, date, type: 'out', status: 'open', amount: String(total), client: { id: label, name: label }, bankAccount: { id: '1', name: 'Bancolombia', type: 'bank' }, ...(currency ? { currency } : {}), categories: [{ id: category, name: category, price: total, quantity: 1 }] });
  };
  const [harbor, maple, birch, olive] = [[1, 'Harbor Homes LLC'], [2, 'MAPLE PROPERTY GROUP, LLC'], [3, 'Birch Dental Inc.'], [4, 'Olive Studio LLC']];
  for (let i = -6; i <= 0; i += 1) {
    const m = shiftMonth(now, i);
    const day = (x) => dayOf(m, x);
    if (i < 0) invoice(harbor, day(1), day(12), 2600, day(11)); else invoice(harbor, day(1), addDays(today, 3), 2600);
    if (i === -2) invoice(harbor, day(18), day(28), 900, day(27)); // a one-time clean-up
    if (i >= -4) { if (i < 0) invoice(maple, day(1), day(6), i === -4 ? 2900 : 3100, day(i === -1 ? 21 : 8)); else invoice(maple, day(1), addDays(today, -4), 3100); }
    bill('Ana Demo', day(25), PAY['Ana Demo']);
    bill('Leo Demo', day(25), PAY['Leo Demo']);
    // Last month is left half done on purpose: the hours of Olive Studio and what Nora earned are still open.
    if (modules.includes('services') && i >= -3 && i < -1) { const n2 = noraHours(m, today); invoice(olive, day(31), addDays(day(31), 5), n2 * NORA_RATE, addDays(day(31), 4)); bill('Nora Demo', day(31), n2 * NORA_PAY); }
    if (i >= -4) bill('Carla Demo', day(25), PAY['Carla Demo'] + (i === -1 ? 480 : 0), false);
    spend('Office rent', 'Office landlord', day(5), 450);
    spend('Software', 'Software', day(12), i >= -1 ? 320 : 180);
    spend('Accountant', 'Outside accountant', day(20), 240);
    if (i % 3 === -1) spend('Taxes', 'Tax office', day(15), 600);
  }
  invoice(birch, addDays(today, -9), addDays(today, -4), 4758.06, addDays(today, -2));
  spend('Software', 'Design tool', addDays(today, -6), 39, { code: 'EUR', symbol: '€', exchangeRate: 0 });
  const accounts = [{ id: '1', name: 'Bancolombia', type: 'bank', status: 'active', balance: 27880000 }, { id: '2', name: 'US account', type: 'bank', status: 'active', currency: { code: 'USD' }, balance: 5350.4 }, { id: '3', name: 'Company card', type: 'credit-card', status: 'active', balance: -1200000 }];
  const lists = { '/invoices': invoices, '/bills': bills, '/payments': payments, '/bank-accounts': accounts };
  // Stands in for fetch: same address, login, paging and order as the real thing.
  return async (address, { headers } = {}) => {
    const url = new URL(address);
    if (!headers?.Authorization?.startsWith('Basic ')) return Response.json({ code: 401 }, { status: 401 });
    const list = lists[url.pathname.replace('/api/v1', '')] ?? [];
    const start = Number(url.searchParams.get('start'));
    return Response.json([...list].sort((a, b) => (b.date ?? '').localeCompare(a.date ?? '')).slice(start, start + Math.min(30, Number(url.searchParams.get('limit')))));
  };
}
