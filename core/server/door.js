// The page for someone who proved their email and has nothing to open here yet: what is going on and what to do, and not one word of what is inside.
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

// state: none (nobody added this email), off (a login that was switched off), soon and ended (a client's page), login (the login ran out).
const SAYS = {
  none: ['There is no page for this email yet', 'Your email is confirmed, but nobody has added it here.', ['Was it the right one? Use the exact email you were invited with.', 'If it was, ask the person who invited you to add it. Once they do, open this page again.']],
  off: ['Your access is switched off', 'This email had access before and does not have it now.', ['If you think it is a mistake, ask the person you work with to turn it on again.']],
  soon: ['Your page is almost ready', 'You are on the list. We check every page before it opens.', ['We will write to you when it is ready. Then open this same address and sign in with this email.']],
  ended: ['Your page is closed', 'It stays open for 90 days after our last day of work together, and those have passed.', ['If you need an invoice or a signed paper, write to us and we will send it.']],
  login: ['Please sign in again', 'Your login ran out, which happens every day to keep this safe.', []],
};
export function door({ state = 'none', email, name, contact, mail }) {
  const [title, text, steps] = SAYS[state];
  const write = mail && state !== 'login' ? `<p>Need help? Write to ${contact ? `${esc(contact)} at ` : ''}<a href="mailto:${esc(mail)}">${esc(mail)}</a>.</p>` : '';
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title)}</title>
<link rel="icon" href="/theme/mark.svg">
<link rel="stylesheet" href="/theme/theme.css">
<link rel="stylesheet" href="/core/base.css">
</head>
<body>
<header><div class="top"><img src="/theme/mark.svg" alt=""><h1>${esc(name)}</h1></div></header>
<main id="main"><section class="door"><h2>${esc(title)}</h2>${email ? `<p class="muted">You are signed in as <b>${esc(email)}</b></p>` : ''}<p>${esc(text)}</p>${steps.length ? `<ul>${steps.map((s) => `<li>${esc(s)}</li>`).join('')}</ul>` : ''}${write}
<p class="buttons">${state === 'login' ? '<a class="button primary" href="/">Sign in</a>' : '<a class="button" href="/cdn-cgi/access/logout">Use another email</a><a class="button primary" href="/">Try again</a>'}</p></section></main>
</body>
</html>
`;
}
