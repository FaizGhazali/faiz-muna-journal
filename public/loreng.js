import { initializeApp } from "https://www.gstatic.com/firebasejs/10.14.1/firebase-app.js";
import { getAuth, connectAuthEmulator, onAuthStateChanged, signInWithEmailAndPassword, signOut } from "https://www.gstatic.com/firebasejs/10.14.1/firebase-auth.js";
import { initCrochet, refreshCrochet } from "./features/crochet/crochetui.js";
import { $ } from "./core/util.js";

const local = ["localhost", "127.0.0.1"].includes(location.hostname);
const config = local ? { apiKey: "demo-key", projectId: "demo-journal" }
  : await fetch("/__/firebase/init.json").then(response => response.json());
const auth = getAuth(initializeApp(config, "loreng-guest"));
if (local) connectAuthEmulator(auth, "http://127.0.0.1:9099", { disableWarnings: true });
let opened = false;

onAuthStateChanged(auth, async user => {
  if (!user) {
    if (opened) location.reload();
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
    $("guestLogin").hidden = true;
    $("guestOut").hidden = $("crochet").hidden = false;
    $("guestStatus").textContent = "Progress is saved on this device.";
    refreshCrochet();
  } catch {
    $("guestStatus").textContent = "Guest access is unavailable.";
    await signOut(auth);
  }
});
$("guestLogin").onsubmit = async event => {
  event.preventDefault();
  try {
    await signInWithEmailAndPassword(auth, "loreng@journal.invalid", $("password").value);
    $("password").value = "";
  } catch { $("guestStatus").textContent = "Sign-in failed. Check your password and connection."; }
};
$("guestOut").onclick = () => signOut(auth);
