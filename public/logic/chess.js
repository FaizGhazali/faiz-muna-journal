// Only the main line and the visible player details leave the PGN parser.
import { Chess, DEFAULT_POSITION } from "./vendor/chess.js";

export const SAMPLE = `[White "Paul Morphy"]
[Black "Duke Karl & Count Isouard"]
[Result "1-0"]

1. e4 e5 2. Nf3 d6 3. d4 Bg4 4. dxe5 Bxf3 5. Qxf3 dxe5 6. Bc4 Nf6
7. Qb3 Qe7 8. Nc3 c6 9. Bg5 b5 10. Nxb5 cxb5 11. Bxb5+ Nbd7
12. O-O-O Rd8 13. Rxd7 Rxd7 14. Rd1 Qe6 15. Bxd7+ Nxd7
16. Qb8+ Nxb8 17. Rd8# 1-0`;

const results = ["1-0", "0-1", "1/2-1/2", "*"];
const maxMoves = 1024;
function player(name, rating, color) {
  const label = typeof name === "string" ? name.trim().slice(0, 64) : "";
  return {
    name: label && label !== "?" ? label : color,
    rating: typeof rating === "string" && /^\d{1,4}$/.test(rating) ? rating : "",
  };
}

function gameOf(chess, moves, result, white, black) {
  if (moves.length > maxMoves) throw new Error("Please use a shorter game.");
  if (chess.isCheckmate()) result = chess.turn() === "w" ? "0-1" : "1-0";
  else if (chess.isStalemate() || chess.isInsufficientMaterial()) result = "1/2-1/2";
  return { start: moves[0]?.before ?? chess.fen(), moves, w: white, b: black,
    result: results.includes(result) ? result : "*" };
}

export function readPgn(text) {
  if (!text.trim()) throw new Error("Paste a PGN or a list of moves first.");
  if (text.length > 150000) throw new Error("Paste a single game under 150,000 characters.");
  const chess = new Chess();
  try {
    chess.loadPgn(text.trim().replace(/\r\n?/g, "\n"));
  } catch (error) {
    if (error.message.startsWith("Invalid move in PGN:")) throw error;
    throw new Error("Couldn’t read that game. Check the PGN and paste one game at a time.");
  }
  const tags = chess.getHeaders(), moves = chess.history({ verbose: true });
  if (!moves.length && !tags.FEN) throw new Error("No moves found. Include the moves after the PGN headers.");
  return gameOf(chess, moves, tags.Result, player(tags.White, tags.WhiteElo, "White"), player(tags.Black, tags.BlackElo, "Black"));
}

// A URL fragment stays in the browser. No journal, server record, comments or other PGN tags.
export function shareHash(game, ply, flipped, showNames = true) {
  const names = showNames ? [game.w.name, game.w.rating, game.b.name, game.b.rating] : [];
  const data = [game.start === DEFAULT_POSITION ? "" : game.start,
    game.moves.map(m => m.san).join(" "), game.result, ply, flipped, ...names];
  const bytes = new TextEncoder().encode(JSON.stringify(data));
  return "#v1." + btoa(String.fromCharCode(...bytes)).replaceAll("+", "-").replaceAll("/", "_").replace(/=+$/, "");
}

export function readHash(hash) {
  if (hash.length > 20000 || !/^#v1\.[A-Za-z0-9_-]+$/.test(hash)) throw new Error("Invalid chess link");
  const raw = atob(hash.slice(4).replaceAll("-", "+").replaceAll("_", "/"));
  const [fen, line, result, ply, flipped, w, wr, b, br] =
    JSON.parse(new TextDecoder().decode(Uint8Array.from(raw, c => c.charCodeAt(0))));
  if (typeof fen !== "string" || fen.length > 128 || typeof line !== "string" ||
      typeof flipped !== "boolean" || !results.includes(result)) throw new Error("Invalid game");
  const sans = line ? line.split(" ") : [];
  if (sans.length > maxMoves || !Number.isInteger(ply) || ply < 0 || ply > sans.length ||
      sans.some(s => !s || s.length > 12)) throw new Error("Invalid moves");
  // Recreate every position from legal moves, never trust board markup from a link.
  const chess = new Chess(fen || DEFAULT_POSITION);
  const moves = sans.map(s => chess.move(s, { strict: true }));
  const game = gameOf(chess, moves, result, player(w, wr, "White"), player(b, br, "Black"));
  return { game, ply, flipped };
}

export function position(game, ply, flipped) {
  const move = game.moves[ply - 1];
  const chess = new Chess(move?.after ?? game.start);
  const board = chess.board().flat();
  return { board: flipped ? board.reverse() : board, move, turn: chess.turn(), check: chess.inCheck(),
    result: ply === game.moves.length ? game.result : "*" };
}
