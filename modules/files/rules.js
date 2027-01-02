// Signed papers: what we accept. Used by the server, the page and the tests.
export const KINDS = ['agreement', 'amendment', 'NDA', 'tax form', 'other'];
export const MAX = 5 * 1024 * 1024;
// A PDF says so in its first five bytes. The name and the type a browser sends prove nothing.
export const isPdf = (bytes) => String.fromCharCode(...new Uint8Array(bytes).subarray(0, 5)) === '%PDF-';
// A tax form carries a tax number, and an old paper is no longer the one that counts: a client never sees either.
export const canShow = (f) => f.state === 'in use' && f.kind !== 'tax form';
export const sizeText = (n) => (n >= 1048576 ? `${(n / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1024))} KB`);

// What needs a look for one client, when Drive is the master copy. Plain words, each a thing someone can fix in Drive or here.
// `report` is the last reading of Drive; `files` are this client's rows.
const SIGNED = /signed|executed|completed|countersigned|firmad/i;
export function checks(client, files, report) {
  if (!report) return [];
  // A partner's end client signs with the partner, not with us: its papers are the partner's.
  if (client.partner_id) return [];
  const out = [];
  const now = files.filter((f) => f.state === 'in use');
  if (report.missingFolder?.includes(client.id)) out.push(`No folder in Drive named "${client.name}"`);
  else {
    for (const kind of ['agreement', 'NDA']) {
      const some = now.filter((f) => f.kind === kind);
      if (!some.length) out.push(`No signed ${kind} in Drive`);
      // One NDA a client; an agreement can be one a seat, so two may both be right.
      if (some.length > 1) out.push(kind === 'NDA'
        ? `${some.length} NDAs: ${some.map((f) => f.title).join(', ')}. Keep the signed one in use and set the rest to old, or move them out in Drive`
        : `${some.length} agreements: ${some.map((f) => f.title).join(', ')}. Right if each covers a different seat; if one replaces another, set the older to old`);
    }
    for (const f of now) if (f.from_drive && ['agreement', 'NDA', 'amendment'].includes(f.kind) && !SIGNED.test(f.title)) out.push(`"${f.title}" may not be signed: its name does not say so. Check it, and rename it in Drive if it is`);
  }
  for (const n of report.notPdf ?? []) if (n.client_id === client.id) out.push(`"${n.name}" in its folder is not a PDF. A draft? Signed papers go in as PDF`);
  for (const f of now) if (!f.from_drive) out.push(`"${f.title}" is kept only in the hub. Put it in Drive, then set this copy to old`);
  return out;
}
