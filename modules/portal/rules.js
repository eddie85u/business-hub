// Where an invoice stands, as the client reads it, and what a dashboard needs before someone outside may open it. No database and no page in here.
import { addDays } from '../../core/dates.js';

export const SOON = 7;
export const MOST = 60; // invoices on the page; when there are more, the page says so
export const STATES = ['overdue', 'due soon', 'open', 'paid']; // the first that applies to any part of an invoice is the state of all of it
export const invoiceState = (i, today) => (i.status === 'paid' || i.paid_date ? 'paid' : !i.due_date ? 'open' : i.due_date < today ? 'overdue' : i.due_date <= addDays(today, SOON) ? 'due soon' : 'open');

// After a client ends, its people keep reading their invoices and papers for this long.
export const DAYS_AFTER = 90;
export const stillIn = ({ status, last_day }, today) => status !== 'lead' && (status !== 'ended' || Boolean(last_day && addDays(last_day, DAYS_AFTER) >= today));

/* The list before opening. by 'hub': worked out from the records. by 'owner': an owner reads it, checks it and says so.
   needed: it cannot open without it. The others only say what the page will lack. */
export const ITEMS = [
  { id: 'people', by: 'hub', needed: true, name: 'Someone to let in', how: 'Add the name and email of each person.' },
  { id: 'seats', by: 'hub', needed: true, name: 'Something to show', how: 'It needs at least one seat running, or one invoice with its number.' },
  { id: 'invoices', by: 'hub', needed: true, name: 'Every invoice has its number', how: 'One without a number is left out, so the client would read a wrong total.' },
  { id: 'team', by: 'hub', needed: false, name: 'The team said yes to showing their name', how: 'Who has not said yes is left out of the page.' },
  { id: 'papers', by: 'hub', needed: false, name: 'A signed paper to read', how: 'Upload the agreement in Clients and choose to show it.' },
  { id: 'contact', by: 'hub', needed: false, name: 'Someone they can write to', how: 'Add a name and an email in Setup, Settings. Without them that part is left out.' },
  { id: 'billing', by: 'owner', needed: true, name: 'The invoices match the billing system', how: 'Compare each number, amount and payment with the billing system.' },
  { id: 'read', by: 'owner', needed: true, name: 'An owner read the page as they will see it', how: 'Open it, read every line, and confirm here.' },
  { id: 'agreed', by: 'owner', needed: true, name: 'They said who gets in, and with which email', how: 'Ask them in writing. A wrong email would let a stranger in.' },
  { id: 'list', by: 'owner', needed: true, name: 'Their emails are on the login list', how: 'In Cloudflare, Access, add the same emails. Without it nobody gets the code.' },
];
// These two speak about the people on the list: a new or changed person asks for them again.
export const ABOUT_PEOPLE = ['agreed', 'list'];
// facts: { people, seats, numbered, unnumbered, waiting, papers, contact }. checks: { item: { at, author } }.
export function ready(facts, checks) {
  const hub = { people: facts.people > 0, seats: facts.seats > 0 || facts.numbered > 0, invoices: facts.unnumbered === 0, team: facts.waiting === 0, papers: facts.papers > 0, contact: Boolean(facts.contact) };
  const items = ITEMS.map((i) => ({ ...i, done: i.by === 'hub' ? hub[i.id] : Boolean(checks[i.id]), ...(checks[i.id] ?? {}) }));
  return { items, missing: items.filter((i) => i.needed && !i.done).map((i) => i.id) };
}
