// Habits (#habits, a section of Activities): a month of habits as a wheel, one ring per habit and one spoke per day,
// like a paper 30-day tracker, then the analytics under it. Follows "For" like the habit checklist.
// Layout (decided 8 Dec 2026: no scrolling on a computer): one grid, .hb-grid. Desktop = the wheel on the left,
// Today and the month's numbers on the right, the insights in a row of four; tablet = wheel beside Today, the rest
// two a row; phone = today's tick tiles under the wheel, the numbers and insights as cards swiped sideways
// (.hb-swipe, display: contents on wider screens), and "Your habits" folded into a Manage row at the bottom.
// Draws and wires only: the numbers come from logic/habits.js, the writes go through hooks from activities.js
// (same habits, same habitDays ticks as My list and the checklist, so nothing is copied).
import { $, esc, fmt, addDays } from "../../core/util.js";
import { ico } from "../../core/icons.js";
import { DAY_NAMES } from "../../logic/suggest.js";
import { moodMap } from "../../logic/mood.js";
import {
  HABITS_MAX, LOOK_BACK, dayState, monthHabits, habitColors, monthSummary, weekdayRates, slipDay, monthTrend, goesWith,
  usualHour, monthDays, monthOf, shiftMonth, nextTick, canTick, habitStart,
} from "../../logic/habits.js";
import { initBecoming, becomingHtml, becomingClick, becomingInput, becomingKey, becomingSubmit } from "./becoming.js";

let hooks, month = null, adding = "", menuFor = null, manage = false; // menuFor: the habit whose ⋯ menu is open; manage: phone's Your habits open
const WEEK = [1, 2, 3, 4, 5, 6, 0]; // Monday first
const FACES = ["", "hard", "low", "okay", "good", "great"];
const pct = (p) => (p == null ? "–" : `${Math.round(p * 100)}%`);
const hourText = (h) => `${h % 12 || 12} ${h < 12 ? "am" : "pm"}`;
const NAV = ""; // Habits is one of Grow's tabs now (the tab row above every Grow page)

// hooks: { data() → { pid, name, readOnly, today, acts, logs, moves }, tick(h, state, date), add(title),
//          graduate(h), again(h), edit(h), entries(), diary(), retention: { prefs, save }, retry(), otherName() }
export function initHabits(h) {
  hooks = h;
  initBecoming(h, () => refreshHabits());
  $("hbview").addEventListener("click", (ev) => { if (ev.target.closest("[data-rt]")) { becomingClick(ev, hooks.data()); return; } onClick(ev); });
  $("hbview").addEventListener("submit", async (ev) => { if (await becomingSubmit(ev, hooks.data())) return; onSubmit(ev); });
  $("hbview").addEventListener("input", (ev) => { if (ev.target.id === "hbNew") adding = ev.target.value; becomingInput(ev.target); });
  $("hbview").addEventListener("change", (ev) => becomingInput(ev.target));
  $("hbview").addEventListener("keydown", (ev) => becomingKey(ev));
  document.addEventListener("click", (ev) => { if (menuFor && !ev.target.closest(".act-more")) closeMenu(); });
  document.addEventListener("keydown", (ev) => { if (ev.key === "Escape" && menuFor) closeMenu(); });
}
function closeMenu() {
  menuFor = null;
  document.querySelectorAll("#hbview .act-menu").forEach((m) => m.remove());
  document.querySelectorAll('#hbview [data-hb="more"]').forEach((x) => x.setAttribute("aria-expanded", "false"));
}

export function refreshHabits() {
  const el = $("hbview");
  if (!hooks || !el || el.hidden) return;
  const d = hooks.data();
  if (!d.pid) { el.innerHTML = NAV; return; }
  const now = monthOf(d.today);
  if (!month || month > now) month = now;
  const habits = d.acts.filter((a) => a.type === "habit");
  const { shown, extra } = monthHabits(habits, d.logs, month, d.today);
  const colors = habitColors(shown.length ? shown : habits);
  const typing = document.activeElement?.id === "hbNew", typingRt = document.activeElement?.id === "rtLabel" ? document.activeElement.selectionStart : null;
  const swipe = statsCards(d, shown, colors);
  el.innerHTML = NAV + becomingHtml(d) + `<div class="hb-grid${swipe.n === 3 ? " hb-n3" : ""}">${wheelCard(d, shown, extra, colors, now, habits)}${listCard(d, habits, colors)}${swipe.html
    ? `<div class="hb-swipe" aria-label="Your numbers, swipe for more">${swipe.html}</div><p class="hb-dots" aria-hidden="true">${"<i></i>".repeat(swipe.n + 1)}</p>` : ""}</div>`;
  wireSwipe(el);
  if (typing) { const box = $("hbNew"); box.focus(); box.setSelectionRange(box.value.length, box.value.length); }
  if (typingRt != null && $("rtLabel")) { const box = $("rtLabel"); box.focus(); box.setSelectionRange(typingRt, typingRt); }
}

// Phone: the dots under the swiped cards follow the card in view.
function wireSwipe(el) {
  const row = el.querySelector(".hb-swipe"), dots = el.querySelectorAll(".hb-dots i");
  if (!row || !dots.length) return;
  const paint = () => { const cards = [...row.children], left = row.getBoundingClientRect().left;
    let k = 0, best = Infinity; cards.forEach((c, i) => { const g = Math.abs(c.getBoundingClientRect().left - left); if (g < best) { best = g; k = i; } });
    dots.forEach((x, i) => x.classList.toggle("on", i === k)); };
  row.addEventListener("scroll", () => requestAnimationFrame(paint), { passive: true });
  paint();
}

// ---------- the wheel ----------
// Three-quarters of a ring, like a paper tracker. The names are chips laid over the empty top-left quarter
// (.hb-wheelbox, decided 8 Dec 2026: chips under the wheel left that corner bare; a full circle was turned down).
const R_OUT = 150, R_MIN = 46, RW_MAX = 26, CX = 170, CY = 176, A0 = -90, SPAN = 270;
const rad = (a) => (a * Math.PI) / 180;
const pt = (r, a) => [CX + r * Math.cos(rad(a)), CY + r * Math.sin(rad(a))].map((v) => v.toFixed(2));
function sector(r0, r1, a0, a1) {
  const [x1, y1] = pt(r1, a0), [x2, y2] = pt(r1, a1), [x3, y3] = pt(r0, a1), [x4, y4] = pt(r0, a0);
  return `M${x1},${y1}A${r1},${r1} 0 0 1 ${x2},${y2}L${x3},${y3}A${r0},${r0} 0 0 0 ${x4},${y4}Z`;
}

function wheelSvg(d, shown, colors) {
  // Rings share the space: fewer habits, wider rings (easier to tap).
  const days = monthDays(month), step = SPAN / days.length, N = shown.length, RW = Math.min(RW_MAX, (R_OUT - R_MIN) / N), R0 = R_OUT - N * RW;
  const ring = (i) => R_OUT - (i + 1) * RW; // the first habit is the outer ring, like the top line on paper
  let out = "";
  days.forEach((date, k) => {
    const a0 = A0 + k * step, a1 = a0 + step;
    shown.forEach((h, i) => {
      const s = dayState(h, d.logs, date, d.today), r0 = ring(i), tap = !d.readOnly && canTick(h, date, d.today);
      out += `<path class="hb-cell is-${s}${tap ? " tap" : ""}" d="${sector(r0, r0 + RW, a0, a1)}" style="--c:var(${colors[h.id]})"${tap ? ` data-hb="tick" data-id="${esc(h.id)}" data-date="${date}"` : ""}><title>${esc(h.title)}, ${esc(fmt(date, { day: "numeric", month: "short" }))}: ${CELL_WORD[s]}</title></path>`;
    });
    if (date === d.today && N) out += `<path class="hb-today" d="${sector(R0, R_OUT, a0, a1)}"/>`;
    const [lx, ly] = pt(R_OUT + 9, (a0 + a1) / 2);
    out += `<text class="hb-day${date === d.today ? " is-today" : ""}" x="${lx}" y="${Number(ly) + 3}">${k + 1}</text>`;
  });
  const sum = monthSummary(shown, d.logs, month, d.today), t = month === monthOf(d.today) ? todayCount(shown, d) : null;
  const big = t ? `${t.done}/${t.due}` : pct(sum.total.pct);
  const small = t ? "today" : sum.total.due ? `${sum.total.done} of ${sum.total.due}` : "nothing due yet";
  out += `<circle class="hb-mid" cx="${CX}" cy="${CY}" r="${Math.max(30, R0 - 6)}"/>
    <text class="hb-pct" x="${CX}" y="${CY + 3}">${big}</text>
    <text class="hb-sub" x="${CX}" y="${CY + 17}">${small}</text>`;
  return `<svg class="hb-wheel" viewBox="0 0 340 340" role="img" aria-label="${esc(`${fmt(month + "-01", { month: "long" })}: ${pct(sum.total.pct)} of habits done`)}">${out}</svg>`;
}
// Today's habits that are due (done or still open; skipped and "not today" left out).
function todayCount(shown, d) {
  const st = shown.filter((h) => h.status === "active").map((h) => dayState(h, d.logs, d.today, d.today)).filter((x) => x === "done" || x === "open");
  return st.length ? { done: st.filter((x) => x === "done").length, due: st.length } : null;
}
const CELL_WORD = { done: "done", skip: "skipped", missed: "not done", open: "not ticked yet", off: "not that habit's day", future: "still to come" };
const clip = (t) => (t.length > 24 ? t.slice(0, 23) + "…" : t);

function wheelCard(d, shown, extra, colors, now, habits) {
  const going = d.acts.filter((a) => a.type === "habit" && a.status === "active").length;
  const title = fmt(month + "-01", { month: "long", year: month.slice(0, 4) === now.slice(0, 4) ? undefined : "numeric" });
  return `<section class="panel hb-card" data-title="Habit tracker">
    <div class="hb-head">
      <button type="button" class="nav" data-hb="prev" aria-label="Month before">‹</button>
      <div><p class="eyebrow">Habit tracker</p><h2>${esc(title)}</h2></div>
      <button type="button" class="nav" data-hb="next" aria-label="Month after"${month >= now ? " disabled" : ""}>›</button>
    </div>
    ${shown.length ? `<div class="hb-wheelbox">${wheelSvg(d, shown, colors)}${legendHtml(shown, colors)}</div>` : `<p class="note hb-empty">${d.readOnly ? "No habits this month." : month < now ? "No habits this month." : "No habits yet. Add one below and it shows up here as a ring."}</p>`}
    ${extra ? `<p class="note">${extra} more ${extra === 1 ? "habit was" : "habits were"} ticked this month (see My list).</p>` : ""}
    ${tilesHtml(d, habits, colors)}
    <p class="hb-count">${going} of ${HABITS_MAX} habits going</p>
  </section>`;
}

// Which ring is which: one chip per habit, outer ring first, in the wheel's empty corner.
const legendHtml = (shown, colors) => `<ol class="hb-legend" aria-label="Rings, outside in">${shown.map((h) => `<li style="--c:var(${colors[h.id]})"><span class="hb-dot" aria-hidden="true"></span><span title="${esc(h.title)}">${esc(h.title)}</span></li>`).join("")}</ol>`;

// Phone: today's habits as big tiles under the wheel; a tap = done, a second tap clears it (same as the wheel).
function tilesHtml(d, habits, colors) {
  const going = habits.filter((h) => h.status === "active");
  if (!going.length) return "";
  return `<div class="hb-today-tiles">${going.map((h) => {
    const s = dayState(h, d.logs, d.today, d.today), tap = !d.readOnly && canTick(h, d.today, d.today) && s !== "off";
    const inner = `<span class="hb-tk" aria-hidden="true">${s === "done" ? ico("check") : ""}</span><span class="hb-tt">${esc(h.title)}${s === "off" ? "<small>Not today</small>" : s === "skip" ? "<small>Skipped</small>" : ""}</span>`;
    return tap ? `<button type="button" class="hb-t is-${s}" style="--c:var(${colors[h.id]})" data-hb="tick" data-id="${esc(h.id)}" data-date="${d.today}" aria-pressed="${s === "done"}">${inner}</button>`
      : `<span class="hb-t is-${s}" style="--c:var(${colors[h.id]})">${inner}</span>`;
  }).join("")}</div>`;
}

// ---------- your habits: the same items as My list ----------
// Wide screens: "Today" with a tick per habit and ⋯ (Part of me now, Change). Phone: the tiles tick, so this
// card folds into "Your habits · Manage" at the bottom and its tick buttons hide.
function listCard(d, habits, colors) {
  const going = habits.filter((h) => h.status === "active"), you = habits.filter((h) => h.status === "done").sort((a, b) => (b.doneOn || "").localeCompare(a.doneOn || ""));
  const room = going.length < HABITS_MAX;
  const days = (h) => (h.days?.length && h.days.length < 7 ? h.days.map((x) => DAY_NAMES[x]).join(", ") : "Every day");
  const b = (act, h, label, cls = "") => `<button type="button" class="mini ${cls}" data-hb="${act}" data-id="${esc(h.id)}">${label}</button>`;
  const tick = (h) => {
    const s = dayState(h, d.logs, d.today, d.today);
    if (s === "off") return `<span class="hb-tick is-off" title="Not today">–</span>`;
    if (d.readOnly || !canTick(h, d.today, d.today)) return `<span class="hb-tick is-${s}" aria-label="${s === "done" ? "Done today" : "Not yet"}">${s === "done" ? ico("check") : ""}</span>`;
    return `<button type="button" class="hb-tick is-${s}" data-hb="tick" data-id="${esc(h.id)}" data-date="${d.today}" aria-pressed="${s === "done"}" aria-label="${esc(`${h.title}: ${s === "done" ? "done today, tap to clear" : "tap when done today"}`)}">${s === "done" ? ico("check") : ""}</button>`;
  };
  const more = (h) => { const open = menuFor === h.id;
    return `<span class="act-more"><button type="button" class="mini" data-hb="more" data-id="${esc(h.id)}" aria-expanded="${open}" aria-label="More for ${esc(h.title)}">⋯</button>
      ${open ? `<div class="act-menu" role="menu">${b("graduate", h, "Part of me now")}${b("edit", h, "Change")}</div>` : ""}</span>`; };
  const row = (h) => `<div class="hb-row" style="--c:var(${colors[h.id]})">
      <span class="hb-dot" aria-hidden="true"></span>
      <div class="hb-what"><b>${esc(h.title)}</b><small>${esc(days(h))} · since ${esc(fmt(habitStart(h) || d.today, { day: "numeric", month: "short" }))}</small></div>
      ${d.readOnly ? "" : more(h)}${tick(h)}
    </div>`;
  const add = d.readOnly ? "" : room
    ? `<form class="addrow hb-add" data-form novalidate><input type="text" id="hbNew" maxlength="120" autocomplete="off" placeholder="New habit, e.g. Drink 2L water" value="${esc(adding)}" aria-label="New habit"><button type="submit" class="primary">Add</button></form>`
    : `<p class="note hb-full">All ${HABITS_MAX} slots are taken. When a habit feels like part of you, tap <b>Part of me now</b> and it makes room.</p>`;
  return `<section class="panel hb-list${manage ? " is-open" : ""}" data-title="Your habits">
    <div class="hb-lhead"><h2 class="hb-wide">Today</h2><p class="hb-narrow hb-ltitle">Your habits (${going.length})</p>
      <button type="button" class="mini hb-manage" data-hb="manage" aria-expanded="${manage}">${manage ? "Done" : "Manage"}</button></div>
    <div class="hb-lbody">
    ${add}
    ${going.length ? going.map(row).join("") : `<p class="note">Nothing going yet.</p>`}
    ${you.length ? `<h3 class="hb-you">Part of you now</h3><ul class="hb-kept">${you.map((h) => `<li style="--c:var(${colors[h.id]})"><span class="hb-dot" aria-hidden="true"></span><span>${esc(h.title)}<small>${h.doneOn ? ` since ${esc(fmt(h.doneOn, { day: "numeric", month: "short", year: "numeric" }))}` : ""}</small></span>${d.readOnly ? "" : b("again", h, "Track again")}</li>`).join("")}</ul>` : ""}
    ${viewNote(d)}
    </div>
  </section>`;
}
const viewNote = (d) => (d.readOnly ? `<p class="note">👀 View only: only ${esc(d.name || "they")} can change these.</p>` : "");

// ---------- analytics ----------
function statsCards(d, shown, colors) {
  if (!shown.length) return { html: "", n: 0 };
  const sum = monthSummary(shown, d.logs, month, d.today), from = addDays(d.today, -LOOK_BACK + 1);
  const name = (id) => shown.find((h) => h.id === id)?.title || "";
  const diff = sum.total.pct != null && sum.prev.pct != null ? Math.round((sum.total.pct - sum.prev.pct) * 100) : null;
  const tiles = `<div class="hb-tiles">
      <div class="hb-tile t1"><b>${pct(sum.total.pct)}</b><span>done</span></div>
      <div class="hb-tile t2"><b>${sum.best?.best || 0}</b><span>${sum.best ? `best streak, ${esc(clip(name(sum.best.id)))}` : "best streak"}</span></div>
      <div class="hb-tile t3"><b>${diff == null ? "–" : `${diff > 0 ? "+" : ""}${diff}%`}</b><span>vs ${esc(fmt(shiftMonth(month, -1) + "-01", { month: "long" }))}</span></div>
    </div>`;
  const bars = sum.rows.map((r) => `<div class="hb-bar" style="--c:var(${colors[r.id]})"><span>${esc(r.title)}</span><i><em style="width:${Math.round((r.pct || 0) * 100)}%"></em></i><b>${pct(r.pct)}</b><small>${r.done} of ${r.due}${r.now > 1 ? ` · ${r.now} in a row` : ""}</small></div>`).join("");

  // Which days slip: each habit by weekday over the last LOOK_BACK days.
  const grid = `<div class="hb-week">${WEEK.map((w) => `<span class="hb-wd">${DAY_NAMES[w]}</span>`).join("")}
    ${shown.map((h) => { const w = weekdayRates(h, d.logs, from, d.today, d.today);
      return `<span class="hb-wn" style="color:var(${colors[h.id]})">${esc(h.title)}</span>${WEEK.map((k) => w[k].due
        ? `<span class="hb-sq" style="--c:var(${colors[h.id]});--o:${(0.12 + 0.88 * w[k].done / w[k].due).toFixed(2)}" title="${w[k].done} of ${w[k].due}"></span>`
        : `<span class="hb-sq off"></span>`).join("")}`; }).join("")}</div>`;
  const slip = slipDay(shown, d.logs, from, d.today, d.today);
  const slipLine = slip ? `<p class="hb-tip">${ico("bulb")} <span><b>${esc(name(slip.id))}</b> slips most on <b>${DAY_LONG[slip.day]}s</b>: ${slip.done} of ${slip.due} done.</span></p>` : `<p class="note">No weekday stands out. Steady.</p>`;

  // Six months.
  const months = monthTrend(shown[0], d.logs, month, d.today).map((m) => m.month);
  const spark = `<div class="hb-spark hb-months"><span>${months.map((m) => `<i>${esc(fmt(m + "-01", { month: "short" }))}</i>`).join("")}</span><span></span></div>`
    + shown.map((h) => { const t = monthTrend(h, d.logs, month, d.today), last = t[t.length - 1].pct;
      const pts = t.map((m, i) => (m.pct == null ? null : [6 + i * 35, 30 - m.pct * 26]));
      const line = pts.filter(Boolean).map((p) => p.join(",")).join(" ");
      return `<div class="hb-spark" style="--c:var(${colors[h.id]})"><span>${esc(h.title)}</span><svg viewBox="0 0 187 34" aria-hidden="true">${line.includes(" ") ? `<polyline points="${line}"/>` : ""}${pts.map((p) => (p ? `<circle cx="${p[0]}" cy="${p[1]}" r="2.6"/>` : "")).join("")}</svg><b>${pct(last)}</b></div>`; }).join("");

  // Goes with your good days: mood (faces and Dearly) and exercise on done days vs missed days.
  const mood = moodMap(hooks.entries(), d.pid, hooks.diary());
  const ran = new Set(hooks.entries().filter((e) => e.person === d.pid && (e.minutes > 0 || e.run)).map((e) => e.date));
  const moved = {}; for (let x = from; x <= d.today; x = addDays(x, 1)) moved[x] = ran.has(x);
  const goes = shown.map((h) => {
    const m = goesWith(h, d.logs, mood, from, d.today, d.today), e = goesWith(h, d.logs, moved, from, d.today, d.today);
    const bits = [];
    if (m && Math.abs(m.with - m.without) >= 0.3) bits.push(`mood <b>${FACES[Math.round(m.with)]}</b> (${m.with.toFixed(1)}) on days you did it, ${m.without.toFixed(1)} on days you didn't`);
    if (e && Math.abs(e.with - e.without) >= 0.15) bits.push(`exercised on <b>${pct(e.with)}</b> of days you did it, ${pct(e.without)} of the rest`);
    return bits.length ? `<li style="--c:var(${colors[h.id]})"><span class="hb-dot" aria-hidden="true"></span><span><b class="hb-hn">${esc(h.title)}</b>: ${bits.join("; ")}.</span></li>` : "";
  }).join("");

  const hours = shown.map((h) => { const hr = usualHour(hooks.data().moves, h.id);
    return hr == null ? "" : `<li style="--c:var(${colors[h.id]})"><span class="hb-dot" aria-hidden="true"></span><span><b class="hb-hn">${esc(h.title)}</b>: usually around <b>${hourText(hr)}</b></span></li>`; }).join("");

  const html = `<section class="panel hb-stats hb-nums" data-title="This month in numbers"><h2>${esc(fmt(month + "-01", { month: "long" }))} in numbers</h2>${tiles}<div class="hb-bars">${bars}</div></section>
    <section class="panel hb-stats hb-ins" data-title="Which days slip"><h2>Which days slip</h2><p class="note">Last ${LOOK_BACK / 7} weeks. Darker = done more often on that weekday.</p>${grid}${slipLine}</section>
    <section class="panel hb-stats hb-ins" data-title="Last 6 months"><h2>Last 6 months</h2>${spark}</section>
    <section class="panel hb-stats hb-ins" data-title="Goes with your good days"><h2>Goes with your good days</h2>
      ${goes ? `<ul class="hb-goes">${goes}</ul>` : `<p class="note">Nothing clear yet. This needs a few weeks of ticks and mood ratings.</p>`}
      <p class="note">From the mood faces, Dearly and your runs, last ${LOOK_BACK / 7} weeks. It "goes with", it doesn't mean one causes the other.</p></section>
    ${hours ? `<section class="panel hb-stats hb-ins" data-title="When you tick them"><h2>When you tick them</h2><ul class="hb-goes">${hours}</ul></section>` : ""}`;
  return { html, n: hours ? 4 : 3 };
}
const DAY_LONG = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

// ---------- taps ----------
function onClick(ev) {
  const b = ev.target.closest("[data-hb]"); if (!b) return;
  const d = hooks.data(), act = b.dataset.hb, h = d.acts.find((a) => a.id === b.dataset.id);
  if (act === "prev") { month = shiftMonth(month, -1); refreshHabits(); return; }
  if (act === "next") { month = shiftMonth(month, 1); refreshHabits(); return; }
  if (act === "manage") { manage = !manage; refreshHabits(); return; }
  if (act === "more") { menuFor = menuFor === b.dataset.id ? null : b.dataset.id; refreshHabits(); return; }
  closeMenu();
  if (d.readOnly || !h) return;
  if (act === "tick") hooks.tick(h, nextTick(dayState(h, d.logs, b.dataset.date, d.today)), b.dataset.date);
  if (act === "graduate") hooks.graduate(h);
  if (act === "again") hooks.again(h);
  if (act === "edit") hooks.edit(h);
}
async function onSubmit(ev) {
  ev.preventDefault();
  const title = $("hbNew")?.value.trim();
  if (!title) { $("hbNew")?.focus(); return; }
  adding = "";
  await hooks.add(title);
}
