// Change a logged meal in place (decision 03): the meal and its grams, on the same record (same id, `at`, set and
// name), from Meals' "Logged today" and from Day Review. Meals stays the only writer of meals. The rules are pure in
// logic/daily.js (editRows, mealPatch); here it's drawn, checked again against the saved copy and saved in a
// transaction, so an edit from an older copy never overwrites a newer one and a deleted meal is never brought back.
// Pregnancy-menu dishes keep their own Add grams flow in mealsui.js.
import { doc, runTransaction } from "../../core/fs.js";
import { confirmDelete } from "../../core/confirm.js";
import { toast } from "../../core/toast.js";
import { backAction } from "../../core/returnto.js";
import { selfId, canEdit } from "../../core/owner.js";
import { esc } from "../../core/util.js";
import { SLOTS, portion, total } from "../../logic/meals.js";
import { editRows, mealPatch, revisionOf, G_MAX } from "../../logic/daily.js";

let db, mealsCol, foods = () => [], meals = () => [];
const subs = new Set(), changed = () => subs.forEach((fn) => fn());
let E = null; // { id, base, slot, rows, accept, msg, busy, host, conflict: null | "changed" | "gone" }

export function initMealEdit(o) { ({ db, mealsCol, foods, meals } = o); }
/** Meals' day list and Day Review redraw when the editor opens, changes shape or closes. */
export const onEditChange = (fn) => { subs.add(fn); return () => subs.delete(fn); };
/** Can this row be changed here? The person's own ordinary meal (a pregnancy dish without grams uses Add grams). */
export const canEditMeal = (m) => !!m && !!selfId() && m.person === selfId() && canEdit(m.person) && !(m.pregnancyDish && !m.items?.length) && !!m.items?.length;
export const editingId = (host) => (E && (!host || E.host === host) ? E.id : null);
export const editBusy = () => !!E;
export function resetEdit() { E = null; }

export function startEdit(id, host) {
  const m = meals().find((x) => x.id === id);
  if (!canEditMeal(m)) return false;
  if (E && E.id !== id && dirty()) { toast("Finish or cancel the meal you're changing first.", { kind: "error" }); return false; }
  E = { id, base: revisionOf(m), slot: m.slot, rows: editRows(m, foods()), accept: false, msg: "", busy: false, host, conflict: null };
  changed();
  requestAnimationFrame(() => document.querySelector(`[data-medit="${CSS.escape(id)}"] input`)?.focus());
  return true;
}
const dirty = () => {
  const m = E && meals().find((x) => x.id === E.id);
  return !!E && !!m && (E.slot !== m.slot || E.rows.some((r) => r.removed || Math.round(Number(r.g)) !== r.was));
};
function close(focusId) {
  const id = E?.id; E = null; changed();
  requestAnimationFrame(() => document.querySelector(`[data-me-open="${CSS.escape(focusId || id || "")}"]`)?.focus());
}

/** Snapshots arrived: an edit opened on an older copy now says so (the draft stays until they choose). */
export function checkEdit() {
  if (!E || E.busy) return;
  const m = meals().find((x) => x.id === E.id);
  const c = !m ? "gone" : revisionOf(m) !== E.base ? "changed" : null;
  if (c !== E.conflict) { E.conflict = c; setTimeout(changed, 0); return true; } // after the caller's own redraw
  return false;
}

const line = (items) => (items || []).map((x) => `${x.name} ${x.g} g`).join(" · ");
const liveTotal = () => total(E.rows.filter((r) => !r.removed).map((r) => (r.gone || Math.round(Number(r.g)) === r.was
  ? meals().find((m) => m.id === E.id)?.items?.[r.i] || {} : portion(r.per100, Number(r.g) || 0)))).kcal;

/** The editor, drawn in place of the meal's row. */
export function editHtml() {
  if (!E) return "";
  const m = meals().find((x) => x.id === E.id);
  const drift = E.rows.some((r) => r.drift && !r.removed && Math.round(Number(r.g)) !== r.was);
  const lock = E.busy ? " disabled" : "";
  return `<div class="medit" data-medit="${esc(E.id)}" data-form="meal-edit" data-dirty role="group" aria-label="Change ${esc(m?.name || "this meal")}">
    <p class="medit-h"><b>${esc(m?.name || "This meal")}</b><small>Change the meal or the grams. Saved on the same meal.</small></p>
    ${E.conflict === "gone" ? `<p class="medit-warn" role="alert">This meal was deleted on another phone, so there's nothing to change.</p>
      <div class="actions"><button type="button" data-me="close">Close</button></div></div>` : `
    ${E.conflict === "changed" ? `<div class="medit-warn" role="alert"><p>This meal changed on another phone. Saved now: ${esc(line(m?.items))} (${total(m?.items || []).kcal} kcal).</p>
      <div class="btns"><button type="button" data-me="theirs">Start again from the saved one</button><button type="button" data-me="cancel">Cancel</button></div></div>` : ""}
    <div class="chips" role="group" aria-label="Which meal">${Object.entries(SLOTS).map(([k, v]) => `<button type="button" class="chip" data-me-slot="${k}" aria-pressed="${k === E.slot}"${lock}>${v}</button>`).join("")}</div>
    ${E.rows.map((r, n) => `<div class="prow${r.removed ? " is-off" : ""}">
      <div class="pname">${esc(r.name)}<small>${r.removed ? "Comes off when you save" : r.gone ? `${r.was} g · no longer in your foods, kept as it was` : r.drift ? "This food's numbers changed since" : `logged ${r.was} g`}</small></div>
      ${r.removed ? `<span></span><span></span><button type="button" class="mini" data-me="undrop" data-n="${n}"${lock}>Put back</button>`
        : r.gone ? `<span></span><b class="pk">${meals().find((x) => x.id === E.id)?.items?.[r.i]?.kcal ?? ""}</b><button type="button" class="mini" data-me="drop" data-n="${n}" aria-label="Take ${esc(r.name)} off"${lock}>✕</button>`
        : `<div class="grams"><input type="number" inputmode="numeric" min="0" max="${G_MAX}" value="${esc(r.g)}" data-me-g="${n}" aria-label="${esc(r.name)}, grams"${lock}><span>g</span></div>
      <b class="pk" data-me-k="${n}">${portion(r.per100, Number(r.g) || 0).kcal}</b>
      <button type="button" class="mini" data-me="drop" data-n="${n}" aria-label="Take ${esc(r.name)} off"${lock}>✕</button>`}
    </div>`).join("")}
    <p class="medit-tot"><b data-me-tot>${liveTotal()}</b> kcal <small>was ${total(m?.items || []).kcal}</small></p>
    ${drift ? `<label class="sk-check"><input type="checkbox" data-me-accept${E.accept ? " checked" : ""}${lock}> Use the food's new numbers for what I changed</label>` : ""}
    <p class="note" role="status" data-me-msg>${esc(E.msg)}</p>
    <div class="actions"><button type="button" class="primary" data-me="save"${lock}>${E.busy ? "Saving…" : "Save changes"}</button><button type="button" data-me="cancel"${lock}>Cancel</button></div>
  </div>`}`;
}

/** Click inside a host (Meals' day list, Day Review). Returns true when it was the editor's. */
export function editClick(ev) {
  const open = ev.target.closest("[data-me-open]");
  if (open) { startEdit(open.dataset.meOpen, open.dataset.host || "day"); return true; }
  if (!E || !ev.target.closest("[data-medit]")) return false;
  const b = ev.target.closest("button"); if (!b || E.busy) return true;
  if (b.dataset.meSlot) { E.slot = b.dataset.meSlot; E.msg = ""; changed(); return true; }
  const act = b.dataset.me, n = Number(b.dataset.n);
  if (act === "drop") { E.rows[n].removed = true; changed(); }
  if (act === "undrop") { E.rows[n].removed = false; changed(); }
  if (act === "cancel" || act === "close") close();
  if (act === "theirs") { const id = E.id, host = E.host; E = null; startEdit(id, host); }
  if (act === "save") save();
  return true;
}
export function editInput(ev) {
  if (!E || !ev.target.closest("[data-medit]")) return false;
  if (ev.target.dataset.meG !== undefined) {
    const n = Number(ev.target.dataset.meG), r = E.rows[n];
    r.g = ev.target.value === "" ? "" : Number(ev.target.value);
    const k = document.querySelector(`[data-me-k="${n}"]`); if (k) k.textContent = portion(r.per100, Number(r.g) || 0).kcal;
    const t = document.querySelector("[data-me-tot]"); if (t) t.textContent = liveTotal();
    if (E.msg) { E.msg = ""; const el = document.querySelector("[data-me-msg]"); if (el) el.textContent = ""; }
  }
  if (ev.target.matches("[data-me-accept]")) E.accept = ev.target.checked;
  return true;
}
export function editKey(ev) {
  if (!E || ev.key !== "Escape" || !ev.target.closest?.("[data-medit]") || E.busy) return false;
  ev.preventDefault(); ev.stopPropagation(); close(); return true;
}

async function save() {
  const m = meals().find((x) => x.id === E.id);
  if (!m) { E.conflict = "gone"; changed(); return; }
  if (revisionOf(m) !== E.base) { E.conflict = "changed"; changed(); return; }
  const out = mealPatch(m, { slot: E.slot, rows: E.rows, accept: E.accept, now: Date.now() });
  const say = (t) => { E.msg = t; changed(); };
  if (out.error) return say(out.error);
  if (out.nothing) { close(); toast("Nothing changed."); return; }
  if (out.removed.length) {
    const ok = await confirmDelete({ title: `Take ${out.removed.join(" and ")} off ${m.name}?`, yes: "Take it off",
      body: `<p>${esc(out.removed.join(", "))} comes off this meal. The meal stays, now ${out.kcal} kcal.</p>` });
    if (!ok || !E) return;
  }
  if (!navigator.onLine) return say("Changing a meal needs a connection, so nothing changed yet. Your changes are still here.");
  const draft = E, ref = doc(mealsCol, draft.id), self = selfId(), base = draft.base;
  draft.busy = true; draft.msg = ""; changed();
  let res;
  try {
    res = await runTransaction(db, async (tx) => {
      const s = await tx.get(ref);
      if (!s.exists()) return "gone";
      const d = s.data();
      if (d.person !== self || d.date !== m.date) return "notyours";
      if (revisionOf(d) !== base) return "changed";
      tx.update(ref, out.patch); // only what changed, plus updated
      return "ok";
    });
  } catch (e) {
    console.error("Meal edit failed", e);
    res = e?.code === "permission-denied" ? "refused" : "failed";
  }
  if (E !== draft) return; // signed out or closed meanwhile
  draft.busy = false;
  if (res === "ok") {
    const back = backAction();
    E = null; changed();
    toast(`Saved: ${m.name}, ${out.kcal} kcal.`, back ? { action: back } : undefined);
    requestAnimationFrame(() => document.querySelector(`[data-me-open="${CSS.escape(draft.id)}"]`)?.closest("[data-mrow]")?.classList.add("lflash"));
    return;
  }
  if (res === "gone" || res === "changed") { draft.conflict = res; changed(); return; }
  say(res === "notyours" ? "Only the person who logged a meal can change it." : res === "refused" ? "That wasn't allowed, so nothing changed. Reload the app and try again."
    : "That didn't save. Your changes are still here: try again.");
}
