// The one public page: what the hub is and a way in, before Cloudflare's code screen. Nothing from inside, no data, no script.
// Cloudflare Access leaves /welcome open (a Bypass application on that path), and a zone redirect sends "/" there for anyone without a login cookie.
// Everything it loads lives under /welcome too, so nothing else has to be opened: the business's theme, its mark and its letters.
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

// "/?signin" is how the button gets past that redirect: Access asks for the code and then comes back to the hub.
export const SIGN_IN = '/?signin';

export function welcome({ name, mail }) {
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${name ? `${esc(name)} Hub` : 'Hub'}: sign in</title>
<meta name="description" content="The private hub of ${esc(name || 'our team')}. Sign in with the email you were invited with.">
<link rel="icon" href="/welcome/mark.svg">
<link rel="stylesheet" href="/welcome/theme.css">
<link rel="stylesheet" href="/welcome/welcome.css">
</head>
<body class="welcome">
<header><span class="brand"><img src="/welcome/mark.svg" width="36" height="36" alt=""><span>${esc(name)}</span></span></header>
<main>
<section class="intro">
<span class="eyebrow">THE HUB</span>
<h1>Your work with us, in one private place.</h1>
<p>Sign in with Google, or with the email you were invited with and we send it a code. There is no password.</p>
<a class="go" href="${SIGN_IN}">Sign in <span aria-hidden="true">&rarr;</span></a>
<p class="sender">A code comes by email from Cloudflare, the service that guards this hub: <b>noreply@notify.cloudflare.com</b>. Look for that sender, not our name.</p>
</section>
<section class="how" aria-labelledby="how">
<h2 id="how" class="eyebrow">HOW IT WORKS</h2>
<ol>
<li><b>1</b><span>Press Sign in, then choose Google or type your email.</span></li>
<li><b>2</b><span>With email, copy the code from noreply@notify.cloudflare.com. It works once.</span></li>
<li><b>3</b><span>You stay signed in for 24 hours on this device.</span></li>
</ol>
</section>
</main>
<footer><p>No code after two minutes? Look in spam${mail ? `, or write to <a href="mailto:${esc(mail)}">${esc(mail)}</a>` : ''}. Nobody from our team will ever ask for your code.</p></footer>
</body>
</html>
`;
}

export const WELCOME_CSS = `*{box-sizing:border-box}
html{background:var(--canvas)}
body.welcome{margin:0;min-height:100vh;min-height:100dvh;display:flex;flex-direction:column;gap:clamp(32px,6vw,72px);max-width:1200px;margin-inline:auto;padding:clamp(20px,4vw,40px) clamp(20px,5vw,64px);background:var(--canvas);color:var(--ink);font:16px/1.6 var(--font);-webkit-font-smoothing:antialiased}
.brand{display:inline-flex;align-items:center;gap:10px}
.brand span{max-width:9.5em;font-size:16px;font-weight:500;letter-spacing:-.03em;line-height:1;text-transform:lowercase}
main{flex:1;display:grid;grid-template-columns:minmax(0,1.15fr) minmax(0,.85fr);gap:clamp(32px,6vw,80px);align-items:center}
.eyebrow{display:block;margin:0 0 20px;font-size:12px;font-weight:600;letter-spacing:.13em;line-height:1.5;color:var(--muted)}
h1{margin:0;font-family:var(--title);font-weight:400;font-size:clamp(44px,6.4vw,84px);line-height:1;letter-spacing:-.035em;text-wrap:balance}
.intro p{max-width:400px;margin:24px 0 32px;color:var(--muted);text-wrap:pretty}
.go{display:inline-flex;align-items:center;gap:30px;min-height:52px;padding:14px 23px;border-radius:18px;background:var(--accent);color:#fff;font-size:15px;font-weight:500;text-decoration:none;transition:background .12s ease-out}
.go:hover{background:var(--ink)}
.go span{font-size:18px;line-height:1;transition:transform .12s ease-out}
.go:hover span{transform:translateX(3px)}
a:focus-visible{outline:2px solid var(--accent);outline-offset:5px}
.how{background:var(--card);border:1px solid var(--border);border-radius:4px;padding:clamp(22px,3vw,32px);box-shadow:0 12px 30px rgb(57 71 48 / .05)}
.how ol{margin:0;padding:0;list-style:none}
.how li{display:flex;gap:16px;align-items:baseline;padding:14px 0;border-top:1px solid var(--grid);font-size:15px}
.how b{flex:none;width:20px;font-family:var(--title);font-weight:400;font-size:24px;line-height:1}
.intro .sender{max-width:400px;margin:16px 0 0;font-size:13px;line-height:1.5}
.sender b{font-weight:500;color:var(--ink);overflow-wrap:anywhere}
footer p{margin:0;max-width:640px;font-size:13px;color:var(--muted)}
footer a{color:var(--ink);text-underline-offset:3px}
@media (max-width:760px){main{grid-template-columns:1fr;align-items:start}.intro p{margin:20px 0 28px}.go{display:flex;justify-content:space-between}}
@media (prefers-reduced-motion:reduce){.go,.go span{transition:none}}
`;
