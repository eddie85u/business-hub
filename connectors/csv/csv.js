// Reads a table from any system that can export one, and turns it into the same shapes a connector gives. Runs in the page.
import { same } from '../../core/names.js';

export function parse(text) {
  const clean = text.replace(/^﻿/, '');
  const head = clean.slice(0, clean.search(/\r?\n|$/));
  const sep = [';', '\t', ','].reduce((a, b) => (head.split(b).length > head.split(a).length ? b : a), ',');
  const rows = [[]];
  let cell = '';
  let quoted = false;
  for (let i = 0; i < clean.length; i += 1) {
    const c = clean[i];
    if (quoted) { if (c === '"' && clean[i + 1] === '"') { cell += '"'; i += 1; } else if (c === '"') quoted = false; else cell += c; } else if (c === '"' && !cell) quoted = true;
    else if (c === sep) { rows.at(-1).push(cell.trim()); cell = ''; } else if (c === '\n') { rows.at(-1).push(cell.trim()); cell = ''; rows.push([]); } else if (c !== '\r') cell += c;
  }
  rows.at(-1).push(cell.trim());
  const [names, ...body] = rows.filter((r) => r.some(Boolean));
  return { names: names ?? [], rows: body };
}

// What each kind of file holds, with the column names we recognise in English and Spanish.
export const KINDS = {
  invoices: { title: 'Invoices to clients', fields: { number: ['number', 'invoice', 'numero', 'factura', 'no'], client: ['client', 'customer', 'cliente'], date: ['date', 'issued', 'fecha', 'fecha de emision', 'creacion'], due_date: ['due', 'due date', 'vencimiento', 'fecha de vencimiento'], amount: ['amount', 'total', 'valor', 'monto'], status: ['status', 'estado'], currency: ['currency', 'moneda'] }, needs: ['client', 'date', 'amount'] },
  costs: { title: 'Costs and expenses', fields: { vendor: ['vendor', 'supplier', 'provider', 'proveedor', 'beneficiario', 'contacto'], category: ['category', 'account', 'categoria', 'cuenta', 'concepto'], date: ['date', 'fecha', 'creacion'], due_date: ['due', 'due date', 'vencimiento'], amount: ['amount', 'total', 'valor', 'monto'], status: ['status', 'estado'], number: ['number', 'numero', 'no'], currency: ['currency', 'moneda'] }, needs: ['date', 'amount'] },
  hours: { title: 'Hours worked', fields: { person: ['person', 'employee', 'member', 'user', 'email', 'persona', 'empleado', 'usuario', 'consultor'], client: ['client', 'project', 'customer', 'cliente', 'proyecto'], date: ['date', 'day', 'fecha', 'dia'], hours: ['hours', 'duration', 'time', 'horas', 'duracion', 'tiempo'] }, needs: ['person', 'date', 'hours'] },
  balances: { title: 'Bank balances', fields: { account: ['account', 'bank', 'cuenta', 'banco'], date: ['date', 'fecha'], amount: ['balance', 'amount', 'saldo', 'total', 'valor'], currency: ['currency', 'moneda'] }, needs: ['account', 'date', 'amount'] },
};
export function guess(kind, names) {
  const plain = names.map(same);
  const at = (words) => { const exact = plain.findIndex((n) => words.includes(n)); return exact >= 0 ? exact : plain.findIndex((n) => words.some((w) => w.length > 3 && n.includes(w))); };
  return Object.fromEntries(Object.entries(KINDS[kind].fields).map(([f, words]) => [f, at(words)]));
}

// 1,234.56 and 1.234,56 both work. A single separator followed by three digits is read as thousands.
export function number(s) {
  let v = s.replace(/[^\d.,()-]/g, '');
  const minus = /^\(.*\)$|-/.test(v);
  v = v.replace(/[()-]/g, '');
  const last = Math.max(v.lastIndexOf(','), v.lastIndexOf('.'));
  const both = v.includes(',') && v.includes('.');
  const decimals = last >= 0 && (both || (v.split(v[last]).length === 2 && v.length - last - 1 !== 3));
  const n = Number(decimals ? `${v.slice(0, last).replace(/[.,]/g, '')}.${v.slice(last + 1)}` : v.replace(/[.,]/g, ''));
  return v && Number.isFinite(n) ? (minus ? -n : n) : NaN;
}
// order: 'dmy' or 'mdy'. Dates that start with the year do not need it.
export function date(s, order) {
  const p = s.split(/[ T]/)[0].split(/[-/.]/).map(Number);
  if (p.length !== 3 || p.some(Number.isNaN)) return null;
  const [y, m, d] = p[0] > 31 ? p : order === 'dmy' ? [p[2], p[1], p[0]] : [p[2], p[0], p[1]];
  const out = `${y < 100 ? 2000 + y : y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
  const back = new Date(`${out}T00:00:00Z`);
  return Number.isNaN(back.getTime()) || back.toISOString().slice(0, 10) !== out ? null : out;
}
// Which order the dates are in, when one of them gives it away. Otherwise null, and the person decides.
export function dateOrder(values) {
  const p = values.map((v) => v.split(/[-/.]/).map(Number)).filter((x) => x.length === 3 && x[0] <= 31);
  return !p.length ? 'dmy' : p.some((x) => x[0] > 12) ? 'dmy' : p.some((x) => x[1] > 12) ? 'mdy' : null;
}
// 7.5, 7,5 and 7:30 (or 7:30:00) are the same time.
export function hours(s) {
  const p = s.trim().split(':');
  const n = p.length > 1 && p.every((x) => /^\d+$/.test(x)) ? Number(p[0]) + Number(p[1]) / 60 + Number(p[2] ?? 0) / 3600 : Number(s.trim().replace(',', '.'));
  return s.trim() && Number.isFinite(n) ? n : NaN;
}
const isPaid = (s) => /paid|pagad|cobrad|closed|cerrad|cancelad/.test(s) && !/unpaid|no pagad|por pagar/.test(s);

// Returns { items, bad }: bad holds the line numbers we could not read, with the reason.
export function toItems(kind, { rows }, map, { order, currency }) {
  if (kind === 'hours') return toHours(rows, map, order);
  const items = [];
  const bad = [];
  const seen = new Map();
  rows.forEach((r, i) => {
    const get = (f) => (map[f] >= 0 ? r[map[f]] ?? '' : '');
    const when = date(get('date'), order);
    const amount = number(get('amount'));
    const missing = KINDS[kind].needs.find((f) => !get(f));
    if (missing || !when || Number.isNaN(amount)) { bad.push({ line: i + 2, why: missing ? `no ${missing}` : !when ? 'the date' : 'the amount' }); return; }
    const status = same(get('status'));
    const due = get('due_date') && date(get('due_date'), order);
    const own = { date: when, amount, currency: get('currency').toUpperCase() || currency };
    // The same file twice must not count twice: the id comes from what the row says.
    const base = [kind, get('number'), same(get('client') || get('vendor') || get('account')), get('number') ? '' : `${when}|${amount}|${same(get('category'))}`].join(':');
    const n = (seen.get(base) ?? 0) + 1;
    seen.set(base, n);
    const external_id = n > 1 ? `${base}#${n}` : base;
    if (kind === 'invoices') items.push({ external_id, number: get('number') || null, client: { name: get('client') }, due_date: due || null, status: /void|anulad/.test(status) ? 'void' : /draft|borrador/.test(status) ? 'draft' : isPaid(status) ? 'paid' : 'sent', ...own });
    else if (kind === 'costs') items.push({ external_id, vendor: get('vendor') || null, label: get('vendor') || get('category'), category: get('category') || null, due_date: due || null, status: isPaid(status) ? 'paid' : 'open', void: /void|anulad/.test(status), ...own, amount: Math.abs(amount) });
    else items.push({ external_id, account: get('account'), ...own });
  });
  return { items, bad };
}
// A tracker lists many entries a day: they are added up, one item per person, client and day.
function toHours(rows, map, order) {
  const bad = [];
  const days = new Map();
  rows.forEach((r, i) => {
    const get = (f) => (map[f] >= 0 ? r[map[f]] ?? '' : '');
    const when = date(get('date'), order);
    const n = hours(get('hours'));
    const who = get('person');
    if (!who || !when || Number.isNaN(n)) { bad.push({ line: i + 2, why: !who ? 'no person' : !when ? 'the date' : 'the hours' }); return; }
    const external_id = `hours:${same(who)}|${same(get('client'))}|${when}`;
    const had = days.get(external_id);
    if (had) had.hours += n; else days.set(external_id, { external_id, person: who.includes('@') ? { email: who } : { name: who }, client: get('client') ? { name: get('client') } : null, date: when, hours: n });
  });
  return { items: [...days.values()].map((x) => ({ ...x, hours: Math.round(x.hours * 100) / 100 })), bad };
}
