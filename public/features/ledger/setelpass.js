// Ledger: the Setel zip password, kept on this phone only (decided 15 Dec 2026), for whoever is signed in,
// so the Setel import opens the zip without asking each time. Never written to Firestore or a backup:
// both people can read the whole journal, and the password is often made from an IC number.
// In the demo localStorage is swapped for sessionStorage (index.html), so it dies with the tab.
//
// The storage part takes a `store` (localStorage by default) so tests can pass a stand-in.
// passHtml() / onPassClick() draw and wire the small "Setel zip password" block inside the import panel.
import { esc } from "../../core/util.js";
import { confirmDelete } from "../../core/confirm.js";
import { ico } from "../../core/icons.js";

const KEY = "journal-setel-pw-";
const local = () => { try { return globalThis.localStorage ?? null; } catch (_) { return null; } };

export function savedPass(person, store = local()) {
  try { return (person && store?.getItem(KEY + person)) || ""; } catch (_) { return ""; }
}

// Saves the password as typed (spaces kept: they can be part of it). Empty -> false, nothing saved.
export function savePass(person, password, store = local()) {
  if (!person || !password) return false;
  try { store.setItem(KEY + person, String(password)); return true; } catch (_) { return false; }
}

export function forgetPass(person, store = local()) {
  try { store?.removeItem(KEY + person); } catch (_) {}
}

// ---------- the block in the import panel ----------

// editing: the Change / Save form is open (the caller keeps this in memory).
export function passHtml(person, { editing = false, msg = "" } = {}) {
  const has = !!savedPass(person);
  if (editing) {
    return `<form class="lpw spw" data-sp-form>
      <label for="spPw">Setel zip password</label>
      <div class="pwbox"><input type="password" id="spPw" autocomplete="off" autocapitalize="none" spellcheck="false" enterkeyhint="done">
        <button type="button" data-sp="eye" aria-label="Show password" aria-pressed="false">${ico("eye")}</button></div>
      <p class="note">Kept on this phone only, for you. It's never saved to the journal or a backup.</p>
      <div class="actions"><button type="submit" class="primary">Save</button><button type="button" data-sp="cancel">Cancel</button></div>
      <p class="msg" aria-live="polite">${esc(msg)}</p>
    </form>`;
  }
  return `<div class="spw" data-sp-box>
    <p><strong>Setel zip password</strong> · ${has ? "saved on this phone" : "not saved"}</p>
    <div class="actions">
      <button type="button" class="mini" data-sp="change">${has ? "Change" : "Save one"}</button>
      ${has ? `<button type="button" class="mini danger" data-sp="remove">Remove</button>` : ""}
    </div>
  </div>`;
}

// Handles a click or submit inside the block. Returns what changed so the caller redraws:
// "edit" (open the form), "close" (form shut, nothing saved), "saved", "removed", or null (not ours / kept).
export async function onPassClick(ev, person) {
  if (ev.type === "submit") {
    const form = ev.target.closest("[data-sp-form]");
    if (!form) return null;
    ev.preventDefault();
    const input = form.querySelector("#spPw");
    input.type = "password";
    if (!input.value) { form.querySelector(".msg").textContent = "Type the password first."; input.focus(); return null; }
    if (savePass(person, input.value)) return "saved";
    form.querySelector(".msg").textContent = "This phone wouldn't keep it. Type it each time instead.";
    return null;
  }
  const b = ev.target.closest("[data-sp]");
  if (!b) return null;
  const act = b.dataset.sp;
  if (act === "eye") {
    const input = b.parentElement.querySelector("input");
    const on = input.type === "password";
    input.type = on ? "text" : "password";
    b.setAttribute("aria-pressed", on);
    b.setAttribute("aria-label", on ? "Hide password" : "Show password");
    return null;
  }
  if (act === "change") return "edit";
  if (act === "cancel") return "close";
  if (act === "remove") {
    const yes = await confirmDelete({
      title: "Remove the saved Setel password?",
      body: "<p>The next Setel zip will ask for it again.</p>",
      yes: "Remove",
      note: "You can save it again any time.",
    });
    if (!yes) return null;
    forgetPass(person);
    return "removed";
  }
  return null;
}
