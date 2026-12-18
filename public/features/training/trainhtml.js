// Running plan pages, as HTML: the overview (race, suggestions, the week), a session, the session editor, a
// workout, the log / review form, history, training types and plans. Draws only; trainui.js owns the data and
// the taps (data-tr="<action>"). Every user string goes through esc().
import { KINDS, INTENSITY, typeOf, pickable, heartLoad, weekday, weekStart, dayTotals, doneMap, partMap, raceView, HALF_KM, setupOf, DAYS_MIN, DAYS_MAX, DEFAULT_DAYS, DEFAULT_LONG_DAY } from "../../logic/training.js";
import { clock } from "../../logic/fitness.js";
import { ico } from "../../core/icons.js";
import { esc, fmt, addDays } from "../../core/util.js";
import { runChartsHtml } from "./runcharts.js";

// "Add the run": the watch's .fit file first (exact, every second), a picture second. `session` ties it to one.
const FIT_HOW = "In the COROS app: open the run, tap Share, then Export data and pick .fit.";
const importButtons = (session = "", label = "Add the run file (.fit)") => {
  const s = session ? ` data-session="${esc(session)}"` : "";
  return `<button type="button" class="primary" data-tr="import"${s} title="${esc(FIT_HOW)}">${ico("file")} ${label}</button><button type="button" data-tr="import" data-via="picture"${s}>${ico("camera")} Picture instead</button>`;
};

export const day = (d) => fmt(d, { weekday: "short", day: "numeric", month: "short" });
const DAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
const DAYS_LONG = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];
export const paceText = (p) => (p ? `${clock(p)} /km` : "");
// "1.8 km" or "21 min", for a session's progress.
export const amountText = (n, unit) => (unit === "km" ? kmText(n) : `${n} min`);
export const kmText = (km) => `${Math.round(km * 100) / 100} km`;

export const NAV = (on) => `<nav class="chips sk-nav" aria-label="Health pages"><a class="chip" href="#health" aria-pressed="false">${ico("scale")} Body</a><a class="chip" href="#train" aria-pressed="true">${ico("pulse")} Running</a></nav>
  <nav class="chips tr-sub" aria-label="Running pages">${[["", "This week"], ["weeks", "Long runs"], ["history", "History"], ["stats", "Progress"], ["types", "Training types"], ["plan", "Plan & race"]]
    .map(([k, l]) => `<a class="chip" href="#train${k ? "/" + k : ""}" aria-pressed="${on === k}">${l}</a>`).join("")}</nav>`;

// What a session asks for, in a few words: "35 min · run 1 / walk 2 min × 12 · zone 2".
export function targetText(s) {
  const iv = s.intervals, bits = [];
  if (s.km) bits.push(kmText(s.km));
  if (s.mins) bits.push(`${s.mins} min`);
  if (iv?.run) bits.push(`run ${iv.run} / walk ${iv.walk} min${iv.reps ? ` × ${iv.reps}` : ", repeat"}`);
  if (s.pace) bits.push(`about ${paceText(s.pace)}`);
  if (s.zone) bits.push(`zone ${s.zone}`);
  return bits.join(" · ");
}
export function workoutText(w) {
  return [KINDS[w.kind]?.name, w.km ? kmText(w.km) : "", w.secs ? clock(w.secs) : "", w.pace && KINDS[w.kind]?.moves ? paceText(w.pace) : "", w.hr ? `${w.hr} bpm` : ""].filter(Boolean).join(" · ");
}
const FEEL = ["", "Very easy", "Easy", "OK", "Hard", "Very hard"];

// ---------- no plan yet ----------
const daysSel = (id, v, names = DAYS_LONG) => `<select id="${id}">${names.map((d, i) => `<option value="${i}"${i === v ? " selected" : ""}>${d}</option>`).join("")}</select>`;
const countSel = (id, v) => `<select id="${id}">${Array.from({ length: DAYS_MAX - DAYS_MIN + 1 }, (_, i) => i + DAYS_MIN).map((n) => `<option${n === v ? " selected" : ""}>${n}</option>`).join("")}</select>`;
export function startHtml(T, today) {
  return `<section class="panel tr-start" aria-labelledby="trStart">
    <p class="eyebrow">Running plan</p>
    <h2 id="trStart">Plan your race</h2>
    <p>Next you type each week's long run (distance and target pace). Then each week is either <b>Intelligent</b> (the app fills the other days from your long run and your recent runs, and keeps adjusting as you log) or <b>Detail</b> (you add every day yourself).</p>
    <form class="tr-form" id="trStartForm" data-form novalidate>
      <label>Race <input type="text" id="tr-event" maxlength="60" value="Twincity Half Marathon 2027"></label>
      <div class="two">
        <label>Race day <small>leave empty until it's confirmed</small><input type="date" id="tr-race" min="${today}"></label>
        <label>Distance, km <input type="number" id="tr-km" min="1" max="100" step="0.1" inputmode="decimal" value="${HALF_KM}"></label>
      </div>
      <div class="two"><label>Training days a week <small>long run included</small>${countSel("tr-days", DEFAULT_DAYS)}</label><label>Long run on ${daysSel("tr-longday", DEFAULT_LONG_DAY)}</label></div>
      <div class="actions"><button type="submit" class="primary">Next: long runs</button></div>
      <p class="msg" id="trStartMsg" role="status"></p>
    </form>
    ${T.plans?.length ? `<p class="note">Or pick up an older plan in <a href="#train/plan">Plan & race</a>.</p>` : ""}
  </section>`;
}

// ---------- long runs, week by week ----------
const range = (from) => `${fmt(from, { day: "numeric", month: "short" })} – ${fmt(addDays(from, 6), { day: "numeric", month: "short" })}`;
export function weeksHtml({ plan, rows, today, legacy, done }) {
  const { days, longDay } = setupOf(plan), now = addDays(today, -weekday(today));
  const modeChips = (r) => `<div class="chips tr-mode" role="group" aria-label="How the other days are planned">${[["smart", "Intelligent"], ["detail", "Detail"]]
    .map(([v, l]) => `<button type="button" class="chip" data-tr="wk-mode" data-v="${v}" aria-pressed="${r.mode === v}">${l}</button>`).join("")}</div>`;
  const row = (r, i) => {
    const past = addDays(r.from, 6) < today, d = done[r.from];
    const head = `<div class="tr-wkh"><b>Week ${i + 1}</b><span>${esc(range(r.from))}</span>${r.from === now ? `<span class="gtag on">This week</span>` : ""}${r.race ? `<span class="gtag">Race</span>` : ""}${d ? `<span class="gtag on">${ico("check")} Long run done</span>` : ""}</div>`;
    if (past) return `<li class="tr-wk is-past" data-wk="${r.from}">${head}<p class="note">${r.km ? `Long run ${kmText(r.km)}${r.pace ? ` @ ${paceText(r.pace)}` : ""}` : "No long run typed"} · ${r.mode === "detail" ? "Detail" : "Intelligent"}</p></li>`;
    const body = r.race ? `<p class="note">Race day, ${esc(day(r.race))}: the race is this week's long run. Keep the other days easy.</p>`
      : `<div class="tr-three"><label>Km<input type="number" data-f="km" min="1" max="50" step="0.1" inputmode="decimal" value="${r.km ?? ""}" placeholder="${i ? "" : "3"}"></label>
        <label>Pace<input type="text" data-f="pace" inputmode="numeric" placeholder="11:30" value="${r.pace ? clock(r.pace) : ""}"></label>
        <label>Day${daysSel(`tr-wd-${r.from}`, r.longDay, DAYS).replace("<select", `<select data-f="day"`)}</label></div>`;
    return `<li class="tr-wk" data-wk="${r.from}">${head}${body}${modeChips(r)}</li>`;
  };
  return `<section class="panel tr-weeks" aria-labelledby="trWeeks">
    <p class="eyebrow">${esc(plan.goal?.event || plan.name || "Your plan")}</p>
    <h2 id="trWeeks">Long runs, week by week</h2>
    <p class="note">Type each week's long run: how far (km), the pace you're aiming for, and the day. <b>Intelligent</b> weeks get their other days filled for you and keep adjusting to your recent runs; days you change yourself stay as you made them. <b>Detail</b> weeks: you add every day in <a href="#train">This week</a>.</p>
    ${legacy ? `<p class="viewonly" role="note">${ico("alert")} This plan still has ${legacy} upcoming sessions from the old fixed plan. <button type="button" class="mini" data-tr="legacy-clear">Clear them</button></p>` : ""}
    <form class="tr-form" id="trWeeksForm" data-form novalidate>
      <div class="two"><label>Training days a week <small>long run included</small>${countSel("tw-days", days)}</label><label>Long run usually on ${daysSel("tw-longday", longDay)}</label></div>
      <ol class="tr-wks">${rows.map(row).join("")}</ol>
      <div class="actions tr-save"><button type="submit" class="primary">Save long runs</button></div>
      <p class="msg" id="trWeeksMsg" role="status"></p>
    </form></section>`;
}

// ---------- this week ----------
export function raceHtml(plan, workouts, today) {
  const r = raceView(plan.goal, workouts, today);
  if (!r) return "";
  const when = r.daysLeft == null ? `<a href="#train/plan">Add the race day</a> once it's confirmed.` : r.daysLeft > 0 ? `<b>${r.daysLeft}</b> days to go · ${day(r.date)}` : r.daysLeft === 0 ? "It's today. Start slow!" : `Was on ${day(r.date)}.`;
  return `<section class="panel tr-race" aria-labelledby="trRace">
    <div class="cr-phead"><div><p class="eyebrow">Getting ready for</p><h2 id="trRace">${esc(r.name)}</h2></div><span class="count">${r.km} km</span></div>
    <p>${when}</p>
    <p class="note">Longest single session in the last 4 weeks: <b>${r.longest ? kmText(r.longest) : "none yet"}</b>.</p>
    <div class="actions">${importButtons()}<button type="button" data-tr="log">Log a walk or workout</button></div>
    <p class="note">${esc(FIT_HOW)}</p>
  </section>`;
}

export function adviceHtml(list, sessions, custom) {
  if (!list.length) return "";
  const byId = Object.fromEntries(sessions.map((s) => [s.id, s]));
  const change = (c) => { const s = byId[c.id]; if (!s) return ""; const after = { ...s, ...c.patch };
    return `<li>${esc(day(s.date))}, ${esc(typeOf(s.type, custom).name)}: ${esc(targetText(s) || "as planned")} → <b>${esc(targetText(after) || "easier")}</b></li>`; };
  return list.map((a) => `<section class="panel tr-advice is-${a.kind}" aria-label="Suggestion">
    <p class="eyebrow">${ico(a.kind === "grow" ? "sprout" : "alert")} A suggestion</p>
    <h2>${esc(a.title)}</h2><p>${esc(a.why)}</p>
    <details><summary>What would change (${a.changes.length})</summary><ul class="tr-changes">${a.changes.map(change).join("")}</ul></details>
    <div class="actions"><button type="button" class="primary" data-tr="advice-yes" data-key="${esc(a.key)}">Yes, change it</button><button type="button" data-tr="advice-no" data-key="${esc(a.key)}">No thanks</button></div>
    <p class="note">Nothing changes unless you say yes. These are rules of thumb, not medical advice.</p>
  </section>`).join("");
}

// How a day looks on the week strip: done (green dot), part (half green: a run short of the km), open (ring),
// missed (red), rest (dashed), none (nothing).
const isRest = (s, custom) => typeOf(s.type, custom).kind === "rest";
export function dayState(d, sessions, workouts, done, today, custom = []) {
  const counted = sessions.filter((s) => s.date === d && !s.skipped && !s.optional && !isRest(s, custom));
  const any = workouts.some((w) => w.date === d) || counted.some((s) => done[s.id]);
  const short = (s) => !done[s.id] && workouts.some((w) => w.session === s.id);
  if (d < today && counted.some((s) => !done[s.id] && !short(s))) return "missed";
  if (counted.some(short)) return "part";
  if (any) return counted.every((s) => done[s.id]) ? "done" : "open";
  if (counted.length) return "open";
  return sessions.some((s) => s.date === d) ? "rest" : "none";
}
const STATE_WORD = { part: "part done", done: "done", open: "planned", missed: "missed", rest: "rest day", none: "nothing planned" };

// The week as a strip of seven days (tap one) and the picked day below it, with its plan, what was done and
// "+ Plan a session" opening the form right there. `links` = { [workout id]: [{ id, name }] }: open sessions that
// day an extra workout could tick off. `adding` = the form's values while it's open.
export function weekHtml({ from, sel, adding, sessions, workouts, custom, today, row, note, links = {}, cal = "", calOpen = false }) {
  const done = doneMap(workouts, sessions), thisWeek = from === addDays(today, -weekday(today));
  const strip = DAYS.map((name, i) => {
    const d = addDays(from, i), st = dayState(d, sessions, workouts, done, today, custom);
    return `<button type="button" data-tr="pick" data-date="${d}" class="${d === today ? "is-today" : ""}" aria-pressed="${d === sel}" aria-label="${DAYS_LONG[i]} ${esc(fmt(d, { day: "numeric", month: "long" }))}, ${STATE_WORD[st]}">
      <small>${name.slice(0, 1)}</small><b>${Number(d.slice(8))}</b><i class="tr-dot is-${st}" aria-hidden="true"></i></button>`;
  }).join("");
  return `<section class="panel tr-week" aria-labelledby="trWeek">
    <div class="cr-phead"><h2 id="trWeek">${thisWeek ? "This week" : `Week of ${esc(day(from))}`}</h2>
      <span class="actions"><button type="button" class="mini" data-tr="cal" aria-expanded="${calOpen}">${ico("calendar")} Calendar</button><button type="button" class="mini" data-tr="week" data-step="-1" aria-label="Week before">‹</button>${thisWeek ? "" : `<button type="button" class="mini" data-tr="week" data-step="0">This week</button>`}<button type="button" class="mini" data-tr="week" data-step="1" aria-label="Week after">›</button></span></div>
    ${cal}${weekLine(row, note, from)}
    <div class="actions tr-wpgo"><a class="btn primary" href="#train/weekplan">${ico("calendar")} Plan the whole week</a></div>
    <div class="pg-days tr-strip" role="group" aria-label="Day">${strip}</div>
    <p class="tr-key" aria-hidden="true"><span><i class="tr-dot is-done"></i>Done</span><span><i class="tr-dot is-part"></i>Part done</span><span><i class="tr-dot is-open"></i>Planned</span><span><i class="tr-dot is-missed"></i>Missed</span><span><i class="tr-dot is-rest"></i>Rest</span></p>
    ${dayHtml({ d: sel, sessions, workouts, done, custom, today, adding, links })}
  </section>`;
}

function dayHtml({ d, sessions, workouts, done, custom, today, adding, links }) {
  const ss = sessions.filter((s) => s.date === d), ws = workouts.filter((w) => w.date === d), tot = dayTotals(ws, d);
  const part = partMap(workouts, ss), ticked = ss.filter((s) => done[s.id]), halfway = ss.filter((s) => part[s.id]), open = ss.filter((s) => !done[s.id] && !part[s.id]);
  const extra = ws.filter((w) => !w.session || !ss.some((s) => s.id === w.session));
  const counted = ss.filter((s) => !s.optional && !isRest(s, custom) && !s.skipped);
  const head = ticked.length && ticked.length === counted.length ? "All done" : counted.length ? `${ticked.length} of ${counted.length} done` : ws.length ? "Done" : ss.length ? "Rest day" : d < today ? "Nothing that day" : "Nothing planned yet";
  const doneRow = (s) => { const t = typeOf(s.type, custom), w = done[s.id];
    const inner = `<b>${ico("check")} ${esc(t.name)}</b><span>Did ${esc(workoutText(w))}${w.source === "entry" ? " (from your weight entry)" : ""}</span>${targetText(s) ? `<span>Planned ${esc(targetText(s))}</span>` : ""}<span class="gtag on">Done</span>`;
    return `<li>${w.source === "entry" ? `<a class="tr-sess is-done" href="#train/s/${esc(s.id)}">${inner}</a>` : `<a class="tr-sess is-done" href="#train/w/${esc(w.id)}">${inner}</a>`}</li>`; };
  const partRow = (s) => { const t = typeOf(s.type, custom), p = part[s.id];
    return `<li><a class="tr-sess is-part" href="#train/s/${esc(s.id)}"><b>${esc(t.name)}</b><span>Did ${esc(amountText(p.got, p.unit))} of ${esc(amountText(p.want, p.unit))}${d < today ? "" : ". Another run tops it up."}</span>
      ${barHtml(p)}<span class="gtag">${esc(amountText(p.left, p.unit))} left</span></a></li>`; };
  const openRow = (s) => { const t = typeOf(s.type, custom), state = s.skipped ? "skipped" : d < today ? "missed" : d === today ? "today" : "planned";
    const tag = { skipped: "Skipped", missed: s.optional || isRest(s, custom) ? "" : "Missed", today: "Today", planned: "Planned" }[state];
    return `<li><a class="tr-sess is-${state}" href="#train/s/${esc(s.id)}"><b>${esc(t.name)}</b>${s.optional ? " <small>optional</small>" : ""}${s.auto === "day" ? ` <small class="tr-auto">suggested</small>` : ""}
      <span>${esc(targetText(s) || t.about || "")}</span>${tag ? `<span class="gtag">${tag}</span>` : ""}</a></li>`; };
  const extraRow = (w) => { const opts = links[w.id] || [];
    const inner = `<b>${ico("check")} ${esc(w.source === "entry" ? "Run (weight entry)" : KINDS[w.kind]?.name || "Workout")}</b><span>${esc(workoutText(w))}</span><span class="gtag">Extra</span>`;
    return `<li>${w.source === "entry" ? `<span class="tr-sess is-extra">${inner}</span>` : `<a class="tr-sess is-extra" href="#train/w/${esc(w.id)}">${inner}</a>`}
      ${opts.length ? `<p class="tr-ask"><span>Was this your ${opts.map((o, i) => `${i ? " or " : ""}<b>${esc(o.name)}</b>`).join("")}?</span>${opts.map((o) => `<button type="button" class="mini" data-tr="link" data-w="${esc(w.id)}" data-s="${esc(o.id)}">${opts.length > 1 ? esc(o.name) : "Yes, tick it off"}</button>`).join("")}</p>` : ""}</li>`; };
  const list = [...ticked.map(doneRow), ...halfway.map(partRow), ...extra.map(extraRow), ...open.map(openRow)].join("");
  const name = fmt(d, { weekday: "long", day: "numeric", month: "short" }), short = fmt(d, { weekday: "long" });
  return `<div class="tr-dayview">
    <div class="pg-dayhead"><h3>${esc(name)}</h3><span class="note">${head}</span></div>
    ${adding ? `<div class="tr-addbox" data-form><h4>Plan a session</h4>${editorForm(adding, custom, true, `<button type="button" data-tr="add-cancel">Cancel</button>`)}</div>`
      : `<div class="actions"><button type="button" class="primary" data-tr="add">${ico("plus")} Plan a session on ${esc(short)}</button>${d <= today ? `<button type="button" data-tr="log" data-date="${d}">Log a workout</button>` : ""}</div>`}
    ${list ? `<ul class="tr-sessions">${list}</ul>` : ""}
    ${tot.count > 1 ? `<p class="tr-daysum">${tot.count} sessions · ${kmText(tot.km)} in all · longest in one go ${kmText(tot.longest)}</p>` : ""}
  </div>`;
}

// ---------- the calendar that drops down from the week card ----------
// A week is "todo" (inside the plan, no long run typed and nothing planned), "set", or "done" (over, and every
// counted session done). Days carry the strip's dots; the race day is gold. Tapping a day opens its week.
export function weekStatus(from, { rows, sessions, done, today, custom = [] }) {
  const row = rows.find((r) => r.from === from); if (!row) return "none";
  const to = addDays(from, 6), ss = sessions.filter((s) => s.date >= from && s.date <= to && !s.cleared);
  if (!row.km && !row.race && !ss.length) return "todo";
  const counted = ss.filter((s) => !s.optional && !s.skipped && !isRest(s, custom));
  return to < today && counted.length && counted.every((s) => done[s.id]) ? "done" : "set";
}
const MARK = { done: "week done", set: "week planned", todo: "week not set up yet", none: "" };
// A pop-up date picker under the Calendar button: round days filled by how they went, the shown week as a band,
// a small amber flag at the start of a week that isn't set up, the race day in gold. Days of other months are blank.
export function calendarHtml({ month, shown, sessions, workouts, custom, today, rows, race }) {
  const [y, m] = month.split("-").map(Number), next = `${m === 12 ? y + 1 : y}-${String(m === 12 ? 1 : m + 1).padStart(2, "0")}-01`;
  const done = doneMap(workouts, sessions), weeks = [];
  for (let w = weekStart(month); w < next; w = addDays(w, 7)) weeks.push(w);
  const week = (from) => {
    const st = weekStatus(from, { rows, sessions, done, today, custom });
    const days = DAYS_LONG.map((name, i) => {
      const d = addDays(from, i);
      if (d.slice(0, 7) !== month.slice(0, 7)) return `<span class="tr-calday is-blank"></span>`;
      const ds = d === race ? "race" : dayState(d, sessions, workouts, done, today, custom);
      return `<button type="button" class="tr-calday is-${ds}${d === today ? " is-today" : ""}" data-tr="cal-pick" data-date="${d}"
        aria-label="${name} ${esc(fmt(d, { day: "numeric", month: "long" }))}, ${ds === "race" ? "race day" : STATE_WORD[ds]}${i === 0 && MARK[st] ? `, ${MARK[st]}` : ""}">${Number(d.slice(8))}</button>`;
    }).join("");
    return `<div class="tr-calwk is-${st}${from === shown ? " is-shown" : ""}">${days}</div>`;
  };
  const key = [["done", "Done"], ["open", "Planned"], ["missed", "Missed"], ["race", "Race"]].map(([k, l]) => `<span><i class="tr-calday is-${k}" aria-hidden="true"></i>${l}</span>`).join("");
  return `<div class="tr-cal" id="trCal" role="dialog" aria-label="Calendar">
    <div class="tr-calhead"><b>${esc(fmt(month, { month: "long", year: "numeric" }))}</b>
      <span><button type="button" class="tr-calnav" data-tr="cal-month" data-step="-1" aria-label="Month before">‹</button><button type="button" class="tr-calnav" data-tr="cal-month" data-step="1" aria-label="Month after">›</button></span></div>
    <div class="tr-calwds" aria-hidden="true">${DAYS.map((d) => `<small>${d.slice(0, 2)}</small>`).join("")}</div>
    ${weeks.map(week).join("")}
    <p class="tr-calkey">${key}<span><i class="tr-calflag" aria-hidden="true"></i>Week not set up</span></p>
  </div>`;
}

// ---------- plan the whole week on one page ----------
// `wp` = the page's draft: { from, mode, km, pace, longDay, race?, rows: [{ key, id?, date, type, km, mins, pace, remove?, done? }] }.
// Every day lists its sessions as rows to change, plus "+ Add" for another; Save writes it all at once.
export function weekPlanHtml({ wp, custom, today, thisWeek }) {
  const types = pickable(custom).filter((t) => t.id !== "race");
  const typeSel = (r) => `<select data-f="type" aria-label="Training"><option value="">Pick…</option>${types.map((t) => `<option value="${esc(t.id)}"${t.id === r.type ? " selected" : ""}>${esc(t.name)}</option>`).join("")}</select>`;
  const v = (x) => (x == null ? "" : esc(x));
  const row = (r) => r.done ? `<li class="tr-wprow is-done"><span>${ico("check")} ${esc(typeOf(r.type, custom).name)}${targetText(r) ? ` · ${esc(targetText(r))}` : ""}</span><span class="gtag on">Done</span></li>`
    : `<li class="tr-wprow${r.remove ? " is-removed" : ""}" data-key="${esc(r.key)}">${typeSel(r)}
      <div class="tr-three"><label>Km<input type="number" data-f="km" min="0.1" max="100" step="0.1" inputmode="decimal" value="${v(r.km)}"></label>
        <label>Min<input type="number" data-f="mins" min="1" max="600" inputmode="numeric" value="${v(r.mins)}"></label>
        <label>Pace<input type="text" data-f="pace" inputmode="numeric" placeholder="11:30" value="${r.pace > 0 ? clock(r.pace) : r.pace === -1 ? "?" : ""}"></label></div>
      <button type="button" class="mini" data-tr="wp-remove" data-key="${esc(r.key)}" aria-pressed="${!!r.remove}">${r.remove ? "Removed (undo)" : "Remove"}</button></li>`;
  const days = DAYS_LONG.map((name, i) => {
    const d = addDays(wp.from, i), rows = wp.rows.filter((r) => r.date === d), long = !wp.race && wp.longDay === i, race = wp.race === d;
    return `<li class="tr-wpday${d === today ? " is-today" : ""}"><div class="tr-wkh"><b>${name}</b><span>${esc(fmt(d, { day: "numeric", month: "short" }))}</span>${d === today ? `<span class="gtag">Today</span>` : ""}</div>
      ${race ? `<p class="note">${ico("target")} Race day</p>` : long ? `<p class="note tr-wplong">Long run${wp.km ? ` ${esc(wp.km)} km` : ""} (from the top)</p>` : ""}
      ${rows.length ? `<ul class="tr-wprows">${rows.map(row).join("")}</ul>` : ""}
      <button type="button" class="mini" data-tr="wp-add" data-date="${d}">${ico("plus")} Add${rows.length ? " another" : ""}</button></li>`;
  }).join("");
  const chips = [["smart", "Intelligent"], ["detail", "Detail"]].map(([k, l]) => `<button type="button" class="chip" data-tr="wp-mode" data-v="${k}" aria-pressed="${wp.mode === k}">${l}</button>`).join("");
  return `<div class="fdtop"><a class="btn" href="#train">← This week</a></div>
  <section class="panel tr-wp" aria-labelledby="trWp">
    <div class="cr-phead"><div><p class="eyebrow">${esc(range(wp.from))}</p><h2 id="trWp">${thisWeek ? "Plan this week" : "Plan the week"}</h2></div>
      <span class="actions"><button type="button" class="mini" data-tr="wp-week" data-step="-1" aria-label="Week before">‹</button><button type="button" class="mini" data-tr="wp-week" data-step="1" aria-label="Week after">›</button></span></div>
    <form class="tr-form" id="trWeekPlan" data-form novalidate>
      <fieldset class="tr-iv"><legend>Long run</legend>
        ${wp.race ? `<p class="note">Race week: the race on ${esc(day(wp.race))} is this week's long run.</p>`
          : `<div class="tr-three"><label>Km<input type="number" id="wp-km" min="1" max="50" step="0.1" inputmode="decimal" value="${v(wp.km)}"></label>
          <label>Pace<input type="text" id="wp-pace" inputmode="numeric" placeholder="11:30" value="${wp.pace > 0 ? clock(wp.pace) : ""}"></label>
          <label>Day${daysSel("wp-day", wp.longDay, DAYS)}</label></div>`}
        <div class="chips tr-mode" role="group" aria-label="The other days">${chips}</div>
        <p class="note">${wp.mode === "detail" ? "Detail: only what you write below." : "Intelligent: once the long run is in, the app fills the empty days for you. Anything you write below stays as you wrote it."}</p>
      </fieldset>
      <div class="actions"><button type="button" data-tr="wp-copy">${ico("repeat")} Copy last week</button></div>
      <ol class="tr-wpdays">${days}</ol>
      <div class="actions tr-save"><button type="submit" class="primary">Save the week</button><a class="btn" href="#train">Cancel</a></div>
      <p class="msg" id="trWpMsg" role="status"></p>
    </form></section>`;
}

// Under the week's title: how this week is planned, and the last "Updated …" line while it's about this week.
function weekLine(row, note, from) {
  if (!row) return `<p class="note tr-wkline">Outside your plan's weeks. <a href="#train/weeks">Long runs</a></p>`;
  const long = row.race ? "Race week" : row.km ? `Long run ${kmText(row.km)}${row.pace ? ` @ ${paceText(row.pace)}` : ""}` : "No long run typed yet";
  const how = row.mode === "detail" ? "Detail: you plan each day" : row.km || row.race ? "Intelligent: the other days are suggested" : "Intelligent, once you type the long run";
  const fresh = note && note.date >= from && note.date <= addDays(from, 6);
  return `<p class="note tr-wkline">${esc(long)} · ${how} · <a href="#train/weeks">Change</a></p>${fresh ? `<p class="tr-updated" role="status">${ico("sprout")} ${esc(note.text)}</p>` : ""}`;
}

// ---------- one session ----------
// How far a session is: a bar, the km (or minutes) done so far filled.
const barHtml = (p) => `<span class="tr-kmbar" role="img" aria-label="${esc(amountText(p.got, p.unit))} of ${esc(amountText(p.want, p.unit))}"><i style="width:${Math.min(100, Math.round((p.got / p.want) * 100))}%"></i></span>`;
export function sessionHtml({ s, custom, workouts, today, moving, check = null }) {
  const t = typeOf(s.type, custom), w = doneMap(workouts, [s])[s.id], p = partMap(workouts, [s])[s.id];
  const runs = (ws) => ws.map((x) => x.source === "entry" ? `${esc(workoutText(x))} (from your weight entry)` : `<a href="#train/w/${esc(x.id)}">${esc(workoutText(x))}</a>`).join("; ");
  return `<div class="fdtop"><a class="btn" href="#train">← This week</a></div>
  <section class="panel tr-one" aria-labelledby="trOne">
    <p class="eyebrow">${esc(day(s.date))}${s.time ? ` · ${esc(s.time)}` : ""}${s.week ? ` · week ${s.week}` : ""}</p>
    <h2 id="trOne">${esc(t.name)}${s.optional ? " <small>optional</small>" : ""}</h2>
    ${targetText(s) ? `<p class="tr-target">${esc(targetText(s))}</p>` : ""}
    ${t.about ? `<p>${esc(t.about)}</p>` : ""}
    ${s.intensity ? `<p class="note">Effort: ${esc(s.intensity)}.</p>` : ""}
    ${s.note ? `<p class="note">${esc(s.note)}</p>` : ""}
    ${w ? `<p class="tr-donebox">${ico("check")} Done: ${runs(workouts.filter((x) => x.session === s.id))}</p>`
      + checkHtml(check)
      : `${p ? `<div class="tr-partbox"><p><b>${esc(amountText(p.left, p.unit))} left</b> before it's ticked off: you did ${esc(amountText(p.got, p.unit))} of ${esc(amountText(p.want, p.unit))}.</p>${barHtml(p)}
        <p class="note">So far: ${runs(p.ws)}.${s.date < today ? "" : " Add another run below and it counts towards this one."}</p></div>${s.date < today ? checkHtml(check) : ""}` : ""}
        <div class="actions">${KINDS[t.kind]?.moves ? importButtons(s.id) : ""}
        <button type="button"${KINDS[t.kind]?.moves ? "" : ` class="primary"`} data-tr="log" data-session="${esc(s.id)}">${KINDS[t.kind]?.moves ? "Log it by hand" : "Done"}</button>
        <button type="button" class="mini" data-tr="skip" data-id="${esc(s.id)}" aria-pressed="${!!s.skipped}">${s.skipped ? "Skipped (undo)" : "Skip it"}</button></div>`}
    ${moving ? `<form class="tr-form" id="trMove" data-form novalidate><label>Move to <input type="date" id="tr-moveto" value="${esc(s.date)}"></label>
      <div class="actions"><button type="submit" class="primary">Move</button><button type="button" data-tr="move-cancel">Cancel</button></div></form>`
      : `<div class="actions"><button type="button" class="mini" data-tr="move" aria-expanded="false">Move to another day</button><a class="mini btn" href="#train/edit/${esc(s.id)}">✎ Change it</a>
      ${s.auto === "race" ? "" : `<button type="button" class="mini" data-tr="del-session" data-id="${esc(s.id)}">Delete</button>`}</div>`}
    ${s.auto === "day" ? `<p class="note">Suggested from your long run and recent runs. Change, move or delete it and it's yours: the app won't change it again.</p>` : s.auto === "long" ? `<p class="note">From your <a href="#train/weeks">long-run table</a>. Changing it here changes the table too.</p>` : s.auto === "race" ? `<p class="note">Change the race day in <a href="#train/plan">Plan & race</a>.</p>` : ""}
    ${s.date < today && !w && !p && !s.skipped && !s.optional ? `<p class="note">Missed is fine. Don't squeeze it in later: just carry on with the next one.</p>` : ""}
  </section>`;
}

// ---------- add or change a session ----------
export function editorHtml(s, custom, isNew) {
  const back = isNew ? "#train" : `#train/s/${esc(s.id)}`;
  return `<div class="fdtop"><a class="btn" href="${back}">← ${isNew ? "This week" : "Back"}</a></div>
  <section class="panel" aria-labelledby="trEd"><h2 id="trEd">${isNew ? "Add a session" : "Change this session"}</h2>
  ${editorForm(s, custom, isNew, `<a class="btn" href="${back}">Cancel</a>`)}</section>`;
}
// The session form, on its own page or opened in place under a day (`cancel` = that place's Cancel button).
// `s.rep` / `s.until` carry the repeat ticks while the form follows the picked day.
function editorForm(s, custom, isNew, cancel) {
  const iv = s.intervals || {}, v = (x) => (x == null ? "" : esc(x)), rep = s.rep || [];
  return `<form class="tr-form" id="trEditor" data-form novalidate>
    <label>Training <select id="tr-type">${pickable(custom).filter((t) => t.id !== "race" || s.type === "race").map((t) => `<option value="${esc(t.id)}"${t.id === s.type ? " selected" : ""}>${esc(t.name)}</option>`).join("")}</select></label>
    <p class="note"><a href="#train/types">Make your own kind of training</a></p>
    <div class="two"><label>Day <input type="date" id="tr-date" value="${v(s.date)}"></label><label>Time <small>optional</small><input type="time" id="tr-time" value="${v(s.time)}"></label></div>
    <div class="two"><label>Distance, km <small>optional</small><input type="number" id="tr-km" min="0.1" max="100" step="0.1" inputmode="decimal" value="${v(s.km)}"></label>
      <label>Time, min <small>optional</small><input type="number" id="tr-mins" min="1" max="600" inputmode="numeric" value="${v(s.mins)}"></label></div>
    <div class="two"><label>Pace <small>optional, like 11:30</small><input type="text" id="tr-pace" inputmode="numeric" placeholder="11:30" value="${s.pace ? clock(s.pace) : ""}"></label>
      <label>Heart-rate zone <small>optional</small><select id="tr-zone"><option value="">Any</option>${[1, 2, 3, 4, 5].map((z) => `<option${z === Number(s.zone) ? " selected" : ""}>${z}</option>`).join("")}</select></label></div>
    <fieldset class="tr-iv"><legend>Run-walk intervals <small>optional</small></legend><div class="tr-three">
      <label>Run, min<input type="number" id="tr-ivrun" min="0.25" max="60" step="0.25" inputmode="decimal" value="${v(iv.run)}"></label>
      <label>Walk, min<input type="number" id="tr-ivwalk" min="0" max="60" step="0.25" inputmode="decimal" value="${v(iv.walk)}"></label>
      <label>Times<input type="number" id="tr-ivreps" min="1" max="50" inputmode="numeric" value="${v(iv.reps)}"></label></div></fieldset>
    <label>Effort <select id="tr-intensity">${INTENSITY.map((x) => `<option${x === (s.intensity || "easy") ? " selected" : ""}>${x}</option>`).join("")}</select></label>
    <label class="inline"><input type="checkbox" id="tr-optional"${s.optional ? " checked" : ""}><span>Optional (not counted as missed)</span></label>
    <label>Note <small>optional</small><textarea id="tr-note" maxlength="300">${v(s.note)}</textarea></label>
    ${isNew ? `<fieldset class="tr-iv"><legend>Repeat every week on <small>optional</small></legend><div class="days">${DAYS.map((d, i) => `<label class="inline"><input type="checkbox" data-rep="${i}"${rep.includes(i) ? " checked" : ""}><span>${d}</span></label>`).join("")}</div>
      <label>Until <input type="date" id="tr-until" value="${v(s.until)}"></label></fieldset>` : ""}
    <div class="actions"><button type="submit" class="primary">Save</button>${cancel}</div>
    <p class="msg" id="trEdMsg" role="status"></p>
  </form>`;
}

// ---------- the log / review form: one workout, by hand or from COROS pictures ----------
const F = (k, label, val, o = {}) => `<label class="${o.flag ? "tr-flag" : ""}">${label}${o.flag ? ` <small class="tr-why">${esc(o.flag)}</small>` : o.hint ? ` <small>${o.hint}</small>` : ""}
  <input type="${o.type || "text"}" id="tw-${k}" ${o.num ? `inputmode="${o.num}"` : ""} value="${val == null ? "" : esc(val)}"${o.ph ? ` placeholder="${o.ph}"` : ""}></label>`;
export function workoutFormHtml({ w, flags = {}, match, dup, reading, title, back, check = null, checkName = "" }) {
  if (reading?.fit) return `<section class="panel" aria-live="polite"><h2>Reading your run file</h2><progress max="1"></progress><p class="note">Read on this phone. The file isn't kept, only the numbers you save.</p></section>`;
  if (reading) return `<section class="panel" aria-live="polite"><h2>Reading your COROS ${reading.n > 1 ? `pictures (${reading.i} of ${reading.n})` : "picture"}</h2>
    ${reading.p === null ? `<progress max="1"></progress><p class="note">Gemini is reading it. The picture isn't kept anywhere, only the numbers you save.</p>`
      : `<progress max="1" value="${reading.p}"></progress><p class="note">Reading it on this phone. It can take a minute.</p>`}</section>`;
  const fl = (k) => flags[k], t = (s) => (s ? clock(s) : "");
  return `<div class="fdtop"><a class="btn" href="${back}">← Back</a></div>
  <section class="panel" aria-labelledby="trWf"><h2 id="trWf">${title}</h2>
  ${flags._by === "fit" ? `<p class="note">${ico("check")} Read from your watch's own file, so the numbers are exact.${w.load == null || w.hrr == null ? " COROS's training load and HR recovery aren't in the file. You don't need them: the app works out its own heart-rate load from your zones, and HR recovery needs the minute after you stop, which the watch doesn't record." : ""}</p>` : ""}
  ${flags._by === "phone" && flags._why ? `<p class="viewonly" role="note">${ico("eye")} ${esc(flags._why)}, so it was read on this phone: check the numbers closely.</p>` : ""}
  ${flags._missing?.length ? `<p class="viewonly" role="note">${ico("eye")} Not in the picture: ${esc(flags._missing.join(", "))}. Fill them in if you know them, or leave them empty.</p>` : ""}
  ${flags._conflicts?.length ? `<p class="viewonly" role="note">${ico("alert")} The pictures disagree on ${esc(flags._conflicts.join(", "))}. The first picture's number is shown: check it.</p>` : ""}
  ${dup ? `<p class="viewonly" role="alert">${ico("alert")} This looks like a session already saved: <a href="#train/w/${esc(dup.id)}">${esc(day(dup.date))}, ${esc(workoutText(dup))}</a>. Saving again updates it rather than adding another.</p>` : ""}
  <form class="tr-form" id="trWorkout" data-form novalidate>
    <div class="two"><label class="${fl("date") ? "tr-flag" : ""}">Day${fl("date") ? ` <small class="tr-why">${esc(fl("date"))}</small>` : ""}<input type="date" id="tw-date" value="${esc(w.date || "")}"></label>
      <label>What it was <select id="tw-kind">${Object.entries(KINDS).filter(([k]) => k !== "rest").map(([k, v]) => `<option value="${k}"${k === w.kind ? " selected" : ""}>${v.name}</option>`).join("")}</select>${flags._kind ? `<small>${esc(flags._kind)}</small>` : ""}</label></div>
    <div class="two">${F("km", "Distance, km", w.km, { num: "decimal", flag: fl("km") })}${F("secs", "Time", t(w.secs), { num: "numeric", ph: "28:09", flag: fl("secs") })}</div>
    <div class="two">${F("pace", "Average pace", t(w.pace), { num: "numeric", ph: "11:39", flag: fl("pace"), hint: flags._worked?.includes("pace") ? "worked out from distance and time" : "" })}${F("hr", "Average heart rate", w.hr, { num: "numeric", flag: fl("hr") })}</div>
    <details${["hrMax", "hrr", "load", "best", "kcal"].some((k) => w[k] != null) ? " open" : ""}><summary>More numbers</summary><div class="two">
      ${F("hrMax", "Max heart rate", w.hrMax, { num: "numeric" })}${F("hrr", "HR recovery", w.hrr, { num: "numeric" })}
      ${F("best", "Best km", t(w.best), { num: "numeric", flag: fl("best") })}${F("effort", "Effort pace", t(w.effort), { num: "numeric" })}
      ${F("load", "Training load", w.load, { num: "numeric" })}${F("kcal", "Calories", w.kcal, { num: "numeric" })}
      ${F("power", "Running power, W", w.power, { num: "numeric" })}${F("cadence", "Cadence", w.cadence, { num: "numeric" })}</div></details>
    ${readExtras(w)}
    ${pickHtml(match, w)}
    ${checkBoxHtml(check, checkName)}
    <div class="lbl"><span>How did it feel?</span><div class="chips" role="group" aria-label="How it felt">${FEEL.slice(1).map((f, i) => `<button type="button" class="chip" data-tr="feel" data-v="${i + 1}" aria-pressed="${w.fatigue === i + 1}">${f}</button>`).join("")}</div></div>
    <label class="inline"><input type="checkbox" id="tw-pain"${w.pain ? " checked" : ""}><span>Something hurt</span></label>
    <label>Notes <small>how it went, what you noticed</small><textarea id="tw-note" maxlength="1000">${esc(w.note || "")}</textarea></label>
    <div class="actions"><button type="submit" class="primary">${dup ? "Update it" : "Save"}</button><a class="btn" href="${back}">Cancel</a></div>
    <p class="msg" id="trWMsg" role="status"></p>
  </form></section>`;
}

// "Which planned session was it?": redrawn in place when the day or the kind of workout changes.
export function pickHtml(match, w) {
  const opts = match?.options || [];
  return `<div class="lbl" id="trPick"><span>Which planned session was it?</span>${match?.why ? `<small>${esc(match.why)}</small>` : ""}
      <div class="tr-pick">${opts.map((s) => `<label class="inline"><input type="radio" name="tw-session" value="${esc(s.id)}"${w.session === s.id ? " checked" : ""}><span>${esc(day(s.date))}: ${esc(s.name)}</span></label>`).join("")}
      <label class="inline"><input type="radio" name="tw-session" value=""${!w.session ? " checked" : ""}><span>None, it was extra</span></label></div></div>`;
}

// ---------- how it went against the plan (planCheck() in logic/training.js) ----------
const VERDICT = { hit: ["check", "Hit"], close: ["alert", "Close"], miss: ["alert", "Missed"] };
export function checkHtml(chk, heading = "Against the plan") {
  if (!chk) return "";
  return `<div class="tr-check${chk.all ? " is-all" : ""}"><p class="tr-check-h">${esc(heading)}</p><ul>${chk.items.map((i) => `<li class="is-${i.verdict}">
      <span>${ico(VERDICT[i.verdict][0])} ${esc(i.label)} <small>${esc(i.want)}</small></span><b>${esc(i.verdict === "hit" ? VERDICT.hit[1] : i.say[0].toUpperCase() + i.say.slice(1))}<small>${esc(i.got)}</small></b></li>`).join("")}</ul>
    <p class="tr-check-line">${esc(chk.line)}</p></div>`;
}
// The review form's box (redrawn in place by trainui.js): empty when no session is picked or it sets no goals.
export const checkBoxHtml = (chk, name) => `<div id="trCheck">${checkHtml(chk, name ? `Against the plan: ${name}` : undefined)}</div>`;
// What Gemini read beyond the boxes, so the person knows it will be kept.
function readExtras(w) {
  const form = ["cadence", "stride", "power", "ground", "vo", "ascent", "temp"].some((k) => w[k] != null);
  const bits = [w.splits?.length ? `${w.splits.length} lap${w.splits.length > 1 ? "s" : ""}` : "", w.zones ? "time in each heart-rate zone" : "",
    w.series ? "pace, heart rate and elevation through the run" : "", w.route ? "the route's shape" : "", form ? "cadence, stride, power, ground contact, climb and temperature" : ""].filter(Boolean);
  if (!bits.length) return "";
  const list = bits.length > 1 ? `${bits.slice(0, -1).join(", ")} and ${bits[bits.length - 1]}` : bits[0];
  return `<p class="note">${ico("check")} Also read and kept: ${esc(list)}.${w.zoneMax ? ` Zones are worked out from your heart rate against a max of ${w.zoneMax} bpm.` : ""}</p>`;
}
function splitsHtml(splits) {
  if (!splits?.length) return "";
  const paces = splits.map((l) => l.pace || l.secs / l.km), lo = Math.min(...paces), hi = Math.max(...paces);
  return `<details class="tr-laps"><summary>Laps (${splits.length})</summary><ol>${splits.map((l, i) => {
    const p = paces[i], w = hi > lo ? 40 + 60 * (hi - p) / (hi - lo) : 100;
    const more = [kmText(l.km), l.hr ? `${l.hr} bpm${l.hrMax ? ` (max ${l.hrMax})` : ""}` : "", l.cadence ? `${l.cadence} spm` : "", l.power ? `${l.power} W` : "", l.up || l.down ? `↑${l.up || 0} ↓${l.down || 0} m` : ""].filter(Boolean);
    return `<li><span>${i + 1}</span><span class="tr-lapbar"><i style="width:${Math.round(w)}%"></i></span><b>${esc(paceText(Math.round(p)))}</b><small>${esc(more.join(" · "))}</small></li>`;
  }).join("")}</ol></details>`;
}
const ZONE_NAMES = ["Recovery", "Aerobic endurance", "Aerobic power", "Threshold", "Anaerobic"];
function zonesHtml(z, max) {
  const all = z?.reduce((a, b) => a + (b || 0), 0);
  if (!all) return "";
  return `<details class="tr-laps"><summary>Heart-rate zones</summary><ol class="tr-zones">${z.map((s, i) => `<li><span>${i + 1}</span><span class="tr-lapbar"><i style="width:${Math.round((s / all) * 100)}%"></i></span><b>${Math.round((s / all) * 100)}%</b><small>${esc(ZONE_NAMES[i])} · ${esc(clock(s))}</small></li>`).join("")}</ol>
    ${max ? `<p class="note">Worked out from each second's heart rate, against a max of ${max} bpm (zone 2 from 60%, then every 10%).</p>` : ""}</details>`;
}
// Running form and the rest a watch file gives, folded under the main numbers.
function formHtml(w) {
  const rows = [["Cadence", w.cadence && `${w.cadence} steps a minute${w.cadenceMax ? ` (max ${w.cadenceMax})` : ""}`], ["Steps", w.steps && w.steps.toLocaleString()],
    ["Stride", w.stride && `${w.stride} cm a step`], ["Power", w.power && `${w.power} W${w.powerMax ? ` (max ${w.powerMax})` : ""}`],
    ["Ground contact", w.ground && `${w.ground} ms`], ["Bounce", w.vo && `${w.vo} cm${w.vratio ? ` · ${w.vratio}% of each step` : ""}`],
    ["Fastest pace", w.top && paceText(w.top)], ["Lowest heart rate", w.hrMin && `${w.hrMin} bpm`],
    ["Climb", (w.ascent != null || w.descent != null) && `↑${w.ascent ?? 0} m · ↓${w.descent ?? 0} m`], ["Temperature", w.temp != null && `${w.temp}°C`],
    ["Watch", w.device]].filter((r) => r[1]);
  return rows.length ? `<details class="tr-laps"><summary>Running form and more</summary><dl class="cr-facts tr-facts">${rows.map(([k, v]) => `<div><dt>${k}</dt><dd>${esc(v)}</dd></div>`).join("")}</dl></details>` : "";
}

// ---------- a saved workout ----------
// `weight` = weightNear() for that day: shown so the run and the weight log read together.
export function workoutHtml(w, session, custom, weight, check = null) {
  const t = (s) => (s ? clock(s) : null);
  const rows = [["Started", w.time], ["Distance", w.km && kmText(w.km)], ["Time", t(w.secs) && `${t(w.secs)}${w.elapsed ? ` moving (${t(w.elapsed)} in all)` : ""}`], ["Average pace", w.pace && paceText(w.pace)],
    ["Effort pace", w.effort && paceText(w.effort)], ["Best km", w.best && paceText(w.best)],
    ["Average heart rate", w.hr && `${w.hr} bpm`], ["Max heart rate", w.hrMax && `${w.hrMax} bpm`], ["HR recovery", w.hrr && `${w.hrr} bpm`], ["Training load (COROS)", w.load], ["Heart-rate load", heartLoad(w) != null && `${heartLoad(w)} (the app's estimate from your zones)`], ["Calories", w.kcal && `${w.kcal} kcal`], ["Power", w.power && `${w.power} W`]].filter((r) => r[1]);
  const pics = [w.pic, ...(w.pics || [])].filter((p) => p?.url);
  return `<div class="fdtop"><a class="btn" href="#train/history">← History</a></div>
  <section class="panel tr-one" aria-labelledby="trW"><p class="eyebrow">${esc(day(w.date))}${w.via === "fit" ? " · from the watch file" : w.source === "coros" ? " · from COROS" : ""}</p>
    <h2 id="trW">${esc(KINDS[w.kind]?.name || "Workout")}${session ? `: ${esc(typeOf(session.type, custom).name)}` : ""}</h2>
    <dl class="cr-facts tr-facts">${rows.map(([k, v]) => `<div><dt>${k}</dt><dd>${esc(v)}</dd></div>`).join("")}</dl>
    ${checkHtml(check)}
    ${runChartsHtml(w)}
    ${splitsHtml(w.splits)}${zonesHtml(w.zones, w.zoneMax)}${formHtml(w)}
    <p class="note tr-wweight">${weight ? `Your weight: <b>${esc(weight.kg)} kg</b>${weight.gap ? ` (weighed ${esc(day(weight.date))}, ${weight.gap} day${weight.gap > 1 ? "s" : ""} ${weight.date < w.date ? "before" : "after"})` : " that day"}` : "No weigh-in within a week of this. Log your weight for that day and it links up here."}</p>
    ${w.fatigue ? `<p>Felt: <b>${FEEL[w.fatigue]}</b>${w.pain ? " · something hurt" : ""}</p>` : ""}
    ${w.note ? `<p class="text">${esc(w.note)}</p>` : ""}
    ${pics.length ? `<p class="note">${pics.map((p) => `<a href="${esc(p.url)}" target="_blank" rel="noopener">${ico("image")} ${esc(p.name)}</a>`).join(" · ")}</p>` : ""}
    <div class="actions"><button type="button" class="primary" data-tr="edit-workout">✎ Change or add notes</button><button type="button" class="mini" data-tr="del-workout">Delete</button></div>
  </section>`;
}

export function historyHtml(workouts) {
  if (!workouts.length) return `<section class="panel"><h2>History</h2><p class="note">Nothing yet. Add a COROS run or log a walk and it shows here.</p></section>`;
  const dates = [...new Set(workouts.map((w) => w.date))].sort().reverse();
  return `<section class="panel" aria-labelledby="trHist"><h2 id="trHist">History</h2><ol class="tr-days">${dates.map((d) => {
    const ws = workouts.filter((w) => w.date === d), tot = dayTotals(ws, d);
    return `<li class="tr-day"><div class="tr-dname"><b>${esc(fmt(d, { weekday: "short" }))}</b><span>${esc(fmt(d, { day: "numeric", month: "short", year: "2-digit" }))}</span></div><div>
      <ul class="tr-sessions">${ws.map((w) => w.source === "entry" ? `<li><span class="tr-sess"><b>Run (weight entry)</b><span>${esc(workoutText(w))}</span></span></li>` : `<li><a class="tr-sess" href="#train/w/${esc(w.id)}"><b>${esc(KINDS[w.kind]?.name || "Workout")}</b><span>${esc(workoutText(w))}</span>${w.fatigue ? `<span class="gtag">${FEEL[w.fatigue]}</span>` : ""}</a></li>`).join("")}</ul>
      ${tot.count > 1 ? `<p class="tr-daysum">${kmText(tot.km)} in all · longest in one go ${kmText(tot.longest)}</p>` : ""}</div></li>`;
  }).join("")}</ol></section>`;
}

// ---------- training types ----------
export function typesHtml(custom, editing) {
  const row = (t) => `<li class="tr-type${t.archived ? " is-archived" : ""}"><div><b>${esc(t.name)}</b> <small>${esc(KINDS[t.kind]?.name || "")}${t.zone ? ` · zone ${t.zone}` : ""} · ${esc(t.intensity || "easy")}</small>${t.about ? `<p class="note">${esc(t.about)}</p>` : ""}</div>
    <div class="actions">${t.custom ? `<button type="button" class="mini" data-tr="type-edit" data-id="${esc(t.id)}">Edit</button><button type="button" class="mini" data-tr="type-archive" data-id="${esc(t.id)}" aria-pressed="${!!t.archived}">${t.archived ? "Archived (bring back)" : "Archive"}</button><button type="button" class="mini" data-tr="type-del" data-id="${esc(t.id)}">Delete</button>` : ""}
    <button type="button" class="mini" data-tr="type-copy" data-id="${esc(t.id)}">Copy</button></div></li>`;
  const form = editing ? `<form class="tr-form" id="trType" data-form novalidate><h3>${editing.id ? "Change it" : "Your own kind of training"}</h3>
    <div class="two"><label>Name <input type="text" id="tt-name" maxlength="40" value="${esc(editing.name || "")}"></label>
      <label>Kind <select id="tt-kind">${Object.entries(KINDS).map(([k, v]) => `<option value="${k}"${k === editing.kind ? " selected" : ""}>${v.name}</option>`).join("")}</select></label></div>
    <div class="two"><label>Effort <select id="tt-intensity">${INTENSITY.map((x) => `<option${x === (editing.intensity || "easy") ? " selected" : ""}>${x}</option>`).join("")}</select></label>
      <label>Heart-rate zone <small>optional</small><select id="tt-zone"><option value="">Any</option>${[1, 2, 3, 4, 5].map((z) => `<option${z === editing.zone ? " selected" : ""}>${z}</option>`).join("")}</select></label></div>
    <label>What it is <small>optional</small><textarea id="tt-about" maxlength="300">${esc(editing.about || "")}</textarea></label>
    <div class="actions"><button type="submit" class="primary">Save</button><button type="button" data-tr="type-cancel">Cancel</button></div><p class="msg" id="ttMsg" role="status"></p></form>`
    : `<div class="actions"><button type="button" class="primary" data-tr="type-new">${ico("plus")} Make your own</button></div>`;
  const mine = custom.map((t) => ({ ...t, custom: true }));
  return `<section class="panel" aria-labelledby="trTypes"><h2 id="trTypes">Training types</h2>
    <p class="note">Pick these when you add a session. Copy one to make your own version.</p>${form}
    ${mine.length ? `<h3>Yours</h3><ul class="tr-types">${mine.map(row).join("")}</ul>` : ""}
    <h3>Built in</h3><ul class="tr-types">${pickable([]).map(row).join("")}</ul></section>`;
}

// ---------- plans and the race ----------
export function planHtml(T, plan) {
  const g = plan?.goal || {};
  return `<section class="panel" aria-labelledby="trPlan"><h2 id="trPlan">Plan & race</h2>
    ${plan ? `<form class="tr-form" id="trPlanForm" data-form novalidate>
      <label>Plan name <input type="text" id="tp-name" maxlength="60" value="${esc(plan.name || "")}"></label>
      <label>Race <input type="text" id="tp-event" maxlength="60" value="${esc(g.event || "")}"></label>
      <div class="two"><label>Race day <small>once it's confirmed</small><input type="date" id="tp-date" value="${esc(g.date || "")}"></label>
        <label>Distance, km <input type="number" id="tp-km" min="1" max="100" step="0.1" inputmode="decimal" value="${esc(g.km || HALF_KM)}"></label></div>
      <label>Cut-off time <small>optional, from the race's own page, like 3:30:00</small><input type="text" id="tp-cutoff" inputmode="numeric" value="${esc(g.cutoff || "")}"></label>
      <div class="actions"><button type="submit" class="primary">Save</button></div><p class="msg" id="tpMsg" role="status"></p>
      <p class="note">Changing the race day changes how many weeks are in <a href="#train/weeks">Long runs</a>.</p></form>` : ""}
    <h3>Your plans</h3><ul class="tr-types">${(T.plans || []).map((p) => `<li class="tr-type${p.status === "archived" ? " is-archived" : ""}"><div><b>${esc(p.name)}</b> <small>${p.id === T.current ? "current" : p.status === "archived" ? "archived" : ""}</small></div>
      <div class="actions">${p.id !== T.current ? `<button type="button" class="mini" data-tr="plan-use" data-id="${esc(p.id)}">Use this one</button>` : ""}
      <button type="button" class="mini" data-tr="plan-archive" data-id="${esc(p.id)}" aria-pressed="${p.status === "archived"}">${p.status === "archived" ? "Archived (bring back)" : "Archive"}</button>
      <button type="button" class="mini" data-tr="plan-del" data-id="${esc(p.id)}">Delete</button></div></li>`).join("") || `<li class="note">None yet.</li>`}</ul>
    <div class="actions"><button type="button" data-tr="plan-new">${ico("plus")} Start a new plan</button></div></section>`;
}
