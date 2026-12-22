import { test } from "node:test";
import assert from "node:assert/strict";
import { SAMPLE, position, readHash, readPgn, shareHash } from "../public/logic/chess.js";
import { firstHit } from "../public/logic/discovery.js";

const pgn = `[Event "Private match"]
[White "Áli"]
[Black "نور"]
[WhiteElo "1208"]
[BlackElo "1326"]
[Result "1-0"]

1. e4 {[%clk 0:09:57.1]} 1... e5 2. Bc4 (2. Nf3 Nc6) Nc6
3. Qh5 Nf6?? {My private note} 4. Qxf7# 1-0`;

test("Chess is discoverable from the journal by name, PGN and catur", () => {
  for (const word of ["chess", "PGN", "catur"]) {
    assert.equal(firstHit(word, { self: "p1", viewed: "p1" }).destination, "/chess.html");
  }
});

test("PGN replay uses the main line, handles clock comments, and only reveals the result at the end", () => {
  const game = readPgn(pgn.replaceAll("\n", "\r\n"));
  assert.deepEqual(game.moves.map(m => m.san), ["e4", "e5", "Bc4", "Nc6", "Qh5", "Nf6", "Qxf7#"]);
  assert.deepEqual(game.w, { name: "Áli", rating: "1208" });
  assert.equal(position(game, 6).result, "*");
  const final = position(game, 7);
  assert.equal(final.result, "1-0");
  assert.ok(final.check);
  assert.equal(final.turn, "b");
  assert.equal(final.move.captured, "p");
});

test("flipping reverses every square and leaves the position and last move intact", () => {
  const game = readPgn("1.e4 e5 2.Nf3 Nc6");
  const white = position(game, 3, false), black = position(game, 3, true);
  assert.equal(white.board[0].square, "a8");
  assert.equal(black.board[0].square, "h1");
  assert.deepEqual(black.board, white.board.slice().reverse());
  assert.equal(black.move.to, "f3");
  assert.equal(black.move, white.move);
});

test("links preserve moves, orientation, selected position, names and ratings, excluding comments and other tags", () => {
  const game = readPgn(pgn);
  const hash = shareHash(game, 5, true);
  assert.match(hash, /^#v1\.[a-zA-Z0-9_-]+$/);
  assert.doesNotMatch(Buffer.from(hash.slice(4), "base64url").toString(), /private|clk/i);
  const shared = readHash(hash);
  assert.equal(shared.flipped, true);
  assert.equal(shared.ply, 5);
  assert.deepEqual(shared.game, game);
  const anonymous = readHash(shareHash(game, 0, false, false));
  assert.deepEqual(anonymous.game.w, { name: "White", rating: "" });
  assert.deepEqual(anonymous.game.b, { name: "Black", rating: "" });
  assert.equal(anonymous.ply, 0);
  assert.equal(anonymous.flipped, false);
});

test("links replay castling, en passant and an underpromotion from a custom starting position", () => {
  for (const text of [SAMPLE, "1. e4 a5 2. e5 d5 3. exd6",
    '[SetUp "1"]\n[FEN "4k3/8/8/8/8/8/p7/4K3 b - - 0 34"]\n\n34... a1=N *']) {
    const game = readPgn(text);
    const restored = readHash(shareHash(game, game.moves.length, true));
    assert.deepEqual(restored.game, game);
  }
});

test("invalid inputs and damaged links are rejected", () => {
  for (const bad of ["", "hello", "1. e5", '[White "A"]\n\n*']) assert.throws(() => readPgn(bad));
  const game = readPgn("1. e4");
  for (const bad of ["#v1.", "#x", shareHash(game, -1, true), shareHash(game, 2, false),
    shareHash({ ...game, moves: [{ san: "e5" }] }, 1, false)]) {
    assert.throws(() => readHash(bad));
  }
});
