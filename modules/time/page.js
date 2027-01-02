// A timer for each person, the week they send, the time they report as missed, and what owners and leads approve.
import { addDays, monday, shiftMonth } from '../../core/dates.js';
import { $, S, api, at, attempt, closeDialog, copy, count, day, draw, get, h, label, monthName, owner, refresh, rows, show, staff, stat, tag, thisMonth, toast } from '../../core/kernel.js';
import { LONG, hoursCsv, hoursOf, monthTable, tooLong, weekCheck } from './rules.js';

const pad = (n) => String(n).padStart(2, '0');
const dayOf = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
// Asked each time: this page can stay open past midnight.
const nowDay = () => dayOf(new Date());
const thisWeek = () => monday(nowDay());
const dur = (hours) => { const m = Math.round(hours * 60); return `${Math.floor(m / 60)}:${pad(m % 60)}`; };
const elapsed = (ms) => { const s = Math.max(0, Math.floor(ms / 1000)); return `${Math.floor(s / 3600)}:${pad(Math.floor(s / 60) % 60)}:${pad(s % 60)}`; };
const clockTime = (iso) => new Date(iso).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });
const weekday = (d, long) => new Date(`${d}T12:00:00Z`).toLocaleDateString('en-US', { weekday: long ? 'long' : 'short', timeZone: 'UTC' });
const span = (w) => `${day(w)} to ${day(addDays(w, 6))}`;
const num = (x) => x.toLocaleString('en-US');
const round = (x) => Math.round(x * 100) / 100;
const sumOf = (p, f = () => true) => hoursOf(p.entries.filter((e) => e.end_at && f(e)));
const seatOf = (id) => (id ? label('engagements', get('engagements', id)) : 'Internal');
const seatName = (p, e) => (e.engagement_id ? p.seats.find((s) => s.id === e.engagement_id)?.name ?? seatOf(e.engagement_id) : 'Internal');
const loadWeek = (w) => api('GET', `/api/time/${w.replaceAll('-', '')}`);
const home = () => (S.user.role === 'member' ? '#mine' : '#time/mine');
const isMe = (p) => p.id === S.user.person_id;
const stateTag = (state, past) => ({ open: past ? tag('not sent', 'warn') : tag('in progress'), sent: tag('waiting for approval'), approved: tag('approved', 'good'), returned: tag('sent back', 'warn') })[state];
// Two presses instead of a browser pop-up, as in every other form.
const twice = (text, fn) => h('button', { type: 'button', class: 'danger', onclick: (e) => { if (e.target.dataset.sure) { fn(); return; } e.target.dataset.sure = 1; e.target.textContent = 'Press again to delete'; } }, text);

let view = null; // the week of their own someone is looking at. Empty: this one
let checking = null; // the week being approved. Empty: the oldest one waiting
let month = thisMonth;
let notice = null; // what the last approval could not place
const draft = { note: '', send: {} }; // typed and not sent yet: it survives every redraw
const shown = new Set(); // people whose detail is open on the approval list

/* ---------- the running timer: one count for the whole hub, changed in place every second ---------- */
let run = null;
let runName = '';
let late = false;
let ticker = null;
let repaint = null; // draws their own block again, when it is on the page
function tick() {
  const now = Date.now();
  for (const el of document.querySelectorAll('[data-since]')) el.textContent = elapsed(now - Date.parse(el.dataset.since));
  if (run && !late && tooLong(run, new Date(now).toISOString())) { late = true; dock(); repaint?.(); }
}
let seats = []; // the seats of whoever is logged in, this week
let lastSeat; // what they timed last: a seat, null for internal work. Not known yet: undefined
const lastOf = (entries) => entries?.length ? [...entries].sort((a, b) => a.start_at.localeCompare(b.start_at)).at(-1).engagement_id ?? null : undefined;
function setRun(me) {
  if (me) { seats = me.seats; lastSeat = lastOf(me.entries) ?? lastSeat; }
  const next = me?.running ?? null;
  if (next?.id !== run?.id) delete draft.running;
  run = next;
  runName = run ? seatName(me, run) : '';
  late = Boolean(run && tooLong(run, new Date().toISOString()));
  clearInterval(ticker);
  ticker = run ? setInterval(tick, 1000) : null;
  dock();
}
async function stopNow() {
  const [name, since] = [runName, run.start_at];
  const r = await api('POST', '/api/time-stop', {});
  setRun(null);
  toast(r.short ? 'Under a minute: nothing was kept' : `Stopped. ${name}: ${dur((Date.now() - Date.parse(since)) / 3600000)}`);
}
// After something of their own changed: only their block is drawn again, never the page.
const act = (fn, focus) => attempt(async () => { try { await fn(); } finally { await repaint?.(focus); } });

/* ---------- Start timer, on every page ---------- */
// For whoever keeps time and has a seat: in the header (the foot of the list of pages on a wide screen), and on a phone where Stop will be.
const canStart = () => Boolean(S.user.person_id && S.user.keeps_time && seats.length);
const startMark = () => h('span', { class: 'play', 'aria-hidden': 'true' });
const startEl = h('button', { type: 'button', class: 'small start-timer', hidden: true, 'aria-haspopup': 'dialog', onclick: (e) => quickStart(e) }, startMark(), 'Start timer');
async function startNow(seat, name) {
  await api('POST', '/api/time-start', { engagement_id: seat, note: null, date: nowDay() });
  toast(`Timing: ${name}`);
  // Their own block draws itself again when it is on the page. Anywhere else, only the count in the corner changes.
  const drawn = repaint?.('stop');
  if (drawn) await drawn; else setRun((await loadWeek(thisWeek())).me);
}
// One seat: it starts. Several: a short list, with the one they timed last on top and ready under Enter.
const quickStart = attempt(async (e) => {
  const from = e?.currentTarget;
  if (from) from.disabled = true;
  try {
    const now = thisWeek();
    const me = (await loadWeek(now)).me;
    if (!me) throw new Error('The person of your login no longer exists. Ask an owner');
    setRun(me);
    if (run) { toast(`Already timing: ${runName}`); return; } // started somewhere else since this page opened
    if (me.seats.length === 1) { await startNow(me.seats[0].id, me.seats[0].client); return; }
    if (lastSeat === undefined) lastSeat = lastOf((await loadWeek(addDays(now, -7))).me?.entries) ?? lastSeat;
    const all = [...me.seats.map((x) => [x.id, x.client, x.role]), [null, 'Internal', 'Work for no client']];
    const list = [...all.filter(([id]) => id === lastSeat), ...all.filter(([id]) => id !== lastSeat)];
    const error = h('p', { class: 'error', role: 'alert' });
    const pick = ([seat, name, sub], i) => h('button', { type: 'button', class: `seat${i === 0 && lastSeat !== undefined ? ' last' : ''}`, onclick: async () => { try { await startNow(seat, name); closeDialog(); } catch (x) { error.textContent = x.message; } } },
      h('b', {}, name), h('small', {}, sub), h('span', {}, i === 0 && lastSeat !== undefined ? 'Last used. Start' : 'Start'));
    show(h('div', { class: 'start-pick' }, h('h2', {}, 'Start the timer for'), h('div', { class: 'seats' }, list.map(pick)), error, h('div', { class: 'buttons' }, h('button', { type: 'button', onclick: closeDialog }, 'Cancel'))));
    $('#dialog .seat')?.focus();
  } finally { if (from) from.disabled = false; }
});

// On any other page the timer stays in sight, and can be stopped there. Not running: on a phone, Start timer waits in the same corner.
const dockEl = h('div', { class: 'clock-dock no-print', role: 'region', 'aria-label': 'Timer' });
function dock() {
  if (!dockEl.isConnected) { dockEl.hidden = true; document.body.append(dockEl); new MutationObserver(dock).observe($('#main'), { childList: true }); }
  const idle = !run && canStart();
  startEl.hidden = !idle;
  const on = (Boolean(run) || idle) && !document.querySelector('#main .clock');
  const key = on ? (run ? `${run.id} ${late}` : 'idle') : '';
  if (dockEl.dataset.key === key) return;
  dockEl.dataset.key = key;
  dockEl.hidden = !on;
  dockEl.classList.toggle('idle', on && !run);
  dockEl.replaceChildren(...(!on ? [] : !run ? [h('button', { type: 'button', class: 'start-timer', 'aria-haspopup': 'dialog', onclick: (e) => quickStart(e) }, startMark(), 'Start timer')]
    : [h('a', { href: home() }, h('small', {}, late ? `On for more than ${LONG} hours` : 'Timing now'), h('b', {}, runName)),
      late ? h('a', { class: 'more', href: home() }, 'Say when you stopped') : [h('span', { class: 'clock-count', role: 'timer', 'data-since': run.start_at }, elapsed(Date.now() - Date.parse(run.start_at))), h('button', { onclick: act(stopNow) }, 'Stop')]].flat()));
}
let asked = false;
function watch() {
  if (asked || !S.user.person_id) return;
  asked = true;
  loadWeek(thisWeek()).then((d) => { if (!run) setRun(d.me); }).catch(() => {});
}

/* ---------- a week, as a table and as its stretches ---------- */
const bar = (done, agreed) => h('span', { class: `meter ${done > agreed * 1.15 ? 'over' : ''}`, role: 'img', 'aria-label': `${Math.round((done / agreed) * 100)}% of the agreed hours` }, h('i', { style: { width: `${Math.min(100, (done / agreed) * 100)}%` } }));
function grid(p, w) {
  const today = nowDay();
  const days = Array.from({ length: 7 }, (_, i) => addDays(w, i)).filter((d, i) => i < 5 || p.entries.some((e) => e.date === d));
  const cols = [...p.seats.map((s) => [s.id, s.client, s.role, s.hours]), ...(p.entries.some((e) => !e.engagement_id) || !p.seats.length ? [[null, 'Internal', '', null]] : [])];
  const of = (c) => (e) => (e.engagement_id ?? null) === c[0];
  const cell = (n) => (n ? dur(n) : '');
  const total = sumOf(p);
  const agreed = p.seats.some((s) => s.hours === null) ? null : p.seats.reduce((t, s) => t + s.hours, 0);
  return h('div', { class: 'scroll' }, h('table', { class: 'week-grid' },
    h('thead', {}, h('tr', {}, h('th', {}, h('span', { class: 'sr' }, 'Day')), cols.map((c) => h('th', { class: 'num', scope: 'col' }, c[1], c[2] && h('small', {}, c[2]))), h('th', { class: 'num', scope: 'col' }, 'Total'))),
    h('tbody', {}, days.map((d) => { const t = sumOf(p, (e) => e.date === d); return h('tr', { class: d === today ? 'is-today' : '' }, h('th', { scope: 'row' }, `${weekday(d)} ${Number(d.slice(8))}`), cols.map((c) => h('td', { class: 'num' }, cell(sumOf(p, (e) => e.date === d && of(c)(e))))), h('td', { class: 'num' }, t > LONG && [tag('long day', 'warn'), ' '], h('b', {}, cell(t)))); })),
    h('tfoot', {}, h('tr', {}, h('th', { scope: 'row' }, 'Week'), cols.map((c) => h('td', { class: 'num' }, h('b', {}, dur(sumOf(p, of(c)))))), h('td', { class: 'num' }, h('b', {}, dur(total)))),
      p.seats.length > 0 && h('tr', {}, h('th', { scope: 'row' }, 'Agreed'), cols.map((c) => h('td', { class: 'num' }, c[0] === null ? '' : c[3] === null ? 'not set' : [dur(c[3]), c[3] > 0 && bar(sumOf(p, of(c)), c[3])])), h('td', { class: 'num' }, agreed ? [dur(agreed), bar(total, agreed)] : '')))));
}
// edit(e): what the Edit button of a stretch opens. Empty: the week is closed to whoever looks.
function stretches(p, w, edit) {
  const days = [...new Set(p.entries.map((e) => e.date))].sort();
  if (!days.length) return h('p', { class: 'muted' }, isMe(p) ? 'No time in this week yet. Start the timer when you start working.' : 'No time in this week.');
  // Time that did not come from their own timer says who put it there and why.
  const by = (e) => (p.reports.some((r) => r.entry_id === e.id) ? `Reported as missed, accepted by ${e.added_by}: ${e.reason}` : `${e.source === 'typed' ? 'Added' : 'Changed'} by ${e.added_by}${e.reason ? `: ${e.reason}` : ''}`);
  const line = (e) => h('li', {},
    h('span', { class: 'st-time' }, e.end_at ? `${clockTime(e.start_at)} to ${clockTime(e.end_at)}` : `${clockTime(e.start_at)}, still running`),
    h('b', { class: 'st-dur' }, e.end_at ? dur(hoursOf([e])) : ''),
    edit && e.end_at ? h('button', { class: 'small', 'data-key': `e${e.id}`, 'aria-label': `Edit ${weekday(e.date, true)}, ${clockTime(e.start_at)}, ${seatName(p, e)}`, onclick: () => edit(e) }, 'Edit') : h('span'),
    h('span', { class: 'st-what' }, h('b', {}, seatName(p, e)), e.note && h('span', {}, e.note), e.source === 'typed' && tag('by hand'), e.added_by && h('small', {}, by(e))));
  return h('ul', { class: 'stretches' }, days.map((d) => h('li', {}, h('h4', {}, `${weekday(d, true)}, ${day(d)}`, h('span', { class: 'muted' }, dur(sumOf(p, (e) => e.date === d)))), h('ul', {}, p.entries.filter((e) => e.date === d).map(line)))));
}
const about = (r) => `${weekday(r.date)}, ${day(r.date)}, ${clockTime(r.start_at)} to ${clockTime(r.end_at)}: about ${dur(hoursOf([r]))}`;
// Owners who add time by hand and approve their own week.
const keeps = () => owner() && S.user.keeps_time;
const answered = (r) => (r.state === 'waiting' ? tag('waiting for an owner') : tag(`${r.state} by ${r.by_name}`, r.state === 'accepted' ? 'good' : 'warn'));
// Missed time someone reported, with where it stands. after: what to draw once one is withdrawn.
function reported(p, after) {
  if (!p.reports.length) return null;
  const back = (r) => attempt(async () => { await api('DELETE', `/api/time-report/${r.id}`, {}); toast('Withdrawn'); await after(); });
  return [h('h4', {}, isMe(p) ? 'Missed time you reported' : 'Missed time they reported'), h('ul', { class: 'reports' }, p.reports.map((r) => h('li', {},
    h('span', {}, h('b', {}, seatName(p, r)), ' ', about(r), ' ', answered(r)), h('span', { class: 'muted' }, r.reason), r.comment && h('span', { class: 'me-note' }, `${r.by_name}: ${r.comment}`),
    r.state === 'waiting' && isMe(p) && h('button', { class: 'small', 'data-key': `r${r.id}`, 'aria-label': `Withdraw the report of ${weekday(r.date, true)}`, onclick: back(r) }, 'Withdraw'))))];
}

/* ---------- forms ---------- */
/* One form for every time written by hand: an owner adding or changing it, a person reporting what the timer missed, an owner
   correcting a report. Local times in, UTC out. An end at or before the start is the next day.
   o: { title, intro, p, w, from, note, why: [label, needed], button, save(values), drop(reason) } */
function timeForm(o) {
  const today = nowDay();
  const last = addDays(o.w, 6) < today ? addDays(o.w, 6) : today;
  const e = o.from;
  const hhmm = (iso) => { const d = new Date(iso); return `${pad(d.getHours())}:${pad(d.getMinutes())}`; };
  const was = e ? { from: hhmm(e.start_at), to: hhmm(e.end_at) } : {};
  const error = h('p', { class: 'error', role: 'alert' });
  const hint = h('p', { class: 'muted', 'aria-live': 'polite' });
  const f = {
    date: h('input', { id: 't-date', type: 'date', required: true, min: o.w, max: last, value: e?.date ?? last }),
    seat: h('select', { id: 't-seat' }, [...o.p.seats.map((s) => [s.id, s.name]), ['', 'Internal: work for no client']].map(([v, t]) => h('option', { value: v, selected: (e ? e.engagement_id ?? '' : o.p.seats.length === 1 ? o.p.seats[0].id : '') === v }, t))),
    from: h('input', { id: 't-from', type: 'time', required: true, value: was.from }),
    to: h('input', { id: 't-to', type: 'time', required: true, value: was.to }),
    note: o.note && h('input', { id: 't-note', maxlength: 400, value: e?.note }),
    why: o.why && h('textarea', { id: 't-why', rows: 2, maxlength: 400, required: o.why[1] }),
  };
  const times = () => {
    if (!f.date.value || !f.from.value || !f.to.value) return null;
    const [start, end] = [new Date(`${f.date.value}T${f.from.value}`), new Date(`${f.date.value}T${f.to.value}`)];
    if (end <= start) end.setDate(end.getDate() + 1);
    // Times nobody touched keep their seconds, so a timed stretch stays a timed one.
    const same = (k) => e && e.date === f.date.value && f[k].value === was[k];
    return { start_at: same('from') ? e.start_at : start.toISOString(), end_at: same('to') ? e.end_at : end.toISOString(), next: f.to.value <= f.from.value };
  };
  const tell = () => { const t = times(); hint.textContent = t ? `${dur((Date.parse(t.end_at) - Date.parse(t.start_at)) / 3600000)} hours${t.next ? '. It ends the next day' : ''}` : ''; };
  const field = (el, text, cls = 'field') => el && h('div', { class: cls }, h('label', { for: el.id }, text), el);
  const run = (fn) => async (x) => { x?.preventDefault(); try { await fn(); closeDialog(); } catch (err) { error.textContent = err.message; } };
  const send = () => { const t = times(); return o.save({ engagement_id: Number(f.seat.value) || null, date: f.date.value, start_at: t.start_at, end_at: t.end_at, ...(f.note ? { note: f.note.value } : {}), ...(f.why ? { reason: f.why.value } : {}) }); };
  show(h('form', { onsubmit: run(send), oninput: tell }, h('h2', {}, o.title), h('p', { class: 'muted' }, o.intro),
    h('div', { class: 'fields' }, field(f.date, 'Day'), field(f.seat, 'For'), field(f.from, o.note ? 'From' : 'From (about)'), field(f.to, o.note ? 'To' : 'To (about)'), field(f.note, 'Note (optional)', 'field wide'), field(f.why, o.why?.[0], 'field wide')), hint, error,
    h('div', { class: 'buttons' }, h('button', { type: 'submit', class: 'primary' }, o.button ?? 'Save'), h('button', { type: 'button', onclick: closeDialog }, 'Cancel'), o.drop && twice('Delete', run(() => { if (f.why?.required && !f.why.value.trim()) throw new Error('Say why, so they and whoever approves know'); return o.drop(f.why?.value); })))));
  tell();
}
// An owner writes time for anyone. In someone else's week it comes with the reason, which they and their approver see.
function handForm(p, w, e, after) {
  const other = !isMe(p);
  const done = (text) => async () => { toast(text); await after(); };
  timeForm({ p, w, from: e, note: true, why: [other ? 'Why (they and whoever approves see it)' : 'Why (optional)', other],
    title: e ? `Change ${other ? `${p.name}'s` : 'this'} time` : `Add time${other ? ` for ${p.name}` : ''}`,
    intro: other ? `It shows in their week as added by ${S.user.name}, with your reason. If they already sent the week, whoever approves is asked to look again.` : 'For work with the timer off. Times are your own, as your clock shows them.',
    save: (v) => api(e ? 'PUT' : 'POST', `/api/time-entry${e ? `/${e.id}` : ''}`, { ...v, person_id: p.id }).then(done('Saved')),
    drop: e && ((reason) => api('DELETE', `/api/time-entry/${e.id}`, { reason }).then(done('Deleted'))) });
}
// Everyone else says what a stretch was for, or deletes it. When it started and ended is the timer's.
function tagForm(p, e) {
  const error = h('p', { class: 'error', role: 'alert' });
  const seat = h('select', { id: 't-seat' }, [...p.seats.map((s) => [s.id, s.name]), ['', 'Internal: work for no client']].map(([v, t]) => h('option', { value: v, selected: (e.engagement_id ?? '') === v }, t)));
  const note = h('input', { id: 't-note', maxlength: 400, value: e.note });
  const run = (fn, text) => async (x) => { x?.preventDefault(); try { await fn(); closeDialog(); toast(text); await repaint?.(); } catch (err) { error.textContent = err.message; } };
  show(h('form', { onsubmit: run(() => api('PUT', `/api/time-entry/${e.id}`, { engagement_id: Number(seat.value) || null, note: note.value }), 'Saved') },
    h('h2', {}, `${weekday(e.date, true)}, ${clockTime(e.start_at)} to ${clockTime(e.end_at)}`), h('p', { class: 'muted' }, `${dur(hoursOf([e]))} hours, as the timer counted them. If some time is missing, report it. If this should not be here, delete it.`),
    h('div', { class: 'fields' }, h('div', { class: 'field' }, h('label', { for: 't-seat' }, 'For'), seat), h('div', { class: 'field' }, h('label', { for: 't-note' }, 'Note (optional)'), note)), error,
    h('div', { class: 'buttons' }, h('button', { type: 'submit', class: 'primary' }, 'Save'), h('button', { type: 'button', onclick: closeDialog }, 'Cancel'), twice('Delete', run(() => api('DELETE', `/api/time-entry/${e.id}`, {}), 'Deleted')))));
}
const reportForm = (p, w) => timeForm({ p, w, why: ['What happened?', true], title: 'Report missed time', button: 'Send for review',
  intro: 'For work the timer did not catch. An owner looks at it and adds it to your week. The reason is only so the week is right.',
  save: async (v) => { await api('POST', '/api/time-report', v); toast('Reported. It counts once an owner accepts it'); await refresh(); } });
// Left on for more than ten hours: nobody guesses the end. An owner sets it; anyone else says it and why, and an owner confirms.
function lateForm() {
  const local = (d) => `${dayOf(d)}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
  const start = new Date(run.start_at);
  const end = h('input', { id: 'clock-end', type: 'datetime-local', required: true, 'data-key': 'end', min: local(start), max: local(new Date(Math.min(Date.now(), start.getTime() + 16 * 3600000))) });
  const why = !owner() && h('textarea', { id: 'clock-why', rows: 2, maxlength: 400, required: true, 'data-key': 'why' });
  const stop = async () => { const r = await api('POST', '/api/time-stop', { end_at: new Date(end.value).toISOString(), reason: why ? why.value : undefined }); setRun(null); toast(r.reported ? 'Reported. Your timer is free again' : 'Saved'); if (r.reported) await refresh(); };
  const drop = async () => { await api('DELETE', `/api/time-entry/${run.id}`, {}); setRun(null); toast('Deleted'); };
  return h('form', { onsubmit: (e) => { e.preventDefault(); act(stop)(); } },
    h('div', { class: 'clock-what' }, h('small', {}, 'The timer was left on'), h('b', {}, runName), h('small', {}, `It started ${weekday(run.date, true)} at ${clockTime(run.start_at)}, more than ${LONG} hours ago. It happens.`)),
    h('div', { class: 'field' }, h('label', { for: 'clock-end' }, 'When did you really stop?'), end),
    why && h('div', { class: 'field' }, h('label', { for: 'clock-why' }, 'What happened? An owner confirms it, so your week is right'), why),
    h('div', { class: 'buttons' }, h('button', { type: 'submit', class: 'primary' }, why ? 'Send and free the timer' : 'Save'), twice('Delete this time', act(drop))));
}

/* ---------- their own time ---------- */
function timer(me) {
  const today = nowDay();
  const done = (f) => sumOf(me, (e) => e.date === today && f(e));
  const begin = (seat, name) => act(async () => { await api('POST', '/api/time-start', { engagement_id: seat, note: draft.note.trim() || null, date: nowDay() }); draft.note = ''; toast(`Timing: ${name}`); }, 'stop');
  const pick = ([seat, name, sub]) => {
    const on = Boolean(run) && !late && run.engagement_id === seat;
    const before = done((e) => (e.engagement_id ?? null) === seat);
    return h('button', { class: 'seat', 'aria-pressed': String(on), disabled: late, 'data-key': `seat${seat}`, onclick: on ? act(stopNow, `seat${seat}`) : begin(seat, name) }, h('b', {}, name), h('small', {}, sub), h('span', {}, on ? 'Timing. Press to stop' : before ? `${dur(before)} today` : 'Start'));
  };
  const note = h('input', { id: 'clock-note', maxlength: 400, 'data-key': 'note', placeholder: 'Such as: bills, month-end close', value: run ? draft.running ?? run.note : draft.note,
    oninput: (e) => { draft[run ? 'running' : 'note'] = e.target.value; },
    onchange: run && attempt(async () => { await api('POST', '/api/time-note', { note: note.value }); run.note = note.value; delete draft.running; toast('Note saved'); }) });
  return h('div', { class: `clock-now panel ${late ? 'late' : run ? 'on' : ''}` },
    late ? lateForm() : [
      h('div', { class: 'clock-what' }, h('small', {}, run ? 'Timing now' : 'Not timing'), h('b', {}, run ? runName : 'Pick what you are working on'),
        h('small', {}, run ? `since ${clockTime(run.start_at)}${run.date === today ? '' : `, ${day(run.date)}`}. Before this today: ${dur(done(() => true))}` : `Today so far: ${dur(done(() => true))}`)),
      h('span', { class: 'clock-count', role: 'timer', 'aria-label': 'Time on this stretch', 'data-since': run?.start_at }, run ? elapsed(Date.now() - Date.parse(run.start_at)) : '0:00:00'),
      run && h('button', { class: 'primary stop', 'data-key': 'stop', onclick: act(stopNow) }, 'Stop'),
      h('div', { class: 'field' }, h('label', { for: 'clock-note' }, run ? 'Note for this stretch (optional)' : 'Note for what you start next (optional)'), note)],
    h('div', { class: 'seats' }, [...me.seats.map((s) => [s.id, s.client, s.role]), [null, 'Internal', 'Work for no client']].map(pick)));
}
function sendForm(me, w, now) {
  const empty = !me.entries.length;
  // Sent before Friday, the rest of the week would need it taken back.
  const early = w === now && (new Date(`${nowDay()}T12:00:00Z`).getUTCDay() + 6) % 7 < 4;
  const note = h('input', { id: 'send-note', maxlength: 2000, 'data-key': 'send-note', required: empty, value: draft.send[w], oninput: (e) => { draft.send[w] = e.target.value; } });
  const send = async () => { await api('POST', '/api/time-week', { do: 'send', week: w, comment: note.value }); delete draft.send[w]; toast('Sent for approval'); await refresh(); };
  return h('form', { class: 'send', onsubmit: (e) => { e.preventDefault(); attempt(send)(); } },
    h('div', { class: 'field' }, h('label', { for: 'send-note' }, empty ? 'No hours this week. Say why, such as time off' : 'Note for whoever approves (optional)'), note),
    h('button', { type: 'submit', class: early ? '' : 'primary', 'data-key': 'send' }, me.week.state === 'returned' ? 'Send it again' : 'Send the week'),
    early && h('small', {}, 'This week is not over. Once sent, you take it back to add more.'));
}
function weekPart(me, w, now) {
  const k = me.week;
  const open = k.state === 'open' || k.state === 'returned';
  const go = (to) => () => { view = to; repaint?.(); };
  const back = async () => { await api('POST', '/api/time-week', { do: 'back', week: w }); toast('Taken back. Change it and send it again'); await refresh(); };
  const own = async () => { await api('POST', '/api/time-week', { do: 'approve', week: w, person_id: me.id, sent_at: k.sent_at }); toast('Approved'); await refresh(); };
  const on = (iso) => day(iso.slice(0, 10));
  // An owner who keeps hours writes time by hand, until the week is approved. Everyone else reports it, also into an approved week.
  const byHand = keeps() ? k.state !== 'approved' && h('button', { 'data-key': 'add', onclick: () => handForm(me, w, null, refresh) }, 'Add time') : k.state !== 'sent' && h('button', { 'data-key': 'add', onclick: () => reportForm(me, w) }, 'Report missed time');
  const edit = keeps() ? k.state !== 'approved' && ((e) => handForm(me, w, e, refresh)) : open && ((e) => tagForm(me, e));
  return [
    h('div', { class: 'head' }, h('h2', {}, w === now ? 'This week' : w === addDays(now, -7) ? 'Last week' : `Week of ${day(w)}`, ' ', stateTag(k.state, w < now)),
      h('div', { class: 'buttons' }, h('button', { 'aria-label': 'Week before', 'data-key': 'prev', onclick: go(addDays(w, -7)) }, '‹'), h('span', { class: 'muted' }, span(w)), h('button', { 'aria-label': 'Week after', 'data-key': 'next', disabled: w >= now, onclick: go(addDays(w, 7)) }, '›'),
        w !== now && h('button', { 'data-key': 'now', onclick: go(now) }, 'This week'), byHand)),
    k.state === 'returned' && h('div', { class: 'note returned' }, h('b', {}, `${k.by_name ?? 'Your approver'} sent this week back${k.at ? `, ${on(k.at)}` : ''}:`), h('p', { class: 'pre' }, k.comment), h('small', {}, 'Change what is needed and send it again.')),
    k.state === 'sent' && h('p', { class: 'buttons' }, h('span', {}, `Sent ${on(k.sent_at)}. Until someone approves it, you can take it back to change it or to report missed time.`), h('button', { class: 'small', 'data-key': 'back', onclick: attempt(back) }, 'Take it back'), keeps() && h('button', { class: 'small primary', 'data-key': 'approve', onclick: attempt(own) }, 'Approve my week')),
    k.state === 'approved' && h('p', { class: 'muted' }, `Approved by ${k.by_name}, ${on(k.at)}. ${owner() ? 'To change it, it has to be opened again.' : 'If something is missing, report it and an owner opens the week again.'} `, keeps() && h('button', { class: 'small', 'data-key': 'reopen', onclick: () => decideForm(me, w, 'reopen') }, 'Open it again')),
    grid(me, w), stretches(me, w, edit), reported(me, refresh), open && sendForm(me, w, now)];
}
// Last week still open is the first thing they see, but only once they have hours in it or have sent a week before: nothing to ask on day one.
function reminder(last, lw, w) {
  const k = last.week;
  if (w === lw || !['open', 'returned'].includes(k.state) || !(last.entries.length > 0 || last.used)) return null;
  return h('div', { class: 'note remind' }, k.state === 'returned' ? h('span', {}, h('b', {}, `${k.by_name ?? 'Your approver'} sent last week back: `), k.comment) : h('span', {}, h('b', {}, 'Last week is not sent yet. '), `${dur(sumOf(last))} hours, ${span(lw)}.`),
    h('button', { 'data-key': 'last', onclick: () => { view = lw; repaint?.('send'); } }, k.state === 'returned' ? 'Open it' : 'Look and send'));
}
function clockBlock() {
  if (!S.user.person_id) return h('p', { class: 'muted' }, 'Your login is not linked to a person yet. Ask an owner to link it, and your timer shows here.');
  const box = h('div', { class: 'clock' }, h('p', { class: 'muted' }, 'Loading'));
  let turn = 0;
  const paint = async (focus) => {
    const mine = (turn += 1);
    const now = thisWeek();
    const w = view && view < now ? view : now;
    const keep = focus ?? (box.contains(document.activeElement) ? document.activeElement.dataset.key : null);
    try {
      const got = new Map(await Promise.all([...new Set([now, addDays(now, -7), w])].map(async (x) => [x, (await loadWeek(x)).me])));
      if (mine !== turn) return;
      if (!got.get(now)) throw new Error('The person of your login no longer exists. Ask an owner');
      setRun(got.get(now));
      box.replaceChildren(...[reminder(got.get(addDays(now, -7)), addDays(now, -7), w), h('div', { class: 'clock-cols' },
        h('section', {}, h('div', { class: 'head' }, h('h2', {}, 'My time')), timer(got.get(now)), h('p', { class: 'muted' }, 'Just a clock you start and stop. No screenshots, and nothing watches your screen.')),
        h('section', {}, weekPart(got.get(w), w, now)))].flat(Infinity).filter(Boolean));
      if (keep) box.querySelector(`[data-key="${keep}"]`)?.focus();
    } catch (e) { if (mine === turn) box.replaceChildren(h('p', { class: 'error', role: 'alert' }, e.message)); }
  };
  repaint = (focus) => (box.isConnected ? paint(focus) : null);
  paint();
  return box;
}

/* ---------- approving ---------- */
const waiting = () => rows('time_weeks').filter((x) => x.state === 'sent' && (x.person_id !== S.user.person_id || keeps()));
const toAnswer = () => rows('time_reports').filter((r) => r.state === 'waiting').sort((a, b) => a.sent_at.localeCompare(b.sent_at));
// Seven small bars, Monday to Sunday, and a line at a fifth of the agreed week: a strange week shows before reading a number.
function bars(p, w) {
  const days = Array.from({ length: 7 }, (_, i) => addDays(w, i));
  const sums = days.map((d) => sumOf(p, (e) => e.date === d));
  const agreed = p.seats.reduce((t, s) => t + (s.hours ?? 0), 0) / 5;
  const top = Math.max(12, ...sums);
  return h('div', { class: 'daybars', role: 'img', 'aria-label': days.map((d, i) => `${weekday(d)} ${dur(sums[i])}`).join(', ') },
    agreed > 0 && h('em', { style: { bottom: `calc(16px + ${agreed / top} * (100% - 16px))` } }),
    days.map((d, i) => h('span', {}, h('i', { class: sums[i] > LONG ? 'over' : '', style: { height: `${(sums[i] / top) * 100}%` } }), h('small', {}, weekday(d).charAt(0)))));
}
// A question with a needed answer: sending a week back, opening it again, declining a report.
function reasonForm({ title, warn, text, button, save }) {
  const why = h('textarea', { id: 'why', rows: 4, maxlength: 2000, required: true });
  const error = h('p', { class: 'error', role: 'alert' });
  const send = async (e) => { e.preventDefault(); try { await save(why.value); closeDialog(); await refresh(); } catch (x) { error.textContent = x.message; } };
  show(h('form', { onsubmit: send }, h('h2', {}, title), warn && h('p', { class: 'note' }, warn), h('label', { for: 'why' }, text), why, error,
    h('div', { class: 'buttons' }, h('button', { type: 'submit', class: 'primary' }, button), h('button', { type: 'button', onclick: closeDialog }, 'Cancel'))));
}
const decideForm = (p, w, what) => reasonForm(what === 'reopen'
  ? { title: `Open ${p.name}'s week again`, warn: 'Its hours leave days worked, invoices by the hour and pay until the week is approved again.', text: 'What should change? They see this on top of their week', button: 'Open it again', save: async (comment) => { await api('POST', '/api/time-week', { do: what, week: w, person_id: p.id, comment }); checking = w; toast('Open again'); } }
  : { title: `Send ${p.name}'s week back`, text: 'What should they change? They see this on top of their week', button: 'Send it back', save: async (comment) => { await api('POST', '/api/time-week', { do: what, week: w, person_id: p.id, comment }); checking = w; toast('Sent back'); } });
// Missed time waiting for an owner: who, when, for whom, about how long and why, answered in one press.
function answers() {
  const list = toAnswer();
  if (!list.length) return null;
  const name = (r) => get('people', r.person_id)?.name ?? '?';
  const put = (r, body, text) => attempt(async () => { await api('PUT', `/api/time-report/${r.id}`, body); toast(text); await refresh(); });
  // The seats they had that day, from what the hub already has on the page.
  const person = (r) => ({ id: r.person_id, name: name(r), seats: rows('assignments').filter((a) => a.person_id === r.person_id && a.start_date <= r.date && (!a.end_date || a.end_date >= r.date)).map((a) => ({ id: a.engagement_id, name: seatOf(a.engagement_id) })) });
  const fix = (r) => timeForm({ p: person(r), w: monday(r.date), from: r, title: `Correct and accept, ${name(r)}`, button: 'Accept it like this', intro: `They said: ${r.reason}`, why: ['Note for them (optional)', false],
    save: async (v) => { const { reason, ...t } = v; await api('PUT', `/api/time-report/${r.id}`, { do: 'accept', ...t, comment: reason }); toast('Accepted'); await refresh(); } });
  const no = (r) => reasonForm({ title: `Decline ${name(r)}'s missed time`, text: 'Why? They see this next to their report', button: 'Decline', save: async (comment) => { await api('PUT', `/api/time-report/${r.id}`, { do: 'decline', comment }); toast('Declined'); } });
  return h('section', {}, h('div', { class: 'head' }, h('h2', {}, `Missed time to answer (${list.length})`)),
    h('p', { class: 'muted' }, owner() ? 'Work the timer did not catch. Accepted, it is added to their week with your name. Until you answer, it counts for nothing and their week cannot be approved.' : 'Work the timer did not catch. Only an owner answers these; until then their week cannot be approved.'),
    h('ul', { class: 'weeks answers' }, list.map((r) => h('li', { class: 'look' }, h('div', { class: 'wk-who' }, h('b', {}, name(r)), h('small', {}, `reported ${day(r.sent_at.slice(0, 10))}`)),
      h('div', {}, h('b', {}, seatOf(r.engagement_id)), h('small', {}, about(r))), h('div', { class: 'me-status' }, h('span', { class: 'me-note' }, r.reason)),
      owner() ? h('div', { class: 'buttons' }, h('button', { 'aria-label': `Decline ${name(r)}`, onclick: () => no(r) }, 'Decline'), h('button', { 'aria-label': `Correct and accept ${name(r)}`, onclick: () => fix(r) }, 'Correct'), h('button', { class: 'primary', 'aria-label': `Accept ${name(r)}, ${about(r)}`, onclick: put(r, { do: 'accept' }, 'Accepted') }, 'Accept')) : h('span')))));
}
async function approveView() {
  const now = thisWeek();
  const w = checking ?? waiting().map((x) => x.week_start).sort()[0] ?? addDays(now, -7);
  const data = await loadWeek(w);
  const past = w < now;
  const open = (p) => p.reports.filter((r) => r.state === 'waiting').length;
  const list = (data.team ?? []).map((p) => ({ p, total: sumOf(p), flags: p.week.state === 'sent' ? weekCheck({ entries: p.entries, seats: p.seats }) : [] }));
  // What needs a look first: sent with something strange, sent, sent back, not sent, approved.
  const rank = (x) => ({ sent: x.flags.length || open(x.p) ? 0 : 1, returned: 2, open: 3, approved: 4 })[x.p.week.state];
  list.sort((a, b) => rank(a) - rank(b) || a.p.name.localeCompare(b.p.name));
  const n = (...states) => list.filter((x) => states.includes(x.p.week.state)).length;
  const go = (to) => () => { checking = to; notice = null; shown.clear(); draw(); };
  const stay = async () => { checking = w; await refresh(); };
  const approve = (p) => attempt(async () => {
    const r = await api('POST', '/api/time-week', { do: 'approve', week: w, person_id: p.id, sent_at: p.week.sent_at });
    notice = r.held ? `${p.name}: approved, but ${count(r.held, 'day')} could not be added to days worked, because ${r.held === 1 ? 'that day already has' : 'those days already have'} hours typed by hand or from a file. An owner sees them in Setup, under "Waiting for something".` : null;
    toast(`Approved: ${p.name}`);
    await stay();
  });
  const agreedOf = (p) => (p.seats.length && !p.seats.some((s) => s.hours === null) ? p.seats.reduce((t, s) => t + s.hours, 0) : null);
  const who = (p, more) => h('div', { class: 'wk-who' }, h('b', {}, p.name, more), stateTag(p.week.state, past),
    p.week.state === 'sent' && h('small', {}, `sent ${day(p.week.sent_at.slice(0, 10))}`), ['approved', 'returned'].includes(p.week.state) && p.week.by_name && h('small', {}, `by ${p.week.by_name}`));
  const sum = (p, total) => h('div', { class: 'wk-total' }, h('b', {}, dur(total)), agreedOf(p) ? h('small', {}, ` of ${dur(agreedOf(p))} agreed`) : h('small', {}, ' hours'));
  const row = ({ p, total, flags }) => {
    const st = p.week.state;
    // An owner corrects a week by hand from here, until it is approved.
    const byHand = keeps() && st !== 'approved';
    const inside = () => [grid(p, w), stretches(p, w, byHand && ((e) => handForm(p, w, e, stay))), reported(p, stay), byHand && h('p', { class: 'buttons' }, h('button', { class: 'small', onclick: () => handForm(p, w, null, stay) }, `Add time for ${p.name}`))].flat().filter(Boolean);
    const detail = h('div', { class: 'wk-detail', hidden: !shown.has(p.id) }, shown.has(p.id) && inside());
    const more = h('button', { 'aria-expanded': String(shown.has(p.id)), 'aria-label': `Detail of ${p.name}`, onclick: () => {
      const on = detail.hidden;
      shown[on ? 'add' : 'delete'](p.id);
      if (on && !detail.firstChild) detail.append(...inside());
      detail.hidden = !on;
      more.setAttribute('aria-expanded', String(on));
      more.textContent = on ? 'Hide the detail' : 'See the detail';
    } }, shown.has(p.id) ? 'Hide the detail' : 'See the detail');
    return h('li', { class: st === 'sent' ? (flags.length || open(p) ? 'look' : 'fine') : '' }, who(p), bars(p, w), sum(p, total),
      h('div', { class: 'me-status' }, p.week.note && h('span', { class: 'me-note' }, `Their note: ${p.week.note}`), st === 'returned' && p.week.comment && h('span', { class: 'me-note' }, `Sent back: ${p.week.comment}`),
        open(p) > 0 && tag(`${count(open(p), 'report')} of missed time to answer first`, 'warn'), flags.map((f) => tag(f, 'warn')), st === 'sent' && !flags.length && !open(p) && tag('nothing strange', 'good')),
      h('div', { class: 'buttons' }, more, st === 'approved' && h('button', { 'aria-label': `Open ${p.name} again`, onclick: () => decideForm(p, w, 'reopen') }, 'Open again'),
        st === 'sent' && h('button', { 'aria-label': `Send back ${p.name}`, onclick: () => decideForm(p, w, 'return') }, 'Send back'), st === 'sent' && h('button', { class: 'primary', disabled: open(p) > 0, 'aria-label': `Approve ${p.name}`, onclick: approve(p) }, 'Approve')),
      detail);
  };
  // Their own week is approved from My time, by owners who keep hours. Here it only shows where it stands.
  const own = data.me && (data.me.seats.length > 0 || data.me.entries.length > 0 || data.me.used || data.me.week.state !== 'open') && h('li', { class: 'own' }, who(data.me, ' (you)'), bars(data.me, w), sum(data.me, sumOf(data.me)),
    h('div', { class: 'me-status' }, h('span', {}, { open: 'Not sent yet.', returned: 'Sent back to you.', sent: keeps() ? 'Sent. Approve it in your week.' : 'An owner or another lead approves yours.', approved: 'Approved.' }[data.me.week.state])), h('a', { class: 'more', href: '#time/mine', onclick: () => { view = w; } }, 'Open my week'));
  return [
    answers(),
    h('div', { class: 'head' }, h('h2', {}, w === now ? 'This week' : w === addDays(now, -7) ? 'Last week' : `Week of ${day(w)}`), h('div', { class: 'buttons' },
      h('button', { 'aria-label': 'Week before', onclick: go(addDays(w, -7)) }, '‹'), h('span', { class: 'muted' }, span(w)), h('button', { 'aria-label': 'Week after', disabled: w >= now, onclick: go(addDays(w, 7)) }, '›'))),
    h('div', { class: 'stats' }, stat(String(n('sent')), 'waiting for approval', n('sent') ? 'warn' : ''), stat(String(n('open', 'returned')), past ? 'not sent' : 'still in progress', past && n('open', 'returned') ? 'bad' : ''),
      stat(String(n('approved')), 'approved', list.length && n('approved') === list.length ? 'good' : ''), stat(dur(list.reduce((t, x) => t + x.total, 0)), 'hours in the week')),
    notice && h('p', { class: 'note', role: 'status' }, notice),
    list.length || own ? [h('p', { class: 'keys' }, h('span', { class: 'key' }, 'Hours each day, Monday to Sunday'), h('span', { class: 'key warn' }, `More than ${LONG} hours in a day`), h('span', { class: 'key dash' }, 'A fifth of the agreed week')),
      h('ul', { class: 'weeks' }, list.map(row), own)] : h('p', { class: 'muted' }, 'Nobody has a seat or hours in this week.'),
  ];
}

/* ---------- the month ---------- */
async function monthView() {
  const { lines } = await api('GET', `/api/time-month/${month.replace('-', '')}`);
  const table = monthTable(month, { lines, assignments: rows('assignments'), engagements: rows('engagements') });
  const name = (id) => get('people', id)?.name ?? '?';
  const seat = (id) => (id ? seatOf(id) : 'Internal, no client');
  const people = [...new Set(table.map((r) => r.person_id))].sort((a, b) => name(a).localeCompare(name(b)));
  const top = Math.max(1, ...table.map((r) => Math.max(r.agreed ?? 0, r.approved + r.waiting)));
  const sum = (list, k) => round(list.reduce((t, r) => t + (r[k] ?? 0), 0));
  const go = (to) => () => { month = to; draw(); };
  // Only approved hours leave the hub, one line per day, for a client billed by the hour.
  const csv = (id) => () => {
    const l = lines.filter((x) => x.engagement_id === id && x.approved).map((x) => ({ date: x.date, hours: x.hours, note: x.note, person: name(x.person_id) }));
    if (l.length) copy(hoursCsv(l)); else toast('No approved hours for that seat in this month yet');
  };
  const row = (r) => h('li', {}, h('span', {}, seat(r.engagement_id)),
    r.engagement_id ? h('button', { class: 'small', 'aria-label': `Copy the hours of ${seat(r.engagement_id)}`, onclick: csv(r.engagement_id) }, 'Copy the hours') : h('span'),
    h('span', { class: 'hours-bar', role: 'img', 'aria-label': `${num(r.approved)} hours approved, ${num(r.waiting)} not approved yet${r.agreed === null ? '' : `, ${num(r.agreed)} agreed`}` },
      h('i', { class: 'good', style: { width: `${(r.approved / top) * 100}%` } }), h('i', { class: 'sent', style: { width: `${(r.waiting / top) * 100}%` } }), r.agreed !== null && h('em', { style: { left: `${Math.min(100, (r.agreed / top) * 100)}%` } })),
    h('span', { class: 'mh-nums' }, h('b', {}, num(r.approved)), r.waiting > 0 && ` + ${num(r.waiting)}`, r.engagement_id ? h('small', {}, r.agreed === null ? ' · no hours agreed' : ` of ${num(r.agreed)}`) : null));
  const person = (id) => { const mine = table.filter((r) => r.person_id === id); return h('article', { class: 'panel' }, h('h3', {}, name(id)), h('p', { class: 'muted' }, `${num(sum(mine, 'approved'))} approved${sum(mine, 'waiting') ? `, ${num(sum(mine, 'waiting'))} not approved yet` : ''}${sum(mine, 'agreed') ? `, ${num(sum(mine, 'agreed'))} agreed` : ''}`), h('ul', {}, mine.map(row))); };
  const missed = toAnswer().filter((r) => r.date.startsWith(month));
  return [
    h('div', { class: 'head' }, h('h2', {}, `Hours in ${monthName(month)}`), h('div', { class: 'buttons' },
      h('button', { 'aria-label': 'Month before', onclick: go(shiftMonth(month, -1)) }, '‹'), h('input', { type: 'month', value: month, 'aria-label': 'Month', onchange: (e) => { if (e.target.value) go(e.target.value)(); } }), h('button', { 'aria-label': 'Month after', onclick: go(shiftMonth(month, 1)) }, '›'))),
    h('div', { class: 'stats' }, stat(num(sum(table, 'agreed')), 'hours agreed for the month'), stat(num(sum(table, 'approved')), 'approved', 'good'), stat(num(sum(table, 'waiting')), 'not approved yet', sum(table, 'waiting') ? 'warn' : '')),
    missed.length > 0 && h('p', { class: 'note' }, `Not in these numbers: ${count(missed.length, 'report')} of missed time, about ${dur(hoursOf(missed))} hours, waiting for an owner. `, h('a', { href: '#time/approve' }, 'See them')),
    table.length ? [h('p', { class: 'keys' }, h('span', { class: 'key good' }, 'Approved'), h('span', { class: 'key sent' }, 'Not approved yet: still open, or sent and waiting'), h('span', { class: 'key line' }, 'Agreed for the whole month')),
      h('div', { class: 'month-hours' }, people.map(person))] : h('p', { class: 'muted' }, 'No seats and no hours in this month.'),
  ];
}

async function timePage() {
  const n = waiting().length + (owner() ? toAnswer().length : 0);
  const tabs = [S.user.person_id && ['mine', 'My time', clockBlock], staff() && ['approve', `Approve weeks${n ? ` (${n})` : ''}`, approveView], staff() && ['month', 'Hours by month', monthView]].filter(Boolean);
  const tab = tabs.find(([id]) => id === at()[1]) ?? tabs[0];
  return [tabs.length > 1 && h('nav', { class: 'tabs', 'aria-label': 'Time' }, tabs.map((t) => h('a', { href: `#time/${t[0]}`, 'aria-current': t === tab ? 'page' : null }, t[1]))), await tab[2]()];
}

export default {
  pages: () => { watch(); return [{ id: 'time', name: 'Time', group: 'Team', show: () => staff() || (S.user.role === 'assistant' && Boolean(S.user.person_id)), draw: timePage }]; },
  clock: () => S.user.role === 'member' && [clockBlock()],
  // Start timer, on every page: one press for whoever keeps time.
  header: () => (S.user.person_id && S.user.keeps_time ? [startEl] : []),
  // Today stays calm: one line for the weeks to approve, one for the people who have not sent, and for owners one for missed time.
  todos() {
    if (!staff()) return [];
    const out = [];
    const name = (x) => get('people', x.person_id)?.name ?? '?';
    const names = (list) => [...new Set(list.map(name))].join(', ');
    const to = (week) => () => { checking = week; location.hash = '#time/approve'; };
    const asked = toAnswer();
    if (owner() && asked.length) out.push({ date: addDays(asked[0].sent_at.slice(0, 10), 1), text: `${count(asked.length, 'report')} of missed time to answer`, why: names(asked), go: to(null) });
    const sent = waiting().sort((a, b) => a.week_start.localeCompare(b.week_start));
    if (sent.length) out.push({ date: addDays(sent[0].week_start, 8), text: `Approve ${count(sent.length, 'week')} of hours`, why: names(sent), go: to(sent[0].week_start) });
    /* Who should have sent last week: whoever had a seat in it, and whoever sent a week before, seat or not.
       Nobody is chased before the hub has a sent week that old: on the first days there is nothing to miss. */
    const last = addDays(thisWeek(), -7);
    const weeks = rows('time_weeks');
    const due = !weeks.some((w) => w.week_start <= last) ? [] : [...new Set([...rows('assignments').filter((a) => a.start_date <= addDays(last, 4) && (!a.end_date || a.end_date >= last)), ...weeks.filter((w) => w.week_start < last)].map((x) => x.person_id))]
      .filter((id) => get('people', id)?.status !== 'ended' && !weeks.some((w) => w.person_id === id && w.week_start === last && w.state !== 'returned'));
    if (due.length) out.push({ date: addDays(last, 7), text: `${count(due.length, 'person has', 'people have')} not sent last week's hours`, why: due.map((id) => get('people', id)?.name ?? '?').join(', '), go: to(last) });
    return out;
  },
  coverage: () => owner() && [{ have: rows('time_weeks').length > 0, need: 'Hours from the timer, approved each week', get: 'Invoices by the hour, pay and margins from hours someone checked', go: 'time' }],
  formNote: (entity) => (entity === 'assignments' ? ['Hours a week here is what the Time page compares their week with.'] : entity === 'worklogs' ? ['People who use the timer get their days from the weeks someone approves. Type a day only for someone who does not use it.'] : []),
};
