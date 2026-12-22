import { SAMPLE, position, readPgn, readHash, shareHash } from "../../logic/chess.js";
import { installPieces, piece } from "./pieces.js";

const $ = id => document.getElementById(id);
const board = $("board");
const files = "abcdefgh";
const pieceNames = { k: "king", q: "queen", r: "rook", b: "bishop", n: "knight", p: "pawn" };
let game, ply, flipped = false, timer, notice;
installPieces();

function hint(message) {
  clearTimeout(notice);
  $("hint").textContent = message;
  notice = setTimeout(() => { $("hint").textContent = ""; }, 2400);
}

function playerRow(id, side, { turn, check, result }) {
  const row = $(id), player = game[side], other = side === "w" ? "b" : "w";
  const captures = game.moves.slice(0, ply).filter(m => m.color === side && m.captured).map(m => m.captured);
  captures.sort((a, b) => "pnbrq".indexOf(a) - "pnbrq".indexOf(b));
  const won = result === (side === "w" ? "1-0" : "0-1");
  const status = won ? "Winner" : result === "1/2-1/2" ? "Draw" : result !== "*" || turn !== side ? "" : check ? "In check" : "To move";
  row.innerHTML = `<span class="avatar ${side}">${piece(side, "k")}</span>
    <div class="info"><div><b dir="auto"></b><span class="rating"></span></div>
    <div class="taken">${captures.map(type => piece(other, type)).join("")}</div></div>
    <span class="status ${check && turn === side ? "check" : ""}">${status}</span>`;
  row.querySelector("b").textContent = player.name;
  row.querySelector(".rating").textContent = player.rating ? " (" + player.rating + ")" : "";
}

function buildMoves() {
  const moves = $("moves");
  moves.replaceChildren();
  game.moves.forEach((move, i) => {
    if (move.color === "w" || i === 0) {
      const number = document.createElement("span");
      number.textContent = move.before.split(" ")[5] + (move.color === "w" ? "." : "…");
      moves.append(number);
    }
    const button = document.createElement("button");
    button.dataset.ply = i + 1;
    button.textContent = move.san;
    moves.append(button);
  });
  if (!game.moves.length) moves.textContent = "Starting position";
}

function centerMove() {
  const moves = $("moves"), selected = moves.querySelector("[aria-current]");
  moves.scrollLeft = selected ? selected.offsetLeft - (moves.clientWidth - selected.offsetWidth) / 2 : 0;
}

function slide(from, to) {
  const start = board.querySelector(`[data-square="${from}"]`);
  const end = board.querySelector(`[data-square="${to}"]`);
  const piece = end?.querySelector(".piece");
  if (!piece || !start || start === end) return;
  const dx = start.offsetLeft - end.offsetLeft, dy = start.offsetTop - end.offsetTop;
  piece.animate([{ transform: `translate(${dx}px, ${dy}px)`, zIndex: 1 }, { transform: "none", zIndex: 1 }],
    { duration: 155, easing: "ease-out" });
}

function render(previous) {
  const view = position(game, ply, flipped);
  const { move } = view;
  const labels = [];
  board.innerHTML = view.board.map((p, i) => {
    const n = flipped ? 63 - i : i, file = files[n % 8], rank = 8 - Math.floor(n / 8);
    const square = file + rank, dark = (n % 8 + rank) % 2;
    const last = move && (move.from === square || move.to === square);
    const check = view.check && p?.type === "k" && p.color === view.turn;
    if (p) labels.push(`${p.color === "w" ? "White" : "Black"} ${pieceNames[p.type]} ${square}`);
    return `<span data-square="${square}" class="square${dark ? " dark" : ""}${last ? " last" : ""}${check ? " check" : ""}">
      ${i % 8 ? "" : `<small class="rank">${rank}</small>`}${i < 56 ? "" : `<small class="file">${file}</small>`}
      ${p ? piece(p.color, p.type) : ""}</span>`;
  }).join("");
  board.setAttribute("aria-label", `${flipped ? "Black" : "White"} at bottom. ${move?.san || "Start"}. Tap to toggle controls. ${labels.join(", ")}`);
  if (Math.abs(ply - previous) === 1 && !matchMedia("(prefers-reduced-motion: reduce)").matches) {
    const forward = ply > previous;
    const step = game.moves[Math.max(ply, previous) - 1];
    const travel = (from, to) => forward ? slide(from, to) : slide(to, from);
    travel(step.from, step.to);
    const rank = step.from[1];
    if (step.isKingsideCastle()) travel("h" + rank, "f" + rank);
    if (step.isQueensideCastle()) travel("a" + rank, "d" + rank);
  }
  playerRow("top", flipped ? "w" : "b", view);
  playerRow("bottom", flipped ? "b" : "w", view);
  $("first").disabled = $("prev").disabled = !ply;
  $("next").disabled = $("last").disabled = ply === game.moves.length;
  $("play").disabled = !game.moves.length;
  $("moves").querySelector("[aria-current]")?.removeAttribute("aria-current");
  $("moves").querySelector(`[data-ply="${ply}"]`)?.setAttribute("aria-current", "step");
  centerMove();
}

function pause() {
  clearInterval(timer);
  timer = null;
  $("play").setAttribute("aria-label", "Play");
  $("play").querySelector("path").setAttribute("d", "M7 4v16l13-8z");
}
function go(to) {
  pause();
  const previous = ply;
  ply = Math.max(0, Math.min(to, game.moves.length));
  render(previous);
}
function play() {
  if (timer) return pause();
  if (!game.moves.length) return;
  if (ply === game.moves.length) go(0);
  $("play").setAttribute("aria-label", "Pause");
  $("play").querySelector("path").setAttribute("d", "M6 5h4v14H6zM14 5h4v14h-4z");
  timer = setInterval(() => {
    ply++;
    render(ply - 1);
    if (ply === game.moves.length) pause();
  }, 1100);
}
function flip() {
  flipped = !flipped;
  render();
}
$("first").onclick = () => go(0);
$("prev").onclick = () => go(ply - 1);
$("next").onclick = () => go(ply + 1);
$("last").onclick = () => go(game.moves.length);
$("play").onclick = play;
$("flip").onclick = flip;
$("moves").onclick = e => { if (e.target.dataset.ply) go(Number(e.target.dataset.ply)); };
addEventListener("resize", centerMove);
document.addEventListener("visibilitychange", () => { if (document.hidden) pause(); });

// Shared links can always fill the viewport. Native fullscreen also needs a user gesture.
function focusBoard(on, showHint = true) {
  pause();
  document.body.classList.toggle("focus", on);
  if (on) {
    board.focus({ preventScroll: true });
    hint(showHint ? "Tap the board for controls" : "");
  } else {
    $("hint").textContent = "";
    if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
    centerMove();
  }
}
$("full").onclick = () => {
  focusBoard(true, false);
  document.documentElement.requestFullscreen?.().catch(() => {});
};
document.addEventListener("fullscreenchange", () => { if (!document.fullscreenElement) focusBoard(false); });
let startX, swiped = false;
board.onpointerdown = e => { startX = e.clientX; swiped = false; };
board.onpointerup = e => {
  if (Math.abs(startX - e.clientX) < 40) return;
  swiped = true;
  go(ply + (startX > e.clientX ? 1 : -1));
};
board.onclick = e => {
  if (!swiped || !e.detail) focusBoard(!document.body.classList.contains("focus"));
  swiped = false;
};
addEventListener("keydown", e => {
  if (document.querySelector("dialog[open]") || e.ctrlKey || e.metaKey || e.altKey) return;
  if (e.key === "ArrowLeft") go(ply - 1);
  else if (e.key === "ArrowRight") go(ply + 1);
  else if (e.key === "f") flip();
  else if (e.key === "Escape") focusBoard(false);
  else return;
  e.preventDefault();
});

document.querySelectorAll("[data-close]").forEach(b => { b.onclick = () => b.closest("dialog").close(); });
function openImport(message = "") {
  pause();
  $("error").textContent = message;
  $("importDialog").showModal();
}
$("paste").onclick = () => openImport();
$("importForm").onsubmit = e => {
  e.preventDefault();
  try {
    game = readPgn($("pgn").value);
  } catch (error) {
    $("error").textContent = error.message;
    return;
  }
  $("importDialog").close();
  $("pgn").value = "";
  $("sample").hidden = true;
  history.replaceState(null, "", location.pathname);
  buildMoves();
  ply = game.moves.length;
  render();
};

function updateLink() {
  $("copyError").textContent = "";
  $("link").value = location.origin + location.pathname + shareHash(game, ply, flipped, $("names").checked);
}
$("share").onclick = () => {
  pause();
  updateLink();
  $("send").hidden = !navigator.share;
  $("shareDialog").showModal();
};
$("names").onchange = updateLink;
$("link").onclick = () => $("link").select();
$("copy").onclick = async () => {
  try {
    await navigator.clipboard.writeText($("link").value);
    $("shareDialog").close();
    hint("Link copied");
  } catch {
    $("link").select();
    $("copyError").textContent = "Copy the selected link to share the game.";
  }
};
$("send").onclick = async () => {
  try {
    await navigator.share({ title: "Chess Replay", url: $("link").value });
    $("shareDialog").close();
  } catch (error) {
    if (error.name !== "AbortError") $("copyError").textContent = "Sharing failed. Try Copy link.";
  }
};

function openGame() {
  pause();
  let shared;
  if (location.hash) {
    try { shared = readHash(location.hash); } catch { /* Offer another import below. */ }
  }
  game = shared?.game ?? readPgn(SAMPLE);
  flipped = shared?.flipped ?? false;
  $("sample").hidden = !!shared;
  buildMoves();
  ply = shared?.ply ?? 19; // Sample opens on Morphy's 10. Nxb5.
  render();
  focusBoard(!!shared);
  if (location.hash && !shared) openImport("This link is incomplete or invalid. Ask for a new link or paste the PGN.");
}
addEventListener("hashchange", openGame);
openGame();
