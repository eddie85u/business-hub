// Document templates: plain text files with blanks. Read when a hub is built, so a mistake in one stops the build and not a signature.
/* title: NDA
   for: client            client, person, or both with a comma
   when: won              won, hired, or both: prepared by itself then. Empty: only by hand
   once: yes              one per client or person, not one per deal
   number: yes            gives it a number like HRB-5521
   note: shown to the owner, never printed
   field start: Start date | deal.start, same | date
   ---
   Text with {{start}}

   A field is: name, label, where its value comes from (the first that has one), and marks:
   date, long (several lines), optional (left out when empty), theirs (they can write it when they sign). */
const SOURCES = /^(us|client|person|deal|candidate|signed)\.[\w-]+$|^(same|today)$|^= /;
const MARKS = ['date', 'long', 'optional', 'theirs'];
export function parseTemplate(name, text) {
  const stop = (why) => { throw new Error(`Template ${name}: ${why}`); };
  const [head, ...rest] = text.replace(/\r/g, '').split(/^---$/m);
  if (!rest.length) stop('a line with --- goes between the settings and the text');
  const t = { name, fields: [], body: rest.join('---').trim() };
  for (const line of head.split('\n').filter((l) => l.trim())) {
    const m = /^(field )?([\w-]+): *(.*)$/.exec(line);
    if (!m) stop(`can't read "${line}"`);
    if (!m[1]) { t[m[2]] = m[3].trim(); continue; }
    const [label, from = '', marks = ''] = m[3].split('|').map((x) => x.trim());
    const sources = from.startsWith('= ') ? [from] : from.split(',').map((x) => x.trim()).filter(Boolean);
    for (const s of sources) if (!SOURCES.test(s)) stop(`"${s}" is not a place a value can come from`);
    const on = marks.split(',').map((x) => x.trim()).filter(Boolean);
    for (const x of on) if (!MARKS.includes(x)) stop(`"${x}" is not a mark`);
    t.fields.push({ key: m[2], label, from: sources, ...Object.fromEntries(on.map((x) => [x, true])) });
  }
  for (const k of ['for', 'when']) t[k] = (t[k] ?? '').split(',').map((x) => x.trim()).filter(Boolean);
  if (!t.title || !t.for.length || !t.for.every((x) => ['client', 'person'].includes(x))) stop('it needs a title, and "for: client" or "for: person"');
  if (!t.when.every((x) => ['won', 'hired'].includes(x))) stop('"when" is won or hired');
  if (t.number) t.fields.unshift({ key: 'number', label: 'Number', from: [] });
  for (const [, key] of t.body.matchAll(/\{\{(\w+)\}\}/g)) if (!t.fields.some((f) => f.key === key)) stop(`{{${key}}} has no field`);
  return t;
}

export const BLANK = '______________________';
const longDate = (d) => new Date(`${d}T12:00:00Z`).toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric', timeZone: 'UTC' });
const clean = (v) => String(v).replace(/[|{}`]/g, ' ').replace(/==|\*\*/g, '').trim();
/* facts: { 'client.legal_name': ... }. typed: what someone wrote in this document. same: what they wrote in others for the same client or person.
   Gives each field with its value and where it came from, the text, and the labels of what is still missing.
   open: the blanks the other side fills stay as {{key}}, for signing online, where they write them themselves. */
export function fill(template, facts, typed = {}, same = {}, open = false) {
  const fields = template.fields.map((f) => {
    if (typed[f.key]) return { ...f, value: typed[f.key], source: 'typed' };
    if (f.key === 'number' && facts.number) return { ...f, value: facts.number, source: 'auto' };
    for (const s of f.from) {
      const v = s.startsWith('= ') ? s.slice(2) : s === 'same' ? same[f.key] : facts[s];
      if (v) return { ...f, value: String(v), source: s.split(/[. ]/)[0] };
    }
    return { ...f, value: '', source: null };
  });
  const by = Object.fromEntries(fields.map((f) => [f.key, f]));
  const lines = (f) => f.value.split('\n').map((x) => clean(x.replace(/^\s*[-*•]\s*/, ''))).filter(Boolean);
  const blank = (f) => (f.optional ? '' : f.theirs ? (open ? `{{${f.key}}}` : BLANK) : `==${f.label}==`);
  const text = template.body
    .replace(/^\|[^|]*\| *\{\{(\w+)\}\} *\|\n/gm, (row, k) => (by[k].optional && !by[k].value ? '' : row)) // an optional line with nothing to say is left out
    .replace(/^\{\{(\w+)\}\}$/gm, (_, k) => (by[k].long && by[k].value ? lines(by[k]).map((x) => `- ${x}`).join('\n') : `{{${k}}}`))
    .replace(/\{\{(\w+)\}\}/g, (_, k) => { const f = by[k]; return !f.value ? blank(f) : f.date && /^\d{4}-\d{2}-\d{2}$/.test(f.value) ? longDate(f.value) : lines(f).join('; '); });
  return { fields, text, missing: fields.filter((f) => !f.value && !f.optional && !f.theirs).map((f) => f.label) };
}

// HRB-5521: three letters of the name, consonants first, and four digits that say nothing about how many there are.
export function code(name, digits) {
  const word = name.normalize('NFD').toUpperCase().replace(/[^A-Z]/g, '') || 'DOC';
  const letters = (word[0] + word.slice(1).replace(/[AEIOU]/g, '') + word.slice(1)).slice(0, 3).padEnd(3, 'X');
  return `${letters}-${String(1000 + (digits % 9000))}`;
}

// Signing online. theirs: what the other side still has to write, in the order of the template. A date of theirs may stay empty.
export const theirs = (done, text) => done.fields.filter((f) => f.theirs && !f.optional && !f.value && text.includes(`{{${f.key}}}`)).map(({ key, label, date, long }) => ({ key, label, date: Boolean(date), long: Boolean(long) }));
// The text everyone signs: their blanks filled with what they wrote. missing: the labels they left empty and may not.
export function closeText(text, fields, values = {}) {
  const missing = [];
  const kept = {};
  for (const f of fields) {
    const v = clean(String(values[f.key] ?? '')).replace(/\s+/g, ' ').slice(0, 300);
    if (!v && !f.date) missing.push(f.label);
    kept[f.key] = v;
    const put = !v ? BLANK : f.date && /^\d{4}-\d{2}-\d{2}$/.test(v) ? longDate(v) : v;
    text = text.replaceAll(`{{${f.key}}}`, () => put); // as a function: `$&` and `$'` in what they typed stay plain text
  }
  return { text, missing, values: kept };
}
// The fingerprint of a document: the SHA-256 of its title, number and text. One letter changed gives another.
export async function digest(...parts) {
  const bytes = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(parts.map((p) => p ?? '').join('\n')));
  return [...new Uint8Array(bytes)].map((b) => b.toString(16).padStart(2, '0')).join('');
}
// 2027-01-04 15:02 UTC: the hour of a step, the same for every reader.
export const utc = (iso) => (iso ? `${iso.slice(0, 10)} ${iso.slice(11, 16)} UTC` : '');
export const longDay = (iso) => (iso ? longDate(iso.slice(0, 10)) : '');
