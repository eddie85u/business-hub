// The invoice a client reads: its lines, its words and what is missing. No database and no page in here.

export const monthWords = (m) => new Date(`${m}-15T12:00:00Z`).toLocaleDateString('en-US', { month: 'long', year: 'numeric', timeZone: 'UTC' });
const sum = (list, f) => list.reduce((s, x) => s + f(x), 0);

// The checksum every US bank routing number has. A typo in one digit never passes.
export function routingOk(v) {
  const d = String(v ?? '').replace(/\D/g, '');
  return /^\d{9}$/.test(d) && d !== '000000000' && [...d].reduce((s, x, i) => s + Number(x) * [3, 7, 1][i % 3], 0) % 10 === 0;
}

// Lines of a document of the billing system, in cents. ok: they add up to its total, to the cent.
export function linesOf({ lines, total }) {
  const seen = {};
  const out = lines.map((l) => {
    // Two lines can say the same (two people in the same role), so each has its turn in its key.
    seen[l.what] = (seen[l.what] ?? 0) + 1;
    const amount = Math.round(l.price * l.qty * (1 - (l.discount ?? 0) / 100) * 100);
    return { key: `${seen[l.what]}:${l.what}`, original: l.what, qty: l.qty, unit_cents: Math.round(l.price * 100), amount_cents: amount, tax: amount * (l.tax ?? 0) / 100 };
  });
  const subtotal = sum(out, (l) => l.amount_cents);
  const tax = Math.round(sum(out, (l) => l.tax));
  const all = Math.round(total * 100);
  // Each system rounds taxes in its own way: one cent for each line is the most that can explain.
  const ok = out.length > 0 && Math.abs(subtotal + tax - all) <= (tax ? out.length : 0);
  return { lines: out.map(({ tax: _, ...l }) => l), subtotal_cents: subtotal, tax_cents: ok ? all - subtotal : tax, total_cents: all, ok };
}

// Words written for the same line of an earlier invoice, moved to this month: "Clerk, December 2026" becomes "Clerk, January 2027".
export function reuse(text, from, to) {
  const [a, b] = [monthWords(from), monthWords(to)];
  return text.replaceAll(a, b).replaceAll(a.split(' ')[0], b.split(' ')[0]);
}
// A US tax ID as people there write it: 12-3456789.
export const einOf = (v) => (/^\d{9}$/.test(v) ? `${v.slice(0, 2)}-${v.slice(2)}` : v);
// What was approved, without what time alone changes (paid, overdue).
export const fixed = ({ state, paid_cents, pay, ...b }) => JSON.stringify({ ...b, pay: state === 'paid' ? null : pay });
// The email that goes with it.
export const email = (b, name, cash) => ({ to: b.to.email, subject: `Invoice ${b.number} from ${b.from.name}, ${b.period}`,
  body: `Hello,\n\nPlease find attached invoice ${b.number} for ${b.period}.\n\nAmount due: ${cash(b.total_cents - b.paid_cents)}${b.due ? `\nDue date: ${new Date(`${b.due}T12:00:00Z`).toLocaleDateString('en-US', { dateStyle: 'long', timeZone: 'UTC' })}` : ''}${b.pay ? `\n\nOur ACH details are on the invoice. Please use ${b.number} as the payment reference.` : ''}\n\nBest regards,\n${name}\n${b.from.name}` });
// The seats of a client that were open at some point of a month.
export const seatsIn = (seats, month) => seats.filter((s) => s.start_date <= `${month}-31` && (!s.end_date || s.end_date >= `${month}-01`));
