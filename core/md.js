// Draws the small part of Markdown our guides use. It builds elements, never HTML text, so a guide can't inject anything.
const inline = (h, s) => s.split(/(\*\*.+?\*\*|==.+?==|`[^`]+`)/).map((x) => (/^==.+==$/.test(x) ? h('mark', {}, x.slice(2, -2)) : /^\*\*.+\*\*$/.test(x) ? h('b', {}, inline(h, x.slice(2, -2))) : /^`.+`$/.test(x) ? h('code', {}, x.slice(1, -1)) : x));
const cells = (l) => l.trim().replace(/^\||\|$/g, '').split('|').map((c) => c.trim());

export function markdown(h, text, copy) {
  const lines = text.replace(/\r/g, '').split('\n');
  const out = [];
  const take = (re) => { const got = []; while (lines.length && re.test(lines[0])) got.push(lines.shift()); return got; };
  while (lines.length) {
    const l = lines[0];
    let m;
    if (!l.trim()) lines.shift();
    else if (l.startsWith('```')) {
      lines.shift();
      const code = take(/^(?!```)/).join('\n');
      lines.shift();
      out.push(h('div', { class: 'prompt' }, h('button', { class: 'small', onclick: () => copy(code) }, 'Copy prompt'), h('pre', {}, code)));
    } else if ((m = /^(#+) (.*)/.exec(l))) { lines.shift(); out.push(h(m[1].length < 3 ? 'h3' : 'h4', {}, inline(h, m[2]))); }
    else if (l.startsWith('|')) {
      const [head, , ...body] = take(/^\|/).map(cells);
      out.push(h('div', { class: 'scroll' }, h('table', { class: 'prose' }, h('thead', {}, h('tr', {}, head.map((c) => h('th', {}, inline(h, c))))), h('tbody', {}, body.map((r) => h('tr', {}, r.map((c) => h('td', {}, inline(h, c)))))))));
    } else if (l.startsWith('>')) out.push(h('blockquote', {}, markdown(h, take(/^>/).map((x) => x.replace(/^> ?/, '')).join('\n'), copy)));
    else if (/^(-|\d+\.) /.test(l)) {
      const items = [];
      const start = /^\d+/.exec(l)?.[0];
      const kind = start ? /^(\d+\. |\s+\S)/ : /^(- |\s+\S)/;
      for (const x of take(kind)) { if (/^\s/.test(x)) items.at(-1).push(x.trim().replace(/^- /, '')); else items.push([x.replace(/^(-|\d+\.) /, '')]); }
      out.push(h(start ? 'ol' : 'ul', { start }, items.map(([first, ...rest]) => h('li', {}, inline(h, first), rest.map((r) => h('div', { class: 'muted' }, inline(h, r)))))));
    } else out.push(h('p', {}, inline(h, take(/^(?!```|#+ |\||>|- |\d+\. )\s*\S/).join(' ')) ));
  }
  return out;
}
