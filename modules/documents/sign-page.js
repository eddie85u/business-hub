// The pages a signer opens: the paper, one card to sign, and what comes after. Plain pages from the server, so they open anywhere;
// the small script only mirrors what they type into the paper. Everything they load lives under /s/.
import { esc } from '../../core/server/mail.js';

const shell = (brand, title, body, right = '') => `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex">
<title>${esc(title)}</title>
<link rel="icon" href="/s/mark.svg">
<link rel="stylesheet" href="/s/theme.css">
<link rel="stylesheet" href="/s/base.css">
<link rel="stylesheet" href="/s/sign.css">
<script src="/s/sign.js" defer></script>
</head>
<body class="signing">
<div class="s-top"><span class="s-brand"><img src="/s/mark.svg" width="32" height="32" alt=""><span>${esc(brand.us)}</span></span><span class="s-safe">${right}</span></div>
<div class="s-wrap">
${body}
</div>
</body>
</html>
`;
const help = (brand, text) => (brand.mail ? `${text} <a href="mailto:${esc(brand.mail)}">${esc(brand.mail)}</a>.` : '');
const firstName = (name) => String(name).split(' ')[0];

// A page with nothing to do on it: a link that is wrong, old or withdrawn.
export const notePage = (brand, title, text) => shell(brand, title, `<div class="s-note"><h1>${esc(title)}</h1><p>${esc(text)}</p><p>${help(brand, 'Need help? Write to')}</p></div>`);

/* party: the signer this link belongs to. fields: the blanks they fill, [{ key, label, date, long }]. values: what they typed so far.
   seen: the fingerprint of what this page shows, sent back with the signature. sheet: the paper, already drawn. */
export function signPage(brand, { title, number, party, fields, values = {}, error, seen, action, sheet }) {
  const input = (f) => { const p = `id="f_${esc(f.key)}" name="f_${esc(f.key)}" data-fill="${esc(f.key)}"${f.date ? '' : ' required'} maxlength="300"`; const v = esc(values[f.key] ?? '');
    return `<label for="f_${esc(f.key)}"><span>${esc(f.label)}${f.date ? ' <small>(optional)</small>' : ''}</span>${f.long ? `<textarea ${p} rows="3">${v}</textarea>` : `<input ${p} type="${f.date ? 'date' : 'text'}" value="${v}">`}</label>`; };
  return shell(brand, `Sign: ${title}`, `<div class="s-intro"><span class="s-eyebrow">FOR YOUR SIGNATURE${number ? ` &middot; ${esc(number)}` : ''}</span><h1>${esc(title)}</h1>
<p>${esc(brand.us || 'We')} sent this to ${esc(party.name)}. Read it${fields.length ? ', fill in your details' : ''} and sign on this page. No account, nothing to install.</p></div>
<div class="s-grid">
${sheet}
<form class="s-card" id="sign" method="post" action="${esc(action)}">
<h2>Sign</h2>
${error ? `<p class="s-error" role="alert">${esc(error)}</p>` : ''}
<input type="hidden" name="seen" value="${esc(seen)}">
${fields.length ? `<p class="s-sub">Your details</p>\n${fields.map(input).join('\n')}\n<p class="s-sub">Your signature</p>` : ''}
<label for="name"><span>Full name</span><input id="name" name="name" data-name required minlength="2" maxlength="120" autocomplete="name" value="${esc(values.name ?? '')}"></label>
<label for="title"><span>Title <small>(if you sign for a company)</small></span><input id="title" name="title" maxlength="120" autocomplete="organization-title" value="${esc(values.title ?? '')}"></label>
<div class="s-preview" aria-hidden="true"><span class="signature" data-signature>${esc(values.name ?? '')}</span></div>
<label class="s-agree"><input type="checkbox" name="agree" value="yes" required><span>I have read this document and I agree to sign it electronically. My typed name is my signature, with the same effect as a handwritten one.</span></label>
<button class="primary" type="submit">Sign document</button>
<p class="s-fine">You sign as ${esc(party.email)}. We keep your name, the time and your network address with the document. ${help(brand, 'A question, or you prefer paper? Write to')}</p>
</form>
</div>
<a class="s-jump" href="#sign">Sign <span aria-hidden="true">&darr;</span></a>`, `Private link for ${esc(party.email)}`);
}

// After their signature. complete: everyone signed. waiting: who signs next. file: where the signed file is, when there is one.
export function donePage(brand, { title, party, complete, waiting, file, sheet }) {
  const next = complete ? `Everyone has signed. A copy goes to ${esc(party.email)}.` : `${esc(waiting?.party || waiting?.name || 'The other side')} signs next. When everyone has signed, the completed copy goes to ${esc(party.email)}.`;
  return shell(brand, `Signed: ${title}`, `<div class="s-done"><span class="s-check" aria-hidden="true">&#10003;</span><div><h1>Signed. Thank you, ${esc(firstName(party.signed_name || party.name))}.</h1>
<p>${next} You can come back to this page with the same link.</p>
<p class="buttons"><button type="button" data-print>Print</button>${file ? `<a class="button primary" href="${esc(file)}">Download the signed copy</a>` : ''}</p></div></div>
<div class="s-grid one">
${sheet}
</div>`, esc(title));
}

export const SIGN_CSS = `.signing{min-height:100vh;min-height:100dvh;-webkit-font-smoothing:antialiased}
.s-top{display:flex;align-items:center;justify-content:space-between;gap:16px;max-width:1240px;margin:0 auto;padding:20px clamp(16px,4vw,40px)}
.s-brand{display:inline-flex;align-items:center;gap:10px;font-weight:500;letter-spacing:-.01em}
.s-safe{font-size:13px;color:var(--muted);text-align:right;overflow-wrap:anywhere}
.s-wrap{max-width:1240px;margin:0 auto;padding:clamp(8px,3vw,28px) clamp(16px,4vw,40px) 96px}
.s-eyebrow{display:block;margin-bottom:14px;font-size:12px;font-weight:600;letter-spacing:.13em;color:var(--muted)}
.signing h1{margin:0;font:400 clamp(34px,5vw,56px)/1.05 var(--title);letter-spacing:-.025em;text-wrap:balance}
.s-intro{max-width:720px;margin-bottom:clamp(24px,4vw,40px)}
.s-intro p{margin:16px 0 0;max-width:56ch;color:var(--muted);font-size:17px;text-wrap:pretty}
.s-grid{display:grid;grid-template-columns:minmax(0,1fr) 380px;gap:32px;align-items:start}
.s-grid.one{grid-template-columns:minmax(0,880px)}
.s-grid .paper{margin:0;max-width:none;border-radius:4px;box-shadow:0 12px 30px rgb(29 56 50 / .06)}
.s-card{position:sticky;top:24px;display:grid;gap:12px;max-height:calc(100dvh - 48px);overflow:auto;scrollbar-width:thin;scrollbar-color:var(--border) transparent;background:var(--card);border:1px solid var(--border);border-radius:16px;padding:24px;box-shadow:0 12px 30px rgb(29 56 50 / .06);scroll-margin-top:16px}
.s-card h2{font-size:26px}
.s-sub{margin:6px 0 -4px;font-size:12px;font-weight:600;letter-spacing:.1em;color:var(--muted);text-transform:uppercase}
.s-card label{display:grid;gap:4px;font-size:14px;font-weight:500}
.s-card label small{font-weight:400}
.s-card input:not([type=checkbox]),.s-card textarea{width:100%;min-height:44px;padding:10px 12px;border:1px solid var(--border);border-radius:8px;background:#fff;font-size:16px;font-weight:400}
.s-card input:focus-visible,.s-card textarea:focus-visible{outline:2px solid var(--accent);outline-offset:1px;border-color:var(--accent)}
.s-preview{display:flex;align-items:flex-end;min-height:56px;padding:6px 4px 6px;border-bottom:1.5px solid var(--ink)}
.s-preview .signature{font-size:34px}
.signature.empty{color:var(--quiet)}
.s-card .s-agree{grid-template-columns:auto 1fr;gap:10px;align-items:start;font-weight:400;line-height:1.45}
.s-agree input{width:20px;height:20px;margin:2px 0 0;accent-color:var(--accent)}
.s-card button.primary{min-height:52px;border-radius:12px;font-size:16px;font-weight:500;transition:background .12s ease-out}
.s-card button.primary:hover{background:var(--ink);border-color:var(--ink)}
.s-fine{margin:0;font-size:13px;line-height:1.5;color:var(--muted)}
.s-fine a,.s-note a{color:var(--ink);text-underline-offset:3px}
.s-error{margin:0;background:var(--bad);color:var(--bad-ink);border-radius:8px;padding:10px 14px;font-size:14px}
.blank{background:var(--warn-soft);box-shadow:inset 0 -1.5px 0 var(--amber);border-radius:3px 3px 0 0;padding:1px 6px;color:var(--warn-ink);font-size:.9em}
.blank.filled{background:none;box-shadow:none;padding:0;color:inherit;font-size:inherit}
.s-jump{display:none}
.s-done{display:flex;gap:20px;align-items:flex-start;max-width:880px;margin-bottom:clamp(24px,4vw,40px)}
.s-done h1{font-size:clamp(30px,4.4vw,48px)}
.s-done p{margin:14px 0 0;max-width:56ch;color:var(--muted);font-size:17px}
.s-done .buttons{margin-top:22px}
.s-check{flex:none;display:grid;place-items:center;width:52px;height:52px;border-radius:50%;background:var(--good);color:var(--accent);font-size:26px}
.s-note{max-width:60ch;margin:10vh auto 0}
.s-note p{margin:16px 0 0;color:var(--muted);font-size:17px}
@media (max-width:1000px){.s-grid{grid-template-columns:minmax(0,1fr)}.s-card{position:static;max-height:none}.s-safe{display:none}
.s-jump{position:fixed;right:16px;bottom:16px;z-index:2;display:inline-flex;align-items:center;gap:10px;min-height:48px;padding:0 20px;border-radius:24px;background:var(--accent);color:#fff;font-weight:500;text-decoration:none;box-shadow:0 8px 24px rgb(29 56 50 / .25)}
.s-jump.off{display:none}.s-done{flex-direction:column}}
@media (prefers-reduced-motion:reduce){.s-card button.primary{transition:none}}
@media print{.s-top,.s-done,.s-intro,.s-card,.s-jump{display:none!important}.s-wrap{padding:0;max-width:none}.s-grid{display:block}}
`;

export const SIGN_JS = `const long = (v) => { const d = new Date(v + 'T12:00:00Z'); return Number.isNaN(d.getTime()) ? v : d.toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric', timeZone: 'UTC' }); };
for (const el of document.querySelectorAll('[data-fill]')) {
  const spots = document.querySelectorAll('[data-blank="' + el.dataset.fill + '"]');
  const put = () => { const v = el.value.trim(); for (const s of spots) { s.textContent = v ? (el.type === 'date' ? long(v) : v) : s.dataset.label; s.classList.toggle('filled', Boolean(v)); } };
  el.addEventListener('input', put); put();
}
const name = document.querySelector('[data-name]');
const role = document.querySelector('#title');
// Their name shows as a signature in the card and in their own block of the paper, with name and title under it.
if (name) { const put = () => { const v = name.value.trim(); for (const m of document.querySelectorAll('[data-signature]')) { m.textContent = v || (m.dataset.signature ? '' : 'Your name'); m.classList.toggle('empty', !v); } for (const s of document.querySelectorAll('[data-signer]')) s.textContent = [v, role ? role.value.trim() : ''].filter(Boolean).join(', '); }; name.addEventListener('input', put); if (role) role.addEventListener('input', put); put(); }
for (const b of document.querySelectorAll('[data-print]')) b.addEventListener('click', () => window.print());
const form = document.querySelector('form.s-card');
const jump = document.querySelector('.s-jump');
if (form) form.addEventListener('submit', () => { const b = form.querySelector('button[type=submit]'); b.disabled = true; b.textContent = 'Signing'; });
// A card taller than the screen stays with its foot in sight, so the button to sign is always there; it never scrolls on its own.
if (form) { const fit = () => { form.style.maxHeight = 'none'; form.style.top = Math.min(24, window.innerHeight - form.offsetHeight - 24) + 'px'; }; fit(); window.addEventListener('resize', fit); form.addEventListener('input', fit); }
if (form && jump && 'IntersectionObserver' in window) new IntersectionObserver(([e]) => jump.classList.toggle('off', e.isIntersecting)).observe(form);
`;
