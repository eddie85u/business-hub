// Signed files, on the card of each client. Owners only.
import { S, api, attempt, can, closeDialog, day, get, h, openForm, owner, refresh, rows, show, tag, toast, today } from '../../core/kernel.js';
import { KINDS, MAX, canShow, checks, sizeText } from './rules.js';

// The same address the server checks each time: a copied link opens nothing without an owner's login.
const link = (f, text) => h('a', { class: 'more', href: `/api/file/${f.id}`, target: '_blank', rel: 'noopener' }, text);

function addFile(client, old) {
  const error = h('p', { class: 'error', role: 'alert' });
  const file = h('input', { id: 'fl-file', type: 'file', accept: 'application/pdf,.pdf', required: true });
  const kind = h('select', { id: 'fl-kind' }, KINDS.map((k) => h('option', { value: k, selected: k === old?.kind }, k)));
  const title = h('input', { id: 'fl-title', required: true, maxlength: 120, value: old?.title, placeholder: 'Services agreement' });
  const signed = h('input', { id: 'fl-on', type: 'date', max: today });
  const go = h('button', { type: 'submit', class: 'primary' }, 'Save');
  file.addEventListener('change', () => { const f = file.files[0]; if (f && !title.value) title.value = f.name.replace(/\.pdf$/i, '').slice(0, 120); error.textContent = f?.size > MAX ? `That file is ${sizeText(f.size)}. The most we take is ${sizeText(MAX)}` : ''; });
  const field = (id, text, el, wide) => h('div', { class: wide ? 'field wide' : 'field' }, h('label', { for: id }, text), el);
  const send = async (e) => {
    e.preventDefault();
    go.disabled = true;
    try {
      const about = { client_id: client.id, kind: kind.value, title: title.value, signed_on: signed.value || null, ...(old ? { replaces: old.id } : {}) };
      const res = await fetch('/api/file', { method: 'POST', headers: { 'Content-Type': 'application/pdf', 'X-About': encodeURIComponent(JSON.stringify(about)) }, body: file.files[0] });
      const out = await res.json().catch(() => ({ error: 'Your login may have ended. Reload the page' }));
      if (!res.ok) throw new Error(out.error);
      closeDialog();
      await refresh();
      toast('Saved');
    } catch (x) { error.textContent = x.message; } finally { go.disabled = false; }
  };
  show(h('form', { onsubmit: send }, h('h2', {}, old ? `Replace: ${old.title}` : `Add a signed file: ${client.name}`),
    h('p', { class: 'muted' }, old ? 'The one before stays here as old.' : 'Only owners can open it. The client sees it only if you say so later.'),
    h('div', { class: 'fields' }, field('fl-file', 'PDF, 5 MB at most', file, true), field('fl-title', 'Name', title), field('fl-kind', 'What it is', kind), field('fl-on', 'Signed on (the last signature)', signed)), error,
    h('div', { class: 'buttons' }, go, h('button', { type: 'button', onclick: closeDialog }, 'Cancel'))));
}
const turn = (f) => attempt(async () => {
  const shown = f.shown === 'yes' ? 'no' : 'yes';
  await api('PUT', `/api/rows/files/${f.id}`, { ...f, shown });
  await refresh();
  toast(shown === 'yes' ? 'Ready for their dashboard. No client can open it yet' : 'Only for owners again');
});

const fromDrive = (f) => ({ ...f, from_drive: f.added_by === 'Drive' });
const checkDrive = attempt(async () => {
  const r = await api('POST', '/api/drive-check');
  await refresh();
  toast(r.error ?? `Drive read: ${r.added} new, ${r.gone} no longer there`);
});
const when = (iso) => new Date(iso).toLocaleString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
// Add and Replace only where the hub keeps the PDF itself. With Drive on, papers go in Drive.
const canAdd = () => S.storage && !S.drive?.on;

function card(c) {
  if (!can('files')) return [];
  const all = rows('files').filter((f) => f.client_id === c.id).map(fromDrive);
  if (!S.storage && !S.drive?.on && !all.length) return [];
  const look = S.drive?.on ? checks(c, all, S.drive.report) : [];
  const now = all.filter((f) => f.state === 'in use').sort((a, b) => KINDS.indexOf(a.kind) - KINDS.indexOf(b.kind));
  const old = all.filter((f) => f.state !== 'in use');
  const row = (f) => h('tr', {}, h('td', {}, link(f, f.title)), h('td', {}, f.kind), h('td', { 'data-th': 'Signed' }, f.signed_on ? day(f.signed_on) : h('span', { class: 'muted' }, 'no date')), h('td', {}, sizeText(f.size)),
    h('td', {}, f.shown === 'yes' ? tag('the client too', 'good') : tag('owners only')),
    h('td', { class: 'end acts' }, h('div', { class: 'buttons' }, canShow(f) && h('button', { class: 'small', onclick: turn(f) }, f.shown === 'yes' ? 'Hide from client' : 'Show to client'), f.state === 'in use' && canAdd() && !f.from_drive && h('button', { class: 'small', onclick: () => addFile(c, f) }, 'Replace'), h('button', { class: 'small', 'aria-label': `Edit ${f.title}`, onclick: () => openForm('files', f) }, 'Edit'))));
  const list = (some) => h('div', { class: 'scroll' }, h('table', { class: 'rows files' }, h('thead', {}, h('tr', {}, ['Signed file', 'What it is', 'Signed', 'Size', 'Who sees it', ''].map((t) => h('th', {}, t)))), h('tbody', {}, some.map(row))));
  const drive = S.drive?.on && h('p', { class: 'muted' }, S.drive.report?.at ? `From Drive, read ${when(S.drive.report.at)}.` : 'From Drive, not read yet.', ' ', h('button', { class: 'small', onclick: checkDrive }, 'Check Drive now'));
  return [h('div', { class: 'head' }, h('h4', {}, 'Signed files'), canAdd() && h('button', { class: 'small', onclick: () => addFile(c) }, 'Add a signed file')),
    drive, S.drive?.report?.error && h('p', { class: 'error', role: 'alert' }, S.drive.report.error),
    look.length > 0 && h('ul', { class: 'look' }, look.map((t) => h('li', {}, tag('look', 'warn'), ' ', t))),
    now.length ? list(now) : h('p', { class: 'muted' }, S.drive?.on ? "None yet. Put the signed agreement and NDA in the client's Drive folder." : 'None yet. Add the signed agreement and NDA.'),
    old.length > 0 && h('details', {}, h('summary', {}, `Old (${old.length})`), list(old))];
}

export default {
  labels: { files: (f) => `${f.title}, ${get('clients', f.client_id)?.name ?? ''}` },
  formNote: (entity) => entity === 'files' && ['To delete one, set it to old and save first. Deleting also deletes the PDF.'],
  clientCard: card,
  coverage: () => owner() && [S.drive?.on
    ? { have: !rows('clients').some((c) => checks(c, rows('files').filter((f) => f.client_id === c.id).map(fromDrive), S.drive.report).length), need: 'Every client with its signed agreement and NDA in Drive, one version each', get: 'Papers checked every day against Drive, each one click away', go: 'clients' }
    : S.storage
    ? { have: rows('files').some((f) => f.kind === 'agreement' && f.state === 'in use'), need: 'The signed agreement of each client', get: 'Every contract one click away, with a record of who opened it', go: 'clients' }
    : { have: false, need: 'File storage turned on in Cloudflare (R2)', get: 'Signed agreements kept privately in the hub', go: 'setup' }],
};
