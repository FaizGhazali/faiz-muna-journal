import { available, connected, connect, downloadPath, upload } from "../../shell/onedrive.js";

// Only these two checked, non-personal illustrations can be installed. No scan data leaves the device.
const files = [
  ["tissues-v1.png", "604ceb8e0bbf0dd51fb6cbb830f803a60126c8173e2535ef44de621f416a86cb"],
  ["visceral-v1.png", "bbad01018617dfb67e793e06ebbc85e99bdf5bc9d36aea3a6239274370d9bde5"]
];
const path = file => "Grow/Body composition/" + file[0];
const tiles = [
  [/^(fat|subFat)/, "Yellow fat sits between skin and muscle. This is one place the body stores fat."],
  [/^(muscle|skeletal|smi|lean|softLean)/, "The red muscle pulls on bone to move a joint. Muscle is one part of lean tissue."],
  [/^bone/, "The magnified area shows the porous structure inside a bone."],
  [/^water/, "Water is found inside cells and in the fluid around them."],
  [/^protein/, "A chain of amino acids folds into a protein."],
  [/^(bmr|other)/, "The heart and lungs use energy even at rest."],
  [/^(weight|bmi|idealKg)/, "Weight and height are the two inputs for BMI."],
  [/^whr/, "Waist and hip measurements are taken at different heights."],
  [/^(score|metaAge)/, "The scale combines measurements into a device-specific estimate."]
];
const memory = new Map();
async function checked(blob, file) {
  const hash = await crypto.subtle.digest("SHA-256", await blob.arrayBuffer());
  if (Array.from(new Uint8Array(hash), x => x.toString(16).padStart(2, "0")).join("") !== file[1]) throw Error("Unexpected artwork");
  return blob;
}
async function load(file) {
  if (memory.has(file)) return memory.get(file);
  const cache = await window.caches?.open("body-art-v1").catch(() => null);
  const key = "/_bodyart/" + file[1];
  try {
    const hit = await cache?.match(key);
    if (hit) return await checked(await hit.blob(), file);
  } catch {}
  if (!connected()) throw Object.assign(Error(), { connect: true });
  const blob = await checked(await downloadPath(path(file)), file);
  try { await cache?.put(key, new Response(blob)); } catch {}
  return blob;
}

export async function showArt(box, key) {
  if (!available()) return;
  const visceral = key === "visceral", file = files[+visceral];
  const tile = tiles.findIndex(([pattern]) => pattern.test(key));
  if (!visceral && tile < 0) return;
  const caption = visceral ? "Yellow visceral fat lies deep inside the abdomen, around the organs." : tiles[tile][1];
  box.textContent = "Loading illustration…";
  try {
    const blob = await load(file);
    memory.set(file, blob);
    if (!box.isConnected) return;
    const url = URL.createObjectURL(blob);
    const img = new Image();
    img.alt = caption;
    img.src = url;
    try { await img.decode(); } finally { URL.revokeObjectURL(url); }
    const frame = document.createElement("div");
    frame.className = "body-picture";
    if (!visceral) {
      img.style.width = "300%";
      img.style.transform = `translate(${-(tile % 3) * 100 / 3}%, ${-Math.floor(tile / 3) * 100 / 3}%)`;
    }
    frame.append(img);
    box.replaceChildren(frame, "Illustration · " + caption);
  } catch (e) {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "mini";
    if (e.connect) {
      button.textContent = "Connect OneDrive for illustrations";
      button.onclick = () => connect();
    } else if (e.status === 404) {
      button.textContent = "Install illustrations in OneDrive";
      button.onclick = () => install(box, key);
    } else {
      button.textContent = "Retry illustration";
      button.onclick = () => showArt(box, key);
    }
    box.replaceChildren(button);
  }
}

function install(box, key) {
  const input = document.createElement("input");
  input.type = "file";
  input.multiple = true;
  input.accept = "image/png";
  box.replaceChildren("Select tissues-v1.png and visceral-v1.png together. ", input);
  input.onchange = async () => {
    const selected = Array.from(input.files);
    try {
      const blobs = await Promise.all(files.map(f => checked(selected.find(x => x.name === f[0]), f)));
      input.disabled = true;
      box.replaceChildren("Saving illustrations to OneDrive…");
      for (const [i, f] of files.entries()) {
        try { await load(f); } catch (e) {
          if (e.status !== 404) throw e;
          await upload(blobs[i], path(f));
          await load(f); // Verify the actual OneDrive download before claiming success.
        }
      }
      await showArt(box, key);
    } catch {
      const retry = document.createElement("button");
      retry.type = "button";
      retry.className = "mini";
      retry.textContent = "Try again";
      retry.onclick = () => install(box, key);
      box.replaceChildren("Couldn’t verify both files. Check the originals and OneDrive connection. ", retry);
    }
  };
  input.click();
}
