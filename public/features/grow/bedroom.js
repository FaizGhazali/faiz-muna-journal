import { collection, onSnapshot, query, where } from "../../core/fs.js";
import { today, addDays, esc } from "../../core/util.js";
import { bands, compareNights, roomDay } from "../../logic/bedroom.js";
import { healthDays, availability } from "./baselinedata.js";

let stop, days = new Map(), status = "";
export function watchBedroom(db, changed) {
  stop?.();
  days.clear();
  status = "Checking the bedroom…";
  if (!db) return;
  function paint() {
    for (const el of document.querySelectorAll("[data-room-night]")) el.innerHTML = nightBody(el.dataset.roomNight);
    changed();
  }
  stop = onSnapshot(query(collection(db, "roomNights"), where("date", ">=", addDays(today(), -90))), { includeMetadataChanges: true }, snap => {
    days.clear();
    for (const doc of snap.docs) {
      const day = roomDay(doc.data());
      if (day && day.date === doc.id) days.set(day.date, day);
    }
    status = snap.metadata?.fromCache ? "Saved on this device" : "";
    paint();
  }, () => { days.clear(); status = "Couldn’t load bedroom readings."; paint(); });
}

export function bedroomHtml() {
  const last = [...days.values()].map(d => d.latest).filter(Boolean).sort((a, b) => b.at - a.at)[0];
  const age = last && Math.floor((Date.now() - last.at) / 60000);
  const when = !last ? "" : age < 1 ? "just now" : age < 60 ? `${age} min ago` : age < 24 * 60 ? `${Math.floor(age / 60)} h ago` : `${new Date(last.at).toLocaleDateString(undefined, { day: "numeric", month: "short" })}, ${new Date(last.at).toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" })}`;
  return `<section class="room"><div><b>Bedroom</b><small>${status || (last ? age < 10 ? "Live" : "Last reading" : "No readings from the sensor yet")}</small></div>
    ${last ? `<div><strong>${last.rh.toFixed(1)}% RH · ${last.c.toFixed(1)}°C</strong><small>${esc(when)}</small></div>` : ""}</section>`;
}

export const nightHtml = date => `<section class="room" data-room-night="${esc(date)}">${nightBody(date)}</section>`;
function nightBody(date) {
  const d = days.get(date);
  const header = `<div><b>Bedroom overnight</b><small>10 pm – 7 am MYT</small></div>`;
  if (!d?.rh) return header + `<small>${status || "No readings for this night"}</small>`;
  const metric = (m, unit) => `<span><strong>${m.avg.toFixed(1)}${unit}</strong><small>${m.min.toFixed(1)}–${m.max.toFixed(1)}${unit}</small></span>`;
  const span = Math.max(10, d.rh.max - d.rh.min);
  const mid = (d.rh.min + d.rh.max) / 2;
  const trace = d.points.map((p, j) => {
    const x = (p.i - 180) * 3, y = (25 - 42 * (p.rh - mid) / span).toFixed(1);
    return `${d.points[j - 1]?.i === p.i - 1 ? "L" : "M"}${x} ${y}h2`;
  }).join("");
  return header + `<div>${metric(d.rh, "% RH")}${metric(d.c, "°C")}</div>
    <svg viewBox="0 0 324 50" role="img" aria-label="Humidity from 10 pm to 7 am, gaps indicate missing readings"><path d="${trace}" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"/></svg>
    <div aria-hidden="true"><small>10 pm</small><small>1 am</small><small>4 am</small><small>7 am</small></div>
    <small>Humidity · ${d.points.length}/108 intervals${d.complete ? "" : " · Partial night"}${status ? " · " + status : ""}</small>`;
}

export function patternsHtml(ids, nameOf) {
  const start = addDays(today(), -89);
  const nights = [...days.values()].filter(d => d.date >= start && d.date <= today());
  const health = availability().health;
  const scores = healthDays();
  const results = ids.map(id => compareNights(nights, scores, id));
  const progress = results.map((r, i) => `${esc(nameOf(ids[i]))} ${r.count} ${r.count === 1 ? "night" : "nights"}`).join(" · ");
  const ready = results.some(r => r.count >= 30);
  const table = `<table><thead><tr><th>Humidity</th>${ids.map(id => `<th>${esc(nameOf(id))}</th>`).join("")}</tr></thead>
    <tbody>${bands.map((band, i) => `<tr><th>${esc(band)}</th>${results.map(r => {
      const { mean, n } = r.groups[i];
      return `<td>${mean == null ? "–" : `<b>${mean.toFixed(1)}/5</b><small>${n} ${n === 1 ? "night" : "nights"}</small>`}</td>`;
    }).join("")}</tr>`).join("")}</tbody></table>`;
  return `<section class="room"><h3>Sleep &amp; environment</h3><small>Last 90 days · 10 pm – 7 am MYT</small>
    ${health === "failed" ? "Couldn’t load sleep ratings." : health === "loading" ? "Loading ratings…" : `
    ${status || health === "cached" ? `<small>${status || "Saved ratings"}</small>` : ""}
    ${ready ? table : ""}
    ${results.some(r => r.count < 30) ? `<b>${progress}</b>` : ""}
    <small>Each person’s averages appear after 30 rated nights with at least 80% sensor coverage. Grouped by average humidity. Other factors can affect sleep too.</small>`}</section>`;
}
