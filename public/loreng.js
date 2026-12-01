import { initializeApp } from "https://www.gstatic.com/firebasejs/10.14.1/firebase-app.js";
import { getAuth, connectAuthEmulator, onAuthStateChanged, signInWithEmailAndPassword, signOut } from "https://www.gstatic.com/firebasejs/10.14.1/firebase-auth.js";
import { initCrochet, refreshCrochet } from "./features/crochet/crochetui.js";
import { DESIGNS, drawing, family } from "./features/crochet/designs.js";
import { yarnVars } from "./features/crochet/draw.js";
import { initTheme } from "./shell/theme.js";
import { initPassFields } from "./core/passfield.js";
import { signInError } from "./logic/account.js";
import { $ } from "./core/util.js";

initTheme();
initPassFields();
const tints = ["var(--sage)", "var(--butter)"];
$("guestDolls").innerHTML = family(DESIGNS.find((d) => d.id === "loreng-soldier"))
  .map((d, i) => `<span style="--t:${tints[i % 2]};--r:${i % 2 ? 4 : -4}deg;animation-delay:${i * .1}s;${yarnVars(d)}">${drawing(d, "finished", { plain: true })}</span>`).join("");
const show = (id) => ["guestLoading", "guestGate", "app"].forEach((v) => { $(v).hidden = v !== id; });

const local = ["localhost", "127.0.0.1"].includes(location.hostname);
const config = local ? { apiKey: "demo-key", projectId: "demo-journal" }
  : await fetch("/__/firebase/init.json").then(response => response.json());
const auth = getAuth(initializeApp(config, "loreng-guest"));
if (local) connectAuthEmulator(auth, "http://127.0.0.1:9099", { disableWarnings: true });
let opened = false;

onAuthStateChanged(auth, async user => {
  if (!user) {
    if (opened) location.reload();
    else show("guestGate");
    return;
  }
  try {
    // Reload checks deleted and disabled users even when the browser has a cached token.
    await user.reload();
    if (user.uid !== "KMT335NJ5NTtKhYG87rFJxvcOwp1") throw new Error();
    if (auth.currentUser !== user || opened) return;
    const key = "loreng-progress-" + user.uid;
    const prefs = {
      get: () => JSON.parse(localStorage.getItem(key) || "{}"),
      changed() {},
      async save(work) { localStorage.setItem(key, JSON.stringify(work)); }
    };
    initCrochet({ guestPrefs: prefs });
    opened = true;
    show("app");
    refreshCrochet();
  } catch {
    $("guestMsg").textContent = "Guest access isn't available right now.";
    await signOut(auth);
  }
});
$("guestLogin").onsubmit = async event => {
  event.preventDefault();
  const go = $("guestIn");
  $("guestMsg").textContent = "";
  go.disabled = true;
  go.textContent = "Signing in…";
  try {
    await signInWithEmailAndPassword(auth, "loreng@journal.invalid", $("password").value);
    $("password").value = "";
  } catch (e) {
    $("guestMsg").textContent = signInError(e.code);
    $("password").select();
  } finally { go.disabled = false; go.textContent = "Sign in"; }
};
$("guestOut").onclick = () => signOut(auth);
