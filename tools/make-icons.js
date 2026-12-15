// Draws the app icons from public/favicon.svg (the logo: an open notebook with a sprout, in the journal artwork's
// colours, decided 15 Dec 2026). The tab uses the SVG itself; the PNGs are rendered by headless Chrome or Edge:
// icon-192 / icon-512 rounded ("any"), icon-maskable-512 and apple-touch-icon full-bleed (the phone crops its own shape).
// Set CHROME to the browser's path if it isn't in the usual place.
const fs = require("fs"), os = require("os"), path = require("path"), { execFileSync } = require("child_process");
const PUBLIC = path.join(__dirname, "..", "public"), BG = "#353969";
const browser = [process.env.CHROME, "C:/Program Files/Google/Chrome/Application/chrome.exe", "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  "/usr/bin/google-chrome", "/usr/bin/chromium", "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe"].find((p) => p && fs.existsSync(p));
if (!browser) throw new Error("No Chrome found: set CHROME to its path.");

const svg = fs.readFileSync(path.join(PUBLIC, "favicon.svg"), "utf8").trim();
const inner = svg.replace(/^<svg[^>]*>/, "").replace(/<\/svg>$/, "").replace(/<rect[^>]*\/>/, "");
// Full-bleed square with `pad` logo units of extra room round the 64-unit logo.
const square = (pad) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${-pad} ${-pad} ${64 + 2 * pad} ${64 + 2 * pad}"><rect x="${-pad}" y="${-pad}" width="${64 + 2 * pad}" height="${64 + 2 * pad}" fill="${BG}"/>${inner}</svg>`;
const JOBS = [["icon-192.png", 192, svg, true], ["icon-512.png", 512, svg, true], ["icon-maskable-512.png", 512, square(12), false], ["apple-touch-icon.png", 180, square(5), false]];

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "icons-"));
for (const [name, size, art, clear] of JOBS) {
  const page = path.join(tmp, `${name}.html`), out = path.join(PUBLIC, name);
  fs.writeFileSync(page, `<!doctype html><style>html,body{margin:0;background:${clear ? "transparent" : BG}}img{display:block;width:${size}px;height:${size}px}</style><img src="data:image/svg+xml;base64,${Buffer.from(art).toString("base64")}">`);
  fs.rmSync(out, { force: true });
  execFileSync(browser, ["--headless=new", `--user-data-dir=${path.join(tmp, "profile")}`, "--no-first-run", "--disable-gpu", "--hide-scrollbars",
    "--force-device-scale-factor=1", `--default-background-color=${clear ? "00000000" : BG.slice(1) + "ff"}`, `--window-size=${size},${size}`,
    `--screenshot=${out}`, "file:///" + page.replace(/\\/g, "/")], { stdio: "ignore", timeout: 60000 });
  if (!fs.existsSync(out)) throw new Error(`${name} wasn't written (Edge's launcher can return early: try Chrome).`);
  console.log(name, fs.statSync(out).size, "bytes");
}
fs.rmSync(tmp, { recursive: true, force: true });
