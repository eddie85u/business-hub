/* Everything a client or a partner may see, and nothing else. The client dashboard will use this same file, so what an owner checks
   in "See as client" is what the client gets. Rules (PORTAL.md):
   - The scope is the client of the login and the clients it brought. It never comes from the request.
   - Each query names its columns and stays inside the scope. No "SELECT *" and no notes, contacts, costs, pay or hours worked, ever.
   - An expected fee of a seat billed by the hour is our own guess: the client reads its rate. */
import { HOURLY } from '../services/rules.js';
import { MOST, STATES, invoiceState } from './rules.js';

export async function clientView(db, client_id, today, has = () => true) {
  const all = async (q, ...a) => (await db.prepare(q).bind(...a).all()).results;
  const [me] = await all('SELECT id, name FROM clients WHERE id = ?1 AND partner_id IS NULL', client_id);
  if (!me) return null;
  const projects = await all("SELECT id, name, status FROM clients WHERE partner_id = ?1 AND status <> 'lead' ORDER BY name", client_id);
  const scope = JSON.stringify([client_id, ...projects.map((p) => p.id)]);
  const IN = 'IN (SELECT value FROM json_each(?1))';
  const project = (id) => projects.find((p) => p.id === id)?.name ?? null;
  const live = "(e.end_date IS NULL OR e.end_date >= ?2)";

  const seats = await all(`SELECT e.id, e.client_id, e.role, e.billing, e.fee_cents, e.rate_cents, e.hours_week, e.start_date, e.term_months, e.notice_days FROM engagements e WHERE e.client_id ${IN} AND ${live} ORDER BY e.start_date, e.id`, scope, today);
  const team = has('cards') ? await all(`SELECT p.id, p.name, c.line, e.client_id, e.role, min(a.start_date) AS since FROM assignments a JOIN engagements e ON e.id = a.engagement_id JOIN people p ON p.id = a.person_id JOIN cards c ON c.person_id = p.id
    WHERE e.client_id ${IN} AND ${live} AND c.agreed = 'yes' AND p.status <> 'ended' AND a.start_date <= ?2 AND (a.end_date IS NULL OR a.end_date >= ?2) GROUP BY p.id, e.id ORDER BY since, p.name`, scope, today) : [];
  // Only issued invoices: a draft, or one with no number yet, is still ours. And only those billed to this client: what a project paid us
  // directly, before or beside its partner, is between that project and us. The last ones, those to pay first, and each one whole.
  const invoices = has('invoices') ? await all(`SELECT i.id, i.number, i.period, i.issue_date, i.due_date, i.paid_date, i.status, i.amount_cents, i.client_id, e.role, e.client_id AS seat_client FROM invoices i LEFT JOIN engagements e ON e.id = i.engagement_id AND e.client_id ${IN}
    WHERE i.client_id = ?2 AND i.status IN ('sent', 'paid') AND i.number IS NOT NULL 
      AND i.number IN (SELECT number FROM invoices WHERE client_id = ?2 AND status IN ('sent', 'paid') AND number IS NOT NULL GROUP BY number ORDER BY min(status = 'paid' OR paid_date IS NOT NULL), max(COALESCE(issue_date, period)) DESC LIMIT ${MOST + 1})
    ORDER BY (i.status = 'paid' OR i.paid_date IS NOT NULL), COALESCE(i.issue_date, i.period) DESC, i.id DESC`, scope, client_id) : [];
  // Its own papers: one set with us, not one for each project.
  const papers = has('files') ? await all("SELECT id, title, kind, signed_on FROM files WHERE client_id = ?1 AND shown = 'yes' AND state = 'in use' AND kind <> 'tax form' ORDER BY kind, signed_on", client_id) : [];

  // One paper invoice can be several rows here, one for each seat, with the same number. The client got one, so it reads one, with its lines.
  const bills = [];
  for (const i of invoices) {
    let bill = bills.find((b) => b.number === i.number);
    if (!bill) bills.push(bill = { number: i.number, period: i.period, issue_date: i.issue_date, due_date: i.due_date, amount_cents: 0, state: 'paid', lines: [] });
    bill.amount_cents += i.amount_cents;
    const state = invoiceState(i, today);
    if (STATES.indexOf(state) < STATES.indexOf(bill.state)) bill.state = state;
    bill.lines.push({ concept: i.role, project: project(i.seat_client ?? i.client_id), amount_cents: i.amount_cents });
  }

  return {
    name: me.name, partner: projects.length > 0,
    projects: projects.map((p) => ({ name: p.name, status: p.status, seats: seats.filter((s) => s.client_id === p.id).length, since: seats.filter((s) => s.client_id === p.id)[0]?.start_date ?? null })),
    seats: seats.map((s) => ({ project: project(s.client_id), role: s.role, since: s.start_date, billing: s.billing, price_cents: s.billing === HOURLY ? s.rate_cents : s.fee_cents, hours_week: s.hours_week, term_months: s.term_months, notice_days: s.notice_days })),
    team: team.map((p) => ({ project: project(p.client_id), name: p.name, role: p.role, since: p.since, line: p.line })),
    invoices: bills.slice(0, MOST), more: bills.length > MOST,
    papers: papers.map((f) => ({ id: f.id, title: f.title, kind: f.kind, signed_on: f.signed_on })),
  };
}
