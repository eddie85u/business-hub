// Field: [name, type, label, options].
// Types: text, long, date, month, money (whole cents), int, num, score (1 to 10), email, pick, ref (a link to another record).
// Options: required, options (for pick), ref (linked record), min, max, cascade (deleted with the record it points at),
//   auto (the server fills it in), hideOwn (members never see it), ownerOnly (only owners see or change it).
const isDate = (v) => /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(v)) && new Date(v).toISOString().startsWith(v);

// Returns { row } with only known fields, or { error }.
export function validate(fields, input) {
  const row = {};
  for (const [name, type, label, o = {}] of fields) {
    if (o.auto) continue;
    let v = input[name];
    if (typeof v === 'string') v = v.trim();
    if (v === '' || v === undefined || v === null) {
      if (o.required) return { error: `${label} is needed` };
      row[name] = null;
      continue;
    }
    if (['money', 'int', 'ref', 'score'].includes(type)) {
      if (!Number.isSafeInteger(v)) return { error: `${label} must be a whole number` };
      if (v < (o.min ?? 0)) return { error: `${label} is too low` };
    }
    if (type === 'score' && (v < 1 || v > 10)) return { error: `${label} goes from 1 to 10` };
    if (type === 'num' && (typeof v !== 'number' || !Number.isFinite(v) || v < (o.min ?? 0))) return { error: `${label} must be a number` };
    if (o.max !== undefined && v > o.max) return { error: `${label} is too high` };
    if (['text', 'long', 'email'].includes(type) && (typeof v !== 'string' || v.length > 20000)) return { error: `${label} is not valid text` };
    if (type === 'email' && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v)) return { error: `${label} is not an email` };
    if (type === 'date' && (typeof v !== 'string' || !isDate(v))) return { error: `${label} is not a date` };
    if (type === 'month' && (typeof v !== 'string' || !/^\d{4}-(0[1-9]|1[0-2])$/.test(v))) return { error: `${label} is not a month` };
    if (type === 'pick' && !o.options.includes(v)) return { error: `${label}: pick one from the list` };
    row[name] = v;
  }
  return { row };
}
export const pick = (...options) => ({ required: true, options });
export const needed = { required: true };
