// Google Drive as the master copy of the signed papers. The hub only reads it: it lists one folder per client,
// keeps a row for each PDF (file_key `drive:<id>`), and opens the PDF from Drive when someone allowed asks for it.
// Secrets: GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET and GOOGLE_REFRESH_TOKEN (a login with read-only Drive access).
// Setting: drive_folder, the folder that holds one folder per client, named like the client in the hub.
export const SECRETS = ['GOOGLE_CLIENT_ID', 'GOOGLE_CLIENT_SECRET', 'GOOGLE_REFRESH_TOKEN'];
export const isDrive = (f) => String(f?.file_key ?? '').startsWith('drive:');
export const driveId = (f) => f.file_key.slice(6);
export const linked = (env) => SECRETS.every((k) => env[k]);
const FOLDER = 'application/vnd.google-apps.folder';
const API = 'https://www.googleapis.com/drive/v3/files';
// What a file is, from its name. An owner can change it on the hub, and a later reading keeps the owner's choice.
export function kindOf(name) {
  const n = name.toLowerCase();
  if (/\bw-?8|\bw-?9|w8ben|tax form/.test(n)) return 'tax form';
  if (/\bnda\b|non-?disclosure|confidentiality/.test(n)) return 'NDA';
  if (/amend/.test(n)) return 'amendment';
  if (/agreement|contract|\bmsa\b|services|order form|\bsow\b/.test(n)) return 'agreement';
  return 'other';
}
// A guess from the name, so it is said as one: the e-sign services we use put "signed" or "completed" in what they send back.
export const looksSigned = (name) => /signed|executed|completed|countersigned|firmad/i.test(name);
export const simple = (s) => String(s ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();

async function token(env, http) {
  const res = await http('https://oauth2.googleapis.com/token', { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ client_id: env.GOOGLE_CLIENT_ID, client_secret: env.GOOGLE_CLIENT_SECRET, refresh_token: env.GOOGLE_REFRESH_TOKEN, grant_type: 'refresh_token' }) });
  if (!res.ok) throw Object.assign(new Error(`google token ${res.status}`), { friendly: 'Google refused the login of the hub. It may need to be connected again' });
  return (await res.json()).access_token;
}
const PAGES = 3;
async function children(http, access, parent) {
  const q = encodeURIComponent(`'${parent.replace(/'/g, '')}' in parents and trashed = false`);
  // Up to PAGES pages of 200. A folder with more is read in part, and says so (`more`), so nothing is taken as gone.
  const files = []; let next = '';
  for (let page = 0; page < PAGES; page += 1) {
    const res = await http(`${API}?q=${q}&pageSize=200&fields=nextPageToken,files(id,name,mimeType,modifiedTime,size,md5Checksum)&supportsAllDrives=true&includeItemsFromAllDrives=true${next ? `&pageToken=${encodeURIComponent(next)}` : ''}`, { headers: { Authorization: `Bearer ${access}` } });
    if (!res.ok) throw Object.assign(new Error(`drive list ${res.status}`), { friendly: res.status === 404 ? 'The Drive folder was not found, or this login cannot open it' : 'Drive could not be read' });
    const body = await res.json();
    files.push(...(body.files ?? []));
    next = body.nextPageToken ?? '';
    if (!next) break;
  }
  return Object.assign(files, { more: Boolean(next) });
}

// One reading: what Drive has, matched to the hub's clients. Plain data, so the server decides what to save.
// Calls to Google: one for the login, one for the main folder, one per client folder and one per folder inside it (at most MAX_FOLDERS).
export const MAX_FOLDERS = 30;
export async function readDrive(env, folder, clients, http = env.FETCH ?? fetch) {
  const access = await token(env, http);
  const top = await children(http, access, folder);
  const byName = new Map(clients.map((c) => [simple(c.name), c]));
  const out = { files: [], notPdf: [], strayFolders: [], looseFiles: [], seen: new Set(), skipped: 0 };
  let calls = 0;
  const walk = async (client, id, path) => {
    if (calls >= MAX_FOLDERS) { out.skipped += 1; return; }
    calls += 1;
    const inside = await children(http, access, id);
    if (inside.more) out.skipped += 1;
    for (const f of inside) {
      if (f.mimeType === FOLDER) { if (path.length < 2) await walk(client, f.id, [...path, f.name]); continue; }
      if (f.mimeType !== 'application/pdf') { out.notPdf.push({ client_id: client.id, name: f.name }); continue; }
      out.files.push({ client_id: client.id, id: f.id, name: f.name, path: path.join(' / '), size: Number(f.size ?? 0), md5: f.md5Checksum ?? '', modified: f.modifiedTime });
    }
  };
  for (const f of top) {
    if (f.mimeType !== FOLDER) { out.looseFiles.push(f.name); continue; }
    const client = byName.get(simple(f.name));
    if (!client) { out.strayFolders.push(f.name); continue; }
    out.seen.add(client.id);
    await walk(client, f.id, []);
  }
  out.missingFolder = clients.filter((c) => !out.seen.has(c.id)).map((c) => c.id);
  out.seen = [...out.seen];
  return out;
}

export async function openPdf(env, id, http = env.FETCH ?? fetch) {
  const access = await token(env, http);
  const res = await http(`${API}/${encodeURIComponent(id)}?alt=media&supportsAllDrives=true`, { headers: { Authorization: `Bearer ${access}` } });
  return res.ok ? res : null;
}
