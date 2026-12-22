// Dearly editor (#diary/write, #diary/edit/<id>): notes for the writer, the page, title, mood, tags, photos.
// Drafts autosave on this device (journal-diary-draft-<pid> / journal-diary-edit-<id>). The writer itself: writer.js.
import { doc, deleteDoc, writeBatch } from "../../core/fs.js";
import { words, bodyText, parseTags, tagStats, tagMatches, MAX_TAGS, hasDraft, pickDraft } from "../../logic/diary.js";
import { MOODS, isMood } from "../../logic/mood.js";
import { face } from "../../core/face.js";
import { confirmDelete } from "../../core/confirm.js";
import { $, esc, fmt, today, tagKey } from "../../core/util.js";
import { canEdit } from "../../core/owner.js";
import { S, store, pid, mine, find } from "./state.js";
import { loadPhotos, photoCache } from "./data.js";
import { preparePhoto, photoBox, fillPhotos, pendingDoc, sendNew, dropItems, thumbDataOf, relabel } from "./photos.js";
import { isOneDrive, isInline, cleanLabel, labelStats, pickLabel, labelMatches, LABEL_MAX } from "../../logic/photos.js";
import { paintAi, useCloud, wakeCloud, probe, device, aiState } from "./writer.js";
import { render } from "./diaryui.js";
import { ico } from "../../core/icons.js";
import { goBack, swapTo, cameFrom } from "./trail.js";

const MAX_PHOTOS = 4;
let saveTimer = 0;

export const draftKey = (id, who = pid()) => (id ? `journal-diary-edit-${id}` : `journal-diary-draft-${who}`);
// New entries started for other days and not finished: kept beside the open one, so a new day never writes over them.
const asideKey = () => `journal-diary-aside-${pid()}`;
export const drafts = () => [store.get(draftKey(null), null), store.get(asideKey(), [])];
// "Write on this day" (Journal, Memories, the Calendar, Mood): that day's unfinished entry comes back; otherwise a new page
// takes the day (never after today) and, from Mood's Looking ahead, its first words.
const edDay = (d) => fmt(d, { weekday: "long", day: "numeric", month: "long" });
let seed = null;
export function seedDiaryDate(date, text = "") {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date || "") || date > today()) return;
  if (S.ed && !S.ed.id) leaveEditor();
  const { current, aside } = pickDraft(...drafts(), date);
  if (current) store.set(draftKey(null), current); else store.del(draftKey(null));
  if (aside.length) store.set(asideKey(), aside); else store.del(asideKey());
  seed = current ? null : { date, text };
}
function blank() {
  const { date, text } = seed || { date: today(), text: "" }; seed = null;
  return { id: null, date, title: "", notes: "", body: text, seeded: text, mood: null, tags: "", photoLabel: "", noStyle: false, ai: false, mode: "self", photos: [], removed: [] };
}
function fromEntry(e) {
  return { id: e.id, date: e.date, title: e.title || "", notes: e.notes || "", body: bodyText(e.body), mood: isMood(e.mood) ? e.mood : null, tags: (e.tags || []).join(", "), photoLabel: e.photoLabel || "",
    noStyle: !!e.noStyle, ai: !!e.ai, mode: "self", photos: [], removed: [] };
}
// Whether a kept draft really differs from what the page would open with.
const KEPT = ["body", "title", "notes", "tags", "tagText", "mood", "date", "photoLabel", "noStyle"];
const differs = (d, ed) => KEPT.some((k) => (k === "body" ? bodyText(d.body) !== bodyText(ed.body) : (d[k] || "") !== (ed[k] || "")));

export function renderEditor(id) {
  const host = $("diary"), e = id ? find(id) : null;
  if (id && !e) { host.innerHTML = `<section class="panel"><p>${S.ready ? "This entry isn't here any more." : "Opening…"}</p><a class="btn" href="#diary">← All memories</a></section>`; return; }
  const saved = store.get(draftKey(id), null);
  let restored = false;
  const opening = !S.ed || S.ed.id !== (id || null) || S.ed.person !== pid();
  if (opening) {
    S.ed = { ...(e ? fromEntry(e) : blank()), person: pid(), photosIn: !(e?.photos || []).length };
    if (saved && (e || hasDraft(saved)) && differs(saved, S.ed)) { Object.assign(S.ed, saved, { body: bodyText(saved.body), person: pid(), photos: [], removed: [], photosIn: S.ed.photosIn, dirty: true }); restored = true; }
    if (!S.ed.photosIn) loadOld(e);
  }
  const ed = S.ed, help = ed.mode === "ai";
  host.innerHTML = `<div class="dy-top dy-sticky"><a class="dy-back" href="${id ? `#diary/read/${esc(id)}` : "#diary"}" data-dy="leave"><span aria-hidden="true">←</span> Back</a>
      <button type="button" class="primary" data-dy="save" id="dySave">${id ? "Save changes" : "Save entry"}</button></div>
    <p class="dy-err" id="dyEdMsg" role="alert"></p>
    <section class="dy-editor" aria-label="${id ? "Edit entry" : "New entry"}">
      <label class="dy-datepick"><span id="dyEdDate">${esc(edDay(ed.date))}</span><span class="sr">Change day</span><input type="date" id="dyDate" value="${esc(ed.date)}" max="${today()}"></label>
      ${restored ? `<p class="note">Your unsaved draft is back. <button type="button" class="dy-link" data-dy="fresh">Start fresh instead</button></p>` : ""}
      <input type="text" id="dyTitle" class="dy-bigtitle" maxlength="80" value="${esc(ed.title)}" placeholder="Give this day a title" aria-label="Title, optional" autocomplete="off" enterkeyhint="next">
      <div class="dy-two"><button type="button" data-dy="photo" id="dyAddPhoto">${ico("camera")} Photo</button>
        <button type="button" data-dy="help" id="dyHelp" aria-expanded="${help}" aria-controls="dyNotesBox">${ico("sparkle")} Help me write</button></div>
      <input type="file" id="dyPhotoIn" accept="image/*" multiple hidden>
      <div class="dy-notes" id="dyNotesBox"${help ? "" : " hidden"}>
        <label for="dyNotes">Jot down your day <small>Keywords, half sentences, slang, any language. One thing per line.</small></label>
        <textarea id="dyNotes" rows="4" maxlength="2000" placeholder="went mamak with friends&#10;discussed career&#10;laughed until 2AM">${esc(ed.notes)}</textarea>
        <div class="actions"><button type="button" class="primary" id="dyWrite" data-dy="write">${ico("sparkle")} Suggest a draft</button><button type="button" id="dyStop" data-dy="stop" hidden>Stop</button></div>
        <div id="dyAi" class="dy-ai" aria-live="polite"></div>
        <div id="dyOut"></div>
      </div>
      <textarea id="dyBody" class="dy-page" rows="9" maxlength="20000" aria-label="Your entry" placeholder="Dear diary…">${esc(ed.body)}</textarea>
      <div class="dy-under"><span class="note" id="dyCount"></span><span id="dyUndo"></span></div>
      <div class="dy-edphotos" id="dyEdPhotos"></div>
      <div class="dy-field"><h3>Mood</h3><div class="mfaces dy-faces" role="group" aria-label="Mood, optional">${[1, 2, 3, 4, 5].map((v) =>
        `<button type="button" class="mface" data-mood="${v}" aria-pressed="${ed.mood === v}" aria-label="${MOODS[v].label}">${face(v, 36)}<small aria-hidden="true">${MOODS[v].word}</small></button>`).join("")}</div>
        <p class="note">Optional. Several moods in a day are averaged.</p></div>
      <div class="dy-field dy-tagfield"><h3><label for="dyTags">Tags</label></h3>
        <div class="dy-tagbox" id="dyTagBox"><span class="dy-chips" id="dyChips"></span><input type="text" id="dyTags" maxlength="40" value="${esc(ed.tagText || "")}" placeholder="Add a tag" autocomplete="off" autocapitalize="off" enterkeyhint="done" aria-describedby="dyTagSug"></div>
        <div class="dy-tagsug" id="dyTagSug" aria-live="polite"></div></div>
      <div class="dy-field" id="dyLabelBox" hidden><label for="dyLabel" class="dy-labelfield">Photo label <small>Optional. Goes into the photos' file names, so you can find them by searching OneDrive: zayn growth.</small>
          <input type="text" id="dyLabel" maxlength="${LABEL_MAX}" value="${esc(ed.photoLabel || "")}" placeholder="e.g. zayn growth" autocomplete="off" autocapitalize="off" enterkeyhint="done" aria-describedby="dyLabelSug"></label>
        <div class="dy-tagsug" id="dyLabelSug" aria-live="polite"></div></div>
      <label class="inline dy-nostyle"><input type="checkbox" id="dyNoStyle"${ed.noStyle ? " checked" : ""}> Don't use this entry to learn my writing style</label>
      <div class="dy-edfoot"><span class="note dy-saved" id="dySaved" role="status"></span>
        ${!id ? `<button type="button" class="mini" data-dy="discard">Discard draft</button>` : ""}</div>
    </section>`;
  grow();
  count(); paintPhotos(); paintTags(); paintLabel(); paintAi();
  paintOut();
  if (help) wakeWriter();
  if (opening && !id) { const b = $("dyBody"); b.focus({ preventScroll: true }); b.setSelectionRange(b.value.length, b.value.length); } // ready to type
}
const wakeWriter = () => { if (useCloud()) wakeCloud(); else if (!device) probe(); };
// The page grows with the words, so the whole entry scrolls as one instead of inside a box.
function grow() { const b = $("dyBody"); if (!b) return; b.style.height = "auto"; b.style.height = `${b.scrollHeight + 4}px`; }

// An entry's saved photos. Until they've been read (offline, a failed read) they're kept as they are on saving.
async function loadOld(e) {
  const ph = await loadPhotos(e), ed = S.ed;
  if (!ed || ed.id !== e.id || ed.photosIn) return;
  if (!ph.length) { ed.photosFailed = true; paintPhotos(); return; }
  ed.photosIn = true; ed.photos = [...ph.map((p) => ({ ...p, old: true })), ...ed.photos]; paintPhotos();
}

// ---------- the writer's suggestion: shown on its own, and only put on the page when they say so ----------
export function paintOut() {
  const host = $("dyOut"), ed = S.ed; if (!host || !ed) return;
  const text = aiState.busy ? aiState.live || "" : ed.out || "", has = !!words(ed.body);
  host.innerHTML = text ? `<div class="dy-out" role="group" aria-label="Suggested draft"><p class="dy-eyebrow">${aiState.busy ? "Writing…" : "Suggested draft"}</p>
    <div class="dy-text">${text.split(/\n\s*\n/).map((p) => `<p>${esc(p)}</p>`).join("")}</div>
    ${aiState.busy ? "" : `<div class="actions"><button type="button" class="primary" data-dy="outadd">${has ? "Add below my words" : "Add to entry"}</button>${has ? `<button type="button" data-dy="outswap">Replace my words</button>` : ""}<button type="button" data-dy="outdrop">No thanks</button></div>`}</div>` : "";
}
function useOut(replace) {
  const ed = S.ed; if (!ed?.out) return;
  const before = ed.body;
  ed.body = replace || !words(before) ? ed.out : `${before.trimEnd()}\n\n${ed.out}`;
  ed.wasAi = ed.ai; ed.ai = true; ed.out = "";
  $("dyBody").value = ed.body; grow(); count(); offerUndo(before); paintOut(); saveDraft(); $("dyBody").focus();
}

export function count() {
  const n = words(bodyText(S.ed.body)), el = $("dyCount");
  if (el) el.textContent = `${n} ${n === 1 ? "word" : "words"}`;
}

// "Undo" under the page after the suggestion was put on it.
function offerUndo(before) {
  const el = $("dyUndo"); if (!el) return;
  el.innerHTML = `<button type="button" class="dy-link" data-dy="undo">Undo, back to what I had</button>`;
  el.dataset.before = before;
}

// ---------- tags: chips + suggestions from tags already used ----------
// ed.tags = the chosen tags (comma text, as drafts always kept it); ed.tagText = what's being typed.
const chosenTags = () => parseTags(S.ed.tags);
function addTag(raw) {
  const have = chosenTags(), stats = tagStats(mine());
  const add = parseTags(raw, stats.map((s) => s.tag)).filter((t) => !have.some((h) => tagKey(h) === tagKey(t)));
  const room = MAX_TAGS - have.length;
  S.ed.tags = [...have, ...add.slice(0, Math.max(0, room))].join(", ");
  if (add.length > room) edMsg(`Up to ${MAX_TAGS} tags on one entry.`);
}
function paintTags() {
  const box = $("dyChips"), sug = $("dyTagSug"); if (!box || !S.ed) return;
  const have = chosenTags(), stats = tagStats(mine()), text = (S.ed.tagText || "").trim();
  box.innerHTML = have.map((t, i) => `<span class="dy-chip">#${esc(t)}<button type="button" data-dy="untag" data-i="${i}" aria-label="Remove tag ${esc(t)}">✕</button></span>`).join("");
  if (have.length >= MAX_TAGS) { sug.innerHTML = `<p class="note">That's ${MAX_TAGS} tags, the most for one entry.</p>`; return; }
  const { same, close, list } = tagMatches(text, stats, have, text ? 5 : 8);
  const btn = (s, cls = "") => `<button type="button" class="dy-sugtag${cls}" data-dy="addtag" data-tag="${esc(s.tag)}">#${esc(s.tag)}<small>${s.n}</small></button>`;
  let html = "";
  if (text && same) html = `<p class="dy-sughead">${same.tag === text.toLowerCase().replace(/^#+/, "").replace(/\s+/g, " ") ? "You've used this before:" : "Same as a tag you have:"}</p><div class="dy-sugrow">${btn(same, " same")}</div>`;
  else if (text) {
    const add = `<button type="button" class="dy-sugtag new" data-dy="addtag" data-tag="${esc(text)}">+ New tag #${esc(parseTags(text)[0] || text)}</button>`;
    html = close.length
      ? `<p class="dy-sughead">Did you mean…</p><div class="dy-sugrow">${close.map((s) => btn(s, " same")).join("")}</div><p class="dy-sughead">No, it's new:</p><div class="dy-sugrow">${add}</div>`
      : `<div class="dy-sugrow">${add}</div>`;
  }
  if (list.length) html += `<p class="dy-sughead">${text ? "Or one of yours:" : "Your tags:"}</p><div class="dy-sugrow">${list.map((s) => btn(s)).join("")}</div>`;
  sug.innerHTML = html;
}

// ---------- the photo label: one per entry, only for the photo file names (logic/photos.js) ----------
let labelOpen = false; // suggestions show while the box is in use
function paintLabel() {
  const sug = $("dyLabelSug"); if (!sug || !S.ed) return;
  const text = S.ed.photoLabel || "", stats = labelStats(mine());
  const list = labelOpen ? labelMatches(text, stats, text.trim() ? 5 : 6) : [];
  const same = text.trim() && stats.find((s) => s.label !== text && pickLabel(text, stats) === s.label);
  const btn = (s) => `<button type="button" class="dy-sugtag" data-dy="uselabel" data-label="${esc(s.label)}">${esc(s.label)}<small>${s.n}</small></button>`;
  const clean = cleanLabel(text), note = text.trim() && clean !== text.trim().replace(/\s+/g, " ") ? `<p class="note">Saved as "${esc(clean)}": only letters, numbers, spaces and dashes go in a file name.</p>` : "";
  sug.innerHTML = (same ? `<p class="dy-sughead">Same as one you've used:</p><div class="dy-sugrow">${btn(same)}</div>` : "")
    + (list.length && !same ? `<p class="dy-sughead">${text.trim() ? "Labels you've used:" : "Your labels:"}</p><div class="dy-sugrow">${list.map(btn).join("")}</div>` : "") + note;
}

// ---------- photos ----------
function paintPhotos() {
  const host = $("dyEdPhotos"), ed = S.ed; if (!host || !ed) return;
  host.innerHTML = ed.photos.map((p, i) => `<span class="dy-thumb">${p.old ? photoBox(p, "thumb", "is-thumb") : `<img src="${esc(p.url)}" alt="Photo ${i + 1}">`}<button type="button" class="mini" data-dy="unphoto" data-i="${i}" aria-label="Remove photo ${i + 1}">Remove</button></span>`).join("")
    + (ed.photosIn ? "" : `<p class="note">${ed.photosFailed ? "This entry's photos couldn't be opened just now. They stay on it." : "Opening this entry's photos…"}</p>`)
    + (ed.photos.length >= MAX_PHOTOS ? `<p class="note">${MAX_PHOTOS} photos is the most for one entry.</p>` : "");
  $("dyAddPhoto").disabled = ed.photos.length >= MAX_PHOTOS || !ed.photosIn;
  $("dyLabelBox").hidden = !ed.photos.length && !ed.photoLabel;
  fillPhotos(host);
}
// Photos are shrunk on the phone (photos.js): with OneDrive the bytes go there after the entry saves; otherwise (the
// demo, OneDrive not set up) a smaller JPEG goes in the database as before.
const readPhoto = preparePhoto;

// ---------- drafts and saving ----------
const draftOf = ({ photos, removed, person: who, photosIn, photosFailed, dirty, ...rest }) => rest;
const newPhotos = (ed) => ed.photos.some((p) => !p.old);
export function saveDraft() {
  if (S.ed) S.ed.dirty = true;
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => {
    if (!S.ed) return;
    store.set(draftKey(S.ed.id, S.ed.person), draftOf(S.ed));
    const el = $("dySaved"); if (el) el.textContent = `Draft kept on this device${newPhotos(S.ed) ? ". New photos are kept only until you leave this page" : ""}.`;
  }, 600);
}
// Leaving the editor keeps the draft (its writer's); Journal then offers "Continue your draft".
export function leaveEditor() {
  const ed = S.ed; if (!ed) return;
  clearTimeout(saveTimer);
  const untouched = !ed.dirty || (!ed.id && (!hasDraft(ed) || (ed.seeded && ed.body === ed.seeded && !hasDraft({ ...ed, body: "" }))));
  if (!untouched) store.set(draftKey(ed.id, ed.person), draftOf(ed));
  S.ed = null; aiState.flags = [];
}
function edMsg(t) { const el = $("dyEdMsg"); if (el) el.textContent = t; }

let saving = false;
async function saveEntry() {
  if (saving || !S.ed) return; // a double tap saves once
  const ed = S.ed, body = ed.body.trim();
  if (words(bodyText(body)) < 1) { edMsg("Write a little first, even one line."); $("dyBody").focus(); return; }
  if (!ed.date || ed.date > today()) { edMsg("Pick a day that isn't in the future."); return; }
  if (!canEdit(ed.person)) return;
  saving = true; $("dySave").disabled = true; edMsg("");
  try { await writeEntry(ed, body); }
  catch (_) { edMsg("Not saved. Your words and photos are still here: try Save again."); $("dyEdMsg")?.scrollIntoView({ block: "center" }); }
  finally { saving = false; const b = $("dySave"); if (b) b.disabled = false; }
}
async function writeEntry(ed, body) {
  // The ids are made once per page, so trying again after a failed save writes the same docs, never a second entry.
  const old = ed.id ? find(ed.id) : null, ref = ed.id ? doc(S.diaryCol, ed.id) : ed.newId ? doc(S.diaryCol, ed.newId) : doc(S.diaryCol), now = Date.now();
  if (!ed.id) ed.newId = ref.id;
  const batch = writeBatch(S.db);
  const kept = ed.photosIn ? [] : [...(old?.photos || [])], fresh = [];
  for (const p of ed.photos) {
    if (p.old) { kept.push(p.id); continue; }
    const pref = p.newId ? doc(S.photosCol, p.newId) : doc(S.photosCol); p.newId = pref.id;
    batch.set(pref, p.big ? pendingDoc(ref.id, p, now) : { entry: ref.id, person: pid(), data: p.data, w: p.w, h: p.h, created: now });
    kept.push(pref.id);
    if (p.big) fresh.push({ id: pref.id, p });
  }
  const cover = ed.photosIn ? await coverOf(ed.photos[0], kept[0], old) : Object.fromEntries(["cover", "coverPhoto", "coverItem", "coverBlur"].filter((k) => old?.[k]).map((k) => [k, old[k]]));
  const entry = {
    person: pid(), date: ed.date, body, tags: parseTags(`${ed.tags},${ed.tagText || ""}`, tagStats(mine()).map((s) => s.tag)), fav: !!old?.fav,
    created: old?.created || now, updated: now,
  };
  if (ed.title.trim()) entry.title = ed.title.trim();
  const label = pickLabel(ed.photoLabel, labelStats(mine()));
  if (label) entry.photoLabel = label;
  if (isMood(ed.mood)) entry.mood = ed.mood;
  if (ed.ai) { entry.ai = true; if (ed.notes.trim()) entry.notes = ed.notes.trim(); }
  if (ed.noStyle) entry.noStyle = true;
  if (old?.hideHol?.length) entry.hideHol = old.hideHol; // holiday tags taken off in the reading view stay off
  if (kept.length) { entry.photos = kept; Object.assign(entry, cover); }
  batch.set(ref, entry);
  const gone = [...ed.removed];
  await S.commit(() => batch.commit(), old ? "Changes saved." : "Saved to your diary.");
  if (gone.length) {
    S.commit(() => Promise.all(gone.map((g) => deleteDoc(doc(S.photosCol, g.id))))).catch(() => {});
    dropItems(gone.filter((g) => g.item).map((g) => g.item)); // and their OneDrive files (or later, once connected)
  }
  // A changed label or day renames the photos already in OneDrive (pending ones take it when they go up).
  if (old && ((old.photoLabel || "") !== label || old.date !== ed.date)) relabel(ref.id, ed.photos.filter((p) => p.old && isOneDrive(p)).map((p) => p.id));
  sendNew(fresh, ref.id, ed.date, label); // the new photos go up to OneDrive (or wait on this phone) without holding up the page
  photoCache.delete(ref.id);
  clearTimeout(saveTimer);
  store.del(draftKey(ed.id, ed.person));
  if (S.ed !== ed) return; // they moved on while it was saving
  S.ed = null;
  const to = `#diary/read/${ref.id}`;
  if (cameFrom() === to) goBack(to); else swapTo(to); // Back from the entry never returns to an empty page
}

// The entry's cover fields, from its first photo: a OneDrive photo gives its id, link and blur; an older inline one
// keeps (or makes) the small inline thumbnail.
async function coverOf(p, id, old) {
  if (!p) return {};
  if (p.big) return { coverPhoto: id, ...(p.blur ? { coverBlur: p.blur } : {}) };
  if (p.thumbData) return { cover: p.thumbData };
  if (isOneDrive(p) || p.pending) return { coverPhoto: id, ...(p.item ? { coverItem: p.item } : {}), ...(p.blur ? { coverBlur: p.blur } : {}) };
  if (isInline(p)) return { cover: old?.photos?.[0] === id && old?.cover ? old.cover : await thumbDataOf(p.data).catch(() => old?.cover) };
  return {};
}

// ---------- events (dispatched from diaryui.js) ----------
export function click(ev) {
  const ed = S.ed, host = $("diary");
  const moodBtn = ev.target.closest("[data-mood]");
  if (moodBtn && ed) {
    const v = +moodBtn.dataset.mood; ed.mood = ed.mood === v ? null : v;
    host.querySelectorAll("[data-mood]").forEach((b) => b.setAttribute("aria-pressed", +b.dataset.mood === ed.mood));
    saveDraft(); return true;
  }
  if (ev.target.id === "dyTagBox" || ev.target.id === "dyChips") { $("dyTags").focus(); return true; }
  if (ev.target.id === "dyLabel" && !labelOpen) { labelOpen = true; paintLabel(); return false; }
  return false;
}

export const actions = {
  leave(b, ev) { ev.preventDefault(); goBack(b.getAttribute("href")); },
  help(b) {
    const ed = S.ed, on = ed.mode !== "ai"; ed.mode = on ? "ai" : "self";
    b.setAttribute("aria-expanded", on); $("dyNotesBox").hidden = !on; if (ed.dirty) saveDraft();
    if (on) { wakeWriter(); $("dyNotes").focus(); }
  },
  outadd() { useOut(false); },
  outswap() { useOut(true); },
  outdrop() { S.ed.out = ""; aiState.flags = []; aiState.lost = []; paintOut(); paintAi(); saveDraft(); $("dyNotes").focus(); },
  undo() { const el = $("dyUndo"), ed = S.ed; ed.body = el.dataset.before || ""; ed.ai = !!ed.wasAi; aiState.flags = []; aiState.lost = []; $("dyBody").value = ed.body; el.innerHTML = ""; grow(); count(); saveDraft(); paintAi(); paintOut(); $("dyBody").focus(); },
  addtag(b) { const typed = !!(S.ed.tagText || "").trim(); addTag(b.dataset.tag); S.ed.tagText = ""; $("dyTags").value = ""; paintTags(); saveDraft(); if (typed) $("dyTags").focus(); },
  untag(b) { const have = chosenTags(); have.splice(+b.dataset.i, 1); S.ed.tags = have.join(", "); paintTags(); saveDraft(); },
  photo() { $("dyPhotoIn").click(); },
  uselabel(b) { S.ed.photoLabel = b.dataset.label; const el = $("dyLabel"); el.value = S.ed.photoLabel; labelOpen = false; paintLabel(); saveDraft(); el.focus(); },
  async unphoto(b) {
    const i = +b.dataset.i, ph = S.ed?.photos[i]; if (!ph) return;
    const ok = await confirmDelete({ title: `Remove photo ${i + 1}?`, yes: "Remove photo", note: ph.old ? "It goes when you save the entry. Cancel the edit to keep it." : "To get it back you'd add it again.",
      body: ph.url || isInline(ph) ? `<p><img src="${esc(ph.url || ph.data)}" alt="" style="max-width:120px;max-height:120px;border-radius:10px"></p>` : "" });
    if (!ok || S.ed?.photos[i] !== ph) return;
    S.ed.photos.splice(i, 1); if (ph.old) S.ed.removed.push({ id: ph.id, item: isOneDrive(ph) ? ph.item : null }); paintPhotos(); saveDraft();
  },
  save() { saveEntry(); },
  async discard() {
    const ok = await confirmDelete({ title: "Throw this draft away?", yes: "Discard draft", body: "<p>What you've written here, and any photos added to it, are gone.</p>" });
    if (ok) { store.del(draftKey(null)); S.ed = null; aiState.flags = []; S.painted = ""; goBack("#diary"); }
  },
  async fresh() {
    const ok = await confirmDelete({ title: "Start fresh?", yes: "Throw draft away",
      body: `<p>The unsaved changes kept on this phone are thrown away, and you start from ${S.ed?.id ? "the saved entry" : "an empty page"}.</p>` });
    if (!ok) return;
    store.del(draftKey(S.ed?.id)); S.ed = null; aiState.flags = []; S.painted = ""; render();
  },
};

export function input(t) {
  const ed = S.ed; if (!ed) return;
  if (t.id === "dyNotes") { ed.notes = t.value; if (aiState.msg) { aiState.msg = ""; paintAi(); } }
  if (t.id === "dyBody") { ed.body = t.value; grow(); count(); if ($("dyEdMsg").textContent) edMsg(""); }
  if (t.id === "dyTitle") ed.title = t.value;
  if (t.id === "dyLabel") { ed.photoLabel = t.value; labelOpen = true; paintLabel(); }
  if (t.id === "dyTags") {
    // A comma or # ends a tag (spaces don't: "part time" stays one tag).
    const parts = t.value.split(/[,;#\n]/);
    if (parts.length > 1) { addTag(parts.slice(0, -1).join(",")); t.value = parts[parts.length - 1].trimStart(); }
    ed.tagText = t.value; paintTags();
  }
  if (["dyNotes", "dyBody", "dyTitle", "dyTags", "dyLabel"].includes(t.id)) saveDraft();
}

export function keydown(ev) {
  const t = ev.target, ed = S.ed;
  if (t.id === "dyTitle" && ev.key === "Enter" && !ev.isComposing) { ev.preventDefault(); $("dyBody").focus(); return; }
  if (t.id === "dyLabel" && ev.key === "Enter" && !ev.isComposing) { ev.preventDefault(); labelOpen = false; paintLabel(); t.blur(); return; }
  if (t.id !== "dyTags" || !ed) return;
  if (ev.key === "Enter" && !ev.isComposing) { ev.preventDefault(); if (t.value.trim()) { addTag(t.value); t.value = ""; ed.tagText = ""; paintTags(); saveDraft(); } }
  if (ev.key === "Backspace" && !t.value) { const have = chosenTags(); if (have.length) { have.pop(); ed.tags = have.join(", "); paintTags(); saveDraft(); } }
}

export async function change(t) {
  const ed = S.ed; if (!ed) return;
  if (t.id === "dyDate") {
    ed.date = t.value && t.value <= today() ? t.value : today(); t.value = ed.date;
    $("dyEdDate").textContent = edDay(ed.date); saveDraft();
  }
  if (t.id === "dyNoStyle") { ed.noStyle = t.checked; saveDraft(); }
  if (t.id === "dyPhotoIn") {
    const files = [...t.files].slice(0, MAX_PHOTOS - ed.photos.length); t.value = "";
    for (const f of files) {
      try { ed.photos.push(await readPhoto(f)); } catch (_) { edMsg("One photo couldn't be added. Try a different picture."); }
      paintPhotos();
    }
    saveDraft();
    $("dyEdPhotos").scrollIntoView({ block: "nearest" });
  }
}
