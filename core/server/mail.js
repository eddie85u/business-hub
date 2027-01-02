// Paper that leaves the hub: a page printed to a PDF file, and the email that carries it. Both need something the business turns on:
// BROWSER, Cloudflare's own Chrome, which prints the same paper the page shows; and the secret GMAIL_LOGIN,
// { client_id, client_secret, refresh_token, from }: a Google login that can only send (gmail.send), never read.
export const say = (text, why) => Object.assign(new Error(why ?? text), { friendly: text });
export const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
// The same builder as the page's (core/kernel.js), giving text: what people typed can never become markup.
const flat = (kids) => kids.flat(Infinity).filter((k) => k !== null && k !== undefined && k !== false).map((k) => k.html ?? esc(k)).join('');
export const h = (tag, props, ...kids) => ({ html: `<${tag}${Object.entries(props ?? {}).filter(([, v]) => v !== null && v !== undefined && v !== false).map(([k, v]) => ` ${k}="${esc(v)}"`).join('')}>${['img', 'input', 'link', 'meta'].includes(tag) ? '' : `${flat(kids)}</${tag}>`}` });
export function base64(bytes) {
  let s = '';
  for (let i = 0; i < bytes.length; i += 8190) s += btoa(String.fromCharCode(...bytes.subarray(i, i + 8190)));
  return s;
}
export const utf8 = (s) => new TextEncoder().encode(s);

// The theme with its letters inside, the hub's own styles and the mark: a page made with these opens no address of the hub.
export async function look(assets) {
  const get = async (path) => { const res = await assets.fetch(new Request(`https://hub.internal/${path}`)); if (!res.ok) throw new Error(`no ${path}`); return res; };
  let css = await (await get('theme/theme.css')).text();
  for (const [all, file] of css.matchAll(/url\(['"]?(fonts\/[\w.-]+)['"]?\)/g)) css = css.replace(all, `url(data:font/woff2;base64,${base64(new Uint8Array(await (await get(`theme/${file}`)).arrayBuffer()))})`);
  return { css: `${css}\n${await (await get('core/base.css')).text()}`, mark: `data:image/svg+xml;base64,${base64(utf8(await (await get('theme/mark.svg')).text()))}` };
}
// what: the word for it in the message a person reads ("The PDF", "The signed copy").
export async function print(env, html, what = 'The PDF') {
  const sorry = `${what} could not be made. Try again in a minute`;
  let bytes;
  try {
    const res = await env.BROWSER.quickAction('pdf', { html, pdfOptions: { preferCSSPageSize: true, printBackground: true } });
    if (!res.ok) throw new Error(`status ${res.status}`);
    bytes = new Uint8Array(await res.arrayBuffer());
  } catch (e) { throw say(sorry, `pdf: ${e.message}`); }
  if (String.fromCharCode(...bytes.subarray(0, 5)) !== '%PDF-') throw say(sorry, 'pdf: not a pdf');
  return bytes;
}

export function login(env) {
  try { const l = JSON.parse(env.GMAIL_LOGIN ?? 'null'); return l?.client_id && l.client_secret && l.refresh_token && l.from ? l : null; } catch { return null; }
}
const lines = (s) => s.replace(/.{76}/g, '$&\r\n');
const oneLine = (s) => String(s).replace(/[\r\n]+/g, ' ').trim();
// file and name are optional: without them it is a plain letter.
export function message({ from, to, subject, body, name, file }) {
  const edge = `hub-${crypto.randomUUID()}`;
  return [`From: ${oneLine(from)}`, `To: ${oneLine(to)}`, `Subject: =?UTF-8?B?${base64(utf8(oneLine(subject)))}?=`, 'MIME-Version: 1.0', `Content-Type: multipart/mixed; boundary="${edge}"`, '',
    `--${edge}`, 'Content-Type: text/plain; charset=UTF-8', 'Content-Transfer-Encoding: base64', '', lines(base64(utf8(body))),
    ...(file ? [`--${edge}`, `Content-Type: application/pdf; name="${name}"`, `Content-Disposition: attachment; filename="${name}"`, 'Content-Transfer-Encoding: base64', '', lines(base64(file))] : []), `--${edge}--`, ''].join('\r\n');
}
export async function access(env, http) {
  const l = login(env);
  const res = await http('https://oauth2.googleapis.com/token', { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ client_id: l.client_id, client_secret: l.client_secret, refresh_token: l.refresh_token, grant_type: 'refresh_token' }) });
  if (!res.ok) throw say('Google refused the login that sends our email. It has to be connected again', `gmail token ${res.status}`);
  return (await res.json()).access_token;
}
// sure: false when nobody can tell if it went out.
export async function send(http, token, mail) {
  let res;
  try { res = await http('https://gmail.googleapis.com/gmail/v1/users/me/messages/send', { method: 'POST', headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ raw: base64(utf8(message(mail))).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '') }) }); } catch { return { ok: false, sure: false }; }
  return { ok: res.ok, sure: res.ok || res.status < 500, status: res.status };
}
