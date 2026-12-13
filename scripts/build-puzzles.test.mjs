import assert from "node:assert/strict";
import { test } from "node:test";
import { Chess } from "chess.js";
import { createZstdCompress, createZstdDecompress } from "node:zlib";
import {
  assignCategory,
  bandOf,
  classifyDirection,
  createZstdFrameSplitter,
  normalizeRow,
  parseCsvLine,
  selectTop,
} from "./build-puzzles.mjs";


test("frame splitter drops Lichess-style skippable frames between zstd frames", async () => {
  const compress = (text) =>
    new Promise((resolve, reject) => {
      const chunks = [];
      const stream = createZstdCompress();
      stream.on("data", (chunk) => chunks.push(chunk));
      stream.on("end", () => resolve(Buffer.concat(chunks)));
      stream.on("error", reject);
      stream.end(text);
    });
  const frameA = await compress("hello ");
  const frameB = await compress("world".repeat(5000));
  const skippable = (payload) => {
    const header = Buffer.alloc(8);
    header.writeUInt32LE(0x184d2a50, 0);
    header.writeUInt32LE(payload.length, 4);
    return Buffer.concat([header, Buffer.from(payload)]);
  };
  const joined = Buffer.concat([skippable("meta"), frameA, skippable("x".repeat(100)), frameB]);
  // Feed 7 bytes at a time so frame/block headers straddle chunk boundaries.
  const splitter = createZstdFrameSplitter();
  const frames = [];
  splitter.on("data", (frame) => frames.push(frame));
  const splitDone = new Promise((resolve, reject) => {
    splitter.on("end", resolve);
    splitter.on("error", reject);
  });
  for (let i = 0; i < joined.length; i += 7) splitter.write(joined.subarray(i, i + 7));
  splitter.end();
  await splitDone;
  assert.equal(frames.length, 2);
  const restored = [];
  for (const frame of frames) {
    const dec = createZstdDecompress();
    const parts = [];
    dec.on("data", (chunk) => parts.push(chunk));
    const decDone = new Promise((resolve, reject) => {
      dec.on("end", resolve);
      dec.on("error", reject);
    });
    dec.end(frame);
    await decDone;
    restored.push(Buffer.concat(parts).toString());
  }
  assert.equal(restored.join(""), `hello ${"world".repeat(5000)}`);
});

test("bandOf puts the fixed rating edges in the right band", () => {
  assert.equal(bandOf(400), "easy");
  assert.equal(bandOf(1099), "easy");
  assert.equal(bandOf(1100), "normal");
  assert.equal(bandOf(1700), "normal");
  assert.equal(bandOf(1701), "hard");
  assert.equal(bandOf(2800), "hard");
});

test("parseCsvLine reads the daily-date-free sample row shape", () => {
  const row = parseCsvLine(
    "00sHx,q3k1nr/1pp1nQpp/3p4/1P2p3/4P3/B1PP1b2/B5PP/5K2 b k - 0 17,e8d7 a2e6 d7d8 f7f8,1760,80,83,72,mate mateIn2 middlegame short,https://lichess.org/yyznGmXs/black#34,Italian_Game,",
  );
  assert.equal(row.id, "00sHx");
  assert.equal(row.rating, 1760);
  assert.equal(row.popularity, 83);
  assert.equal(row.nbPlays, 72);
  assert.equal(parseCsvLine("too,few"), null);
});

test("normalizeRow applies the opponent setup move and keeps the rest as the solution", () => {
  const row = parseCsvLine(
    "00sHx,q3k1nr/1pp1nQpp/3p4/1P2p3/4P3/B1PP1b2/B5PP/5K2 b k - 0 17,e8d7 a2e6 d7d8 f7f8,1760,80,83,72,mate mateIn2 middlegame short,https://lichess.org/x,,",
  );
  const normalized = normalizeRow(row);
  assert.ok(normalized);
  assert.equal(normalized.side, "w");
  assert.deepEqual(normalized.moves, ["a2e6", "d7d8", "f7f8"]);
  assert.equal(normalized.isMate, true);
});

test("normalizeRow rejects rows that do not replay legally", () => {
  const illegalSolution = normalizeRow({
    id: "x",
    fen: "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1",
    moves: "e2e5 e4e5",
    rating: 1000,
    popularity: 0,
    nbPlays: 0,
    themes: "fork",
  });
  assert.equal(illegalSolution, null);
  const tooShort = normalizeRow({
    id: "y",
    fen: "8/8/8/8/8/8/8/K6k w - - 0 1",
    moves: "a1a2",
    rating: 1000,
    popularity: 0,
    nbPlays: 0,
    themes: "mate mateIn1",
  });
  assert.equal(tooShort, null);
});

test("classifyDirection spots diagonal and vertical mates", () => {
  const diagonal = new Chess("7k/6Q1/8/8/8/8/8/K7 b - - 0 1");
  assert.equal(classifyDirection(diagonal, "g6g7"), "diagonal");
  const vertical = new Chess("6k1/6R1/8/8/8/8/8/K7 b - - 0 1");
  assert.equal(classifyDirection(vertical, "g2g7"), "vertical");
});

test("classifyDirection excludes discovered checks and non-sliding mates", () => {
  // Queen lands on f6 on a diagonal to h8, but a pawn on g7 blocks the line:
  // the check (if any) was discovered, so this is neither direction.
  const blocked = new Chess("7k/6p1/5Q2/8/8/8/8/K7 b - - 0 1");
  assert.equal(classifyDirection(blocked, "e5f6"), null);
  const knight = new Chess("7k/6N1/8/8/8/8/8/K7 b - - 0 1");
  assert.equal(classifyDirection(knight, "f5g7"), null);
  const rank = new Chess("7k/8/8/8/8/8/8/K6Q b - - 0 1");
  assert.equal(classifyDirection(rank, "h2h8"), null);
});

test("assignCategory: direction mates outrank depth, depth outranks tactics", () => {
  const base = { isMate: false, direction: null, themes: [] };
  assert.equal(assignCategory({ ...base, isMate: true, direction: "diagonal", themes: ["mateIn1"] }), "diagonal-mate");
  assert.equal(assignCategory({ ...base, isMate: true, direction: "vertical", themes: ["mateIn2"] }), "vertical-mate");
  assert.equal(assignCategory({ ...base, isMate: true, themes: ["mateIn4", "fork"] }), "mate-in-4-plus");
  assert.equal(assignCategory({ ...base, isMate: true, themes: ["mateIn3", "fork"] }), "mate-in-3");
  assert.equal(assignCategory({ ...base, themes: ["skewer", "fork"] }), "fork");
  assert.equal(assignCategory({ ...base, themes: ["sacrifice", "skewer"] }), "skewer");
  assert.equal(assignCategory({ ...base, themes: ["trappedPiece"] }), null);
  assert.equal(assignCategory({ ...base, themes: ["endgame", "short"] }), null);
});

test("selectTop is deterministic: plays, then popularity, then PuzzleId", () => {
  const rows = [
    { id: "b", nbPlays: 5, popularity: 90 },
    { id: "a", nbPlays: 5, popularity: 90 },
    { id: "c", nbPlays: 9, popularity: 10 },
    { id: "d", nbPlays: 5, popularity: 95 },
  ];
  assert.deepEqual(selectTop(rows, 3).map((row) => row.id), ["c", "d", "a"]);
  assert.deepEqual(selectTop(rows, 2).map((row) => row.id), ["c", "d"]);
});
